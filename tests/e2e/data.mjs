// Records must survive everything: reloads, full or blocked storage, two tabs, backups, updates and no network.
//   node tests/e2e/data.mjs [port]
//   ONLY='two tabs' runs the steps whose names contain that. PART=1 (records) and PART=2 (stage, check-ins,
//   food, updates and offline) take about a minute each and can run side by side.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../serve.mjs';
import { launch } from './browser.mjs';
import { emptyData } from '../../js/backup.js';
import { MEALS } from '../../js/meals.js';
import { buildLog } from '../../js/training.js';

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const temp = await mkdtemp(path.join(os.tmpdir(), 'setform-data-'));
const site = path.join(temp, 'site'); // a copy, so releases can be made without touching the project
await cp(project, site, { recursive: true, filter: (f) => !/[\\/](\.git|node_modules)([\\/]|$)/.test(f) });
const stamp = () => execFileSync(process.execPath, [path.join(site, 'tests/stamp.mjs')], { stdio: 'pipe' });
stamp();

const NOW = '2026-12-21T10:00:00'; // a Monday: Upper body A
const TODAY = '2026-12-21', LOG = `${TODAY}_0`;
let server = await startServer({ root: site, port: Number(process.argv[2] ?? 0) });
const { url, port } = server;
const browser = await launch({ args: ['--enable-unsafe-swiftshader'] }); // a software GPU where there is no real one
const pages = [];
const results = [];
const only = process.env.ONLY;
let part = 1;
const step = async (name, fn) => {
  if (process.env.PART && Number(process.env.PART) !== part) return;
  if (only && !name.includes(only)) return;
  const from = pages.length;
  try {
    await fn();
    for (const p of pages.slice(from)) assert.deepEqual(p.errors.filter((e) => !p.allow?.test(e.text) && !e.url?.endsWith('/favicon.ico')), [], 'no errors in the console');
    results.push(true); console.log(`ok    ${name}`);
  } catch (e) { results.push(false); console.error(`FAIL  ${name}\n      ${e.stack}`); }
  for (const p of pages.slice(from)) await p.close().catch(() => {});
};

/* Helpers */

async function open(hash = '#/overview', { context, data, storage, init, ...emulation } = {}) {
  const page = await browser.newPage({ width: 402, height: 874, touch: true, reducedMotion: true, context, ...emulation });
  pages.push(page);
  await page.setClock(NOW);
  if (data) storage = { ...storage, 'setform.v2': JSON.stringify({ schema: 2, rev: 1, savedAt: 'x', data }) };
  if (storage) {
    await page.goto(`${url}manifest.webmanifest`);
    await page.evaluate((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, storage);
  }
  if (init) await page.addInitScript(init);
  await page.goto(url + hash);
  await page.waitFor('main h1');
  return page;
}
const go = async (page, hash) => {
  await page.goto(url + hash);
  await page.waitFor((tab) => document.querySelector(`.view-${tab} h1`), { args: [hash.slice(2).split(/[/?]/)[0]] });
};
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('setform.v2'))?.data ?? null);
const all = (page) => page.evaluate(() => ({ ...localStorage }));
/** Changes one value through the app's own store. Returns whether it was saved. */
const put = (page, keys, v) => page.evaluate(async (path, value) => (await import('/setform/js/store.js')).store.update((D) => {
  path.slice(0, -1).reduce((o, k) => o[k], D)[path.at(-1)] = value;
}), keys, v);
const inMemory = (page) => page.evaluate(async () => {
  const { store } = await import('/setform/js/store.js');
  return { data: store.data, state: store.status.state };
});
/** Leaves no room for even one more character. */
const fill = (page) => page.evaluate(() => {
  const text = 'x'.repeat(1 << 22);
  for (let part = text.length, n = 0; part >= 1;) { try { localStorage.setItem(`filler${n}`, text.slice(0, part)); n += 1; } catch { part = Math.floor(part / 2); } }
  try { for (;;) localStorage.filler0 += 'x'; } catch { /* full */ }
});
const press = (page, text, scope = 'button') => page.tap(scope, { text });
const sees = (page, text, selector = 'body') => page.waitFor((s, t) => [...document.querySelectorAll(s)].some((e) => e.innerText.replace(/\s+/g, ' ').includes(t)), { args: [selector, text] });
const value = (page, selector) => page.evaluate((s) => document.querySelector(s)?.value, selector);
const box = (f) => `[data-f="${f}"]`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Logs the set on show. The app ignores a second tap that comes too soon to be a new set. */
const logSet = async (page) => { await sleep(500); await page.tap('[data-act="log"]'); };
const isDone = (page, i, s) => page.waitFor((f) => document.querySelector(f)?.dataset.ok === 'true', { args: [box(`set-${i}-${s}`)] });
/** Sets a date field the way a picker does. */
const pickDate = (page, selector, date) => page.evaluate((s, d) => {
  const el = document.querySelector(s); el.value = d; el.dispatchEvent(new Event('input', { bubbles: true }));
}, selector, date);
const choose = (page, selector, v) => page.evaluate((s, x) => {
  const el = document.querySelector(s); el.value = x; el.dispatchEvent(new Event('change', { bubbles: true }));
}, selector, v);
const pasteBackup = async (page, text) => {
  await press(page, 'Paste text');
  await page.waitFor('dialog textarea');
  await page.tap('dialog textarea');
  await page.send('Input.insertText', { text });
  await press(page, 'Check backup');
};
const upload = async (page, text, name = 'backup.json') => {
  const file = path.join(temp, name);
  await writeFile(file, text);
  await page.setFiles('#backup input[type=file]', file);
};
const wrap = (data, extra = {}) => JSON.stringify({ setform: 1, data, ...extra });

/** Everything the brief says must be kept. */
function rich() {
  const D = emptyData();
  const a = buildLog(D, '2026-12-14', 0, 1797000000000);
  Object.assign(a.ex[0], { n: 'Dumbbell bench press', mystery: 'x' });
  a.ex[0].rows = [1, 2, 3, 4, 5].map((n) => ({ k: `${20 + n}.5`, r: '8', ok: n < 5, tempo: '3-1-1' }));
  a.feeling = { good: true };
  const b = buildLog(D, '2026-12-16', 2, 1797170000000);
  Object.assign(b.ex[3].rows[0], { half: true });
  b.ex[0].rows[0].ok = true;
  D.logs = { '2026-12-14_0': a, '2026-12-16_2': b };
  D.plan = [4, 1, 2, 3, 0, 5, 6];
  D.body = { '2026-12-14': { k: '80.5', fat: '', device: 'scale' }, '2024-02-29': { k: '', fat: '18.5' } };
  D.profile = { ft: '5', inch: '10.5', dob: '1990-02-28', eyes: 'brown' };
  D.draft = { date: '2026-12-20', k: '79.', fat: '', other: [1] };
  D.stars = [26, 999, 6];
  D.mealSwaps = { 6: 2, 27: 1, 998: 3 };
  D.sound = false;
  D.future = { nested: [null, { a: 1 }] };
  return D;
}

/** A second tab that never hears about the first until it reads storage itself. */
const deaf = () => {
  for (const type of ['storage', 'focus', 'pageshow', 'visibilitychange']) addEventListener(type, (e) => e.stopImmediatePropagation(), true);
};

try {
  /* Saving as you type */

  await step('nothing is saved until something changes, and no demo data appears', async () => {
    const page = await open('#/gym');
    for (const tab of ['home', 'food', 'body', 'history', 'plan', 'overview']) await go(page, `#/${tab}`);
    assert.deepEqual(Object.keys(await all(page)), []);
  });

  await step('a set, a check-in draft, profile, plan, sound, bookmark and swap survive the tab being killed', async () => {
    let page = await open('#/gym');
    const { context } = page;
    const kill = async (hash) => { await page.close(); page = await open(hash, { context }); };
    await page.type(box('k-0-0'), '62.5');
    await kill('#/gym');
    assert.equal(await value(page, box('k-0-0')), '62.5');
    await logSet(page);
    await kill('#/gym');
    assert.equal((await saved(page)).logs[LOG].ex[0].rows[0].ok, true);
    await isDone(page, 0, 0);
    await page.tap(box('add-0'));
    await kill('#/body');
    assert.equal((await saved(page)).logs[LOG].ex[0].rows.length, 4);
    await page.type('.body-add input[name=k]', '80,');
    await kill('#/body');
    assert.equal(await value(page, '.body-add input[name=k]'), '80,');
    assert.deepEqual((await saved(page)).body, {}, 'a draft is not a check-in');
    await page.type('.about-boxes .height input', '5');
    await kill('#/body');
    assert.equal(await value(page, '.about-boxes .height input'), '5');
    await go(page, '#/plan');
    await choose(page, '.pw select', '4');
    await page.tap('#plan-sound');
    await kill('#/plan');
    assert.deepEqual((await saved(page)).plan, [4, 1, 2, 3, 0, 5, 6]);
    assert.equal(await page.evaluate(() => document.getElementById('plan-sound').checked), false);
    await go(page, '#/food/6');
    await page.tap('.food-swaps label', { nth: 2 });
    await page.tap('.food-save button');
    await kill('#/food/6');
    const D = await saved(page);
    assert.deepEqual([D.mealSwaps, D.stars], [{ 6: 2 }, [6]]);
    await sees(page, 'Beef chilli wrap', '.food-detail h2');
    assert.equal(D.logs[LOG].ex[0].rows[0].k, '62.5');
  });

  /* Storage trouble */

  await step('blocked storage: a clear warning, the app works, and a backup still downloads', async () => {
    const page = await open('#/gym', { init: () => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } }) });
    await sees(page, 'not letting Setform save', '.banner[role=alert]');
    await page.type(box('k-0-0'), '60');
    await logSet(page);
    await go(page, '#/plan');
    const { text } = await page.download(() => press(page, 'Download file'));
    assert.equal(JSON.parse(text).data.logs[LOG].ex[0].rows[0].k, '60');
    await pasteBackup(page, wrap(rich()));
    await press(page, 'Replace records', 'dialog button');
    await sees(page, 'open but not saved', '.bk-error');
    await press(page, 'Restore the previous copy');
    await press(page, 'Replace records', 'dialog button');
    await go(page, '#/gym');
    await isDone(page, 0, 0);
    await sees(page, '60', box('set-0-0'));
  });

  await step('storage that fills mid-session: warns, keeps everything, saves once there is room', async () => {
    const page = await open('#/gym');
    await page.type(box('k-0-0'), '60');
    await fill(page);
    await page.type(box('r-0-0'), '777');
    await logSet(page);
    await sees(page, 'Storage on this device is full', '.banner[role=alert]');
    assert.notEqual((await saved(page)).logs[LOG].ex[0].rows[0].r, '777', 'really not saved');
    await go(page, '#/plan');
    await pasteBackup(page, wrap(rich()));
    await press(page, 'Replace records', 'dialog button');
    await sees(page, 'nothing was replaced', '.bk-error');
    const { text } = await page.download(() => press(page, 'Download file'));
    assert.equal(JSON.parse(text).data.logs[LOG].ex[0].rows[0].ok, true);
    await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('filler')) localStorage.removeItem(k); });
    await press(page, 'Try again');
    await page.waitFor(() => !document.querySelector('.banner'));
    const row = (await saved(page)).logs[LOG].ex[0].rows[0];
    assert.deepEqual([row.k, row.r, row.ok], ['60', '777', true]);
  });

  await step('a corrupt record is kept word for word and the app still opens', async () => {
    const raw = '{"schema":2,"rev":9,"data":{"logs":{"2026-12-1';
    const page = await open('#/overview', { storage: { 'setform.v2': raw } });
    await sees(page, 'could not be read', '.banner');
    const kept = async () => Object.entries(await all(page)).filter(([k]) => k.startsWith('setform.v2.corrupt.')).map(([, v]) => v);
    assert.deepEqual(await kept(), [raw]);
    await go(page, '#/gym');
    await page.type(box('k-0-0'), '60');
    await page.reload();
    await page.waitFor(box('k-0-0'));
    assert.equal(await value(page, box('k-0-0')), '60');
    assert.deepEqual(await kept(), [raw]);
  });

  await step('setform.v1 on this origin moves across once and is left alone', async () => {
    const D = rich();
    D.logs['2026-12-14_0'].ex[0].rows[0] = { k: 60, r: 8, ok: true };
    D.timer = { key: '2026-12-14_0', end: 1797000000000, total: 90 };
    const old = JSON.stringify({ rev: 41, dirty: false, data: D });
    const page = await open('#/history', { storage: { 'setform.v1': old } });
    await sees(page, 'Upper body A', 'details');
    const now = await saved(page);
    assert.deepEqual(now.logs['2026-12-14_0'].ex[0].rows[0], { k: '60', r: '8', ok: true });
    assert.deepEqual([now.future, now.stars, now.timer], [D.future, D.stars, null]);
    await go(page, '#/gym/0');
    await page.type(box('k-0-0'), '61');
    await page.reload();
    await page.waitFor(box('k-0-0'));
    assert.equal(await value(page, box('k-0-0')), '61');
    assert.equal((await all(page))['setform.v1'], old);
  });

  /* Two tabs */

  await step('two tabs, no storage events: neither loses the other’s edits', async () => {
    const a = await open('#/gym', { data: emptyData() });
    const b = await open('#/body', { context: a.context, init: deaf });
    await a.type(box('k-0-0'), '60');
    await logSet(a);
    await b.type('.body-add input[name=k]', '80');
    await a.type(box('k-0-1'), '65');
    await press(b, 'Save check-in');
    await logSet(a);
    const D = await saved(b);
    assert.equal(D.body[TODAY].k, '80');
    assert.deepEqual(D.logs[LOG].ex[0].rows.slice(0, 2).map((r) => [r.k, r.ok]), [['60', true], ['65', true]]);
  });

  await step('two tabs in the same workout: each shows and keeps the other’s sets', async () => {
    const a = await open('#/gym', { data: emptyData() });
    const b = await open('#/gym', { context: a.context, init: deaf });
    await a.type(box('k-0-0'), '60');
    await logSet(a);
    await b.tap(box('set-0-2'));
    await b.type(box('k-0-2'), '70');
    await isDone(b, 0, 0);
    assert.equal(await value(b, box('k-0-2')), '70');
    await sees(a, '70', box('set-0-2'));
    const { rows } = (await saved(a)).logs[LOG].ex[0];
    assert.deepEqual([rows[0].k, rows[0].ok, rows[2].k], ['60', true, '70']);
  });

  await step('an edit made over a screen that another tab has refreshed still shows', async () => {
    const D = emptyData();
    D.body = { '2026-12-18': { k: '81', fat: '' } };
    const a = await open('#/body', { data: D });
    const b = await open('#/body', { context: a.context, init: deaf });
    await b.tap('[data-date="2026-12-18"] button');
    await a.type('.body-add input[name=k]', '80');
    await press(a, 'Save check-in');
    await b.type('dialog input[name=k]', '82');
    await press(b, 'Save changes', 'dialog button');
    await sees(b, '82', '[data-date="2026-12-18"]');
    await sees(b, '80', `[data-date="${TODAY}"]`);
  });

  await step('undo in a stale tab puts back what was really there', async () => {
    const D = emptyData();
    D.body = { '2026-12-18': { k: '81', fat: '' } };
    const a = await open('#/body', { data: D });
    const b = await open('#/body', { context: a.context, init: deaf });
    await a.tap('[data-date="2026-12-18"] button');
    await a.type('dialog input[name=fat]', '20');
    await press(a, 'Save changes', 'dialog button');
    await b.tap('[data-date="2026-12-18"] button', { nth: 1 });
    await press(b, 'Delete', 'dialog button');
    await press(b, 'Undo', '.toast button');
    assert.deepEqual((await saved(b)).body['2026-12-18'], { k: '81', fat: '20' });
  });

  /* Backups */

  await step('round trip is lossless by file and by copied text', async () => {
    const D = rich();
    const page = await open('#/plan', { data: D });
    await browser.cdp.send('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'], browserContextId: page.context });
    const file = await page.download(() => press(page, 'Download file'));
    assert.equal(file.name, `setform-backup-${TODAY}.json`);
    assert.deepEqual(JSON.parse(file.text).data, D);
    await press(page, 'Copy as text');
    await sees(page, 'Backup copied', '.toast');
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    for (const [text, bring] of [[file.text, upload], [copied, pasteBackup]]) {
      const other = await open('#/plan');
      await bring(other, text);
      await sees(other, 'Check this backup', 'dialog');
      assert.equal(await saved(other), null, 'only a preview so far');
      await press(other, 'Restore', 'dialog .btn.primary');
      await sees(other, 'Restored 2 workouts', '.toast');
      assert.deepEqual(await saved(other), D);
      await go(other, '#/body');
      assert.equal(await value(other, '.body-add input[name=k]'), '79.', 'the draft came too');
      await go(other, '#/food');
      assert.deepEqual(await saved(other), D);
      await press(other, 'Saved', '.food-bar button');
      assert.equal(await other.evaluate(() => document.querySelectorAll('.meal').length), 2, 'the retired meal is not shown');
    }
  });

  await step('copying falls back to selectable text when the clipboard is blocked', async () => {
    const page = await open('#/plan', { data: rich(), init: () => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('no')) } }); } });
    await press(page, 'Copy as text');
    await page.waitFor('dialog textarea');
    assert.deepEqual(JSON.parse(await value(page, 'dialog textarea')).data, rich());
  });

  await step('an old v1 backup with loose types and an old timer', async () => {
    const D = rich();
    delete D.mealSwaps; delete D.future;
    D.mealSwaps = { 6: '1' };
    D.logs['2026-12-14_0'].ex[1].rows = [{ k: 55, r: 10, ok: true }, { k: 55, r: 9, ok: true }, { k: '55', r: '8', ok: false }];
    D.logs['2026-12-14_0'].started = '2026-12-14T17:30:00.000Z';
    D.timer = { key: LOG, i: 0, s: 0, end: new Date(NOW).getTime() + 60000 };
    const page = await open('#/plan');
    await pasteBackup(page, wrap(D));
    await press(page, 'Restore', 'dialog .btn.primary');
    await sees(page, 'Restored 2 workouts', '.toast');
    const now = await saved(page);
    assert.deepEqual(now.logs['2026-12-14_0'].ex[1].rows[0], { k: '55', r: '10', ok: true });
    assert.deepEqual([now.mealSwaps, now.timer], [{ 6: 1 }, null]);
    assert.equal(await page.evaluate(() => document.getElementById('dock').hidden), true);
    await go(page, '#/food/6');
    await sees(page, 'Chilli & potato waffles', '.food-detail h2');
    await go(page, '#/gym/0');
    await page.waitFor(box('swap-0'));
  });

  await step('invalid backups are refused with a reason and change nothing', async () => {
    const page = await open('#/plan', { data: rich() });
    const before = await all(page);
    const change = (fn) => { const D = rich(); fn(D); return wrap(D); };
    const bad = {
      'not JSON': 'hello', 'cut short': wrap(rich()).slice(0, -20), empty: '  ', list: '[]', 'another app': '{"notes":[]}',
      'later version': '{"setform":2,"data":{}}', proto: '{"setform":1,"data":{"plan":[0,1,2,3,4,5,6],"logs":{},"__proto__":{"polluted":1}}}',
      'repeated day': change((D) => { D.plan = [0, 0, 2, 3, 4, 5, 6]; }), 'short week': change((D) => { D.plan = [0, 1]; }),
      'impossible workout date': change((D) => { D.logs['2026-02-30_0'] = D.logs['2026-12-14_0']; }),
      'impossible check-in date': change((D) => { D.body['2026-13-01'] = { k: '80', fat: '' }; }),
      'impossible weight': change((D) => { D.body['2026-12-14'].k = '-4'; }),
    };
    for (const [name, text] of Object.entries(bad)) {
      await upload(page, text);
      await page.waitFor(() => document.querySelector('.bk-error').textContent.length > 30).catch(() => assert.fail(`${name}: no reason given`));
      assert.equal(await page.evaluate(() => !!document.querySelector('dialog')), false, name);
      assert.deepEqual(await all(page), before, name);
      await page.evaluate(() => { document.querySelector('.bk-error').textContent = ''; });
    }
    await upload(page, 'x'.repeat(26 * 1024 * 1024));
    await sees(page, 'larger than 25 MB', '.bk-error');
    await pasteBackup(page, 'nonsense');
    await sees(page, 'not a complete backup', 'dialog .field-error');
    assert.equal(await value(page, 'dialog textarea'), 'nonsense', 'what was pasted is still there to fix');
    assert.deepEqual(await all(page), before);
    assert.equal(await page.evaluate(() => ({}).polluted ?? null), null);
  });

  await step('markup in a backup is only ever text', async () => {
    const evil = '<img src=x onerror="window.pwned=1"><b id=inj>"\'&';
    const D = rich();
    for (const log of Object.values(D.logs)) for (const e of log.ex.slice(0, 2)) e.n = evil;
    D.logs[LOG] = { ...buildLog(D, TODAY, 0, 5), p: 0 };
    D.logs[LOG].ex[0].n = evil;
    D.logs[LOG].ex[0].rows[0] = { k: '<b id=inj>', r: '8', ok: true };
    D.body['2026-12-14'].k = '<b id=inj>';
    D.profile.dob = evil;
    D.draft = { date: evil, k: evil, edits: { '2026-12-14': { k: evil, fat: 1, date: evil } } };
    const page = await open('#/plan');
    await upload(page, wrap(D));
    await press(page, 'notes about this backup', 'dialog summary');
    await press(page, 'Restore', 'dialog .btn.primary');
    await sees(page, 'Restored', '.toast');
    for (const hash of ['#/overview', '#/gym/0', '#/home/2', '#/body', '#/history', `#/history/${encodeURIComponent(evil)}`, '#/plan']) {
      await go(page, hash);
      if (hash === '#/history') { await page.tap('details summary'); await press(page, 'Exercises', '[role=radio]'); }
      if (hash === '#/body') { await page.tap('[data-date="2026-12-14"] button'); await page.waitFor('dialog input'); await page.press('Escape'); }
      assert.deepEqual(await page.evaluate(() => [window.pwned ?? null, document.querySelectorAll('#inj, img[src="x"]').length]), [null, 0], hash);
    }
  });

  await step('cancelling a preview changes nothing; replacing can be undone and undone again', async () => {
    const mine = emptyData();
    mine.logs[LOG] = buildLog(mine, TODAY, 0, 5);
    mine.logs[LOG].ex[0].rows[0] = { k: '60', r: '8', ok: true };
    const page = await open('#/plan', { data: mine });
    const before = await all(page);
    await upload(page, wrap(rich()));
    await press(page, 'Cancel', 'dialog button');
    assert.deepEqual(await all(page), before);
    await upload(page, wrap(rich()));
    await press(page, 'Replace records', 'dialog button');
    await sees(page, 'Restored', '.toast');
    assert.deepEqual(await saved(page), rich());
    await press(page, 'Undo', '.toast button');
    await sees(page, 'earlier records are back', '.toast');
    assert.deepEqual(await saved(page), mine);
    await page.reload();
    await press(page, 'Restore the previous copy');
    await press(page, 'Replace records', 'dialog button');
    await sees(page, 'Restored', '.toast');
    assert.deepEqual(await saved(page), rich());
  });

  await step('importing while a timer runs stops the timer and ticks nothing', async () => {
    const page = await open('#/gym');
    await page.type(box('k-0-0'), '60');
    await logSet(page);
    await page.waitFor('.wk-timer .t-time');
    await go(page, '#/plan');
    await page.waitFor('#dock .t-time');
    await pasteBackup(page, wrap(rich()));
    await press(page, 'Replace records', 'dialog button');
    await page.waitFor(() => document.getElementById('dock').hidden);
    await page.advanceClock(600000);
    assert.deepEqual(await saved(page), rich());
    // The timer in the copy has long finished by the time it is brought back.
    await press(page, 'Restore the previous copy');
    await press(page, 'Replace records', 'dialog button');
    await sees(page, 'Restored', '.toast');
    const D = await saved(page);
    assert.equal(D.timer, null);
    assert.equal(D.logs[LOG].ex.flatMap((e) => e.rows).filter((r) => r.ok).length, 1);
  });

  await step('deleting a workout stops its timer, and undo brings the sets back without it', async () => {
    const page = await open('#/gym');
    await page.type(box('k-0-0'), '60');
    await logSet(page);
    await go(page, '#/history');
    await page.waitFor('#dock .t-time');
    await page.tap('details summary');
    await press(page, 'Delete workout');
    await press(page, 'Delete', 'dialog button.danger');
    await page.waitFor(() => document.getElementById('dock').hidden);
    assert.deepEqual(await saved(page).then((D) => [D.logs, D.timer]), [{}, null]);
    await press(page, 'Undo', '.toast button');
    await sees(page, 'Workout restored', '.toast');
    const D = await saved(page);
    assert.deepEqual([D.logs[LOG].ex[0].rows[0].ok, D.timer], [true, null]);
  });

  await step('undoing a week change in a stale tab puts back the week that was really there', async () => {
    const a = await open('#/plan', { data: emptyData() });
    const b = await open('#/plan', { context: a.context, init: deaf });
    await a.evaluate(() => { const s = document.querySelectorAll('.pw select')[2]; s.value = '5'; s.dispatchEvent(new Event('change')); });
    await b.evaluate(() => { const s = document.querySelector('.pw select'); s.value = '1'; s.dispatchEvent(new Event('change')); });
    assert.deepEqual((await saved(b)).plan, [1, 0, 5, 3, 4, 2, 6]);
    await press(b, 'Undo', '.toast button');
    assert.deepEqual((await saved(b)).plan, [0, 1, 5, 3, 4, 2, 6]);
  });

  part = 2;

  /* The stage is decoration: it may fail, and must never get in the way */

  /** Counts what the GPU is asked to do. */
  const watchGpu = () => {
    window.gpu = { contexts: 0, draws: 0, broken: false };
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function getContext(type, ...rest) {
      const gl = real.call(this, type, ...rest);
      if (type !== 'webgl2' || !gl || gl.watched) return gl;
      gl.watched = true; gpu.contexts += 1;
      for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
        const draw = gl[name];
        gl[name] = (...a) => { gpu.draws += 1; if (gpu.broken) throw new Error('graphics gone'); return draw.apply(gl, a); };
      }
      return gl;
    };
  };
  const stageShown = (page) => page.evaluate(() => !document.getElementById('stage').hidden);
  const drawsIn = async (page, ms) => { const n = await page.evaluate(() => gpu.draws); await sleep(ms); return await page.evaluate(() => gpu.draws) - n; };

  /** Waits for the slow drift after a model arrives to end. */
  const comesToRest = async (page) => { for (let i = 0; i < 60; i += 1) if (await drawsIn(page, 300) === 0) return true; return false; };

  await step('stage: one canvas for the whole visit, on every tab and still once it has arrived', async () => {
    const page = await open('#/overview', { data: rich(), init: watchGpu, reducedMotion: false });
    await page.waitFor(() => gpu.draws > 0, { timeout: 20000 });
    for (const [tab, rests] of [['food', true], ['gym', false], ['body', true], ['history', false], ['plan', true], ['home', false]]) {
      await go(page, `#/${tab}`);
      assert.equal(await stageShown(page), true, tab);
      if (rests) assert.ok(await comesToRest(page), `${tab} comes to rest`);
    }
    const tabs = ['overview', 'gym', 'food', 'history', 'home', 'body'];
    const hop = (last) => page.evaluate(async (list, end) => {
      for (let i = 0; i < 40; i += 1) { location.hash = `#/${list[i % list.length]}`; if (i % 3 === 0) await new Promise((r) => { setTimeout(r, i % 7); }); }
      location.hash = end;
    }, tabs, last);
    await hop('#/food');
    await page.waitFor('.view-food');
    assert.ok(await comesToRest(page));
    assert.deepEqual([await stageShown(page), await drawsIn(page, 400), await page.evaluate(() => document.querySelectorAll('.view').length)], [true, 0, 1]);
    const still = await page.evaluate(() => gpu.draws);
    await page.evaluate(() => { location.hash = '#/gym'; });
    await page.waitFor('.view-gym');
    await page.waitFor((n) => gpu.draws > n, { args: [still] });
    assert.equal(Object.keys((await saved(page)).logs).length, 2, 'looking around saved nothing');
    assert.deepEqual(await page.evaluate(() => [gpu.contexts, document.querySelectorAll('canvas').length, document.getElementById('stage').hidden]), [1, 1, false]);
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    await sleep(100);
    const resting = await page.evaluate(() => gpu.draws);
    await put(page, ['sound'], true);
    await page.type(box('k-0-0'), '100');
    await sleep(400);
    assert.equal(await page.evaluate(() => gpu.draws), resting, 'nothing while the app is in the background');
    await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitFor((n) => gpu.draws > n, { args: [resting] });
      });

  const logsFine = async (page) => {
    await page.type(box('k-0-0'), '60');
    await logSet(page);
    await isDone(page, 0, 0);
    assert.equal((await saved(page)).logs[LOG].ex[0].rows[0].k, '60');
    for (const tab of ['overview', 'history', 'home', 'food', 'gym']) await go(page, `#/${tab}`);
    assert.equal(await page.evaluate(() => document.body.innerText.includes('did not open')), false);
  };

  await step('stage: without WebGL there is flat artwork and logging works', async () => {
    const page = await open('#/gym', { init: () => { HTMLCanvasElement.prototype.getContext = () => null; } });
    await page.waitFor('#stage .stage-art svg');
    await logsFine(page);
    await page.waitFor('#stage .stage-art[data-art="gym"]');
  });

  await step('stage: graphics that fail part way through do not take the screen with them', async () => {
    const page = await open('#/gym', { init: watchGpu });
    page.allow = /graphics gone/;
    await page.waitFor(() => gpu.draws > 0, { timeout: 20000 });
    await page.evaluate(() => { gpu.broken = true; });
    await logsFine(page);
    await page.waitFor('#stage .stage-art svg');
  });

  await step('stage: when its files cannot be loaded, logging still works', async () => {
    const page = await browser.newPage({ width: 402, height: 874, touch: true, reducedMotion: true });
    pages.push(page);
    page.allow = /ERR_|Failed to|did not|imported module/;
    await page.setClock(NOW);
    await page.send('Network.setBlockedURLs', { urls: ['*/js/stage/*'] });
    await page.goto(`${url}#/gym`);
    await page.waitFor(box('k-0-0'));
    await logsFine(page);
    await page.waitFor('#stage .stage-art svg');
  });

  /* Check-ins */

  await step('check-ins: validation, add, clash, edit, move, delete and undo', async () => {
    const page = await open('#/body');
    const k = '.body-add input[name=k]', fat = '.body-add input[name=fat]', date = '.body-add input[name=date]';
    await press(page, 'Save check-in');
    await sees(page, 'Enter your weight, body fat or both', '.body-add');
    for (const [selector, text, message] of [[k, 'abc', 'Use numbers only'], [k, '5', 'between 20 and 400'], [k, '1e2', 'Use numbers only'], [fat, '90', 'between 2 and 75']]) {
      await page.type(k, ''); await page.type(fat, '');
      await page.type(selector, text);
      await press(page, 'Save check-in');
      await sees(page, message, '.body-add');
    }
    await page.type(fat, ''); await page.type(k, '80');
    await pickDate(page, date, '2026-12-22');
    await press(page, 'Save check-in');
    await sees(page, 'cannot be in the future', '.body-add');
    assert.deepEqual((await saved(page)).body, {});

    await pickDate(page, date, '2026-12-20');
    await page.type(k, '80,4');
    await press(page, 'Save check-in');
    await sees(page, '80.4', '.body-list');
    assert.deepEqual(await saved(page).then((D) => [D.body, D.draft]), [{ '2026-12-20': { k: '80.4', fat: '' } }, {}]);

    await pickDate(page, date, '2026-12-20');
    await page.type(fat, '18');
    await press(page, 'Save check-in');
    await sees(page, 'already has a check-in', 'dialog');
    await press(page, 'Go back', 'dialog button');
    assert.equal((await saved(page)).body['2026-12-20'].fat, '');
    assert.equal(await value(page, fat), '18');
    await press(page, 'Save check-in');
    await press(page, 'Update it', 'dialog button');
    assert.deepEqual((await saved(page)).body['2026-12-20'], { k: '80.4', fat: '18' });
    await press(page, 'Undo', '.toast button');
    assert.deepEqual((await saved(page)).body['2026-12-20'], { k: '80.4', fat: '' });

    await page.type(k, '81');
    await press(page, 'Save check-in'); // today
    await page.tap('[data-date="2026-12-20"] button');
    await page.type('dialog input[name=k]', '79.9');
    await page.reload(); // killed mid-edit
    await sees(page, 'Unsaved changes', '.body-list');
    await page.tap('[data-date="2026-12-20"] button');
    assert.equal(await value(page, 'dialog input[name=k]'), '79.9');
    await pickDate(page, 'dialog input[name=date]', TODAY);
    await press(page, 'Save changes', 'dialog button');
    await press(page, 'Combine them', 'dialog button');
    assert.deepEqual((await saved(page)).body, { [TODAY]: { k: '79.9', fat: '' } });
    await press(page, 'Undo', '.toast button');
    assert.deepEqual((await saved(page)).body, { '2026-12-20': { k: '80.4', fat: '' }, [TODAY]: { k: '81', fat: '' } });
    assert.deepEqual((await saved(page)).draft, {});

    await page.tap('[data-date="2026-12-20"] button', { nth: 1 });
    await press(page, 'Delete', 'dialog button');
    assert.deepEqual(Object.keys((await saved(page)).body), [TODAY]);
    await press(page, 'Undo', '.toast button');
    assert.equal((await saved(page)).body['2026-12-20'].k, '80.4');
  });

  /* Food */

  await step('food: filters, sorting and Saved follow swaps, and bookmarks keep the original ID', async () => {
    const page = await open('#/food');
    const list = () => page.evaluate(() => [...document.querySelectorAll('.meal')].map((m) => [Number(m.dataset.id), Number(m.querySelector('.fig-kcal dd').textContent)]));
    assert.equal((await list()).length, MEALS.length);
    await page.tap('[data-f="save-26"]');
    await page.tap('[data-f="save-34"]');
    await page.tap('[data-f="open-26"]');
    await page.tap('.food-swaps label', { nth: 1 });
    await press(page, 'All meals');
    await choose(page, 'select[aria-label="Meal type"]', 'Lunch');
    await choose(page, 'select[aria-label="Sort by"]', 'kcal-up');
    assert.deepEqual((await list()).filter(([id]) => id === 26 || id === 34), [[26, 298], [34, 311]]);
    await choose(page, 'select[aria-label="Sort by"]', 'kcal-down');
    await press(page, 'Saved', '.food-bar button');
    assert.deepEqual(await list(), [[34, 311], [26, 298]]);
    assert.deepEqual((await saved(page)).stars, [26, 34]);

    await go(page, '#/food/27');
    await page.tap('.food-swaps label', { nth: 1 });
    await sees(page, 'Original recipe figures', '.food-slab');
    await sees(page, 'original prep time', '.food-top');
    await page.tap('.food-save button');
    assert.deepEqual((await saved(page)).stars, [26, 34, 27]);
    await press(page, 'Use original');
    assert.deepEqual((await saved(page)).mealSwaps, { 26: 1 });
    await press(page, 'All meals');
    assert.deepEqual((await list()).map(([id]) => id), [34, 26], 'the filters are still on');
    await go(page, '#/food/999');
    await page.waitFor('.food-list');
    assert.equal(await page.evaluate(() => document.querySelector('.view-food').hasAttribute('data-open')), false);
  });

  await step('food on a wide screen: a deep link shows its meal although filters hid it', async () => {
    const page = await open('#/food', { width: 1280, height: 900, touch: false });
    await choose(page, 'select[aria-label="Meal type"]', 'Breakfast');
    await go(page, '#/overview');
    await go(page, '#/food/29');
    await sees(page, 'Lamb bhuna', '.food-detail h2');
    await page.waitFor('.meal.current[data-id="29"]');
  });

  /* The same promises without the screens, so these hold whatever the design */

  await step('store: a change survives the tab closing straight after it', async () => {
    let page = await open();
    const { context } = page;
    assert.equal(await put(page, ['body', '2026-12-20'], { k: '80', fat: '' }), true);
    await page.close();
    page = await open('#/overview', { context });
    assert.equal((await inMemory(page)).data.body['2026-12-20'].k, '80');
  });

  await step('store: blocked storage warns and keeps working in memory', async () => {
    const page = await open('#/overview', { init: () => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } }) });
    await sees(page, 'not letting Setform save', '#banners');
    assert.equal(await put(page, ['sound'], false), false);
    const now = await inMemory(page);
    assert.deepEqual([now.data.sound, now.state], [false, 'unavailable']);
  });

  await step('store: full storage warns, refuses to replace, then recovers', async () => {
    const page = await open('#/overview', { data: rich() });
    await fill(page);
    assert.equal(await put(page, ['more'], 'x'.repeat(200)), false);
    await sees(page, 'Storage on this device is full', '#banners');
    assert.equal(await page.evaluate(async (D) => (await import('/setform/js/store.js')).store.replace(D), emptyData()), false);
    assert.equal(Object.keys((await inMemory(page)).data.logs).length, 2, 'nothing was replaced');
    await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('filler')) localStorage.removeItem(k); });
    assert.equal(await page.evaluate(async () => (await import('/setform/js/store.js')).store.retry()), true);
    assert.equal((await saved(page)).more.length, 200);
    await page.waitFor(() => !document.querySelector('#banners').textContent.includes('full'));
  });

  await step('store: a corrupt record is kept word for word', async () => {
    const raw = '{"schema":2,"rev":9,"data":{"logs":{"2026-12-1';
    const page = await open('#/overview', { storage: { 'setform.v2': raw } });
    await sees(page, 'could not be read', '#banners');
    await put(page, ['sound'], false);
    await page.reload();
    assert.deepEqual(Object.entries(await all(page)).filter(([k]) => k.startsWith('setform.v2.corrupt.')).map(([, v]) => v), [raw]);
  });

  await step('store: setform.v1 moves across and is left alone', async () => {
    const old = JSON.stringify({ rev: 41, dirty: false, data: { ...rich(), timer: { key: LOG, end: 5 } } });
    const page = await open('#/overview', { storage: { 'setform.v1': old } });
    assert.deepEqual(await saved(page), rich());
    await put(page, ['sound'], true);
    assert.equal((await all(page))['setform.v1'], old);
  });

  await step('store: two tabs without storage events keep both edits', async () => {
    const a = await open('#/overview', { data: rich() });
    const b = await open('#/overview', { context: a.context, init: deaf });
    await put(a, ['logs', '2026-12-14_0', 'ex', 1, 'rows', 0], { k: '55', r: '10', ok: true });
    await put(b, ['logs', '2026-12-14_0', 'ex', 1, 'rows', 1], { k: '56', r: '9', ok: true });
    // The tabs are separate processes, so the first hears of it a moment later.
    await a.waitFor(async () => (await import('/setform/js/store.js')).store.data.logs['2026-12-14_0'].ex[1].rows[1].k === '56');
    const { rows } = (await saved(a)).logs['2026-12-14_0'].ex[1];
    assert.deepEqual(rows.slice(0, 2).map((r) => r.k), ['55', '56']);
  });

  await step('store: export, check, replace and restore lose nothing in the browser', async () => {
    const page = await open('#/overview', { data: rich() });
    const out = await page.evaluate(async () => {
      const [{ store }, { exportText, readBackup }] = await Promise.all([import('/setform/js/store.js'), import('/setform/js/backup.js')]);
      const read = readBackup(exportText(store.data));
      store.replace({ ...read.data, stars: [] }, 'test');
      const copy = store.recovery().data;
      store.restoreRecovery();
      return { read: read.data, copy, now: store.data };
    });
    for (const D of Object.values(out)) assert.deepEqual(D, rich());
  });

  await step('the security policy allows blob downloads', async () => {
    const page = await open();
    const file = await page.download(() => page.evaluate(() => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['{"a":1}'], { type: 'application/json' }));
      a.download = 'test.json';
      document.body.append(a); a.click(); a.remove();
    }));
    assert.deepEqual(file, { name: 'test.json', text: '{"a":1}' });
  });

  /* The update that people who already use the app will get */

  await step('the version published before this one updates with its records, then opens offline with its 3D and type', async () => {
    const PUBLISHED = 'd8e9fb7';
    const git = (...args) => execFileSync('git', ['-C', project, ...args], { stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 });
    let files;
    try { files = git('ls-tree', '-r', '--name-only', PUBLISHED).toString().trim().split('\n'); } catch { console.log('      skipped: that version is not in this copy of the repository'); return; }
    const root = path.join(temp, 'published');
    for (const f of files) {
      await mkdir(path.dirname(path.join(root, f)), { recursive: true });
      await writeFile(path.join(root, f), git('show', `${PUBLISHED}:${f}`));
    }
    const old = await startServer({ root });
    const here = (hash) => old.url + hash;
    let stopped = false;
    try {
      let p = await browser.newPage({ width: 402, height: 874, touch: true, reducedMotion: true });
      pages.push(p);
      await p.setClock(NOW);
      await p.goto(here('manifest.webmanifest'));
      await p.evaluate((D) => localStorage.setItem('setform.v2', JSON.stringify({ schema: 2, rev: 7, savedAt: 'x', data: D })), rich());
      await p.goto(here('#/gym/0'));
      await p.evaluate(() => navigator.serviceWorker.ready);
      await p.waitFor(() => navigator.serviceWorker.controller);
      await p.type(box('k-0-0'), '61');
      await p.tap(box('tick-0-0')); // the old markup
      await p.waitFor('#dock .t-time');
      const [before] = await p.evaluate(async () => [await window.caches.keys()]);

      await cp(site, root, { recursive: true });
      await p.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
      await sees(p, 'A new version is ready', '#banners');
      await sleep(500);
      assert.equal(await p.evaluate(() => !!document.getElementById('stage')), false, 'still the old version, mid-workout');
      await p.type(box('k-0-1'), '62');
      const D = await saved(p);
      let loads = 0;
      const off = p.on('Page.loadEventFired', () => { loads += 1; });
      await press(p, 'Update', '#banners button');
      await p.waitFor('#stage canvas', { timeout: 20000 });
      await sleep(5500);
      off();
      assert.equal(loads, 1);
      assert.deepEqual(await saved(p), D);
      assert.equal(await value(p, box('k-0-1')), '62', 'on the next set, as it was left');
      await p.waitFor('.wk-timer .t-time');
      const listed = [...(await readFile(path.join(root, 'sw.js'), 'utf8')).match(/const FILES = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
      const cached = await p.evaluate(async () => {
        const names = await window.caches.keys(), cache = await window.caches.open(names[0]);
        return { names, files: (await cache.keys()).map((r) => new URL(r.url).pathname.replace('/setform/', '')) };
      });
      assert.equal(cached.names.length, 1);
      assert.notDeepEqual(cached.names, before);
      assert.deepEqual(cached.files.sort(), listed.sort());
      assert.ok(cached.files.some((f) => f.startsWith('js/stage/')) && cached.files.some((f) => f.endsWith('.woff2')));

      // The first launch afterwards, with nothing to fall back on.
      const { context } = p;
      await p.close();
      await old.close(); stopped = true;
      p = await browser.newPage({ width: 402, height: 874, touch: true, reducedMotion: true, context });
      pages.push(p);
      await p.setClock(NOW);
      await p.addInitScript(watchGpu);
      await p.goto(here('#/overview'));
      await p.setOffline(true);
      await p.waitFor(() => window.gpu?.draws > 0, { timeout: 20000 });
      const fonts = await p.evaluate(async () => { await document.fonts.ready; return [...document.fonts].map((f) => [f.family, f.style, f.status]); });
      assert.ok(fonts.length >= 2 && fonts.some(([, , status]) => status === 'loaded') && !fonts.some(([, , status]) => status === 'error'), JSON.stringify(fonts));
      for (const tab of ['gym/0', 'home', 'food/41', 'body', 'history', 'plan']) {
        await p.goto(here(`#/${tab}`));
        await p.waitFor(`.view-${tab.split('/')[0]} h1`);
      }
      await p.goto(here('#/gym/0'));
      await p.waitFor(box('k-0-1'));
      await logSet(p);
      await isDone(p, 0, 1);
      assert.deepEqual((await saved(p)).logs['2026-12-14_0'], rich().logs['2026-12-14_0']);
    } finally { if (!stopped) await old.close(); }
  });

  /* Offline and updates. These run last because they stop the server and change the copied site. */

  const page = await open('#/gym', { data: rich() });
  const row = ['logs', '2026-12-14_0', 'ex', 1, 'rows', 0];
  page.allow = /ERR_|Failed to load|Offline support|'addAll' on 'Cache'/;
  const caches = () => page.evaluate(async () => (await window.caches.keys()).sort());
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitFor(() => navigator.serviceWorker.controller);

  await step('manifest resolves inside /setform/ and every icon is the size it says', async () => {
    const m = JSON.parse(await readFile(path.join(site, 'manifest.webmanifest'), 'utf8'));
    const at = `${url}manifest.webmanifest`;
    assert.deepEqual([m.start_url, m.scope].map((u) => new URL(u, at).pathname), ['/setform/', '/setform/']);
    assert.equal(m.display, 'standalone');
    for (const icon of m.icons) {
      const src = new URL(icon.src, at);
      assert.ok(src.pathname.startsWith('/setform/icons/'));
      const res = await fetch(src);
      assert.equal(res.status, 200);
      if (icon.type !== 'image/png') continue;
      const png = Buffer.from(await res.arrayBuffer());
      assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, icon.sizes);
    }
    const { manifest, errors } = await page.send('Page.getAppManifest').then((r) => ({ manifest: r.url, errors: r.errors }));
    assert.deepEqual([manifest, errors], [at, []]);
  });

  await step('second visit works with the server stopped, deep links included, and logging persists', async () => {
    await page.setOffline(true);
    await server.close();
    for (const tab of ['overview', 'home', 'food', 'body', 'history', 'plan', 'food/41', 'gym/3', 'gym/0']) {
      await page.goto('about:blank');
      await page.goto(`${url}#/${tab}`);
      await page.waitFor('main h1');
      assert.equal(await page.evaluate(() => document.body.innerText.includes('did not open')), false, tab);
    }
    await sees(page, 'Offline', '#banners');
    await put(page, row, { k: '64', r: '8', ok: true });
    await page.reload();
    assert.equal((await inMemory(page)).data.logs['2026-12-14_0'].ex[1].rows[0].k, '64');
    server = await startServer({ root: site, port });
    await page.setOffline(false);
  });

  const update = () => page.evaluate(async () => {
    const r = await navigator.serviceWorker.getRegistration();
    await r.update().catch(() => {});
    const w = r.installing;
    if (w) await new Promise((done) => w.addEventListener('statechange', done, { once: true }));
    return { waiting: !!r.waiting, active: r.active?.state };
  });
  const release = async (title) => {
    const file = path.join(site, 'js/dates.js');
    await writeFile(file, `${await readFile(file, 'utf8')}\nglobalThis.release = '${title}';\n`);
    stamp();
  };

  await step('a failed update leaves the old version working offline', async () => {
    const before = await caches();
    await release('two');
    const icon = path.join(site, 'icons/icon-180.png'), bytes = await readFile(icon);
    await rm(icon);
    assert.deepEqual(await update(), { waiting: false, active: 'activated' });
    assert.deepEqual(await caches(), before);
    // Even a worker that was changed without a new version must not take the working cache with it.
    const sw = path.join(site, 'sw.js'), next = await readFile(sw, 'utf8');
    await writeFile(sw, next.replace(/const VERSION = '[^']*'/, `const VERSION = '${before[0].split(':').at(-1)}'`));
    await update();
    assert.deepEqual(await caches(), before);
    await page.setOffline(true);
    await page.reload();
    await page.waitFor('main h1');
    await page.setOffline(false);
    await writeFile(icon, bytes);
    await writeFile(sw, next);
  });

  await step('an update waits through a workout, then reloads once with the data intact', async () => {
    const [old] = await caches();
    await page.evaluate(() => Promise.all([window.caches.open('someone-else'), window.caches.open('setform-shell:/other/:1')]));
    await page.evaluate(() => { window.sameVisit = true; });
    assert.equal((await update()).waiting, true);
    await sees(page, 'A new version is ready', '#banners');
    await put(page, row, { k: '66', r: '8', ok: true });
    await new Promise((r) => setTimeout(r, 1000));
    assert.equal(await page.evaluate(() => window.sameVisit ?? false), true, 'no reload until asked');
    await page.goto(`${url}#/history`);
    assert.equal(await page.evaluate(() => window.release ?? null), null);
    const before = await saved(page);
    let loads = 0;
    const off = page.on('Page.loadEventFired', () => { loads += 1; });
    await press(page, 'Update', '#banners button');
    await page.waitFor(() => window.release === 'two');
    await new Promise((r) => setTimeout(r, 6000)); // longer than the fallback reload
    off();
    assert.equal(loads, 1);
    assert.deepEqual(await saved(page), before);
    assert.equal(before.logs['2026-12-14_0'].ex[1].rows[0].k, '66');
    const now = await caches();
    assert.equal(now.length, 3);
    assert.ok(!now.includes(old) && now.includes('someone-else') && now.includes('setform-shell:/other/:1'));
    assert.equal(await page.evaluate(() => document.querySelector('#banners').textContent.trim() !== ''), false);
  });

  await step('the main page is clean', async () => {
    assert.deepEqual(page.errors.filter((e) => !page.allow.test(e.text)), []);
  });
} finally {
  await browser.close();
  await server.close();
  await rm(temp, { recursive: true, force: true });
}
const failed = results.filter((r) => !r).length;
console.log(failed ? `${failed} of ${results.length} failed` : `All ${results.length} passed`);
process.exitCode = failed ? 1 : 0;
