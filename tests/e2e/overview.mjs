// Overview and Edit plan: what each state shows, where links go, and that changing the plan or a backup is safe.
//   node tests/e2e/overview.mjs [port]
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../serve.mjs';
import { launch } from './browser.mjs';
import { emptyData } from '../../js/backup.js';
import { buildLog, logKey } from '../../js/training.js';
import { addDays } from '../../js/dates.js';

const TODAY = '2026-12-25'; // a Friday: Lower body B
const temp = await mkdtemp(path.join(os.tmpdir(), 'setform-overview-'));
const server = await startServer({ port: Number(process.argv[2] ?? 0) });
const browser = await launch();
const results = [];

function data(...logs) {
  const D = emptyData();
  for (const [date, pid, sets = 99] of logs) {
    const log = buildLog(D, date, pid, Date.parse(`${date}T09:00:00`));
    let n = 0;
    for (const e of log.ex) for (const r of e.rows) { r.r ||= String(e.min); r.ok = n++ < sets; }
    D.logs[logKey(date, pid)] = log;
  }
  return D;
}
async function open(hash, D, { init, at = `${TODAY}T10:00:00`, ...options } = {}) {
  const page = await browser.newPage({ width: 402, height: 874, touch: true, reducedMotion: true, ...options });
  await page.setClock(at);
  if (D) await page.addInitScript((d) => { if (!localStorage['setform.v2']) localStorage['setform.v2'] = JSON.stringify({ schema: 2, rev: 1, savedAt: '', data: d }); }, D);
  if (init) await page.addInitScript(init);
  await page.goto(server.url + hash);
  await page.waitFor('main h1');
  return page;
}
const saved = (page) => page.evaluate(() => JSON.parse(localStorage['setform.v2'] ?? 'null')?.data);
const text = (page, selector) => page.evaluate((s) => document.querySelector(s)?.innerText.replace(/\s+/g, ' ').trim(), selector);
const count = (page, selector) => page.evaluate((s) => document.querySelectorAll(s).length, selector);
const href = (page, selector) => page.evaluate((s) => document.querySelector(s)?.getAttribute('href'), selector);

const steps = {
  async 'nothing logged: honest zeros and a start button'() {
    const page = await open('#/overview');
    assert.equal(await text(page, 'h1'), 'Overview');
    assert.equal(await text(page, '.ov-go'), 'Start workout');
    assert.equal(await href(page, '.ov-go'), '#/gym/4');
    assert.match(await text(page, '.ov-today'), /Lower body B.*6 exercises, 18 sets/);
    assert.match(await text(page, '.ov-sums'), /Week streak 0 .*Gym days 0 of 4 Home days 0 of 3 Sets done 0/);
    assert.equal(await count(page, 'a.day'), 5, 'only today and earlier can be opened');
    assert.equal(await count(page, 'div.day.future'), 2);
    assert.equal(await count(page, '.wks-bar .disc'), 0);
    assert.equal(await saved(page), undefined, 'looking saves nothing');
    return page;
  },
  async 'start, resume and review'() {
    const page = await open('#/overview', data([TODAY, 4, 7]));
    assert.equal(await text(page, '.ov-go'), 'Resume workout');
    assert.match(await text(page, '.ov-facts'), /7 of 18 sets done/);
    await page.evaluate(async () => (await import('./js/store.js')).store.update((D) => { for (const e of D.logs['2026-12-25_4'].ex) for (const r of e.rows) r.ok = true; }));
    await page.waitFor(() => document.querySelector('.ov-go').innerText === 'Review workout');
    assert.match(await text(page, '.day.now'), /18 sets/);
    return page;
  },
  async 'a different workout started today comes first'() {
    const page = await open('#/overview', data([TODAY, 5, 3]));
    assert.equal(await href(page, '.ov-go'), '#/home/5');
    assert.equal(await href(page, '.ov-other a'), '#/gym/4');
    return page;
  },
  async 'a gym and home day counts once'() {
    const page = await open('#/overview', data(['2026-12-21', 0], ['2026-12-23', 2], ['2026-12-23', 3], ['2026-12-24', 3, 1], ['2026-12-15', 1], ['2026-12-16', 2], ['2026-12-17', 3]));
    assert.match(await text(page, '.ov-sums'), /Week streak 2 .*Gym days 3 of 4 Home days 1 of 3/);
    assert.match(await text(page, '.wks tbody tr'), /^This week 3 3 gym, 1 home/);
    assert.equal(await count(page, '.wks tbody tr:first-child .disc'), 3);
    assert.equal(await href(page, '.days li:nth-child(3) a'), '#/home/2?date=2026-12-23');
    assert.equal(await count(page, '.plate.on'), 3);
    return page;
  },
  async 'a day finished elsewhere shows on return'() {
    const page = await open('#/overview', data(['2026-12-21', 0]));
    assert.equal(await count(page, '.plate.on'), 1);
    await page.tap('.ov-go');
    await page.waitFor('.view-gym h1');
    await page.evaluate(async () => {
      const [{ store }, T] = await Promise.all([import('./js/store.js'), import('./js/training.js')]);
      store.update((D) => { const log = T.buildLog(D, '2026-12-25', 4, Date.now()); log.ex[0].rows[0].ok = true; D.logs['2026-12-25_4'] = log; });
    });
    await page.tap('[data-tab=overview]');
    await page.waitFor(() => document.querySelectorAll('.plate.on').length === 2);
    return page;
  },
  async 'typing without ticking is not training'() {
    const D = data([TODAY, 4, 0]);
    D.logs['2026-12-25_4'].ex[0].rows[0].k = '60';
    const page = await open('#/overview', D);
    assert.equal(await text(page, '.ov-go'), 'Start workout');
    assert.match(await text(page, '.ov-sums'), /Week streak 0 .*Gym days 0 of 4 .*Sets done 0/);
    assert.equal(await count(page, '.plate.on') + await count(page, '.wks-bar .disc'), 0);
    return page;
  },
  async 'streak: a gap, an unfinished week and New Year'() {
    const week = (monday, n = 3) => Array.from({ length: n }, (_, i) => [addDays(monday, i), i, 1]);
    const past = [...week('2026-12-07'), ...week('2026-12-21'), ...week('2026-12-28', 5)];
    for (const [at, extra, run, days] of [['2027-01-05', [], 2, 0], ['2027-01-06', week('2027-01-04'), 3, 3], ['2027-01-03', [], 2, 5]]) {
      const page = await open('#/overview', data(...past, ...extra), { at: `${at}T10:00:00` });
      assert.match(await text(page, '.ov-sums'), new RegExp(`Week streak ${run} `), at);
      assert.equal(await count(page, '.wks tbody tr:first-child .disc'), days, at);
      assert.equal(await count(page, '.wks tbody tr'), 8);
      await page.close();
    }
  },
  async 'clock changes and time zones do not move a day'() {
    const D = data(['2026-03-27', 4, 1], ['2026-03-28', 5, 1], ['2026-03-29', 6, 1]);
    for (const [timezone, at, today, sums] of [
      ['Europe/London', '2026-03-29T00:30:00Z', 'Sunday 29 March 2026', /streak 1 .*Gym days 1 of 4 Home days 2 of 3/],
      ['Europe/London', '2026-03-29T22:30:00Z', 'Sunday 29 March 2026', /streak 1 .*Gym days 1 of 4 Home days 2 of 3/],
      ['Europe/London', '2026-03-29T23:30:00Z', 'Monday 30 March 2026', /streak 1 .*Gym days 0 of 4 Home days 0 of 3/],
      ['Pacific/Auckland', '2026-03-28T12:00:00Z', 'Sunday 29 March 2026', /streak 1 .*Gym days 1 of 4 Home days 2 of 3/],
    ]) {
      const page = await open('#/overview', D, { timezone, at });
      assert.equal(await text(page, '.ov-when p'), today, at);
      assert.match(await text(page, '.ov-sums'), sums, at);
      await page.close();
    }
  },
  async 'new bests: load first, then reps, never a first session'() {
    const D = data(['2026-11-23', 0, 2], ['2026-12-07', 0, 2], ['2026-12-08', 1, 3]);
    const set = (date, ...sets) => sets.forEach(([k, r], i) => Object.assign(D.logs[`${date}_0`].ex[0].rows[i], { k: String(k), r: String(r) }));
    set('2026-11-23', [60, 8], [62.5, 6]); set('2026-12-07', [60, 12], [62.5, 6]);
    let page = await open('#/overview', D);
    assert.equal(await count(page, '.best'), 0, 'more reps with less weight is not a best');
    await page.close();
    Object.assign(D.logs, data(['2026-12-14', 0, 2]).logs);
    set('2026-12-14', [62.5, 7], [60, 8]);
    page = await open('#/overview', D);
    assert.equal(await count(page, '.best'), 1);
    assert.match(await text(page, '.best'), /Barbell bench press 62\.5 kg × 7 14 Dec, was 62\.5 kg × 6/);
    return page;
  },
  async 'works without WebGL'() {
    const page = await open('#/overview', data([TODAY, 4, 2]), { init: () => { HTMLCanvasElement.prototype.getContext = () => null; } });
    await page.waitFor('.stage-art svg');
    await page.tap('.ov-go');
    await page.waitFor('.view-gym h1');
    return page;
  },
  async 'swapping days: always seven workouts, history untouched, undo'() {
    const page = await open('#/plan', data(['2026-12-21', 0], [TODAY, 4, 3]));
    const before = await saved(page);
    await page.evaluate(() => { const s = document.querySelector('.pw select'); s.focus(); s.value = '5'; s.dispatchEvent(new Event('change', { bubbles: true })); });
    let now = await saved(page);
    assert.deepEqual(now.plan, [5, 1, 2, 3, 4, 0, 6]);
    assert.deepEqual(now.logs, before.logs);
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('.pw-row')].map((r) => r.dataset.kind[0]).join('')), 'hghgggh');
    assert.match(await text(page, '.toast'), /Monday is now Home full body\. Saturday is Upper body A\./);
    await page.tap('.toast-act');
    now = await saved(page);
    assert.deepEqual(now.plan, before.plan);
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Monday workout');
    return page;
  },
  async 'sound setting, and Back to Overview'() {
    const page = await open('#/plan', data());
    await page.tap('#plan-sound');
    assert.equal((await saved(page)).sound, false);
    await page.tap('.plan-back');
    await page.waitFor('.view-overview h1');
    return page;
  },
  async 'backups: download, reject, preview, replace, undo'() {
    const page = await open('#/plan', data(['2026-12-21', 0]));
    const mine = (await saved(page)).logs;
    const file = await page.download(() => page.tap('.bk-pair .btn', { text: 'Download file' }));
    assert.equal(file.name, `setform-backup-${TODAY}.json`);
    assert.deepEqual(JSON.parse(file.text).data.logs, mine);
    const upload = async (name, body) => { const f = path.join(temp, name); await writeFile(f, body); await page.setFiles('#backup input[type=file]', f); };
    await upload('cut.json', file.text.slice(0, 200));
    await page.waitFor(() => /Nothing on this device has changed/.test(document.querySelector('.bk-error').textContent));
    assert.deepEqual((await saved(page)).logs, mine);
    const other = JSON.stringify({ setform: 1, data: { ...data(['2026-12-14', 0], ['2026-12-15', 1]), later: 7 } });
    await upload('other.json', other);
    await page.waitFor('dialog .bk-cmp');
    await page.tap('dialog .btn', { text: 'Cancel' });
    await page.waitFor(() => !document.querySelector('dialog'));
    assert.deepEqual((await saved(page)).logs, mine);
    await upload('other.json', other);
    await page.waitFor('dialog .bk-cmp');
    await page.tap('dialog .btn', { text: 'Replace records' });
    const now = await saved(page);
    assert.deepEqual([Object.keys(now.logs).length, now.later], [2, 7]);
    await page.tap('.toast-act');
    assert.deepEqual((await saved(page)).logs, mine);
    return page;
  },
  async 'every size: no sideways scroll, start button clear of the tabs'() {
    for (const [width, height] of [[320, 640], [360, 740], [390, 844], [402, 874], [430, 932], [874, 402], [820, 1180], [1000, 720], [1280, 800], [1440, 900]]) {
      const page = await open('#/overview', data([TODAY, 2, 4]), { width, height, touch: width < 1000 });
      const got = await page.evaluate(() => {
        const box = (s) => document.querySelector(s).getBoundingClientRect(), title = document.createRange(), wide = document.documentElement;
        title.selectNodeContents(document.querySelector('.ov-title'));
        return { over: wide.scrollWidth - wide.clientWidth, go: box('.ov-go').bottom, end: innerWidth < 1000 ? box('.nav').top : innerHeight, title: title.getBoundingClientRect().right - box('.ov-today').right,
          small: [...document.querySelectorAll('main a, main summary')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.height < 43.5 || r.width < 43.5); }).map((e) => e.innerText) };
      });
      const at = `${width} × ${height}`;
      assert.ok(got.over <= 0, `${at} scrolls sideways by ${got.over}`);
      assert.ok(got.go <= got.end, `${at}: button ends at ${got.go}, tabs start at ${got.end}`);
      assert.ok(got.title <= 1, `${at}: title sticks out by ${got.title}`);
      assert.deepEqual(got.small, [], at);
      await page.close();
    }
  },
};

try {
  await Promise.all(Object.entries(steps).map(async ([name, run]) => {
    try {
      const page = await run();
      if (page) assert.deepEqual(page.errors, [], 'no errors in the console');
      results.push(true); console.log(`ok    ${name}`);
    } catch (e) { results.push(false); console.error(`FAIL  ${name}\n      ${e.stack}`); }
  }));
} finally {
  await browser.close(); await server.close();
  await rm(temp, { recursive: true, force: true });
}
console.log(`${results.filter(Boolean).length} of ${results.length} passed`);
process.exitCode = results.every(Boolean) ? 0 : 1;
