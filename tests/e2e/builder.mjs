// Building, changing and using workouts of your own.
//   node tests/e2e/builder.mjs [port]      ONLY=text runs the matching journeys
import assert from 'node:assert/strict';
import { startServer } from '../serve.mjs';
import { launch } from './browser.mjs';
import { emptyData, exportText } from '../../js/backup.js';
import { WORKOUTS } from '../../js/programme.js';
import { libraryEntry, saveWorkout, typedEntry } from '../../js/custom.js';
import { buildLog, setDay } from '../../js/training.js';

const FRI = '2026-12-25T18:00:00', TODAY = '2026-12-25';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const server = await startServer({ port: Number(process.argv[2] ?? 0) });
const browser = await launch();

/* Helpers */

const PUSH = { title: 'Push day', kind: 'gym', warmup: '', exercises: [libraryEntry('Barbell bench press'), typedEntry('Sled push', { weighted: true }), libraryEntry('Plank')] };
const QUICK = { title: 'Quick test', kind: 'gym', warmup: '', exercises: [{ ...typedEntry('Sled push', { weighted: true }), sets: 2, rest: 5 }, { ...typedEntry('Side hold', { time: true, each: true }), sets: 1, min: 5, max: 5, rest: 0 }] };
const own = (...list) => { const D = emptyData(); for (const w of list.length ? list : [PUSH]) saveWorkout(D, w, { now: 5 }); return D; };
/** The same, with some sets of workout 100 logged on a date. */
function logged(D, date = '2026-12-18', ticks = 99) {
  const L = buildLog(D, date, 100, new Date(`${date}T18:00:00`).getTime());
  L.ex.forEach((e) => e.rows.forEach((r) => { r.k = e.time ? '' : '50'; r.r = String(e.max); r.ok = ticks-- > 0; }));
  D.logs[`${date}_100`] = L;
  return D;
}

const jobs = [], pages = new Map();
const journey = (name, fn) => { if (!process.env.ONLY || name.includes(process.env.ONLY)) jobs.push([name, fn]); };
async function open(name, hash, { data = null, ...options } = {}) {
  const page = await browser.newPage({ width: 402, height: 874, touch: true, reducedMotion: true, ...options });
  pages.get(name).push(page);
  await page.setClock(FRI);
  if (data) await page.addInitScript((d) => { if (!localStorage['setform.v2']) localStorage['setform.v2'] = JSON.stringify({ schema: 2, rev: 1, savedAt: 'x', data: d }); }, data);
  await page.goto(server.url + hash);
  await page.waitFor('main h1');
  return page;
}
const saved = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('setform.v2'))?.data ?? null);
const text = (p, s) => p.evaluate((q) => document.querySelector(q)?.innerText.replace(/\s+/g, ' ').trim() ?? '', s);
const value = (p, s) => p.evaluate((q) => document.querySelector(q)?.value, s);
const focused = (p) => p.evaluate(() => document.activeElement?.dataset.f ?? (document.activeElement?.id || document.activeElement?.localName));
const names = (p) => p.evaluate(() => [...document.querySelectorAll('.bd-name b')].map((b) => b.innerText));
const F = (f) => `[data-f="${f}"]`, act = (a) => `[data-act="${a}"]`, item = (n) => `[data-name="${n}"]`;
const at = (p, start) => p.waitFor((h) => location.hash.startsWith(h), { args: [start] });
const title = (p, t) => p.waitFor((x) => document.querySelector('main h1')?.innerText.replace(/\s+/g, ' ').trim() === x, { args: [t] });
const toast = (p, part) => p.waitFor((x) => [...document.querySelectorAll('.toast')].some((t) => t.innerText.includes(x)), { args: [part] });
const undo = (p) => p.click('.toast-act');
/** The guard against double taps ignores a second press within 450 ms. */
const press = async (p, a) => { await p.waitFor(act(a)); await wait(480); await p.tap(act(a)); };

/* Building */

journey('opening the builder saves nothing', async (open) => {
  const p = await open('#/build');
  await p.tap(F('add')); await p.click('dialog .btn.primary');
  assert.equal(await p.evaluate(() => localStorage.length), 0);
});

journey('from nothing to a day of the week', async (open) => {
  const p = await open('#/plan');
  await p.tap('.own-go a'); await title(p, 'Build a workout');
  assert.equal(await p.evaluate(() => document.querySelector('.nav [aria-current]').innerText.trim()), 'Overview');
  await p.type('#bd-name', 'Push day');
  await p.tap(F('add'));
  await p.tap(item('Barbell bench press'));
  await p.type('.bd-find input', 'triceps push');
  await p.tap(item('Triceps pushdown'));
  await p.type('.bd-find input', 'Sled push');
  assert.match(await text(p, '.bd-own'), /Add “Sled push” as your own/);
  await p.tap('.bd-own'); await p.click('.bd-form .btn.solid');
  assert.equal(await text(p, '.bd-count'), '3 exercises in this workout');
  assert.equal(await p.evaluate((s) => document.querySelector(s).getAttribute('aria-pressed'), item('Sled push')), 'true');
  await p.click('dialog .btn.primary');
  assert.deepEqual(await names(p), ['Barbell bench press', 'Triceps pushdown', 'Sled push']);
  assert.match(await text(p, '.cardhead .meta'), /^\d+ sets, about \d+ min$/);
  await p.tap(F('save')); await at(p, '#/build/100/saved'); await title(p, 'Push day');
  assert.match(await text(p, '.plan-head .meta'), /^Saved\. 3 exercises/);
  await p.click(F('day-4'));
  await toast(p, 'Friday is now Push day, instead of Lower body B.');
  let D = await saved(p);
  assert.equal(D.plan[4], 100); assert.deepEqual(D.logs, {}); assert.equal(D.builds, undefined);
  await undo(p);
  assert.deepEqual((await saved(p)).plan, [0, 1, 2, 3, 4, 5, 6]);
  await p.click(F('day-4')); await p.click('.btn.huge');
  await at(p, '#/gym/100');
  assert.match(await text(p, '.wk-focus h2'), /Barbell bench press/);
  await p.goto(`${server.url}#/overview`); await p.waitFor('.ov-title');
  assert.equal(await text(p, '.ov-title'), 'Push day');
  D = await saved(p); assert.deepEqual(D.logs, {});
});

journey('a typed name from the library is the library exercise', async (open) => {
  const p = await open('#/build');
  await p.tap(F('add')); await p.tap('.bd-own');
  await p.type('.bd-form input', 'barbell BENCH press');
  assert.match(await text(p, '.bd-form .hint'), /Barbell bench press is in the library/);
  await p.click('.bd-form .btn.solid');
  const [e] = (await saved(p)).builds.new.exercises;
  assert.deepEqual(e, libraryEntry('Barbell bench press'));
  await p.tap('.bd-own'); await p.type('.bd-form input', 'Barbell bench press'); await p.click('.bd-form .btn.solid');
  assert.match(await text(p, '.bd-form .field-error'), /already in this workout/);
});

journey('copying a built-in leaves the built-in alone', async (open) => {
  const p = await open('#/build');
  await p.tap(F('copy')); await p.click('.wk-picks li:nth-child(3) button');
  assert.equal(await value(p, '#bd-name'), 'Home core and cardio copy');
  assert.equal(await text(p, '.bd-top .seg [aria-checked="true"]'), 'Home');
  await p.tap(F('ex-0')); await p.tap(F('remove-0'));
  await toast(p, 'removed');
  assert.equal((await names(p)).length, WORKOUTS[2].exercises.length - 1);
  await undo(p);
  assert.deepEqual((await saved(p)).builds.new.exercises.map((e) => e.name), WORKOUTS[2].exercises.map((e) => e.name));
  await p.tap(F('save')); await at(p, '#/build/100/saved');
  const D = await saved(p);
  assert.equal(D.custom[100].kind, 'home'); assert.equal(D.custom[100].warmup, WORKOUTS[2].warmup); assert.deepEqual(D.plan, [0, 1, 2, 3, 4, 5, 6]);
});

journey('numbers, order and plain errors', async (open) => {
  const p = await open('#/build');
  await p.tap(F('save'));
  assert.match(await text(p, 'main'), /Give the workout a name\..*Add at least one exercise\./);
  assert.equal(await focused(p), 'bd-name');
  await p.type('#bd-name', 'upper BODY a');
  await p.tap(F('add')); await p.tap(item('Barbell bench press')); await p.tap(item('Cable fly')); await p.click('dialog .btn.primary');
  await p.tap(F('save'));
  assert.match(await text(p, 'main'), /already have a workout with this name/);
  await p.tap(F('down-0'));
  assert.deepEqual(await names(p), ['Cable fly', 'Barbell bench press']);
  assert.equal(await focused(p), 'up-1');
  await p.tap(F('ex-1'));
  await p.tap(F('sets-more-1')); await p.tap(F('rest-less-1'));
  assert.equal(await focused(p), 'rest-less-1');
  await p.type(F('min-1'), '12'); await p.press('Enter');
  let e = (await saved(p)).builds.new.exercises[1];
  assert.deepEqual([e.sets, e.rest, e.min, e.max], [4, 135, 12, 12]);
  await p.type(F('sets-1'), '99'); await p.press('Enter');
  assert.equal(await value(p, F('sets-1')), '4');
  await p.type(F('sets-1'), ''); await p.press('Enter');
  e = (await saved(p)).builds.new.exercises[1]; assert.equal(e.sets, 4);
});

journey('a draft survives a reload and leaving, and discarding it can be undone', async (open) => {
  const p = await open('#/build');
  await p.type('#bd-name', 'Half done');
  await p.tap(F('add')); await p.type('.bd-find input', 'deadlift'); await p.tap(item('Deadlift'));
  await p.reload(); await p.waitFor('.bd-name');
  assert.equal(await value(p, '#bd-name'), 'Half done'); assert.deepEqual(await names(p), ['Deadlift']);
  await p.goto(`${server.url}#/plan`); await p.waitFor('.own-go a');
  assert.equal(await text(p, '.own-go a'), 'Carry on building');
  await p.click('.own-go a'); await p.waitFor('.bd-name');
  await p.tap(F('discard')); await toast(p, 'Draft discarded');
  assert.equal((await saved(p)).builds, undefined);
  await undo(p); await p.waitFor('.bd-name');
  assert.equal(await value(p, '#bd-name'), 'Half done');
  assert.deepEqual((await saved(p)).logs, {});
});

/* Changing */

journey('editing after logging keeps the past as it was', async (open) => {
  const D = logged(own()); setDay(D, 4, 100);
  const p = await open('#/build/100', { data: D });
  assert.match(await text(p, '.bd-note'), /already logged will not change/);
  await p.tap(F('ex-0')); await p.tap(F('remove-0'));
  await p.tap(F('save')); await at(p, '#/build/101/saved');
  assert.match(await text(p, '.plan-head .meta'), /keep the old version/);
  const now = await saved(p);
  assert.equal(now.custom[100].archived, true); assert.equal(now.custom[100].exercises.length, 3); assert.equal(now.custom[101].exercises.length, 2);
  assert.equal(now.plan[4], 101); assert.deepEqual(now.logs, D.logs);
  await p.goto(`${server.url}#/history`); await p.waitFor('main h1');
  assert.match(await text(p, 'main'), /Push day/);
  await p.goto(`${server.url}#/gym/100?date=2026-12-18`); await p.waitFor('.wk-focus h2');
  assert.match(await text(p, '.wk-focus h2'), /Barbell bench press/);
  await p.goto(`${server.url}#/build/100`); await at(p, '#/build/101'); await p.waitFor('.bd-name');
  assert.deepEqual(await names(p), ['Sled push', 'Plank']);
});

journey('a workout under way stays put when its plan is edited', async (open) => {
  const D = logged(own(), TODAY, 1); setDay(D, 4, 100);
  const p = await open('#/build/100', { data: D });
  await p.type('#bd-name', 'Push day two'); await p.tap(F('save')); await at(p, '#/build/101/saved');
  await p.goto(`${server.url}#/gym`); await p.waitFor('.wk-focus h2');
  assert.equal(await p.evaluate(() => document.querySelector('.wk-title span').innerText), 'Push day');
  assert.equal((await saved(p)).logs[`${TODAY}_100`].ex[0].rows[0].ok, true);
});

journey('deleting gives the day back, and can be undone', async (open) => {
  const D = logged(own()); setDay(D, 4, 100);
  const p = await open('#/build/100', { data: D });
  await p.tap(F('delete')); await at(p, '#/plan'); await toast(p, 'Push day deleted. Friday is now Lower body B.');
  let now = await saved(p);
  assert.equal(now.plan[4], 4); assert.equal(now.custom[100].archived, true); assert.ok(now.logs['2026-12-18_100']);
  assert.equal(await p.evaluate(() => document.querySelectorAll('.own-row').length), 0);
  await undo(p); now = await saved(p);
  assert.equal(now.plan[4], 100); assert.equal(now.custom[100].archived, undefined);
  await p.waitFor('.own-row');
  assert.equal(await p.evaluate(() => document.querySelectorAll('.own-row').length), 1);
});

journey('the week holds workouts of your own, and built-ins still trade places', async (open) => {
  const p = await open('#/plan', { data: own() });
  const pick = (i, id) => p.evaluate((n, v) => { const s = document.querySelectorAll('.pw select')[n]; s.value = String(v); s.dispatchEvent(new Event('change', { bubbles: true })); }, i, id);
  await pick(0, 100); await toast(p, 'Monday is now Push day, instead of Upper body A.');
  await pick(1, 100); assert.deepEqual((await saved(p)).plan, [100, 100, 2, 3, 4, 5, 6]);
  await undo(p); assert.deepEqual((await saved(p)).plan, [100, 1, 2, 3, 4, 5, 6]);
  await pick(2, 4); await toast(p, 'Friday is Home core and cardio.');
  assert.deepEqual((await saved(p)).plan, [100, 1, 4, 3, 2, 5, 6]);
  await pick(6, 0); assert.deepEqual((await saved(p)).plan, [100, 1, 4, 3, 2, 5, 0]);
});

journey('a week with no home days still opens everything', async (open) => {
  const D = own(); D.plan = [100, 100, 0, 1, 100, 3, 4];
  const p = await open('#/home', { data: D });
  await p.waitFor('.wk-focus h2');
  for (const tab of ['gym', 'overview', 'history', 'plan', 'home']) { await p.goto(`${server.url}#/${tab}`); await p.waitFor('main h1'); assert.doesNotMatch(await text(p, 'main'), /went wrong|undefined|NaN/); }
  D.plan = [555, 1, 2, 3, 4, 5, 6];
  const q = await open('#/overview', { data: D });
  assert.match(await text(q, 'main'), /Upper body A/);
});

/* Training */

journey('finding and logging a workout of your own, timers included', async (open) => {
  const p = await open('#/gym', { data: own(QUICK) });
  await p.waitFor('.wk-focus h2');
  await p.tap(F('list'));
  assert.match(await text(p, 'dialog .wk-build'), /Build a workout/);
  await p.click('dialog .wk-switch a:last-child'); await at(p, '#/gym/100');
  await p.waitFor(() => /Sled push/.test(document.querySelector('.wk-focus h2')?.innerText));
  await p.type(F('k-0-0'), '40');
  await press(p, 'log');
  await p.waitFor(() => document.querySelector('.view').dataset.timing === 'rest');
  assert.equal((await saved(p)).timer.key, `${TODAY}_100`);
  await p.goto(`${server.url}#/overview`); await p.waitFor('.dock a, .tdock a');
  assert.match(await p.evaluate(() => document.querySelector('.dock a, .tdock a').getAttribute('href')), /#\/gym\/100/);
  await p.goto(`${server.url}#/gym/100`); await p.waitFor('.wk-focus h2');
  await p.waitFor(() => document.querySelector('.view').dataset.timing !== 'rest', { timeout: 9000 });
  await press(p, 'log');
  await p.waitFor(() => /Side hold/.test(document.querySelector('.wk-focus h2')?.innerText), { timeout: 9000 });
  await p.waitFor(() => document.querySelector('[data-act="hold"], [data-act="start"], [data-act="side"]') || document.querySelector('.wk-focus .btn.huge'));
  await wait(480); await p.tap('.wk-focus .btn.huge');
  await p.waitFor(() => document.querySelector('.view').dataset.timing === 'hold');
  const D = await saved(p);
  assert.equal(D.timer.name, 'Side hold, each side'); assert.equal(D.timer.sides, 2);
  assert.deepEqual(D.logs[`${TODAY}_100`].ex[0].rows.map((r) => r.ok), [true, true]);
});

journey('your own weighted exercise goes up by 2.5 kg, and a built-in carries on from its history', async (open) => {
  const D = logged(own()), L = buildLog(D, '2026-12-14', 0, 1); // an older bench press in the built-in plan
  L.ex[0].rows.forEach((r) => { r.k = '80'; r.r = '8'; r.ok = true; }); D.logs = { '2026-12-14_0': L, '2026-12-18_100': { ...D.logs['2026-12-18_100'], ex: D.logs['2026-12-18_100'].ex.map((e, i) => i ? e : { ...e, rows: e.rows.map((r) => ({ ...r, ok: false })) }) } };
  const p = await open('#/gym/100', { data: D });
  await p.waitFor('.wk-focus h2');
  assert.equal(await value(p, F('k-0-0')), '82.5');
  await p.tap('[aria-label="Next exercise"], .wk-nav button:last-child');
  await p.waitFor(() => /Sled push/.test(document.querySelector('.wk-focus h2')?.innerText));
  assert.equal(await value(p, F('k-1-0')), '52.5');
});

/* Data */

journey('two tabs lose nothing', async (open) => {
  const a = await open('#/build', { data: own() }), b = await open('#/build/100', { context: a.context });
  await a.type('#bd-name', 'From tab A'); await b.type('#bd-name', 'From tab B');
  await a.tap(F('add')); await a.tap(item('Barbell bench press')); await a.click('dialog .btn.primary');
  await a.tap(F('save')); await at(a, '#/build/101/saved');
  assert.equal(await value(b, '#bd-name'), 'From tab B');
  await b.tap(F('save')); await at(b, '#/build/100/saved');
  const D = await saved(a);
  assert.deepEqual([D.custom[100].title, D.custom[101].title], ['From tab B', 'From tab A']);
  assert.equal(D.builds, undefined);
});

journey('an edit in another tab is kept beside this one', async (open) => {
  const a = await open('#/build/100', { data: own() });
  await a.type('#bd-name', 'Mine');
  await a.evaluate(() => { const r = JSON.parse(localStorage['setform.v2']); r.data.custom[100].title = 'Theirs'; r.rev++; r.savedAt = 'other'; localStorage['setform.v2'] = JSON.stringify(r); });
  await a.reload(); await a.waitFor('.bd-name');
  await a.tap(F('save')); await at(a, '#/build/101/saved');
  assert.match(await text(a, '.plan-head .meta'), /saved beside it/);
  const D = await saved(a); assert.deepEqual([D.custom[100].title, D.custom[101].title], ['Theirs', 'Mine']);
});

journey('a backup brings workouts of your own back', async (open) => {
  const D = logged(own()); setDay(D, 4, 100);
  const p = await open('#/plan');
  await p.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Paste text').click());
  await p.type('textarea', exportText(D));
  await p.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /^(Check|Review|Continue|Read|Restore)/.test(b.innerText.trim())).at(-1).click());
  await p.waitFor('.bk-cmp');
  assert.match(await text(p, '.bk-cmp'), /Your own workouts/);
  await p.click('dialog .btn.primary'); await toast(p, 'Restored');
  const now = await saved(p);
  assert.deepEqual([now.custom, now.logs, now.plan], [D.custom, D.logs, D.plan]);
  await p.waitFor('.own-row'); assert.match(await text(p, '.own-row'), /Push day.*Fri/);
});

journey('markup in a name is only text', async (open) => {
  const p = await open('#/build');
  await p.type('#bd-name', '<img src=x onerror=boom()>');
  await p.tap(F('add')); await p.type('.bd-find input', '<b>Lift</b>'); await p.tap('.bd-own'); await p.click('.bd-form .btn.solid'); await p.click('dialog .btn.primary');
  await p.tap(F('save')); await at(p, '#/build/100/saved');
  assert.equal(await text(p, 'h1'), '<img src=x onerror=boom()>');
  for (const t of ['gym/100', 'plan']) { await p.goto(`${server.url}#/${t}`); await p.waitFor('main h1'); assert.equal(await p.evaluate(() => document.querySelectorAll('main img, main b b').length), 0); }
});

journey('it all works offline', async (open) => {
  const p = await open('#/overview');
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true)); await wait(800);
  await p.reload(); await p.waitFor('main h1');
  await p.setOffline(true);
  await p.goto(`${server.url}#/build`); await p.reload(); await p.waitFor('#bd-name');
  await p.type('#bd-name', 'Offline'); await p.tap(F('add')); await p.tap(item('Barbell bench press')); await p.click('dialog .btn.primary');
  await p.tap(F('save')); await at(p, '#/build/100/saved'); await p.click('.btn.huge'); await p.waitFor('.wk-focus h2');
  await p.setOffline(false);
  assert.equal((await saved(p)).custom[100].title, 'Offline');
});

journey('keyboard only, on a desktop', async (open) => {
  const p = await open('#/build', { width: 1280, height: 800, touch: false });
  const tabTo = async (ok) => { for (let i = 0; i < 60; i++) { await p.press('Tab'); if (await p.evaluate(ok)) return; } assert.fail('never reached'); };
  await tabTo(() => document.activeElement.id === 'bd-name'); await p.evaluate(() => 0);
  for (const c of 'Keys') await p.press(c);
  await tabTo(() => document.activeElement.type === 'search');
  await tabTo(() => document.activeElement.dataset.name === 'Barbell bench press'); await p.press('Enter');
  assert.equal(await p.evaluate(() => document.activeElement.dataset.name), 'Barbell bench press');
  await p.press('Tab'); await p.press('Enter');
  assert.equal((await names(p)).length, 2);
  await p.evaluate(() => { document.querySelector('main h1').focus(); });
  await tabTo(() => document.activeElement.dataset.f === 'down-0'); await p.press('Enter');
  assert.equal(await focused(p), 'up-1');
  await tabTo(() => document.activeElement.dataset.f === 'save'); await p.press('Enter');
  await at(p, '#/build/100/saved');
  assert.equal((await saved(p)).custom[100].title, 'Keys');
});

/* Run */

const total = jobs.length, started = Date.now(); let failed = 0;
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let job; (job = jobs.shift());) {
    const [name, fn] = job; pages.set(name, []);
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
