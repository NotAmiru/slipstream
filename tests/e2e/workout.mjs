// Logging a workout on the Gym and Home screens, timers included.
//   node tests/e2e/workout.mjs [port]      ONLY=text runs the matching journeys
import assert from 'node:assert/strict';
import { startServer } from '../serve.mjs';
import { launch } from './browser.mjs';
import { emptyData } from '../../js/backup.js';
import { WORKOUTS } from '../../js/programme.js';
import { buildLog } from '../../js/training.js';

const FRI = '2026-12-25T18:00:00', WED = '2026-12-23T18:00:00', SUN = '2026-12-27T10:00:00';
const GYM = '2026-12-25_4', HOME = '2026-12-23_2'; // Lower body B, Home core and cardio
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const server = await startServer({ port: Number(process.argv[2] ?? 0) });
const browser = await launch();

/* Helpers */

/** A log with the first n sets ticked, at 60 kg for the first lift and 5 kg less for each after it. */
function workout(date, pid, { ticks = 99, top = false } = {}) {
  const L = buildLog(emptyData(), date, pid, new Date(`${date}T18:00:00`).getTime());
  L.ex.forEach((e, i) => e.rows.forEach((r) => {
    r.k = WORKOUTS[pid].kind === 'gym' && !e.time ? String(60 - i * 5) : '';
    r.r = String(top ? e.max : e.min); r.ok = ticks-- > 0;
  }));
  return L;
}
const past = () => ({ '2026-12-14_0': workout('2026-12-14', 0), '2026-12-16_2': workout('2026-12-16', 2), '2026-12-18_4': workout('2026-12-18', 4, { top: true }) });
const withLogs = (logs = {}) => ({ ...emptyData(), logs: { ...past(), ...logs } });

const jobs = [];
const journey = (name, fn) => { if (!process.env.ONLY || name.includes(process.env.ONLY)) jobs.push([name, fn]); };
const pages = new Map();
async function open(name, hash, { data = withLogs(), at = FRI, init, ...options } = {}) {
  const page = await browser.newPage({ width: 402, height: 874, touch: true, reducedMotion: true, ...options });
  pages.get(name).push(page);
  await page.setClock(at);
  if (data) await page.addInitScript((d) => { if (!localStorage['setform.v2']) localStorage['setform.v2'] = JSON.stringify({ schema: 2, rev: 1, savedAt: 'x', data: d }); }, data);
  if (init) await page.addInitScript(init);
  await page.goto(server.url + hash);
  await page.waitFor('.wk-focus h2');
  return page;
}
const saved = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('setform.v2'))?.data ?? null);
const rows = async (p, key, i = 0) => (await saved(p)).logs[key].ex[i].rows;
const text = (p, s) => p.evaluate((q) => document.querySelector(q)?.innerText.replace(/\s+/g, ' ') ?? '', s);
const value = (p, s) => p.evaluate((q) => document.querySelector(q)?.value, s);
const focused = (p) => p.evaluate(() => document.activeElement?.dataset.f ?? document.activeElement?.localName);
const F = (f) => `[data-f="${f}"]`, act = (a) => `[data-act="${a}"]`;
/** The guard against double taps ignores a second press within 450 ms. */
const press = async (p, a) => { await p.waitFor(act(a)); await wait(480); await p.tap(act(a)); };
const heading = (p, name) => p.waitFor((n) => document.querySelector('.wk-focus h2')?.innerText.replace(/\s+/g, ' ') === n, { args: [name] });
const state = (p, mode) => p.waitFor((m) => (document.querySelector('.view')?.dataset.timing ?? '') === m, { args: [mode], timeout: 9000 });

/* Logging */

journey('opening a workout saves nothing, and blank weights are asked for', async (open) => {
  const p = await open('#/gym', { data: null });
  assert.equal(await p.evaluate(() => localStorage.length), 0);
  await p.tap(act('log'));
  assert.match(await text(p, '#wk-err'), /weight in kg, or 0/);
  assert.equal(await focused(p), 'k-0-0');
  assert.equal(await p.evaluate(() => localStorage.length), 0);
});

journey('typing saves at once, takes a comma and fills later sets that are untouched', async (open) => {
  const p = await open('#/gym', { data: emptyData() });
  await p.type(F('k-0-0'), '72,5');
  assert.equal(await focused(p), 'k-0-0');
  assert.deepEqual((await rows(p, GYM)).map((r) => r.k), ['72.5', '72.5', '72.5']);
  await p.tap(F('set-0-1'));
  await p.type(F('k-0-1'), '80');
  await p.tap(F('set-0-0'));
  await p.type(F('k-0-0'), '75');
  assert.deepEqual((await rows(p, GYM)).map((r) => r.k), ['75', '80', '80']);
  await p.type(F('r-0-0'), '5.5');
  assert.match(await text(p, '#wk-err'), /whole reps/);
  await press(p, 'log');
  assert.equal((await rows(p, GYM))[0].ok, false);
  await p.type(F('r-0-0'), '6');
  await press(p, 'log');
  assert.deepEqual((await rows(p, GYM))[0], { k: '75', r: '6', ok: true });
  await p.tap(F('set-0-0'));
  await p.type(F('r-0-0'), '');
  assert.equal((await rows(p, GYM))[0].r, '6', 'a logged set keeps its last good number');
});

journey('steppers: one step a tap, a run while held, and suggested weights follow', async (open) => {
  const p = await open('#/gym');
  assert.equal(await value(p, F('k-0-0')), '65');
  assert.match(await text(p, '.wk-plates'), /Each side: 20 \+ 2\.5 · 20 kg bar/);
  await p.tap(F('k+'));
  assert.deepEqual((await rows(p, GYM)).map((r) => r.k), ['70', '70', '70']);
  await p.tap(F('r-'));
  assert.equal((await rows(p, GYM))[0].r, '4');
  const at = await p.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x + 20, y: r.y + 20 }; }, F('r+'));
  await p.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
  await wait(1000);
  await p.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const held = Number(await value(p, F('r-0-0')));
  assert.ok(held >= 7, `held to ${held}`);
  await wait(300);
  assert.equal(Number(await value(p, F('r-0-0'))), held, 'stops when let go');
  await p.type(F('k-0-0'), '71');
  assert.match(await text(p, '.wk-plates'), /1 kg short/);
});

journey('log, double tap, rest, +15, next exercise, untick', async (open) => {
  const p = await open('#/gym');
  await p.evaluate(() => { for (let i = 0; i < 2; i++) document.querySelector('[data-act="log"]').click(); });
  let D = await saved(p);
  assert.deepEqual(D.logs[GYM].ex[0].rows.map((r) => r.ok), [true, false, false], 'one tap, one set');
  assert.deepEqual([D.timer.kind, D.timer.total], ['rest', 180]);
  assert.match(await text(p, '.wk-aim'), /Set 2 of 3/);
  assert.equal(await p.evaluate(() => document.getElementById('dock').hidden), true, 'the stage has the timer here');
  await p.tap('.wk-timer .t-add');
  assert.equal((await saved(p)).timer.total, 195);
  await p.tap('.wk-timer .t-end');
  assert.equal((await saved(p)).timer, null);
  await press(p, 'log');
  await press(p, 'log');
  assert.equal(await text(p, '.wk-focus h2'), 'Deadlift');
  await heading(p, 'Leg press');
  await p.tap(F('ex-0'));
  await p.tap(F('set-0-2'));
  await p.tap(F('untick'));
  D = await saved(p);
  assert.equal(D.logs[GYM].ex[0].rows[2].ok, false);
  assert.equal(D.timer, null, 'its rest stops too');
  assert.equal(await p.evaluate(() => document.querySelector('[data-act]').dataset.act), 'log');
});

journey('typing stops the automatic move', async (open) => {
  const p = await open('#/gym', { data: withLogs({ [GYM]: workout('2026-12-25', 4, { ticks: 2 }) }) });
  await p.tap(act('log'));
  await p.type(F('r-0-2'), '7');
  await wait(1500);
  assert.equal(await text(p, '.wk-focus h2'), 'Deadlift');
  await press(p, 'go');
  await heading(p, 'Leg press');
});

journey('keyboard: arrows step, Enter logs once however long it is held', async (open) => {
  const p = await open('#/gym', { width: 1280, height: 800, touch: false });
  await p.click(F('k-0-0'));
  await p.press('ArrowUp');
  assert.equal(await value(p, F('k-0-0')), '70');
  await p.press('Enter');
  assert.equal(await focused(p), 'r-0-0');
  await p.press('Enter');
  assert.equal(await focused(p), 'k-0-1');
  await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r', autoRepeat: true });
  assert.equal(await focused(p), 'k-0-1');
  assert.deepEqual((await rows(p, GYM)).map((r) => r.ok), [true, false, false]);
  await p.click(F('list-3'));
  await heading(p, 'Seated leg curl');
});

journey('swipe and arrows change exercise, and a tap after a flick counts', async (open) => {
  const p = await open('#/gym');
  const swipe = async (a, b) => {
    const y = await p.evaluate(() => document.querySelector('.wk-aim').getBoundingClientRect().y);
    await p.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a, y }] });
    for (let i = 1; i <= 6; i++) {
      await wait(15);
      await p.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a + (b - a) * i / 6, y }] });
    }
    await p.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await swipe(300, 100);
  await heading(p, 'Leg press');
  await swipe(100, 300);
  await heading(p, 'Deadlift');
  await p.tap(F('next'));
  await heading(p, 'Leg press');
});

/* Timers */

journey('rest runs on other tabs and through a reload, ends, and an old one goes quietly', async (open) => {
  const p = await open('#/gym');
  await p.tap(act('log'));
  await p.tap('.nav [data-tab="overview"]');
  await p.waitFor('.dock .tdock');
  await p.advanceClock(100000);
  assert.match(await text(p, '.dock .t-time'), /1:(20|19|18)/);
  await p.reload();
  await p.waitFor('.dock .tdock');
  await p.advanceClock(79000);
  await p.waitFor(() => /Rest over.*Set 2 of 3/s.test(document.querySelector('.dock')?.innerText));
  await p.tap('.dock .t-info');
  await p.waitFor('.wk-focus h2');
  await press(p, 'log');
  await p.advanceClock(4e6);
  await wait(100);
  assert.deepEqual([(await saved(p)).timer, await p.evaluate(() => document.querySelector('.wk-timer').hidden)], [null, true]);
});

journey('side plank: side 1, reload, side 2, tick, rest', async (open) => {
  const p = await open('#/home', { at: WED });
  await p.tap(F('ex-3'));
  assert.match(await text(p, act('start')), /Start side 1, 20 s/);
  await p.tap(act('start'));
  await state(p, 'hold');
  await p.advanceClock(20500);
  await state(p, 'side');
  let row = (await rows(p, HOME, 3))[0];
  assert.deepEqual([row.half, row.ok], [true, false]);
  await p.reload();
  await p.waitFor('.wk-focus h2');
  await p.tap(F('ex-3'));
  assert.match(await text(p, act('start')), /side 2/);
  await press(p, 'start');
  await p.reload();
  await p.advanceClock(22000);
  await wait(200);
  row = (await rows(p, HOME, 3))[0];
  assert.deepEqual(row, { k: '', r: '20', ok: true });
  assert.equal((await saved(p)).timer.kind, 'rest');
});

journey('holds: stop, log without the timer, and one finished after a swap is dropped', async (open) => {
  const p = await open('#/home', { at: WED });
  await p.evaluate(() => { for (const a of ['start', 'stop']) document.querySelector(`[data-act="${a}"]`).click(); });
  assert.equal((await saved(p)).timer.kind, 'hold', 'a double tap does not stop it');
  await press(p, 'stop');
  assert.equal((await saved(p)).timer, null);
  await wait(480);
  await p.tap(F('log-only'));
  let D = await saved(p);
  assert.deepEqual([D.logs[HOME].ex[0].rows[0].ok, D.timer.kind], [true, 'rest']);
  await press(p, 'start');
  await p.evaluate(() => { const s = JSON.parse(localStorage['setform.v2']); s.data.logs['2026-12-23_2'].ex[0].n = 'High knees'; s.rev++; localStorage['setform.v2'] = JSON.stringify(s); });
  await p.reload();
  await p.advanceClock(90000);
  await wait(200);
  D = await saved(p);
  assert.deepEqual([D.timer, D.logs[HOME].ex[0].rows[1].ok], [null, false]);
});

journey('stretches say when to swap sides', async (open) => {
  const p = await open('#/home/6', { at: SUN });
  await p.tap(F('ex-2'));
  await p.tap(act('start'));
  assert.match(await text(p, '.wk-timer'), /First side/);
  await p.advanceClock(29500);
  await state(p, 'swap');
  await p.waitFor(() => /Second side/.test(document.querySelector('.wk-timer').innerText), { timeout: 9000 });
});

journey('two tabs: a hold ticks one set, and each sees the other', async (open) => {
  const a = await open('#/home', { at: WED }), b = await open('#/home', { at: WED, context: a.context, data: null });
  await a.tap(act('start'));
  await state(b, 'hold');
  await Promise.all([a.advanceClock(40100), b.advanceClock(40100)]);
  await state(b, 'rest');
  assert.equal((await rows(b, HOME)).filter((r) => r.ok).length, 1);
  await b.waitFor(() => /Set 2 of 3/.test(document.querySelector('.wk-aim').innerText));
});

journey('an exercise swapped in another tab is never logged by mistake', async (open) => {
  const p = await open('#/gym', { init: () => { for (const t of ['storage', 'focus', 'pageshow', 'visibilitychange']) addEventListener(t, (e) => e.stopImmediatePropagation(), true); } });
  await p.tap(F('k+'));
  await p.evaluate(() => { const s = JSON.parse(localStorage['setform.v2']); s.data.logs['2026-12-25_4'].ex[0].n = 'Trap bar deadlift'; s.rev++; localStorage['setform.v2'] = JSON.stringify(s); });
  await p.tap(act('log'));
  await heading(p, 'Trap bar deadlift');
  assert.equal((await rows(p, GYM))[0].ok, false);
});

/* Changing the workout */

journey('swap asks before replacing sets, and undo puts everything back', async (open) => {
  const p = await open('#/gym');
  await p.tap(act('log'));
  const before = (await saved(p)).logs[GYM];
  await p.tap(F('swap-0'));
  await p.tap('.wk-picks button', { text: 'Trap bar' });
  await p.tap('dialog .btn', { text: 'Keep sets' });
  assert.deepEqual((await saved(p)).logs[GYM], before);
  await p.tap(F('swap-0'));
  await p.tap('.wk-picks button', { text: 'Trap bar' });
  await p.tap('dialog .btn', { text: 'Swap and clear' });
  await heading(p, 'Trap bar deadlift');
  await p.tap('.toast-act');
  await heading(p, 'Deadlift');
  assert.deepEqual((await saved(p)).logs[GYM], before);
});

journey('sets can be added and removed, and a cleared workout comes back', async (open) => {
  const p = await open('#/gym');
  await p.tap(act('log'));
  await p.tap(F('add-0'));
  assert.equal((await rows(p, GYM)).length, 4);
  for (let i = 0; i < 3; i++) await p.tap(F('rem-0'));
  assert.deepEqual((await rows(p, GYM)).map((r) => r.ok), [true]);
  const before = (await saved(p)).logs[GYM];
  await p.tap(F('list'));
  await p.tap(F('clear'));
  await p.waitFor('.toast-act');
  let D = await saved(p);
  assert.deepEqual([D.logs[GYM], D.timer], [undefined, null]);
  await p.tap('.nav [data-tab="food"]');
  await p.waitFor('.view-food h1');
  await p.tap('.nav [data-tab="workout"]');
  await p.waitFor('.wk-focus h2');
  await p.tap('.toast-act');
  D = await saved(p);
  assert.deepEqual(D.logs[GYM], before);
  await p.waitFor(() => /^1 of/.test(document.querySelector('.wk-top small').innerText));
});

journey('only days this week can be opened, and a past day has no timers', async (open) => {
  const p = await open('#/gym/2');
  const at = () => p.evaluate(() => location.hash);
  assert.match(await text(p, 'h1'), /Lower body B/, 'a home workout does not open on Gym');
  for (const x of ['2026-12-26', '2026-12-20', 'zzz']) {
    await p.goto(`${server.url}#/gym/0?date=${x}`);
    await p.waitFor(() => location.hash === '#/gym/0');
  }
  await p.tap(F('day'));
  await p.tap('.wk-picks button', { text: 'Monday' });
  await p.waitFor('.wk-day.past');
  assert.equal(await at(), '#/gym/0?date=2026-12-21');
  await p.tap(act('log'));
  const D = await saved(p);
  assert.deepEqual([D.logs['2026-12-21_0'].ex[0].rows[0].ok, D.timer], [true, null]);
  await p.tap(F('list'));
  await p.tap('.wk-switch a', { text: 'Upper B' });
  await p.waitFor(() => location.hash === '#/gym/3?date=2026-12-21');
  await p.goto(`${server.url}#/gym/0`);
  await p.waitFor(() => /1 of 19 sets done on Monday/.test(document.querySelector('.wk-note')?.innerText));
});

journey('a workout due later in the week is logged to today', async (open) => {
  const p = await open('#/gym', { at: '2026-12-23T10:00:00', data: emptyData() });
  assert.match(await text(p, '.wk-note'), /Due Thursday/);
  await p.type(F('k-0-0'), '40');
  assert.deepEqual(Object.keys((await saved(p)).logs), ['2026-12-23_3']);
});

journey('the last set finishes the workout, and it stays editable', async (open) => {
  const p = await open('#/gym', { data: withLogs({ [GYM]: workout('2026-12-25', 4, { ticks: 17 }) }) });
  await p.setClock('2026-12-25T18:52:00');
  await p.tap(F('log-only'));
  await heading(p, 'Workout done');
  assert.match(await text(p, '.wk-done dl'), /18.*52/);
  assert.equal((await saved(p)).timer, null);
  await p.tap(F('ex-1'));
  await p.tap(F('untick'));
  await p.waitFor(() => /^17 of/.test(document.querySelector('.wk-top small').innerText));
});

/* Progression, days and moments that are easy to get wrong */

/** A log whose exercise i has the given [k, r, ok] rows; the rest are left unticked. */
const logged = (date, pid, sets) => {
  const L = workout(date, pid, { ticks: 0 });
  for (const [i, list] of Object.entries(sets)) L.ex[i].rows = list.map(([k, r, ok = true]) => ({ k: String(k), r: String(r), ok }));
  return L;
};
const touch = (p, type, at) => p.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] });
const spot = (p, s) => p.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, s);
/** The weights or reps of every set of the exercise on screen, read from its boxes. */
async function shown(p, field, i, sets) {
  const out = [];
  for (let s = 0; s < sets; s++) { await p.tap(F(`set-${i}-${s}`)); out.push(await value(p, F(`${field}-${i}-${s}`))); }
  return out;
}

journey('weights go up per set, only when every prescribed set reached the top', async (open) => {
  const p = await open('#/gym/0', { at: '2026-12-21T10:00:00', data: { ...emptyData(), logs: { '2026-12-14_0': logged('2026-12-14', 0, {
    0: [[60, 8], [62.5, 8], [65, 9]], // all at the top
    1: [[50, 10], [50, 10], [50, 9]], // one short
    2: [[20, 10], [20, 10], [22, 10, false]], // one not ticked
    3: [[40, 12], [40, 12]], // one removed
  }) } } });
  assert.deepEqual([await shown(p, 'k', 0, 3), await shown(p, 'r', 0, 3)], [['62.5', '65', '67.5'], ['6', '6', '6']]);
  assert.match(await text(p, '.wk-last'), /60 kg × 8 · 62\.5 kg × 8 · 65 kg × 9.*Up 2\.5 kg/);
  for (const [i, want] of [[1, ['50', '50', '50']], [2, ['20', '20', '20']], [3, ['40', '40', '40']]]) {
    await p.tap(F(`ex-${i}`));
    assert.deepEqual(await shown(p, 'k', i, 3), want);
  }
  assert.deepEqual(Object.keys((await saved(p)).logs), ['2026-12-14_0'], 'looking saves nothing');
});

journey('swaps have their own history and their own kind of target', async (open) => {
  const old = logged('2026-12-19', 5, { 1: [['', 45], ['', 45], ['', 40]] });
  Object.assign(old.ex[1], { n: 'Wall sit', min: 30, max: 60, time: true });
  const p = await open('#/home/5', { at: '2026-12-26T10:00:00', data: { ...emptyData(), logs: { '2026-12-19_5': old } } });
  await p.tap(F('ex-1'));
  assert.equal(await value(p, F('r-1-0')), '12', 'the squat has never been done');
  await p.tap(F('swap-1'));
  await p.tap('.wk-picks button', { text: 'Wall sit' });
  await p.waitFor(act('start'));
  assert.match(await text(p, '.wk-aim'), /30–60 seconds/);
  assert.deepEqual([await shown(p, 'r', 1, 3), await value(p, F('k-1-0'))], [['45', '45', '40'], undefined]);
  await p.goto(`${server.url}#/gym/4`);
  await p.waitFor(F('ex-5'));
  await p.tap(F('ex-5'));
  await p.waitFor(act('start'));
  await p.tap(F('swap-5'));
  await p.tap('.wk-picks button', { text: 'Hanging knee raise' });
  await p.waitFor(act('log'));
  const e = (await saved(p)).logs['2026-12-26_4'].ex[5];
  assert.deepEqual([e.min, e.max, e.time, await value(p, F('k-5-0'))], [8, 12, false, undefined]);
});

journey('a new weight reaches untouched sets, never a typed, logged or unticked one', async (open) => {
  const p = await open('#/gym', { data: emptyData() });
  const weights = async () => (await rows(p, GYM)).map((r) => r.k);
  await p.type(F('k-0-0'), '60');
  await p.tap(F('add-0'));
  await p.tap(F('set-0-0'));
  await p.type(F('k-0-0'), '65');
  assert.deepEqual(await weights(), ['65', '65', '65', '65'], 'an added set follows too');
  await press(p, 'log');
  await press(p, 'log');
  await p.tap(F('set-0-1'));
  await p.tap(F('untick'));
  await p.tap(F('set-0-0'));
  await p.type(F('k-0-0'), '90'); // correcting set 1 must not rewrite what set 2 was
  assert.deepEqual((await weights()).slice(0, 2), ['90', '65']);
  await p.tap(F('set-0-3'));
  await p.type(F('k-0-3'), '40');
  await p.tap(F('set-0-1'));
  await p.tap(F('k+'));
  assert.deepEqual(await weights(), ['90', '70', '70', '40']);
});

journey('small steps stay exact, and the bar is not forced on anyone', async (open) => {
  const p = await open('#/gym/3', { at: '2026-12-24T18:00:00', data: emptyData() });
  await p.tap(F('ex-3')); // cable fly, 1.25 kg a step
  for (let i = 0; i < 9; i++) await p.tap(F('k+'));
  assert.equal(await value(p, F('k-3-0')), '11.25');
  for (let i = 0; i < 10; i++) await p.tap(F('k-'));
  assert.equal(await value(p, F('k-3-0')), '0');
  await p.tap(F('ex-0'));
  await p.tap(F('k+'));
  assert.deepEqual([await value(p, F('k-0-0')), await text(p, '.wk-plates')], ['20', 'Empty bar · 20 kg bar']);
  await p.tap(F('k-'));
  assert.deepEqual([await value(p, F('k-0-0')), await text(p, '.wk-plates')], ['17.5', 'Lighter than a 20 kg bar']);
  await p.tap(act('log'));
  assert.equal((await rows(p, '2026-12-24_3'))[0].k, '17.5');
});

journey('awkward input is refused, and a logged set is stored clean', async (open) => {
  const p = await open('#/gym', { data: emptyData() });
  await p.type(F('k-0-0'), '72.5');
  for (const bad of ['.', '-5', 'abc', '9999']) {
    await p.type(F('k-0-0'), bad);
    assert.notEqual(await text(p, '#wk-err'), '', bad);
    await p.tap(act('log'));
    const row = (await rows(p, GYM))[0];
    assert.deepEqual([row.k === bad, row.ok], [false, false], bad);
  }
  await p.type(F('k-0-0'), '');
  await p.send('Input.insertText', { text: ' 70 kg' });
  assert.notEqual(await text(p, '#wk-err'), '');
  await p.type(F('k-0-0'), '70.');
  await p.type(F('r-0-0'), '08');
  await p.tap(act('log'));
  assert.deepEqual((await rows(p, GYM))[0], { k: '70', r: '8', ok: true });
  await p.tap(F('set-0-0'));
  await p.type(F('k-0-0'), '71.');
  assert.equal((await rows(p, GYM))[0].k, '71');
  await p.press('5');
  assert.equal((await rows(p, GYM))[0].k, '71.5');
});

journey('the move to the next exercise waits for a finger that is down', async (open) => {
  const p = await open('#/gym', { data: withLogs({ [GYM]: workout('2026-12-25', 4, { ticks: 2 }) }) });
  await p.tap(act('log'));
  const at = await spot(p, '.wk-aim');
  await touch(p, 'touchStart', at);
  await wait(1600);
  assert.equal(await text(p, '.wk-focus h2'), 'Deadlift');
  await touch(p, 'touchEnd');
  await heading(p, 'Leg press');
});

journey('a hold that ends leaves someone typing in another set alone', async (open) => {
  const p = await open('#/home', { at: WED });
  await p.tap(act('start'));
  await state(p, 'hold');
  await p.tap(F('set-0-2'));
  await p.type(F('r-0-2'), '5');
  await p.advanceClock(41000);
  await state(p, 'rest');
  assert.equal(await focused(p), 'r-0-2');
  await p.press('5');
  assert.deepEqual((await rows(p, HOME)).map((r) => [r.r, r.ok]), [['40', true], ['40', false], ['55', false]]);
});

journey('a tap meant for Stop does not start the next hold', async (open) => {
  const p = await open('#/home', { at: WED });
  await p.tap(act('start'));
  await wait(480);
  // Lands just after the hold has ended.
  await p.evaluate(() => document.addEventListener('visibilitychange', () => document.querySelector('[data-f="main"]').click(), { once: true }));
  await p.advanceClock(41000);
  const D = await saved(p);
  assert.deepEqual([D.timer.kind, D.logs[HOME].ex[0].rows.map((r) => r.ok)], ['rest', [true, false, false]]);
});

journey('the equipment can be reached by a finger', async (open) => {
  const p = await open('#/gym');
  await p.waitFor('.stage canvas');
  assert.equal(await p.evaluate(({ x, y }) => document.elementFromPoint(x, y).localName, await spot(p, '.wk-hud')), 'canvas');
});

journey('dragging: the stage spins, the page scrolls, and neither changes exercise', async (open) => {
  const p = await open('#/gym', { height: 560 });
  await p.waitFor('.stage canvas');
  const drag = async (from, dx, dy) => {
    await touch(p, 'touchStart', from);
    for (let k = 1; k <= 8; k++) { await wait(15); await touch(p, 'touchMove', { x: from.x + dx * k / 8, y: from.y + dy * k / 8 }); }
    await touch(p, 'touchEnd'); await wait(150);
  };
  const stage = await spot(p, '.wk-hud');
  await drag(stage, -150, 5);
  assert.equal(await text(p, '.wk-focus h2'), 'Deadlift');
  await drag(await spot(p, '.wk-aim'), 40, -200);
  assert.equal(await text(p, '.wk-focus h2'), 'Deadlift');
  assert.ok(await p.evaluate(() => scrollY) > 40, 'it scrolled');
});

journey('turning the phone keeps the equipment in its gap', async (open) => {
  const p = await open('#/gym');
  const gap = () => p.evaluate(() => {
    const at = (s) => document.querySelector(s).getBoundingClientRect().top;
    return Math.abs(at('.stage') - at('.wk-hud')) < 2 || [at('.stage'), at('.wk-hud'), document.body.style.getPropertyValue('--wk-y')];
  });
  assert.equal(await gap(), true);
  await p.type(F('k-0-0'), '80');
  // The safe area at the top goes when a phone is turned; headless browsers have none, so stand in for it.
  await p.evaluate(() => document.documentElement.style.setProperty('--sat', '59px'));
  for (const [width, height] of [[874, 402], [402, 874]]) {
    await p.emulate({ width, height });
    await p.waitFor((h) => innerHeight === h, { args: [height] });
    await p.settle();
    assert.equal(await gap(), true, `${width}`);
    await p.evaluate(() => document.documentElement.style.setProperty('--sat', '0px'));
    assert.equal((await rows(p, GYM))[0].k, '80');
  }
});

journey('losing the 3D context in the middle of a set changes nothing', async (open) => {
  const p = await open('#/home', { at: WED });
  await p.waitFor('.stage canvas');
  await p.tap(act('start'));
  await state(p, 'hold');
  await p.evaluate(() => { window.gpu = document.querySelector('.stage canvas').getContext('webgl2').getExtension('WEBGL_lose_context'); gpu.loseContext(); });
  await p.advanceClock(41000);
  await state(p, 'rest');
  assert.match(await text(p, '.wk-timer .t-time'), /0:\d\d/);
  await p.tap('.wk-timer .t-end');
  await wait(480);
  await p.tap(F('log-only'));
  assert.deepEqual((await rows(p, HOME)).map((r) => r.ok), [true, true, false]);
  await p.evaluate(() => gpu.restoreContext());
  await wait(300);
  await p.tap(F('next'));
  await heading(p, 'Dead bug');
});

journey('the timer is in one place at a time', async (open) => {
  const p = await open('#/gym');
  const where = () => p.evaluate(() => [!document.querySelector('.wk-timer')?.hidden && !!document.querySelector('.wk-timer .tdock'), !document.getElementById('dock').hidden]);
  await p.tap(act('log'));
  assert.deepEqual(await where(), [true, false]);
  await p.goto(`${server.url}#/gym/0`); // another workout
  await p.waitFor(() => /Upper body A/.test(document.querySelector('h1').innerText));
  assert.deepEqual(await where(), [false, true]);
  await p.tap('.dock .t-info');
  await p.waitFor(() => /Lower body B/.test(document.querySelector('h1').innerText));
  assert.deepEqual(await where(), [true, false]);
  await p.tap('.nav [data-tab="progress"]');
  await p.waitFor('.view-history h1');
  assert.deepEqual(await where(), [false, true]);
  await p.tap('.dock .t-end');
  await p.tap('.nav [data-tab="workout"]');
  await p.waitFor('.wk-focus h2');
  assert.deepEqual(await where(), [false, false]);
});

journey('the time and its label sit in the middle of the dial', async (open) => {
  for (const [width, height] of [[320, 640], [402, 874], [874, 402], [820, 1180]]) {
    const p = await open('#/home/6', { at: SUN, width, height });
    await p.tap(F('ex-2'));
    await p.tap(act('start'));
    await p.waitFor('.wk-timer .t-time');
    const off = await p.evaluate(() => {
      const dial = document.querySelector('#stage canvas, #stage .stage-art').getBoundingClientRect(), t = document.querySelector('.wk-timer .t-time').getBoundingClientRect(), b = document.querySelector('.wk-timer .t-info b').getBoundingClientRect();
      return [(t.left + t.right - dial.left - dial.right) / 2, (t.top + b.bottom - dial.top - dial.bottom) / 2].map(Math.round);
    });
    assert.ok(off.every((n) => Math.abs(n) <= 3), `${width}x${height}: off by ${off}`);
  }
});

journey('four tabs: Workout and Progress open the right screen and remember it', async (open) => {
  const p = await open('#/gym', { at: SUN });
  await p.evaluate(() => { location.hash = '#/overview'; }); await p.reload(); await p.waitFor('.view-overview h1');
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.nav [data-tab]')].map((a) => a.innerText.trim())), ['Overview', 'Workout', 'Food', 'Progress']);
  const at = (hash) => p.waitFor((h) => location.hash === h && document.querySelector('.view h1'), { args: [hash] });
  const on = () => p.evaluate(() => document.querySelector('.nav [aria-current]').dataset.tab);
  await p.tap('.nav [data-tab="workout"]'); await at('#/home'); // Sunday is a home day
  await p.tap('.places [data-place="gym"]'); await at('#/gym'); assert.equal(await on(), 'workout');
  await p.tap('.nav [data-tab="progress"]'); await at('#/history');
  await p.tap('.places [data-place="body"]'); await at('#/body'); assert.equal(await on(), 'progress');
  await p.tap('.nav [data-tab="workout"]'); await at('#/gym');
  await p.tap('.nav [data-tab="progress"]'); await at('#/body');
  await p.evaluate(() => history.back()); await at('#/gym');
});

journey('a reload late in a stretch does not say swap again', async (open) => {
  const p = await open('#/home/6', { at: SUN });
  await p.tap(F('ex-2'));
  await p.tap(act('start'));
  await p.advanceClock(42000);
  await p.reload();
  await p.waitFor('.wk-timer .tdock');
  assert.match(await text(p, '.wk-timer'), /Second side/);
});

journey('midnight: a workout under way keeps its day, its timers and what was typed', async (open) => {
  const p = await open('#/gym', { at: '2026-12-24T23:50:00', data: emptyData() });
  await p.type(F('k-0-0'), '60');
  await p.tap(act('log'));
  await p.type(F('k-0-1'), '62.5');
  await p.advanceClock(15 * 60000); // 00:05, after a moment locked
  await p.waitFor('.wk-day.past');
  assert.match(await text(p, '.wk-note'), /Still on Thursday/);
  assert.equal(await value(p, F('k-0-1')), '62.5');
  await p.tap(act('log'));
  let D = await saved(p);
  assert.deepEqual([Object.keys(D.logs), D.logs['2026-12-24_3'].ex[0].rows.map((r) => r.ok), D.timer.kind], [['2026-12-24_3'], [true, true, false], 'rest']);
  await p.tap('.nav [data-tab="overview"]');
  await p.waitFor('.view-overview h1');
  await p.tap('.nav [data-tab="workout"]');
  await p.waitFor(() => /Upper body B/.test(document.querySelector('h1').innerText));
  await p.advanceClock(8 * 3600000);
  await p.tap('.nav [data-tab="overview"]');
  await p.waitFor('.view-overview h1');
  await p.tap('.nav [data-tab="workout"]');
  await p.waitFor(() => /Lower body B/.test(document.querySelector('h1').innerText));
});

journey('midnight: Sunday into Monday, and a workout that was only open', async (open) => {
  const p = await open('#/home/6', { at: '2026-12-27T23:55:00', data: emptyData() });
  await p.tap(act('log'));
  await p.advanceClock(10 * 60000);
  await p.waitFor('.wk-day.past');
  await press(p, 'log');
  const D = await saved(p);
  assert.deepEqual([Object.keys(D.logs), D.logs['2026-12-27_6'].ex[0].rows.map((r) => r.ok)], [['2026-12-27_6'], [true, true]]);
  const q = await open('#/gym/0', { at: '2026-12-21T23:58:00', data: emptyData() });
  await q.setClock('2026-12-22T00:03:00'); // the screen stayed on
  await q.type(F('k-0-0'), '60');
  await q.tap(act('log'));
  assert.deepEqual(Object.keys((await saved(q)).logs), ['2026-12-22_0']);
  await state(q, 'rest');
});

journey('Gym and Home open what was started today, then the plan, then the next due', async (open) => {
  const one = (date, pid) => ({ [`${date}_${pid}`]: { ...workout(date, pid, { ticks: 1 }), started: new Date(`${date}T09:00:00`).getTime() } });
  const all = Object.assign({}, ...[0, 1, 2, 3, 4, 5].map((i) => one(`2026-12-${21 + i}`, i)));
  for (const [at, logs, gym, home] of [
    ['2026-12-22', {}, 1, 2], ['2026-12-22', one('2026-12-22', 4), 4, 2], ['2026-12-23', one('2026-12-21', 3), 4, 2],
    ['2026-12-27', {}, 0, 6], ['2026-12-26', all, 0, 5],
  ]) {
    const p = await open('#/gym', { at: `${at}T20:00:00`, data: { ...emptyData(), logs } });
    const title = (pid) => p.waitFor((t) => document.querySelector('h1').innerText.includes(t), { args: [WORKOUTS[pid].title] });
    await title(gym);
    await p.tap('.places [data-place="home"]');
    await title(home);
  }
});

/* Everywhere */

journey('works without WebGL', async (open) => {
  const p = await open('#/gym', { init: () => { HTMLCanvasElement.prototype.getContext = () => null; } });
  await p.waitFor('.stage-art');
  await p.tap(act('log'));
  assert.equal((await rows(p, GYM))[0].ok, true);
  assert.ok(await p.evaluate(() => document.querySelector('.wk-timer .t-bar').offsetHeight > 0), 'the bar stands in for the ring');
});

journey('fits every screen, with targets of 44 px and nothing cut off', async (open) => {
  const long = workout('2026-12-25', 4, { ticks: 4 });
  long.ex[1].n = 'Dumbbell split squat, each side';
  long.ex[1].rows.forEach((r) => { r.k = '122.5'; });
  const problems = [];
  const p = await open('#/gym', { data: withLogs({ [GYM]: long }) });
  for (const [width, height] of [[360, 740], [390, 844], [402, 874], [430, 932], [820, 1180], [874, 402], [1000, 700], [1280, 800], [1440, 900]]) {
    await p.emulate({ width, height, touch: width < 1000 });
    for (const hash of ['#/gym/4', '#/gym/3', '#/home/2', '#/home/6']) {
      await p.goto(server.url + hash);
      await p.waitFor((k) => document.body.dataset.tab === k && document.querySelector('.wk-focus h2'), { args: [hash.slice(2, 5) === 'gym' ? 'gym' : 'home'] });
      await p.settle();
      const found = await p.evaluate(() => {
        const out = [], seen = (e) => e.getClientRects().length > 0;
        if (document.documentElement.scrollWidth > innerWidth) out.push('scrolls sideways');
        for (const e of document.querySelectorAll('.view button, .view a, .view input, .view summary')) {
          if (!seen(e)) continue;
          const r = (e.closest('label') ?? e).getBoundingClientRect(); // a label is part of its input's target
          if (r.width < 43.5 || r.height < 43.5) out.push(`${e.dataset.f ?? e.innerText} is ${Math.round(r.width)}×${Math.round(r.height)}`);
          if ([...e.children].some((c) => { const q = c.getBoundingClientRect(); return q.left < r.left - 1 || q.right > r.right + 1; })) out.push(`${e.dataset.f ?? e.innerText} is cut off`);
        }
        const main = document.querySelector('[data-f="main"]').getBoundingClientRect(), nav = document.querySelector('.nav').getBoundingClientRect();
        if (main.bottom > (nav.top || innerHeight)) out.push('the main button is below the fold');
        for (const h of document.querySelectorAll('h1, h2')) if (seen(h) && h.scrollWidth > h.clientWidth + 1) out.push(`${h.innerText} is too wide`);
        return out;
      });
      problems.push(...found.map((x) => `${width}×${height} ${hash}: ${x}`));
    }
  }
  assert.deepEqual(problems, []);
});

/* Run, a few at a time */

let failed = 0;
const started = Date.now(), total = jobs.length;
await Promise.all(Array.from({ length: 5 }, async () => {
  for (let job; (job = jobs.shift());) {
    const [name, fn] = job;
    pages.set(name, []);
    try {
      await fn((hash, options) => open(name, hash, options));
      for (const p of pages.get(name)) assert.deepEqual(p.errors.filter((e) => !e.url?.endsWith('/favicon.ico')), [], 'no errors in the console');
      console.log(`ok    ${name}`);
    } catch (e) { failed++; console.error(`FAIL  ${name}\n      ${e.stack}`); }
    for (const p of pages.get(name)) await p.close().catch(() => {});
  }
}));
await browser.close();
await server.close();
console.log(`${total - failed} of ${total} passed in ${Math.round((Date.now() - started) / 1000)} s`);
process.exitCode = failed ? 1 : 0;
