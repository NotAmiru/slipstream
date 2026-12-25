import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import * as dates from '../js/dates.js';
import { AREAS, DEFAULT_PLAN, EXERCISES, WORKOUTS, allWorkouts, infoFor, kindOf, libraryName, nameKey, videoUrl, workoutOf } from '../js/programme.js';
import * as C from '../js/custom.js';
import * as T from '../js/training.js';
import { exportText, fileName, readBackup } from '../js/backup.js';
import { createStore, emptyData, KEY, RECOVERY_KEY, LEGACY_KEY, CORRUPT_PREFIX } from '../js/store.js';

const { addDays, dayIndex, fmt, isDate, weekDays, weekStart } = dates;

/* Helpers. 2026-12-21 is a Monday. */
const row = (k, r, ok = true) => ({ k: String(k), r: String(r), ok });
const logOf = (date, p, ex, started = 1) => ({ date, p, started, ex });
const ex = (n, rows, extra = {}) => ({ n, min: 6, max: 8, time: false, rows, ...extra });
const withLogs = (...logs) => {
  const D = emptyData();
  for (const l of logs) D.logs[`${l.date}_${l.p}`] = l;
  return D;
};
const train = (date, p) => logOf(date, p, [ex(WORKOUTS[p].exercises[0].name, [row(20, 6)])]);

class FakeStorage {
  constructor(init = {}, limit = Infinity) { this.map = new Map(Object.entries(init)); this.limit = limit; }
  get length() { return this.map.size; }
  key(i) { return [...this.map.keys()][i] ?? null; }
  getItem(k) { return this.map.get(k) ?? null; }
  removeItem(k) { this.map.delete(k); }
  setItem(k, v) {
    let used = String(v).length;
    for (const [key, value] of this.map) if (key !== k) used += value.length;
    if (used > this.limit) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
    this.map.set(k, String(v));
  }
}
const started = (storage, win = null) => { const s = createStore(storage, win); s.init(); return s; };
const saved = (storage) => JSON.parse(storage.getItem(KEY));

/* Dates */

test('dates: validation, arithmetic and formatting', () => {
  assert.ok(isDate('2024-02-29'));
  for (const bad of ['2026-02-29', '2026-13-01', '2026-1-1', '', null, 20260101, '2026-04-31']) assert.equal(isDate(bad), false);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(dayIndex('2026-12-21'), 0);
  assert.equal(dayIndex('2026-12-27'), 6);
  assert.equal(weekStart('2026-12-27'), '2026-12-21');
  assert.deepEqual(weekDays('2026-12-31').slice(-2), ['2027-01-02', '2027-01-03']);
  assert.equal(fmt('2026-12-25', 'short'), 'Fri 25 Dec');
  assert.equal(fmt('2026-12-25', 'long'), 'Friday 25 December 2026');
  assert.equal(fmt('2026-12-25', 'dm'), '25 Dec');
  assert.equal(fmt('2026-12-25', 'weekday'), 'Friday');
  assert.equal(fmt('2026-12-25', 'month'), 'December');
});

test('dates: correct through clock changes in several time zones', () => {
  const code = `
    import assert from 'node:assert/strict';
    const { todayStr, parse, addDays, dayIndex, weekStart } = await import(${JSON.stringify(new URL('../js/dates.js', import.meta.url).href)});
    let s = '2026-01-01';
    let i = dayIndex(s);
    for (let n = 0; n < 800; n++) {
      const [y, m, d] = s.split('-').map(Number);
      assert.equal(todayStr(new Date(y, m - 1, d, 0, 0, 1)), s);
      assert.equal(todayStr(new Date(y, m - 1, d, 23, 59, 59)), s);
      assert.equal(parse(s).getHours(), 12);
      assert.equal((parse(s).getDay() + 6) % 7, dayIndex(s));
      assert.equal(dayIndex(weekStart(s)), 0);
      assert.equal(dayIndex(s), i);
      assert.equal(addDays(addDays(s, 1), -1), s);
      s = addDays(s, 1);
      i = (i + 1) % 7;
    }
    console.log(new Date(2026, 6, 1).getTimezoneOffset());`;
  const offsets = ['Europe/London', 'America/Los_Angeles', 'Pacific/Auckland'].map((TZ) => Number(
    execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, TZ }, encoding: 'utf8' }),
  ));
  assert.deepEqual(offsets, [-60, 420, -720], 'the time zones really were applied');
});

/* Programme */

// Set SETFORM_BRIEF to the path of the original brief to compare every line with it.
const brief = existsSync(process.env.SETFORM_BRIEF ?? '') ? process.env.SETFORM_BRIEF : null;

test('programme matches Appendix A', { skip: !brief && 'brief not available' }, () => {
  const text = readFileSync(brief, 'utf8').replace(/\r/g, '');
  const [plan, notes] = text.split('## Appendix A')[1].split('## Appendix B')[0].split('## Exercise notes');
  const side = (n) => n.replace(' (each side)', ', each side');

  // Rebuild each document line from the code and compare text with text.
  const planLines = plan.split('\n').map((l) => l.trim()).filter((l) => /^(###|Focus|Warm-up|\d+\.)/.test(l))
    .map((l) => l.replace(/^(### .*?) \(\w+, (gym|home).*$/, '$1 | $2')).map((l) => l.replaceAll(' (each side)', ', each side'));
  const built = WORKOUTS.flatMap((w) => [`### ${w.title} | ${w.kind}`, `Focus: ${w.focus}`, `Warm-up: ${w.warmup}`,
    ...w.exercises.map((e, i) => `${i + 1}. ${e.name}: ${e.sets} x ${e.min}-${e.max}${e.time ? ' seconds' : ''}, rest ${e.rest}s${
      e.swaps.length ? `. Swaps: ${e.swaps.map((s) => s.name).join('; ')}` : ''}`)]);
  assert.deepEqual(built, planLines.map(side));

  const noteLines = notes.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('- '));
  const builtNotes = Object.entries(EXERCISES).map(([n, e]) => `- ${n}: ${e.note}${e.step ? ` [+${e.step} kg]` : ''}${e.video ? ` ${e.video}` : ''}`);
  assert.deepEqual(builtNotes, noteLines);
});

test('programme: details, swaps and videos', () => {
  assert.equal(WORKOUTS.length, 7);
  assert.equal(WORKOUTS.filter((w) => w.kind === 'gym').length, 4);
  WORKOUTS.forEach((w, id) => {
    assert.equal(w.id, id);
    for (const e of w.exercises) {
      for (const s of [e, ...e.swaps]) assert.ok(EXERCISES[s.name], s.name);
      for (const s of e.swaps) {
        const target = { 'Wall sit': [30, 60, true], 'Hanging knee raise': [8, 12, false] }[s.name] ?? [e.min, e.max, e.time];
        assert.deepEqual([s.min, s.max, s.time], target, s.name);
      }
    }
  });
  const flagged = (f) => Object.keys(EXERCISES).filter((n) => EXERCISES[n][f]);
  assert.deepEqual(flagged('halfway'), ['Kneeling hip flexor stretch', 'Lying hamstring stretch', 'Figure-four glute stretch', 'Wall calf stretch']);
  assert.equal(flagged('perDumbbell').length, 9);
  assert.ok(EXERCISES['Dumbbell shoulder press'].perDumbbell && !EXERCISES['Goblet squat'].perDumbbell);
  assert.equal(EXERCISES['Pull-up'].weighted, false);
  assert.ok(EXERCISES['Side plank, each side'].perSide);
  assert.deepEqual(videoUrl('Push-up'), { url: 'https://www.youtube.com/watch?v=WDIpL0pjun0', search: false });
  const search = videoUrl('Bird dog, each side');
  assert.ok(search.search && search.url.startsWith('https://www.youtube.com/results?search_query=Bird%20dog%20'));
  assert.equal(videoUrl('constructor').search, true);
});

/* Suggestions */

const BENCH = 'Barbell bench press';
const spec = { min: 6, max: 8, time: false, sets: 3 };

test('suggest: first time has an empty weight and the minimum reps', () => {
  const s = T.suggest(emptyData(), BENCH, spec, '2026-12-21');
  assert.deepEqual(s.rows, Array(3).fill({ k: '', r: '6' }));
  assert.equal(s.last, null);
  assert.equal(s.up, false);
});

test('suggest: raises each set by the step only when every set reached the top', () => {
  const D = withLogs(logOf('2026-12-14', 0, [ex(BENCH, [row(40, 8), row(42.5, 9), row(37.6, 8)])]));
  const s = T.suggest(D, BENCH, spec, '2026-12-21');
  assert.equal(s.up, true);
  assert.deepEqual(s.rows, [{ k: '42.5', r: '6' }, { k: '45', r: '6' }, { k: '40.1', r: '6' }]);
  assert.match(s.text, /add 2\.5 kg/);

  D.logs['2026-12-14_0'].ex[0].rows[1].r = '7';
  const same = T.suggest(D, BENCH, spec, '2026-12-21');
  assert.equal(same.up, false);
  assert.deepEqual(same.rows, [{ k: '40', r: '8' }, { k: '42.5', r: '7' }, { k: '37.6', r: '8' }]);
});

test('suggest: too few sets or an extra weak set stops a rise', () => {
  const two = withLogs(logOf('2026-12-14', 0, [ex(BENCH, [row(40, 8), row(45, 8, false), row(42, 8)])]));
  const s = T.suggest(two, BENCH, spec, '2026-12-21');
  assert.equal(s.up, false);
  assert.deepEqual(s.rows.map((r) => r.k), ['40', '40', '42']);
  assert.equal(s.last.rows.length, 2);
  const extra = withLogs(logOf('2026-12-14', 0, [ex(BENCH, [row(40, 8), row(40, 8), row(40, 8), row(40, 6)])]));
  assert.equal(T.suggest(extra, BENCH, spec, '2026-12-21').up, false);
});

test('suggest: ignores today, later dates, unticked drafts and other exercises', () => {
  const D = withLogs(
    logOf('2026-12-07', 0, [ex(BENCH, [row(30, 7), row(30, 7), row(30, 7)])]),
    logOf('2026-12-14', 0, [ex(BENCH, [row(90, 8, false)])]),
    logOf('2026-12-15', 0, [ex('Dumbbell bench press', [row(99, 8)])]),
    logOf('2026-12-21', 0, [ex(BENCH, [row(80, 8)])]),
    logOf('2026-12-22', 0, [ex(BENCH, [row(85, 8)])]),
  );
  const s = T.suggest(D, BENCH, spec, '2026-12-21');
  assert.equal(s.last.date, '2026-12-07');
  assert.equal(s.rows[0].k, '30');
});

test('suggest: bodyweight and timed work never gains weight and stays at the top', () => {
  const D = withLogs(logOf('2026-12-14', 5, [ex('Push-up', [row('', 15), row('', 18), row('', 15)], { min: 8, max: 15 })]));
  const s = T.suggest(D, 'Push-up', { min: 8, max: 15, sets: 3 }, '2026-12-21');
  assert.deepEqual(s.rows, Array(3).fill({ k: '', r: '15' }));
  assert.equal(s.up, false);
  assert.equal(s.step, null);
  const P = withLogs(logOf('2026-12-14', 4, [ex('Plank', [row('', 60), row('', 45)], { min: 30, max: 60, time: true })]));
  assert.deepEqual(T.suggest(P, 'Plank', { min: 30, max: 60, time: true, sets: 3 }, '2026-12-21').rows.map((r) => r.r), ['60', '45', '45']);
});

/* Logs */

test('building, swapping and changing sets', () => {
  const D = emptyData();
  const log = T.buildLog(D, '2026-12-22', 1, 123);
  assert.deepEqual(Object.keys(D.logs), []);
  assert.equal(log.started, 123);
  assert.equal(log.ex.length, 6);
  assert.ok(!T.trained(log));
  assert.deepEqual(T.swapOptions(1, 5, 'Cable crunch').map((o) => [o.name, o.current]), [['Cable crunch', true], ['Hanging knee raise', false]]);
  log.ex[5].note = 'keep';
  assert.equal(T.swapExercise(D, log, 5, 'Hanging knee raise'), true);
  assert.deepEqual(log.ex[5], { n: 'Hanging knee raise', min: 8, max: 12, time: false, note: 'keep', rows: Array(2).fill({ k: '', r: '8', ok: false }) });
  assert.equal(T.swapExercise(D, log, 5, 'Deadlift'), false);
  log.ex[0].rows[2] = row(60, 7);
  T.addSet(log, 0);
  assert.deepEqual(log.ex[0].rows[3], { k: '60', r: '7', ok: false });
  for (let i = 0; i < 9; i++) T.removeSet(log, 0);
  assert.equal(log.ex[0].rows.length, 1);
});

test('progress states', () => {
  assert.deepEqual(T.progress(null, 0), { done: 0, total: 19, state: 'start' });
  const log = T.buildLog(emptyData(), '2026-12-21', 6);
  assert.equal(T.progress(log, 6).state, 'start');
  log.ex[0].rows[0].ok = true;
  assert.equal(T.progress(log, 6).state, 'resume');
  log.ex.forEach((e) => e.rows.forEach((r) => { r.ok = true; }));
  assert.equal(T.progress(log, 6).state, 'review');
});

/* Weeks */

test('week summaries count distinct dates', () => {
  const draft = logOf('2026-12-24', 3, [ex(BENCH, [row(40, 8, false)])]);
  const D = withLogs(train('2026-12-21', 0), train('2026-12-21', 2), train('2026-12-23', 2), draft, train('2026-12-28', 0));
  const w = T.weekSummary(D, '2026-12-25');
  assert.deepEqual({ ...w, byDate: Object.keys(w.byDate) },
    { start: '2026-12-21', days: 2, gym: 1, home: 2, both: 1, sets: 3, byDate: ['2026-12-21', '2026-12-23'] });
  const eight = T.eightWeeks(D, '2026-12-25');
  assert.equal(eight.length, 8);
  assert.equal(eight[7].days, 2);
  assert.equal(eight[0].start, '2026-11-02');
});

test('a workout is under way on its own date and for a few hours past midnight', () => {
  const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime();
  const log = { ...train('2026-12-27', 6), started: at(27, 23, 50) };
  assert.equal(T.underWay(log, '2026-12-27', at(27, 23, 55)), true);
  assert.equal(T.underWay(log, '2026-12-27', at(28, 0, 30)), true);
  assert.equal(T.underWay(log, '2026-12-27', at(28, 7)), false);
  assert.equal(T.underWay(log, '2026-12-26', at(27, 23, 55)), false); // logged to an earlier day
  assert.equal(T.underWay(null, '2026-12-27', at(28, 0)), false);
});

test('week streak', () => {
  const week = (monday, n) => Array.from({ length: n }, (_, i) => train(addDays(monday, i), i));
  const past = [...week('2026-12-07', 3), ...week('2026-12-14', 4)];
  assert.equal(T.streak(emptyData(), '2026-12-25'), 0);
  assert.equal(T.streak(withLogs(...past), '2026-12-25'), 2);
  assert.equal(T.streak(withLogs(...past, ...week('2026-12-21', 2)), '2026-12-25'), 2);
  assert.equal(T.streak(withLogs(...past, ...week('2026-12-21', 3)), '2026-12-25'), 3);
  assert.equal(T.streak(withLogs(...past), '2027-01-01'), 0);
  // Three workouts on two dates do not qualify.
  assert.equal(T.streak(withLogs(train('2026-12-14', 0), train('2026-12-14', 1), train('2026-12-15', 2)), '2026-12-16'), 0);
});

test('changing a day trades places and keeps every workout', () => {
  const D = emptyData();
  assert.equal(T.setDay(D, 0, 4), true);
  assert.deepEqual(D.plan, [4, 1, 2, 3, 0, 5, 6]);
  assert.equal(T.setDay(D, 0, 9), false);
  assert.deepEqual([...D.plan].sort(), DEFAULT_PLAN);
  assert.equal(T.pidFor(D, '2026-12-25'), 0);
});

test('landing', () => {
  const at = (D, kind, today) => { const l = T.landing(D, kind, today); return [l.pid, l.date]; };
  const D = emptyData();
  assert.deepEqual(at(D, 'gym', '2026-12-21'), [0, '2026-12-21']);
  assert.deepEqual(at(D, 'home', '2026-12-21'), [2, '2026-12-23']);
  assert.deepEqual(at(D, 'gym', '2026-12-26'), [0, '2026-12-28']);
  // Something started today wins, even before a set is ticked.
  const S = withLogs(logOf('2026-12-21', 4, [ex('Deadlift', [row(60, 5, false)])]));
  assert.deepEqual(at(S, 'gym', '2026-12-21'), [4, '2026-12-21']);
  // Thursday's session was done early, so Friday's is next.
  assert.deepEqual(at(withLogs(train('2026-12-22', 3)), 'gym', '2026-12-23'), [4, '2026-12-25']);
  // Everything finished wraps to next week.
  assert.deepEqual(at(withLogs(train('2026-12-22', 3), train('2026-12-22', 4)), 'gym', '2026-12-23'), [0, '2026-12-28']);
  T.setDay(D, 0, 5);
  assert.deepEqual(at(D, 'home', '2026-12-21'), [5, '2026-12-21']);
  assert.deepEqual(at(D, 'gym', '2026-12-21'), [1, '2026-12-22']);
});

/* Records and history */

test('what a Gym or Home screen opens, including around midnight', () => {
  const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime();
  const begun = (date, p, started, done = false) => ({ ...T.buildLog(emptyData(), date, p, started),
    ...(done && { ex: [ex('Cat-cow', [row('', 8)])] }) });
  const thu = begun('2026-12-24', 3, at(24, 23, 50));
  const D = withLogs(thu);
  const open = (kind, ask, now) => { const r = T.openOn(D, kind, ask, now); return [r.pid, r.date]; };
  // Under way at midnight: same workout, same day, whichever way the screen is opened.
  for (const ask of [{}, { pid: '3' }, { pid: 3, date: '2026-12-24' }]) assert.deepEqual(open('gym', ask, at(25, 0, 10)), [3, '2026-12-24']);
  assert.deepEqual(open('gym', { pid: 3, date: '2026-12-25' }, at(25, 0, 10)), [3, '2026-12-25']); // today on request
  assert.deepEqual(open('gym', { pid: 4 }, at(25, 0, 10)), [4, '2026-12-25']);
  assert.deepEqual(open('gym', {}, at(25, 9)), [4, '2026-12-25']); // a new morning
  assert.deepEqual(open('home', {}, at(25, 0, 10)), [5, '2026-12-25']);
  // Sunday into Monday, when Sunday is no longer in this week.
  D.logs['2026-12-27_6'] = begun('2026-12-27', 6, at(27, 23, 55));
  for (const ask of [{}, { pid: 6, date: '2026-12-27' }]) assert.deepEqual(open('home', ask, at(28, 0, 5)), [6, '2026-12-27']);
  assert.deepEqual(open('home', { pid: 6, date: '2026-12-27' }, at(28, 9)), [6, '2026-12-28']);
  // Finished: the tab moves on.
  D.logs['2026-12-27_6'] = begun('2026-12-27', 6, at(27, 23, 55), true);
  assert.deepEqual(open('home', {}, at(28, 0, 5)), [2, '2026-12-28']);
  // Bad addresses fall back to today.
  for (const date of ['2026-12-20', '2026-12-26', '2026-02-30', 'x']) assert.deepEqual(open('gym', { pid: 3, date }, at(25, 9)), [3, '2026-12-25'], date);
  for (const pid of [2, 9, 'x', '']) assert.deepEqual(open('gym', { pid }, at(25, 9)), [4, '2026-12-25'], String(pid));
});

test('landing: every workout done, and Sunday', () => {
  const D = withLogs(...[0, 1, 2, 3, 4, 5].map((p) => train(addDays('2026-12-21', p), p)));
  assert.deepEqual(T.landing(D, 'gym', '2026-12-26'), { pid: 0, date: '2026-12-28' });
  assert.deepEqual(T.landing(D, 'home', '2026-12-27'), { pid: 6, date: '2026-12-27' });
  D.logs['2026-12-27_6'] = train('2026-12-27', 6);
  assert.deepEqual(T.landing(D, 'home', '2026-12-27'), { pid: 6, date: '2026-12-27' });
});

test('streak and weeks across New Year', () => {
  const D = withLogs(...['2026-12-07', '2026-12-21', '2026-12-28'].flatMap((w) => [0, 1, 2].map((i) => train(addDays(w, i), i))));
  assert.deepEqual([T.streak(D, '2027-01-03'), T.streak(D, '2027-01-05'), T.streak(D, '2027-01-12')], [2, 2, 0]);
  assert.deepEqual(T.eightWeeks(D, '2027-01-05').map((w) => w.days), [0, 0, 0, 3, 0, 3, 3, 0]);
  D.logs['2026-12-28_2'] = train('2026-12-28', 2);
  const { days, gym, home, both } = T.weekSummary(D, '2027-01-01');
  assert.deepEqual([days, gym, home, both], [3, 2, 2, 1]);
});

test('records: load first, then reps; bodyweight by reps', () => {
  assert.ok(T.better(row(50, 5), row(45, 10), true));
  assert.ok(T.better(row(50, 6), row(50, 5), true));
  assert.ok(!T.better(row(50, 5), row(50, 5), true));
  assert.deepEqual(T.bestSet([row(50, 5), row(60, 5, false), row(50, 7)], true), { k: '50', r: '7' });
  assert.equal(T.bestSet([row(50, 5, false)], true), null);
  const D = withLogs(
    logOf('2026-11-02', 0, [ex(BENCH, [row(40, 8)])]),
    logOf('2026-12-07', 0, [ex(BENCH, [row(42.5, 6)]), ex('Deadlift', [row(100, 5)])]),
    logOf('2026-12-14', 0, [ex(BENCH, [row(42.5, 6), row(45, 6)])]),
    logOf('2026-12-15', 4, [ex('Plank', [row('', 40)], { time: true })]),
  );
  assert.deepEqual(T.bests(D)[BENCH], { k: '45', r: '6', date: '2026-12-14', time: false, weighted: true });
  assert.equal(T.bests(D).Plank.weighted, false);
  const month = T.monthBests(D, '2026-12-25');
  assert.deepEqual(month.map((m) => [m.name, m.k, m.previous.k]), [[BENCH, '45', '42.5']]);
  assert.deepEqual(T.monthBests(D, '2027-01-01'), []);
});

test('history works for retired exercises and totals add up', () => {
  const D = withLogs(
    logOf('2026-12-07', 0, [ex('Old machine', [row(20, 10), row(25, 10), row(30, 10, false)]), ex('Old hold', [row('', 30)], { time: true })]),
    logOf('2026-12-14', 0, [ex('Old machine', [row('27,5', 10)])]),
  );
  D.logs.rubbish = 1;
  D.logs['2026-12-15_0'] = { ex: 'broken' };
  const h = T.exerciseHistory(D, 'Old machine');
  assert.deepEqual(h.map((x) => [x.date, x.best.k, x.sets]), [['2026-12-14', '27,5', 1], ['2026-12-07', '25', 2]]);
  assert.deepEqual(T.loggedExercises(D), ['Old hold', 'Old machine']);
  assert.equal(T.exerciseHistory(D, 'Old hold')[0].time, true);
  assert.deepEqual(T.pastWorkouts(D).map((w) => [w.key, w.done, w.total]), [['2026-12-14_0', 1, 1], ['2026-12-07_0', 3, 4]]);
  assert.deepEqual(T.totals(D), { days: 2, workouts: 2, sets: 4, reps: 30, seconds: 30, volume: 725 });
});

/* The user's own workouts */

const own = (name, extra) => ({ ...C.typedEntry(name, extra) });
const PUSH = { title: 'Push day', kind: 'gym', warmup: '', exercises: [C.libraryEntry(BENCH), own('Sled push', { weighted: true }), C.libraryEntry('Plank')] };
const HOME = { title: 'Garden', kind: 'home', warmup: '', exercises: [C.libraryEntry('Push-up')] };
const withOwn = (...specs) => { const D = emptyData(); for (const s of specs) C.saveWorkout(D, s, { now: 5 }); return D; };

test('own: the library is grouped once each, and typed names find it', () => {
  const names = Object.values(AREAS).flat();
  assert.deepEqual([...names].sort(), Object.keys(EXERCISES).sort());
  assert.equal(new Set(names.map(nameKey)).size, names.length);
  for (const typed of ['push ups', ' PUSH-UP ', 'Pushup']) assert.equal(libraryName(typed), 'Push-up');
  assert.equal(libraryName('side plank (each side)'), 'Side plank, each side');
  assert.equal(libraryName('constructor'), null);
  assert.deepEqual(C.typedEntry('barbell bench press', { time: true }), { name: BENCH, sets: 3, min: 6, max: 8, time: false, rest: 150 });
  assert.deepEqual(own('Sled  push', { weighted: true }), { name: 'Sled push', sets: 3, min: 8, max: 12, time: false, rest: 90, weighted: true });
  assert.equal(own('Copenhagen hold', { time: true, each: true }).name, 'Copenhagen hold, each side');
});

test('own: nothing changes for someone who has built nothing', () => {
  const D = emptyData();
  assert.equal('custom' in D, false);
  assert.deepEqual(allWorkouts(D), [...WORKOUTS]);
  assert.deepEqual(T.planOf(D), [...DEFAULT_PLAN]);
  assert.equal(workoutOf(D, 3), WORKOUTS[3]);
  for (const id of [7, 99, 100, 'x', '', null, -1, 'length', '__proto__']) assert.deepEqual([workoutOf(D, id), kindOf(D, id)], [null, null], String(id));
});

test('own: IDs start at 100 and are never used twice', () => {
  const D = withOwn(PUSH);
  assert.deepEqual(Object.keys(D.custom), ['100']);
  C.deleteWorkout(D, 100);
  assert.deepEqual(D.custom, {});
  assert.equal(C.saveWorkout(D, PUSH).id, 101, 'not even after it was deleted without a trace');
  D.logs['2026-12-01_140'] = logOf('2026-12-01', 140, []);
  assert.equal(C.saveWorkout(D, HOME).id, 141);
  D.plan[0] = 200;
  assert.equal(C.saveWorkout(D, HOME).id, 201);
  D.logs['2026-12-01_9007199254740991'] = logOf('2026-12-01', 1, []);
  assert.equal(C.saveWorkout(D, HOME).id, 202);
});

test('own: an unlogged workout is edited in place, a logged one gains a version', () => {
  const D = withOwn(PUSH);
  T.setDay(D, 0, 100); T.setDay(D, 3, 100);
  D.custom[100].later = 'kept'; D.custom[100].exercises[0].later = 1;
  assert.deepEqual(C.saveWorkout(D, D.custom[100], { id: 100 }), { id: 100, status: 'same' });
  assert.deepEqual(C.saveWorkout(D, { ...D.custom[100], title: 'Push' }, { id: 100 }), { id: 100, status: 'updated' });
  assert.deepEqual([D.custom[100].later, D.custom[100].exercises[0].later, D.custom[100].created], ['kept', 1, 5]);

  const log = T.buildLog(D, '2026-12-21', 100, 1);
  D.logs['2026-12-21_100'] = log; // begun, nothing ticked: that already counts
  const was = structuredClone(D.custom[100]);
  const { id, status } = C.saveWorkout(D, { ...PUSH, exercises: [C.libraryEntry('Deadlift')] }, { id: 100, base: C.content(was) });
  assert.deepEqual([id, status, D.plan], [101, 'version', [101, 1, 2, 101, 4, 5, 6]]);
  assert.deepEqual(D.custom[100], { ...was, archived: true });
  assert.deepEqual([D.custom[101].later, D.custom[101].archived, D.custom[101].replaces], ['kept', undefined, 100]);
  assert.deepEqual(allWorkouts(D).filter((w) => w.own).map((w) => w.id), [101]);
  // The session under way still belongs to the old version, everywhere.
  assert.equal(workoutOf(D, 100).exercises.length, 3);
  assert.deepEqual(T.landing(D, 'gym', '2026-12-21'), { pid: 100, date: '2026-12-21' });
  log.ex[0].rows[0].ok = true;
  assert.equal(T.pastWorkouts(D)[0].title, 'Push');
  assert.equal(T.weekSummary(D, '2026-12-21').gym, 1);
  // Done under the old version, so the new one is not due again this week.
  assert.deepEqual(T.landing(D, 'gym', '2026-12-23'), { pid: 4, date: '2026-12-25' });
});

test('own: a workout changed elsewhere since it was opened is saved beside it', () => {
  const D = withOwn(PUSH), base = C.content(D.custom[100]);
  D.custom[100].title = 'Other tab';
  assert.deepEqual(C.saveWorkout(D, { ...PUSH, title: 'Mine' }, { id: 100, base }), { id: 101, status: 'separate' });
  assert.deepEqual(Object.values(D.custom).map((w) => w.title), ['Other tab', 'Mine']);
  C.deleteWorkout(D, 100);
  assert.equal(C.saveWorkout(D, PUSH, { id: 100, base }).status, 'separate');
});

test('own: deleting gives its days back and can be undone', () => {
  const D = withOwn(PUSH, HOME);
  T.setDay(D, 0, 1); // Monday and Tuesday trade: 1, 0
  T.setDay(D, 0, 100); T.setDay(D, 2, 101);
  D.builds = { 100: { title: 'x' }, new: 1 };
  const before = structuredClone(D);
  const gone = C.deleteWorkout(D, 100);
  assert.deepEqual([D.plan, D.custom[100], D.builds], [[1, 0, 101, 3, 4, 5, 6], undefined, { new: 1 }], 'the workout that is missing from the week comes back');
  D.plan[4] = 101; // changed since
  C.restoreWorkout(D, gone);
  assert.deepEqual([D.plan, D.custom, D.builds], [[100, 0, 101, 3, 101, 5, 6], before.custom, before.builds]);

  D.logs['2026-12-21_100'] = T.buildLog(D, '2026-12-21', 100);
  const again = C.deleteWorkout(D, 100);
  assert.equal(D.custom[100].archived, true, 'logged, so it is kept for history');
  C.restoreWorkout(D, again);
  assert.equal('archived' in D.custom[100], false);
  assert.equal(C.deleteWorkout(D, 555), null);
  assert.equal(C.deleteWorkout(D, 0), null);
});

test('own: a day takes any workout; only built-in ones already in the week trade places', () => {
  const D = withOwn(PUSH);
  assert.equal(T.setDay(D, 0, 100), true);
  assert.equal(T.setDay(D, 6, '100'), true);
  assert.deepEqual(D.plan, [100, 1, 2, 3, 4, 5, 100]);
  T.setDay(D, 1, 0);
  assert.deepEqual(D.plan, [100, 0, 2, 3, 4, 5, 100], 'not in the week, so it replaces');
  T.setDay(D, 0, 5);
  assert.deepEqual(D.plan, [5, 0, 2, 3, 4, 100, 100], 'in the week, so they trade');
  D.custom[100].archived = true;
  for (const bad of [[0, 100], [0, 999], [7, 1], [1.5, 1]]) assert.equal(T.setDay(D, ...bad), false);
});

test('own: a week pointing at nothing falls back day by day', () => {
  const D = withOwn(PUSH);
  D.plan = [100, 1, 555, 3, 4, 5, 6];
  assert.deepEqual(T.planOf(D), [100, 1, 2, 3, 4, 5, 6]);
  D.logs['2026-12-01_100'] = T.buildLog(D, '2026-12-01', 100);
  const { id } = C.saveWorkout(D, { ...PUSH, title: 'New' }, { id: 100 });
  D.plan = [100, 1, 2, 3, 4, 5, 6]; // another tab still had the old version
  assert.equal(T.pidFor(D, '2026-12-21'), id);
  D.custom[id].archived = true;
  assert.equal(T.pidFor(D, '2026-12-21'), 0);
  D.custom[100].replaces = id; // a loop cannot hang it
  assert.deepEqual(T.planOf(D), [...DEFAULT_PLAN]);
});

test('own: a week with no gym or no home days still opens something', () => {
  const D = withOwn(PUSH, HOME);
  D.plan = Array(7).fill(101);
  assert.deepEqual(T.landing(D, 'gym', '2026-12-21'), { pid: 0, date: '2026-12-21' });
  Object.assign(D.logs, withLogs(train('2026-12-21', 0)).logs);
  assert.deepEqual(T.openOn(D, 'gym', {}, new Date(2026, 11, 22, 9).getTime()), { pid: 1, date: '2026-12-22' });
  assert.deepEqual(T.openOn(D, 'home', { pid: 100 }, new Date(2026, 11, 22, 9).getTime()), { pid: 101, date: '2026-12-22' });
  D.plan = Array(7).fill(100);
  assert.deepEqual(T.landing(D, 'home', '2026-12-21'), { pid: 2, date: '2026-12-21' });
  assert.deepEqual(T.landing(D, 'gym', '2026-12-22'), { pid: 100, date: '2026-12-22' });
});

test('own: one under way at midnight stays on its day', () => {
  const D = withOwn(PUSH);
  D.logs['2026-12-24_100'] = T.buildLog(D, '2026-12-24', 100, new Date(2026, 11, 24, 23, 50).getTime());
  assert.deepEqual(T.openOn(D, 'gym', {}, new Date(2026, 11, 25, 0, 10).getTime()), { pid: 100, date: '2026-12-24' });
});

test('own: history follows the name, and own exercises progress by the same rule', () => {
  const D = withOwn(PUSH);
  Object.assign(D.logs, withLogs(logOf('2026-12-14', 0, [ex(BENCH, Array(3).fill(row(40, 8)))])).logs);
  const log = T.buildLog(D, '2026-12-21', 100);
  assert.deepEqual(log.ex[0].rows[0], { k: '42.5', r: '6', ok: false });
  assert.equal(T.progress(null, 100, D).total, 9);
  for (const r of log.ex[1].rows) Object.assign(r, { k: '30', r: '12', ok: true });
  D.logs['2026-12-21_100'] = log;
  assert.deepEqual(T.buildLog(D, '2026-12-28', 100).ex[1].rows, Array(3).fill({ k: '32.5', r: '8', ok: false }));
  assert.match(T.suggest(D, 'Sled push', { ...PUSH.exercises[1] }, '2026-12-28').text, /add 2\.5 kg/);
  assert.equal(T.bests(D)['Sled push'].k, '30');
  assert.deepEqual([infoFor(D, 'Sled push').weighted, infoFor(D, 'Unknown')], [true, null]);
});

test('own: swaps keep their usual choices and sensible targets', () => {
  const D = withOwn({ ...PUSH, exercises: [{ ...C.libraryEntry(BENCH), min: 4, max: 6 }, { ...C.libraryEntry('Hanging knee raise') }, C.libraryEntry('Wall sit'), own('Sled push'), C.libraryEntry('Plank')] });
  const options = (i) => T.swapOptions(100, i, null, D).map((o) => [o.name, o.min, o.max, o.time]);
  assert.deepEqual(options(0), [[BENCH, 4, 6, false], ['Dumbbell bench press', 4, 6, false], ['Chest press machine', 4, 6, false]]);
  assert.deepEqual(options(2).slice(1), [['Slow bodyweight squat', 12, 20, false], ['Jump squat', 12, 20, false]], 'reps, though a wall sit is timed');
  assert.deepEqual(options(3).length, 1);
  assert.deepEqual(options(4)[1], ['Hanging knee raise', 8, 12, false]);
  const log = T.buildLog(D, '2026-12-21', 100);
  assert.equal(T.swapExercise(D, log, 0, 'Dumbbell bench press'), true);
  assert.equal(log.ex[0].max, 6);
});

test('own: checking says plainly what is wrong', () => {
  const messages = (change) => { const w = structuredClone(PUSH); change(w); return C.problems(C.tidyWorkout(w)).map((p) => p.message); };
  assert.deepEqual(messages(() => {}), []);
  assert.deepEqual(messages((w) => { w.title = ' \u200b\n'; w.exercises = []; }), ['Give the workout a name.', 'Add at least one exercise.']);
  assert.deepEqual(messages((w) => { w.title = 'x'.repeat(41); }), ['Use a name of up to 40 letters.']);
  assert.deepEqual(messages((w) => { w.exercises[0].sets = 11; }), ['Barbell bench press needs 1 to 10 sets.']);
  assert.deepEqual(messages((w) => { w.exercises[0].min = 9; }), ['Barbell bench press has its reps back to front.']);
  assert.deepEqual(messages((w) => { w.exercises[0].sets = '4'; }), []);
  const D = withOwn(PUSH);
  assert.deepEqual([C.nameTaken(D, 'push DAY '), C.nameTaken(D, 'Push day', 100), C.nameTaken(D, 'Lower body A')], [true, false, true]);
});

test('own: the time estimate is worked out from the sets, reps and rests', () => {
  assert.deepEqual(C.estimate({ kind: 'gym', exercises: [] }), { sets: 0, seconds: 0 });
  // Two sets of 10 reps at 4 s, 60 s between; a minute to change over; then two 30 s sides.
  const e = (over) => ({ name: 'x', sets: 2, min: 10, max: 10, time: false, rest: 60, ...over });
  assert.deepEqual(C.estimate({ kind: 'gym', exercises: [e()] }), { sets: 2, seconds: 140 });
  assert.deepEqual(C.estimate({ kind: 'gym', exercises: [e(), e({ name: 'y, each side', sets: 1, min: 30, max: 30, time: true })] }), { sets: 3, seconds: 320 });
});

/* Backups */

const sample = () => {
  const D = withLogs(T.buildLog(emptyData(), '2026-12-14', 0, 1765700000000));
  D.logs['2026-12-14_0'].ex[0] = ex(BENCH, [{ ...row(40, 8), extra: [1] }, { ...row(40, 8), half: true }], { mystery: 'x' });
  D.logs['2026-12-14_0'].feeling = { good: true };
  D.body['2026-12-14'] = { k: '80.5', fat: '', device: 'scale' };
  D.profile = { ft: '5', inch: '10', dob: '1990-02-28', eyes: 'brown' };
  D.draft = { k: '80.' };
  D.stars = [26, 999];
  D.mealSwaps = { 6: 2 };
  D.future = { nested: [null, { a: 1 }] };
  return D;
};
const read = (D) => readBackup(JSON.stringify({ setform: 1, data: D }));
const broken = (change) => { const D = sample(); change(D); return read(D); };

test('backup round trip is lossless', () => {
  const D = sample();
  const text = exportText(D);
  assert.equal(JSON.parse(text).setform, 1);
  const out = readBackup(`\uFEFF${text}\n`);
  assert.deepEqual(out.data, D);
  assert.deepEqual(out.warnings, []);
  assert.deepEqual(out.summary, { workouts: 1, sets: 2, checkins: 1, meals: 2, own: 0, from: '2026-12-14', to: '2026-12-14' });
  assert.equal(fileName('2026-12-25'), 'setform-backup-2026-12-25.json');
  for (const other of [D, { rev: 4, dirty: false, data: D }]) assert.deepEqual(readBackup(JSON.stringify(other)).data, D);
});

test('backup: old types are tidied and oddities kept with a warning', () => {
  const out = broken((D) => {
    D.mealSwaps = { 6: '2', 19: 1 };
    D.logs['2026-12-14_0'].ex[0].rows[0] = { k: 40, r: 8, ok: true };
    D.logs['2026-12-14_0'].ex[0].rows[1].k = 'forty';
    D.logs['2026-12-15_12'] = logOf('2026-12-15', 12, [ex('Retired', [row(1, 1)])]);
    D.timer = { end: Date.now() + 60000, key: '2026-12-14_0' };
  });
  assert.ok(out.ok, out.error);
  assert.deepEqual(out.data.mealSwaps, { 6: 2, 19: 1 });
  assert.deepEqual(out.data.logs['2026-12-14_0'].ex[0].rows[0], { k: '40', r: '8', ok: true });
  assert.equal(out.data.logs['2026-12-14_0'].ex[0].rows[1].k, 'forty');
  assert.ok(out.data.logs['2026-12-15_12']);
  assert.equal(out.data.timer, null);
  assert.equal(out.warnings.length, 3);
});

test('backup: own workouts are included, checked and summarised', () => {
  const D = sample();
  C.saveWorkout(D, PUSH, { now: 5 });
  D.logs['2026-12-15_100'] = T.buildLog(D, '2026-12-15', 100, 1);
  D.logs['2026-12-15_100'].ex[0].rows[0].ok = true;
  C.saveWorkout(D, { ...PUSH, title: '<img src=x onerror=alert(1)>' }, { id: 100, now: 6 });
  T.setDay(D, 0, 101);
  D.custom[101].later = [1];
  D.builds = { new: { title: '', kind: 'gym', warmup: '', exercises: [] } };
  D.timer = { v: 2, kind: 'rest', key: '2026-12-15_100', ex: 0, set: 0, name: BENCH, side: 1, sides: 1, halfway: false, total: 90, end: Date.now() + 60000 };
  const out = readBackup(exportText(D));
  assert.ok(out.ok, out.error);
  assert.deepEqual([out.data, out.warnings], [D, []]);
  assert.deepEqual([out.summary.own, out.summary.workouts], [1, 2]);
  assert.deepEqual(readBackup(exportText({ ...D, custom: null, customLast: undefined, plan: [0, 1, 2, 3, 4, 5, 6] })).data.custom, undefined);
});

test('backup: a week using a missing workout falls back, with a note', () => {
  const out = broken((D) => { D.plan = [0, 1, 300, 3, 4, 5, 6]; });
  assert.deepEqual([out.ok, out.data.plan, out.warnings.length], [true, [0, 1, 2, 3, 4, 5, 6], 1]);
  assert.match(out.warnings[0], /now Home core and cardio/);
});

test('backup: hostile or damaged own workouts are refused, and small slips tidied', () => {
  const given = (change, id = 100) => broken((D) => { const w = { id: 100, ...structuredClone(PUSH), created: 1 }; D.custom = { [id]: change(w) ?? w }; });
  const e = (over) => (w) => { Object.assign(w.exercises[0], over); };
  const bad = [
    given((w) => { w.exercises = Array(5000).fill(w.exercises[0]); }), given((w) => { w.exercises = {}; }), given((w) => { w.exercises = []; }), given((w) => { w.exercises[1] = null; }),
    given((w) => { w.title = 'x'.repeat(1e5); }), given((w) => { w.title = { a: 1 }; }), given((w) => { w.kind = 'pool'; }), given((w) => { w.warmup = 'x'.repeat(301); }),
    given(e({ sets: 1e9 })), given(e({ sets: -1 })), given(e({ sets: 2.5 })), given(e({ min: null })), given(e({ min: 'NaN' })), given(e({ max: 1e6 })), given(e({ rest: -5 })), given(e({ rest: 1e9 })), given(e({ time: 'yes' })),
    given(e({ name: 'x'.repeat(61) })), given(e({ name: '' })), given(e({ name: 5 })),
    given(() => 'text'), given(() => {}, 5), given(() => {}, 'abc'), given(() => {}, '1e3'),
    broken((D) => { D.custom = []; }), broken((D) => { D.custom = Object.fromEntries(Array.from({ length: 5001 }, (_, i) => [100 + i, {}])); }),
    broken((D) => { D.plan = [0, 1, 2, 3, 4, 5, 50]; }), broken((D) => { D.plan = [0, 1, 2, 3, 4, 5, '6']; }), broken((D) => { D.plan = [100, 0, 0, 3, 4, 5, 6]; }),
    readBackup('{"setform":1,"data":{"logs":{},"custom":{"100":{"__proto__":{"x":1}}}}}'), readBackup('{"setform":1,"data":{"logs":{},"custom":{"__proto__":{"x":1}}}}'),
  ];
  bad.forEach((r, i) => { assert.equal(r.ok, false, String(i)); assert.ok(r.error.length > 15 && r.error.length < 200 && !/could not be read\. Nothing/.test(r.error), `${i} ${r.error}`); });
  assert.equal({}.x, undefined);
  const out = given((w) => { w.title = ' Push\u202e\n day '; w.id = 7; w.archived = 'no'; w.exercises[0].sets = '4'; w.exercises[0].weighted = 'yes'; w.exercises[1].weighted = 1; });
  assert.ok(out.ok, out.error);
  const w = out.data.custom[100];
  assert.deepEqual([w.title, w.id, 'archived' in w, w.exercises[0].sets, 'weighted' in w.exercises[0], w.exercises[1].weighted], ['Push day', 100, false, 4, false, false]);
  assert.equal('builds' in out.data, false);
  assert.deepEqual(broken((D) => { D.builds = { new: { title: 1 }, x: 1 }; }).data.builds, {});
});

test('backup: only a running v2 timer survives', () => {
  const timer = { v: 2, kind: 'rest', key: '2026-12-14_0', ex: 0, set: 0, name: BENCH, side: 1, sides: 1, halfway: false, total: 90, end: Date.now() + 60000 };
  assert.deepEqual(broken((D) => { D.timer = timer; }).data.timer, timer);
  assert.equal(broken((D) => { D.timer = { ...timer, end: 5 }; }).data.timer, null);
});

test('backup: invalid files are refused with a reason', () => {
  const bad = [
    '', 'hello', '[]', '{}', 'null', '{"setform":2,"data":{"plan":[]}}', '{"setform":1}', '{“setform”:1}',
    '{"setform":1,"data":{"logs":{},"plan":[0,1,2,3,4,5,6],"__proto__":{"x":1}}}',
    `{"logs":{},"plan":[0,1,2,3,4,5,6],"x":${'['.repeat(100)}${']'.repeat(100)}}`,
    `"${'x'.repeat(6e6)}"`,
  ].map(readBackup);
  const change = [
    (D) => { D.plan = [0, 0, 2, 3, 4, 5, 6]; },
    (D) => { D.plan = [0, 1, 2]; },
    (D) => { D.logs = []; },
    (D) => { D.logs['2026-02-30_0'] = D.logs['2026-12-14_0']; },
    (D) => { D.logs['2026-12-14_0'].ex = {}; },
    (D) => { D.logs['2026-12-14_0'].ex[0].rows[0].k = '-5'; },
    (D) => { D.logs['2026-12-14_0'].ex[0].rows[0].r = {}; },
    (D) => { D.logs['2026-12-14_0'].ex[0].rows[0].ok = 'yes'; },
    (D) => { D.body['2026-12-14'].fat = '140'; },
    (D) => { D.body.yesterday = { k: '80', fat: '' }; },
    (D) => { D.stars = ['soup']; },
    (D) => { D.mealSwaps = { 6: 'two' }; },
  ].map(broken);
  for (const r of [...bad, ...change]) {
    assert.equal(r.ok, false);
    assert.ok(r.error.length > 15 && !/could not be read\. Nothing/.test(r.error), r.error);
  }
  assert.equal({}.x, undefined);
});

/* Store */

test('store: saves, reloads and keeps unknown fields', () => {
  const area = new FakeStorage();
  const a = started(area);
  assert.equal(a.status.state, 'ok');
  assert.equal(area.length, 0, 'nothing is written until something changes');
  let calls = 0;
  const stop = a.subscribe(() => { calls += 1; });
  assert.equal(a.update((D) => { D.future = { a: 1 }; }), true);
  stop();
  a.update((D) => { D.stars.push(6); });
  assert.equal(calls, 1);
  assert.equal(saved(area).rev, 2);
  assert.equal(saved(area).schema, 2);
  area.setItem(KEY, JSON.stringify({ ...saved(area), wrapperExtra: 7 }));
  const b = started(area);
  assert.deepEqual(b.data.future, { a: 1 });
  b.update(() => {});
  assert.equal(saved(area).wrapperExtra, 7);
});

test('store: migrates the old record and leaves it in place', () => {
  const D = sample();
  D.logs['2026-12-14_0'].ex[0].rows[0].k = 40;
  D.timer = { end: 1 };
  const old = JSON.stringify({ rev: 9, dirty: true, data: D });
  const area = new FakeStorage({ [LEGACY_KEY]: old });
  const s = started(area);
  assert.equal(area.getItem(LEGACY_KEY), old);
  assert.equal(s.data.logs['2026-12-14_0'].ex[0].rows[0].k, '40');
  assert.equal(s.data.timer, null);
  assert.deepEqual(saved(area).data, s.data);

  const bad = new FakeStorage({ [LEGACY_KEY]: '{oops' });
  const t = started(bad);
  assert.equal(t.status.state, 'recovered');
  t.update(() => {});
  assert.equal(bad.getItem(LEGACY_KEY), '{oops');
});

test('store: a damaged record is kept and the recovery copy opened', () => {
  const area = new FakeStorage({ [KEY]: '{broken', [RECOVERY_KEY]: JSON.stringify({ savedAt: 'x', reason: 'r', data: sample() }) });
  const s = started(area);
  assert.equal(s.status.state, 'recovered');
  assert.deepEqual(s.data.stars, [26, 999]);
  const copies = () => [...area.map.keys()].filter((k) => k.startsWith(CORRUPT_PREFIX));
  assert.equal(copies().length, 1);
  assert.equal(area.getItem(copies()[0]), '{broken');
  assert.equal(started(area).status.state, 'ok');

  const partial = new FakeStorage({ [KEY]: JSON.stringify({ rev: 3, data: { ...sample(), plan: [1] } }) });
  const p = started(partial);
  assert.equal(p.status.state, 'recovered');
  assert.deepEqual(p.data.plan, DEFAULT_PLAN);
  assert.ok(p.data.logs['2026-12-14_0']);
});

test('store: a damaged record is not overwritten when there is no room to copy it', () => {
  const text = `{broken${'x'.repeat(500)}`;
  const area = new FakeStorage({ [KEY]: text }, 700);
  const s = started(area);
  assert.equal(s.update((D) => { D.sound = false; }), false);
  assert.equal(area.getItem(KEY), text);
  area.limit = Infinity;
  assert.equal(s.update(() => {}), true);
  assert.equal(saved(area).data.sound, false);
});

test('store: keeps working when full, then saves once there is room', () => {
  const area = new FakeStorage({ [KEY]: JSON.stringify({ rev: 1, data: sample() }) });
  const s = started(area);
  area.limit = 0;
  assert.equal(s.update((D) => { D.stars = [1]; }), false);
  assert.equal(s.status.state, 'full');
  assert.deepEqual(s.data.stars, [1]);
  assert.equal(started(area).status.state, 'full');
  assert.deepEqual(started(area).data.stars, [26, 999], 'still readable when full');
  area.limit = Infinity;
  assert.equal(s.update(() => {}), true);
  assert.equal(s.status.state, 'ok');
  assert.deepEqual(saved(area).data.stars, [1]);
});

test('store: works in memory when storage is blocked', () => {
  const blocked = () => { throw new Error('denied'); };
  const s = started({ getItem: blocked, setItem: blocked, removeItem: blocked, length: 0 });
  assert.equal(s.status.state, 'unavailable');
  assert.equal(s.update((D) => { D.sound = false; }), false);
  assert.equal(s.data.sound, false);
  s.replace(sample(), 'import');
  assert.deepEqual(s.data.stars, [26, 999]);
  s.restoreRecovery();
  assert.equal(s.data.sound, false);
});

test('store: follows other tabs without losing either side', () => {
  const area = new FakeStorage();
  const handlers = {};
  const a = started(area, { addEventListener: (type, fn) => { handlers[type] = fn; } });
  const b = started(area);
  b.update((D) => { D.stars = [6]; });
  handlers.storage({ key: KEY });
  assert.deepEqual(a.data.stars, [6]);
  // Even if the event was missed, the next change builds on the newer data.
  b.update((D) => { D.stars.push(19); });
  a.update((D) => { D.sound = false; });
  assert.deepEqual([saved(area).rev, saved(area).data.stars, saved(area).data.sound], [3, [6, 19], false]);
  area.removeItem(KEY);
  handlers.storage({ key: null });
  assert.deepEqual(a.data.stars, [6, 19]);
});

test('store: unsaved work wins over another tab, whose version is set aside', () => {
  const area = new FakeStorage();
  const a = started(area);
  const b = started(area);
  area.limit = 0;
  assert.equal(a.update((D) => { D.stars = [1]; }), false);
  area.limit = Infinity;
  b.update((D) => { D.stars = [2]; });
  assert.equal(a.update(() => {}), true);
  assert.deepEqual(saved(area).data.stars, [1]);
  assert.deepEqual(a.recovery().data.stars, [2]);
});

test('store: replacing keeps a recovery copy that can be restored', () => {
  const area = new FakeStorage();
  const s = started(area);
  s.update((D) => { D.stars = [6]; });
  assert.equal(s.recovery(), null);
  assert.equal(s.replace(sample(), 'Before import'), true);
  assert.equal(s.recovery().reason, 'Before import');
  assert.deepEqual(s.recovery().data.stars, [6]);
  assert.equal(s.restoreRecovery(), true);
  assert.deepEqual(s.data.stars, [6]);
  assert.deepEqual(s.recovery().data.stars, [26, 999]);

  area.limit = 10;
  assert.equal(s.replace(emptyData(), 'x'), false);
  assert.deepEqual(s.data.stars, [6], 'nothing is replaced without a recovery copy');
});

/* Timers. The dock is left out: these check what is saved. */
const area = new FakeStorage();
Object.defineProperty(globalThis, 'localStorage', { value: area, configurable: true, writable: true });
const live = { textContent: '' };
globalThis.document = { getElementById: () => live, addEventListener() {}, visibilityState: 'visible' };
const wake = [];
globalThis.addEventListener = (type, fn) => { if (type === 'focus') wake.push(fn); };
const { store: shared } = await import('../js/store.js');
const timer = await import('../js/timer.js');
shared.init();
timer.initTimer(null);

const DAY = '2026-12-23', CORE = `${DAY}_2`;
const timerTests = [];
/** Runs fn with an unticked Home core workout. */
const timed = (name, fn) => timerTests.push([name, (t) => {
  const D = { ...emptyData(), sound: false };
  D.logs[CORE] = T.buildLog(D, DAY, 2);
  shared.replace(D, 'test');
  const hold = (over = {}) => timer.startHold({ key: CORE, ex: 0, set: 0, name: 'Fast march on the spot', seconds: 40, ...over });
  const oks = (i = 0) => shared.data.logs[CORE].ex[i].rows.map((r) => r.ok);
  /** The phone sleeps: time passes but no timer callbacks run until the page is woken. */
  const sleep = (ms) => { t.mock.timers.setTime(Date.now() + ms); wake.forEach((f) => f()); };
  /** In small steps, because the mock clock runs repeating timeouts only once per call. */
  const tick = (ms) => { for (let left = ms; left > 0; left -= 50) t.mock.timers.tick(Math.min(50, left)); };
  try { return fn({ t, hold, oks, sleep, tick }); } finally { timer.cancelTimer(); }
}]);

timed('a hold ticks its set once and starts the rest', ({ hold, oks, tick }) => {
  hold();
  tick(39900);
  assert.deepEqual(oks(), [false, false, false]);
  tick(200);
  assert.deepEqual(oks(), [true, false, false]);
  assert.deepEqual([shared.data.timer.kind, shared.data.timer.total], ['rest', 30]);
  shared.update((D) => { D.logs[CORE].ex[0].rows[0].ok = false; }); // unticked by hand
  tick(60000);
  assert.deepEqual([oks(), shared.data.timer], [[false, false, false], null]);
});

timed('waking late ticks the hold and measures the rest from when it ended', ({ hold, oks, sleep }) => {
  hold();
  sleep(50000);
  assert.deepEqual(oks(), [true, false, false]);
  assert.equal(shared.data.timer.end - Date.now(), 20000);
  timer.cancelTimer();
  hold({ set: 1 });
  sleep(3600000);
  assert.deepEqual([oks(), shared.data.timer], [[true, true, false], null]);
});

timed('a hold never ticks a set that was removed, swapped, cleared or cancelled', ({ hold, oks, sleep }) => {
  const last = { ex: 0, set: 2 };
  hold(last); shared.update((D) => { D.logs[CORE].ex[0].rows.pop(); }); sleep(41000);
  assert.deepEqual(oks(), [false, false]);
  hold(); shared.update((D) => { T.swapExercise(D, D.logs[CORE], 0, 'High knees'); }); sleep(41000);
  assert.deepEqual(oks(), [false, false, false]);
  hold({ name: 'High knees' }); assert.equal(timer.cancelTimer({ kind: 'hold', key: CORE, ex: 0, set: 1 }), false);
  assert.equal(timer.cancelTimer({ key: CORE }), true); sleep(41000);
  assert.deepEqual(oks(), [false, false, false]);
  hold({ name: 'High knees' }); shared.update((D) => { delete D.logs[CORE]; }); sleep(41000);
  assert.deepEqual([shared.data.logs, shared.data.timer], [{}, null]);
});

timed('each side is run separately', ({ hold, oks, sleep }) => {
  const side = { ex: 3, name: 'Side plank, each side', seconds: 20, sides: 2 };
  hold(side); sleep(20001);
  assert.deepEqual([oks(3), shared.data.logs[CORE].ex[3].rows[0].half, shared.data.timer], [[false, false, false], true, null]);
  hold({ ...side, side: 2 }); sleep(20001);
  assert.deepEqual([oks(3), 'half' in shared.data.logs[CORE].ex[3].rows[0]], [[true, false, false], false]);
});

timed('rest: +15, skip, none after the last set', ({ tick, oks }) => {
  timer.startRest({ key: CORE, ex: 0, set: 0 });
  timer.addTime(15);
  tick(44000);
  assert.equal(shared.data.timer.kind, 'rest');
  tick(1100);
  assert.deepEqual([shared.data.timer, oks()], [null, [false, false, false]]);
  shared.update((D) => { for (const e of D.logs[CORE].ex) for (const r of e.rows) r.ok = true; });
  assert.equal(timer.startRest({ key: CORE, ex: 4, set: 2 }), false);
});

timed('two tabs: a hold the other tab finished is not ticked again', ({ hold, oks, sleep }) => {
  hold();
  const other = started(area);
  other.update((D) => { D.timer = null; D.logs[CORE].ex[0].rows[0].ok = false; D.logs[CORE].ex[0].rows[1].ok = true; });
  sleep(41000); // this tab has not heard about it yet
  assert.deepEqual([oks(), shared.data.timer], [[false, true, false], null]);
});

timed('restoring a copy whose hold has run out ticks nothing', ({ hold, oks, sleep }) => {
  hold();
  const copy = structuredClone(shared.data);
  timer.cancelTimer();
  sleep(600000);
  shared.replace(copy, 'test');
  assert.deepEqual([oks(), shared.data.timer], [[false, false, false], null]);
});

timed('a workout finished after midnight still records when', ({ t }) => {
  t.mock.timers.setTime(new Date(2026, 11, 23, 23, 50).getTime());
  const log = T.buildLog(emptyData(), DAY, 2);
  for (const e of log.ex) for (const r of e.rows) r.ok = true;
  timer.settle(log, CORE, Date.now() + 1200000);
  assert.equal(log.ended, Date.now() + 1200000);
  timer.settle(log, CORE); // already recorded
  assert.equal(log.ended, Date.now() + 1200000);
  const earlier = { ...log, ended: undefined, date: '2026-12-22' };
  timer.settle(earlier, '2026-12-22_2'); // logged to an earlier day
  assert.equal(earlier.ended, undefined);
});

// One fake clock for all of them: Node's gets confused by a timeout left over from an earlier one.
test('timers', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: new Date(2026, 11, 23, 10) });
  for (const [name, fn] of timerTests) await t.test(name, () => fn(t));
});
