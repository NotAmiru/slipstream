// Body and History: check-ins, trends, past workouts, best sets and coming back to the same place.
//   node tests/e2e/records.mjs [port]
import assert from 'node:assert/strict';
import { startServer } from '../serve.mjs';
import { launch } from './browser.mjs';
import { emptyData } from '../../js/backup.js';
import { addDays, dayIndex } from '../../js/dates.js';
import { WORKOUTS } from '../../js/programme.js';
import { buildLog, logKey } from '../../js/training.js';

const TODAY = '2026-12-25', NOW = `${TODAY}T10:00:00`; // a Friday: Lower body B
const server = await startServer({ port: Number(process.argv[2] ?? 0) });
const results = [];

/** Disposable data: `days` of finished workouts, and check-ins every six days. */
function seeded(days = 90) {
  const D = emptyData();
  for (let i = days; i >= 1; i--) {
    if (i % 5 === 0) continue;
    const day = addDays(TODAY, -i), pid = D.plan[dayIndex(day)], log = buildLog({ logs: {} }, day, pid, Date.parse(`${day}T18:00`));
    log.ex.forEach((e, j) => e.rows.forEach((r) => {
      if (WORKOUTS[pid].kind === 'gym' && !e.time) r.k = String(40 + j * 5 + Math.floor((days - i) / 14) * 2.5);
      r.ok = true;
    }));
    D.logs[logKey(day, pid)] = log;
  }
  for (let i = 60; i >= 6; i -= 6) D.body[addDays(TODAY, -i)] = { k: (80 + i / 20).toFixed(1), fat: i % 12 ? '' : '19.4', note: 'kept' };
  return D;
}

async function flow(browser, name, { data, hash, ...emulation }, fn) {
  const page = await browser.newPage({ width: 402, height: 874, touch: true, reducedMotion: true, timezone: 'Europe/London', ...emulation });
  try {
    await page.setClock(NOW);
    await page.addInitScript((v) => { if (location.protocol === 'http:' && v) localStorage['setform.v2'] ??= v; }, data ? JSON.stringify({ schema: 2, rev: 1, savedAt: 'x', data }) : null);
    await page.goto(server.url + hash);
    await page.waitFor('main h1');
    // Late type or 3D would move things under a tap.
    await page.evaluate(() => document.fonts.load('italic 850 100px Anybody'));
    await page.settle();
    await fn(page);
    assert.deepEqual(page.errors.filter((e) => !e.url?.endsWith('/favicon.ico')), [], 'no errors in the console');
    results.push(true); console.log(`ok    ${name}`);
  } catch (e) { results.push(false); console.error(`FAIL  ${name}\n      ${e.stack}`); }
  await page.close().catch(() => {});
}
const saved = (page) => page.evaluate(() => JSON.parse(localStorage['setform.v2'] ?? 'null')?.data ?? null);
const value = (page, s) => page.evaluate((q) => document.querySelector(q)?.value, s);
const text = (page, s) => page.evaluate((q) => document.querySelector(q)?.innerText.replace(/\s+/g, ' ').trim() ?? '', s);
const sees = (page, words, s) => page.waitFor((w, q) => document.querySelector(q)?.innerText.replace(/\s+/g, ' ').includes(w), { args: [words, s] });
const press = (page, label, s = 'main button') => page.tap(s, { text: label });
const pick = (page, s, date) => page.evaluate((q, v) => { const el = document.querySelector(q); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }, s, date);
/** Waits for something to become true, since a tap reaches the page a moment after it is sent. */
const becomes = (page, fn, ...args) => page.waitFor(fn, { args });
const typed = (page, s, v) => becomes(page, (q, x) => document.querySelector(q)?.value === x, s, v);
const K = '.body-add [name=k]', FAT = '.body-add [name=fat]', DATE = '.body-add [name=date]';

const flows = [
  (browser) => flow(browser, 'body, first check-in: invites, explains mistakes, keeps a draft, saves', { hash: '#/body' }, async (page) => {
    await sees(page, 'Step on the scales', '.body-trend');
    assert.equal(await page.evaluate(() => document.querySelectorAll('.step:not([hidden]), .body-list:not([hidden])').length), 0, 'nothing to step from or list');
    assert.equal(await saved(page), null, 'opening saves nothing');
    await press(page, 'Save check-in');
    await sees(page, 'Enter your weight, body fat or both', '.body-add');
    await page.type(K, '900');
    await press(page, 'Save check-in');
    await sees(page, 'between 20 and 400', '.body-add');
    await page.type(K, '82,4');
    await page.reload();
    await page.waitFor(K);
    assert.equal(await value(page, K), '82,4');
    await sees(page, 'Not saved yet', '.body-add');
    await pick(page, DATE, addDays(TODAY, 1));
    await press(page, 'Save check-in');
    await sees(page, 'cannot be in the future', '.body-add');
    await pick(page, DATE, TODAY);
    await press(page, 'Save check-in');
    await sees(page, 'Saved', '.toast');
    const D = await saved(page);
    assert.deepEqual([D.body, D.draft], [{ [TODAY]: { k: '82.4', fat: '' } }, {}]);
    await sees(page, '82.4', '.body-trend');
  }),
  (browser) => flow(browser, 'body, one-handed: step from the last weight, save, merge the same day, undo', { data: seeded(3), hash: '#/body' }, async (page) => {
    for (const [nth, kg] of [[0, '80.3'], [0, '80.2'], [0, '80.1'], [1, '80.2']]) { // the first press brings back the last weight
      await page.tap('.step', { nth });
      await typed(page, K, kg);
    }
    assert.equal((await saved(page)).draft.k, '80.2', 'steps are drafted too');
    const seen = await page.evaluate(() => { scrollTo(0, 0); return document.querySelector('.body-add .huge').getBoundingClientRect().bottom <= document.querySelector('.nav').getBoundingClientRect().top; });
    assert.ok(seen, 'Save is on the first screen');
    await press(page, 'Save check-in');
    await sees(page, 'Saved', '.toast');
    assert.equal((await saved(page)).body[TODAY].k, '80.2');
    await page.type(FAT, '18.5');
    await press(page, 'Save check-in');
    await sees(page, 'Weight stays at 80.2 kg. Body fat of 18.5% is added.', 'dialog');
    await press(page, 'Update it', 'dialog button');
    await sees(page, 'Updated', '.toast');
    assert.deepEqual((await saved(page)).body[TODAY], { k: '80.2', fat: '18.5' });
    await press(page, 'Undo', '.toast button');
    await becomes(page, () => /Undone|restored/.test(document.querySelector('.toast')?.innerText));
    assert.deepEqual((await saved(page)).body[TODAY], { k: '80.2', fat: '' });
  }),
  (browser) => flow(browser, 'body, edit: an abandoned edit is kept, a move combines, cancel discards, delete undoes', { data: seeded(3), hash: '#/body' }, async (page) => {
    const a = addDays(TODAY, -6), b = addDays(TODAY, -12), row = `[data-date="${a}"] button`;
    const before = (await saved(page)).body;
    await page.tap(row);
    await page.waitFor('dialog [name=k]');
    await page.type('dialog [name=k]', '79.9');
    await page.press('Escape');
    await sees(page, 'Unsaved changes', `[data-date="${a}"]`);
    await page.reload(); await page.waitFor(row);
    await page.tap(row);
    await page.waitFor('dialog [name=k]');
    assert.equal(await value(page, 'dialog [name=k]'), '79.9');
    await pick(page, 'dialog [name=date]', b);
    await press(page, 'Save changes', 'dialog button');
    await press(page, 'Combine them', 'dialog button');
    await sees(page, 'Updated', '.toast');
    let D = await saved(page);
    assert.equal(D.body[a], undefined);
    assert.deepEqual(D.body[b], { k: '79.9', fat: '19.4', note: 'kept' });
    await press(page, 'Undo', '.toast button');
    await becomes(page, () => /Undone|restored/.test(document.querySelector('.toast')?.innerText));
    assert.deepEqual((await saved(page)).body, before);
    await page.tap(row);
    await page.waitFor('dialog [name=k]');
    await page.type('dialog [name=k]', '70');
    await press(page, 'Cancel', 'dialog button');
    await becomes(page, () => !document.querySelector('dialog'));
    await page.tap(row, { nth: 1 });
    await press(page, 'Delete', 'dialog button');
    await sees(page, 'Deleted', '.toast');
    assert.equal((await saved(page)).body[a], undefined);
    await press(page, 'Undo', '.toast button');
    await becomes(page, () => /Undone|restored/.test(document.querySelector('.toast')?.innerText));
    D = await saved(page);
    assert.deepEqual([D.body, D.draft], [before, {}]);
  }),
  (browser) => flow(browser, 'body, trend: keyboard and touch reading, body fat switch, profile', { data: seeded(3), hash: '#/body' }, async (page) => {
    await page.waitFor('.skyline svg');
    await page.evaluate(() => document.querySelector('.chart-plot').focus());
    await page.press('Home');
    assert.match(await page.evaluate(() => document.querySelector('.chart-plot').getAttribute('aria-valuetext')), /^83.kg, Monday 26 October 2026$/);
    await sees(page, 'Mon 26 Oct', '.chart-note');
    await page.press('Escape');
    await sees(page, '−2.7 kg since 26 Oct', '.chart-note');
    await page.tap('.chart-plot');
    await page.waitFor('.chart.reading');
    await page.tap('.body-which [data-v="fat"], [role=radio][data-v="fat"]');
    await sees(page, '19.4 %', '.chart-value');
    await page.type('.about-boxes .height input', '12');
    await page.press('Tab');
    await sees(page, 'Feet should be 1 to 8. Not saved.', '.about-boxes');
    // Focus is already in the next box, so go back by hand: a tap may land after the typing starts.
    await page.evaluate(() => document.querySelector('.about-boxes .height input').select());
    await page.press('5');
    assert.equal((await saved(page)).profile.ft, '5');
  }),
  (browser) => flow(browser, 'history, workouts: totals, expand, open, more, delete and undo', { data: seeded(), hash: '#/history' }, async (page) => {
    const before = await saved(page), count = Object.keys(before.logs).length;
    await sees(page, `${count} workouts`, '.total-facts');
    assert.match(await text(page, '.hist-hero'), /^History [\d,]+ kg weight lifted, as logged$/);
    await page.tap('.workout summary');
    await page.waitFor('.workout-acts');
    assert.equal(await page.evaluate(() => document.querySelector('.workout[open] a.btn').getAttribute('href')), `#/gym/3?date=${addDays(TODAY, -1)}`);
    await press(page, 'Show 30 more');
    await becomes(page, () => document.querySelectorAll('.workout').length === 60);
    assert.ok(await page.evaluate(() => document.activeElement.matches('summary')), 'focus moves to the first new workout');
    await press(page, 'Delete workout');
    await press(page, 'Delete', 'dialog button');
    await sees(page, `${count - 1} workouts`, '.total-facts');
    await press(page, 'Undo', '.toast button');
    await becomes(page, () => /Undone|restored/.test(document.querySelector('.toast')?.innerText));
    await sees(page, `${count} workouts`, '.total-facts');
    assert.deepEqual((await saved(page)).logs, before.logs);
  }),
  (browser) => {
    const D = seeded();
    D.logs['2026-10-04_99'] = { date: '2026-10-04', p: 99, started: 1, ex: [{ n: 'Zercher <b>squat</b>', rows: [{ k: '60', r: '5', ok: true }] }] };
    return flow(browser, 'history, exercises: search, record, sessions, retired names, back to the same place', { data: D, hash: '#/history' }, async (page) => {
      await sees(page, '1 earlier', '.split');
      await press(page, 'Exercises', '[role=radio]');
      await page.type('.find input', 'zerch');
      await page.tap('.lift');
      await sees(page, 'Zercher <b>squat</b>', 'h1');
      await sees(page, '60 kg × 5', '.hero');
      await sees(page, 'No longer in your programme', '.ex-hero');
      await page.tap('.back');
      await page.waitFor('.find input');
      assert.equal(await value(page, '.find input'), 'zerch');
      await page.waitFor(() => document.activeElement.matches('.lift'));
      await page.type('.find input', 'bench');
      await page.tap('.lift', { text: 'Barbell bench press' });
      await sees(page, 'kg each side of a 20 kg bar', '.ex-plates');
      assert.ok(await page.evaluate(() => document.querySelectorAll('.session').length > 5 && document.querySelectorAll('.tag').length === 1), 'every session, one record');
      await page.evaluate(() => { location.hash = '#/history/Side%20plank%2C%20each%20side'; });
      await sees(page, '20 sec', '.hero');
      await sees(page, 'Each side', '.ex-hero');
    });
  },
  (browser) => flow(browser, 'history, empty: points to Gym and Home', { hash: '#/history' }, async (page) => {
    await sees(page, 'Nothing on the bar yet', 'main');
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('main :not(.places) > a')].map((a) => a.getAttribute('href'))), ['#/gym', '#/home']);
    await page.evaluate(() => { location.hash = '#/history/Plank'; });
    await sees(page, 'No sets logged', 'main');
  }),
  (browser) => flow(browser, 'desktop: a restored backup shows at once and a year of training opens quickly', { data: seeded(400), hash: '#/history', width: 1280, height: 800, touch: false }, async (page) => {
    const ms = await page.evaluate(async () => {
      const frame = () => new Promise((r) => requestAnimationFrame(r));
      location.hash = '#/body'; while (!document.querySelector('.bw')) await frame();
      const t = performance.now();
      location.hash = '#/history'; while (!document.querySelector('.hist')) await frame();
      return performance.now() - t;
    });
    assert.ok(ms < 500, `History took ${Math.round(ms)} ms`);
    await page.evaluate(async () => { const { store, emptyData } = await import('./js/store.js'); store.replace(emptyData(), 'test'); });
    await sees(page, 'Nothing on the bar yet', 'main');
  }),
];
try {
  const queue = [...flows];
  // One browser each: input only reaches the page in front.
  await Promise.all(Array.from({ length: 3 }, async () => {
    const browser = await launch();
    try { for (let f; (f = queue.shift());) await f(browser); } finally { await browser.close(); }
  }));
} finally { await server.close(); }
const bad = results.filter((r) => !r).length;
console.log(bad ? `${bad} of ${results.length} failed` : `All ${results.length} passed`);
process.exitCode = bad ? 1 : 0;
