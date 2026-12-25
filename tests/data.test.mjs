// Data safety: tabs that disagree, damaged records and backups. The basics are in core.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_SIZE, exportText, readBackup } from '../js/backup.js';
import { buildLog, planOf, setDay } from '../js/training.js';
import { workoutOf } from '../js/programme.js';
import { content, deleteWorkout, libraryEntry, saveWorkout } from '../js/custom.js';
import { CORRUPT_PREFIX, KEY, LEGACY_KEY, RECOVERY_KEY, createStore, emptyData } from '../js/store.js';

class FakeStorage {
  constructor(init = {}) { this.map = new Map(Object.entries(init)); this.limit = Infinity; }
  get length() { return this.map.size; }
  key(i) { return [...this.map.keys()][i] ?? null; }
  getItem(k) { return this.map.get(k) ?? null; }
  removeItem(k) { this.map.delete(k); }
  setItem(k, v) {
    let used = v.length;
    for (const [key, value] of this.map) if (key !== k) used += value.length;
    if (used > this.limit) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
    this.map.set(k, v);
  }
}
/** A tab with its own events, so a test decides when, or whether, it hears about other tabs. */
function tab(area) {
  const on = {};
  const listen = (type, fn) => { on[type] = fn; };
  const document = { visibilityState: 'visible', addEventListener: listen };
  const store = createStore(area, { addEventListener: listen, document });
  store.init();
  return { store, fire: (type, e = { key: KEY }) => on[type](e) };
}
const stored = (area) => JSON.parse(area.getItem(KEY)).data;
const KEY1 = '2026-12-21_0';
const withLog = () => { const D = emptyData(); D.logs[KEY1] = buildLog(D, '2026-12-21', 0, 1); return D; };
const start = (D) => new FakeStorage({ [KEY]: JSON.stringify({ schema: 2, rev: 5, savedAt: 'x', data: D }) });
const setRow = (e, s, change) => (D) => { Object.assign(D.logs[KEY1].ex[e].rows[s], change); };

test('a tab that heard nothing still builds on the other tab’s save, and then shows it', async () => {
  const area = start(withLog()), a = tab(area), b = tab(area), heard = [];
  b.store.subscribe((_, { source }) => heard.push(source));
  a.store.update(setRow(0, 0, { k: '60', ok: true }));
  b.store.update(setRow(1, 1, { k: '45', ok: true }));
  assert.equal(stored(area).logs[KEY1].ex[0].rows[0].k, '60');
  assert.equal(stored(area).logs[KEY1].ex[1].rows[1].k, '45');
  assert.deepEqual(heard, ['update']);
  await null;
  assert.deepEqual(heard, ['update', 'external']);
});

test('coming back to a tab picks up the other tab without a storage event', () => {
  const area = start(emptyData()), a = tab(area), b = tab(area);
  b.store.update((D) => { D.body['2026-12-20'] = { k: '80', fat: '' }; });
  a.fire('visibilitychange');
  assert.equal(a.store.data.body['2026-12-20'].k, '80');
});

test('unsaved changes are combined with another tab’s, set by set', () => {
  const area = start(withLog()), a = tab(area), b = tab(area);
  area.limit = 0;
  assert.equal(a.store.update(setRow(0, 0, { k: '60', ok: true })), false);
  a.store.update((D) => { D.body['2026-12-19'] = { k: '81', fat: '' }; });
  area.limit = Infinity;
  b.store.update(setRow(0, 1, { k: '62.5', ok: true }));
  b.store.update((D) => { D.body['2026-12-20'] = { k: '80', fat: '' }; D.logs[KEY1].ex[0].rows.push({ k: '50', r: '6', ok: true }); });
  a.fire('storage');
  const D = stored(area);
  assert.deepEqual(D.logs[KEY1].ex[0].rows.map((r) => r.k), ['60', '62.5', '', '50']);
  assert.deepEqual(Object.keys(D.body).sort(), ['2026-12-19', '2026-12-20']);
  assert.equal(a.store.status.state, 'ok');
  assert.equal(a.store.recovery(), null, 'nothing clashed, so no copy was needed');
});

test('when both tabs changed one value, one wins, the other is kept and the user is told', () => {
  const area = start(withLog()), a = tab(area), b = tab(area);
  area.limit = 0;
  a.store.update(setRow(0, 0, { k: '60' }));
  area.limit = Infinity;
  b.store.update(setRow(0, 0, { k: '70' }));
  a.store.update(() => {});
  assert.equal(stored(area).logs[KEY1].ex[0].rows[0].k, '60');
  assert.equal(a.store.recovery().data.logs[KEY1].ex[0].rows[0].k, '70');
  assert.equal(a.store.status.state, 'recovered');
});

test('a swap in one tab never gains sets ticked for the old exercise in another', () => {
  const area = start(withLog()), a = tab(area), b = tab(area);
  area.limit = 0;
  a.store.update((D) => { const e = D.logs[KEY1].ex[0]; e.n = 'Dumbbell bench press'; e.rows = e.rows.map((r) => ({ ...r, k: '20' })); });
  area.limit = Infinity;
  b.store.update(setRow(0, 0, { k: '70', ok: true }));
  a.fire('storage');
  assert.equal(stored(area).logs[KEY1].ex[0].rows.some((r) => r.ok), false);
  assert.equal(a.store.recovery().data.logs[KEY1].ex[0].rows[0].ok, true);
});

test('two tabs saving at the same instant keep both changes', () => {
  // Browsers copy storage to each process, so one tab can overwrite a save it has not seen.
  const area = start(emptyData()), a = tab(area), b = tab(area), before = area.getItem(KEY);
  a.store.update((D) => { D.stars.push(6); });
  area.map.set(KEY, before);
  b.store.update((D) => { D.body['2026-12-20'] = { k: '80', fat: '' }; });
  a.fire('storage');
  b.fire('storage');
  for (const D of [stored(area), a.store.data, b.store.data]) {
    assert.deepEqual(D.stars, [6]);
    assert.equal(D.body['2026-12-20'].k, '80');
  }
  const settled = area.getItem(KEY);
  a.fire('storage'); b.fire('storage');
  assert.equal(area.getItem(KEY), settled, 'tabs do not keep answering each other');
});

test('a record that restarts from nothing is combined, not overwritten', () => {
  const area = start(emptyData()), a = tab(area);
  a.store.update((D) => { D.body['2026-12-19'] = { k: '81', fat: '' }; });
  area.map.clear();
  tab(area).store.update((D) => { D.body['2026-12-20'] = { k: '80', fat: '' }; });
  a.store.update((D) => { D.sound = false; });
  assert.deepEqual(Object.keys(stored(area).body).sort(), ['2026-12-19', '2026-12-20']);
});

test('a record damaged while the app is open is set aside before saving over it', () => {
  const area = start(emptyData()), a = tab(area);
  area.map.set(KEY, '{half a rec');
  assert.equal(a.store.update((D) => { D.stars = [6]; }), true);
  assert.deepEqual([...area.map].filter(([k]) => k.startsWith(CORRUPT_PREFIX)).map(([, v]) => v), ['{half a rec']);
});

test('no timer from a copy can tick a set later', () => {
  const D = withLog();
  D.timer = { v: 2, kind: 'hold', key: KEY1, ex: 0, set: 0, name: D.logs[KEY1].ex[0].n, side: 1, sides: 1, halfway: false, total: 30, end: Date.now() - 1000 };
  const s = tab(new FakeStorage()).store;
  s.replace(D);
  assert.equal(s.data.timer, null);
  const damaged = new FakeStorage({ [KEY]: 'x', [RECOVERY_KEY]: JSON.stringify({ savedAt: '', reason: '', data: { ...D, timer: { ...D.timer, end: Date.now() + 9e5 } } }) });
  const t = tab(damaged).store;
  assert.ok(t.data.logs[KEY1]);
  assert.equal(t.data.timer, null);
});

test('backup: a timer the app could not draw is dropped', () => {
  const timer = { v: 2, kind: 'hold', key: KEY1, ex: 0, set: 0, side: 1, sides: 1, total: 30, end: Date.now() + 60000 };
  for (const t of [timer, { ...timer, name: 'Plank', key: 'x' }]) {
    assert.equal(readBackup(JSON.stringify({ setform: 1, data: { ...withLog(), timer: t } })).data.timer, null);
  }
});

test('backup: many years of training can be restored', () => {
  const D = emptyData();
  for (let i = 0; i < 2500; i += 1) {
    const date = new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10);
    D.logs[`${date}_${i % 7}`] = buildLog(emptyData(), date, i % 7, i);
  }
  const text = exportText(D);
  assert.ok(text.length > 5 * 1024 * 1024 && text.length < MAX_SIZE);
  assert.deepEqual(readBackup(text).data, D);
});

test('an old record with numbers for text moves across and stays put', () => {
  const D = { ...withLog(), mealSwaps: { 6: '2' }, body: { '2024-02-29': { k: 82.4, fat: 18 } }, timer: { key: KEY1, end: 5 } };
  D.logs[KEY1].ex[0].rows[0] = { k: 60, r: 8, ok: true };
  const text = JSON.stringify({ rev: 88, dirty: true, data: D });
  const area = new FakeStorage({ [LEGACY_KEY]: text });
  const { data } = tab(area).store;
  assert.deepEqual([data.logs[KEY1].ex[0].rows[0], data.body['2024-02-29'], data.mealSwaps, data.timer],
    [{ k: '60', r: '8', ok: true }, { k: '82.4', fat: '18' }, { 6: 2 }, null]);
  assert.equal(area.getItem(LEGACY_KEY), text);
});

/* The user's own workouts */

const built = (title, ...names) => ({ title, kind: 'gym', warmup: '', exercises: names.map(libraryEntry) });
const titles = (D) => Object.values(D.custom).map((w) => w.title).sort();

test('own workouts: saved, reopened, and a damaged one is set aside without losing the rest', () => {
  const area = start(emptyData()), a = tab(area);
  a.store.update((D) => { saveWorkout(D, built('Push', 'Push-up')); saveWorkout(D, built('Pull', 'Pull-up')); setDay(D, 0, 100); });
  assert.deepEqual(tab(area).store.data, a.store.data);
  const record = JSON.parse(area.getItem(KEY));
  record.data.custom[100].exercises = 'gone';
  const text = JSON.stringify(record);
  area.map.set(KEY, text);
  const b = tab(area).store;
  assert.deepEqual([Object.keys(b.data.custom), planOf(b.data)[0], b.status.state], [['101'], 0, 'recovered']);
  assert.ok([...area.map].some(([k, v]) => k.startsWith(CORRUPT_PREFIX) && v === text));
});

test('own workouts: two tabs that each made one keep both, with their logs and days', () => {
  const area = start(emptyData()), a = tab(area), b = tab(area), before = area.getItem(KEY);
  a.store.update((D) => { saveWorkout(D, built('From A', 'Push-up'), { now: 1 }); });
  area.map.set(KEY, before); // B saves without having seen it
  b.store.update((D) => { saveWorkout(D, built('From B', 'Pull-up'), { now: 2 }); setDay(D, 0, 100); D.logs['2026-12-21_100'] = buildLog(D, '2026-12-21', 100, 1); });
  a.fire('storage'); b.fire('storage');
  for (const D of [stored(area), a.store.data, b.store.data]) {
    assert.deepEqual(titles(D), ['From A', 'From B']);
    const log = Object.entries(D.logs)[0], id = log[0].slice(11);
    assert.equal(D.custom[id].title, 'From B', 'its log still belongs to it');
    assert.equal(String(log[1].p), id);
    assert.equal(String(planOf(D)[0]), id);
    assert.equal(D.customLast, 101);
  }
  const settled = area.getItem(KEY);
  a.fire('storage'); b.fire('storage');
  assert.equal(area.getItem(KEY), settled);
});

test('own workouts: the renumbered one takes its logs, timer and draft along', () => {
  const area = start(emptyData()), a = tab(area), b = tab(area);
  area.limit = 0;
  a.store.update((D) => {
    saveWorkout(D, built('From A', 'Push-up'), { now: 1 }); setDay(D, 1, 100);
    D.logs['2026-12-22_100'] = buildLog(D, '2026-12-22', 100, 1); D.builds = { 100: { ...built('From A, edited', 'Push-up') } };
    D.timer = { v: 2, kind: 'rest', key: '2026-12-22_100', ex: 0, set: 0, name: 'Push-up', side: 1, sides: 1, halfway: false, total: 60, end: Date.now() + 60000 };
  });
  area.limit = Infinity;
  b.store.update((D) => { saveWorkout(D, built('From B', 'Pull-up'), { now: 2 }); });
  a.fire('storage');
  const D = stored(area);
  assert.deepEqual([D.custom[100].title, D.custom[101].title, D.custom[101].id], ['From B', 'From A', 101]);
  assert.deepEqual([Object.keys(D.logs), D.plan[1], Object.keys(D.builds), D.timer.key], [['2026-12-22_101'], 101, ['101'], '2026-12-22_101']);
  assert.equal(D.logs['2026-12-22_101'].p, 101);
});

test('own workouts: deleted in one tab while logged in another stays readable', () => {
  const area = start(emptyData());
  tab(area).store.update((D) => { saveWorkout(D, built('Push', 'Push-up'), { now: 1 }); });
  const a = tab(area), b = tab(area), before = area.getItem(KEY);
  a.store.update((D) => { deleteWorkout(D, 100); });
  area.map.set(KEY, before);
  b.store.update((D) => { D.logs['2026-12-21_100'] = buildLog(D, '2026-12-21', 100, 1); });
  a.fire('storage'); b.fire('storage');
  assert.equal(workoutOf(stored(area), 100).title, 'Push');
  assert.ok(stored(area).logs['2026-12-21_100']);
});

test('own workouts: two edits of one workout are never mixed, and the other is kept', () => {
  const area = start(emptyData());
  tab(area).store.update((D) => { saveWorkout(D, built('Push', 'Push-up', 'Pec deck'), { now: 1 }); });
  const a = tab(area), b = tab(area);
  area.limit = 0;
  a.store.update((D) => { saveWorkout(D, built('Push', 'Cable fly', 'Pec deck'), { id: 100 }); });
  area.limit = Infinity;
  b.store.update((D) => { saveWorkout(D, built('Push', 'Push-up', 'Deadlift'), { id: 100 }); });
  a.fire('storage');
  assert.equal(content(stored(area).custom[100]), content(built('Push', 'Cable fly', 'Pec deck')));
  assert.equal(a.store.recovery().data.custom[100].exercises[1].name, 'Deadlift');
  assert.equal(a.store.status.state, 'recovered');
});

test('own workouts: replacing records takes them, and undo brings them back', () => {
  const s = tab(start(emptyData())).store;
  s.update((D) => { saveWorkout(D, built('Mine', 'Push-up'), { now: 1 }); setDay(D, 0, 100); });
  const before = structuredClone(s.data);
  s.replace(readBackup(exportText(emptyData())).data);
  assert.equal(s.data.custom, undefined);
  s.restoreRecovery();
  assert.deepEqual(s.data, before);
});
