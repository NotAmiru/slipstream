// Layout and accessibility checks on every screen and main state, at every size, light and dark.
//   node tests/e2e/layout.mjs      (starts several browsers and splits the work between them)
// Optional: ONLY=gym-rest,food  SIZES=402x874,360x780  SCHEMES=dark  SHOTS=folder  PORT=8123  PASSES=main,wide-font  WORKERS=8
import { fork } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { inflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { startServer } from '../serve.mjs';
import { launch } from './browser.mjs';
import { addDays, dayIndex } from '../../js/dates.js';
import { WORKOUTS } from '../../js/programme.js';
import { buildLog, logKey, setDay } from '../../js/training.js';
import { emptyData } from '../../js/store.js';
import { exportText } from '../../js/backup.js';
import { libraryEntry, saveWorkout, typedEntry } from '../../js/custom.js';
import { MEALS } from '../../js/meals.js';

const list = (v, all) => (process.env[v] ? process.env[v].split(',') : all);
const TODAY = '2026-12-25', NOW = `${TODAY}T10:00:00`; // a Friday: Lower body B
const SIZES = [[320, 640], [360, 780], [390, 844], [402, 874], [430, 932], [874, 402], [820, 1180], [1000, 720], [1280, 800], [1440, 900], [1920, 1080], [2560, 1440]]
  .filter(([w, h]) => list('SIZES', [`${w}x${h}`]).includes(`${w}x${h}`));
const SCHEMES = list('SCHEMES', ['light', 'dark']);
const SHOTS = process.env.SHOTS;

/* Disposable data */

function seeded() {
  const D = emptyData();
  for (let i = 60; i >= 1; i--) {
    if (i % 5 === 0 || i % 11 === 0) continue;
    const day = addDays(TODAY, -i), pid = D.plan[dayIndex(day)], log = buildLog(D, day, pid, Date.parse(`${day}T18:00`));
    log.ex.forEach((e, j) => e.rows.forEach((r) => {
      if (WORKOUTS[pid].kind === 'gym' && !e.time && !r.k) r.k = String(20 + j * 5);
      r.r = String(i % 2 ? e.max : e.max - 1); r.ok = true;
    }));
    D.logs[logKey(day, pid)] = log;
  }
  for (let i = 56; i >= 0; i -= 6) D.body[addDays(TODAY, -i)] = { k: (82.4 - (56 - i) * 0.05).toFixed(1), fat: i % 12 ? '' : '19.4' };
  Object.assign(D.profile, { ft: '5', inch: '10', dob: '1990-05-14' });
  D.stars = [MEALS[0].id, MEALS[3].id];
  return D;
}
/** Seeded, with the first n sets of a workout ticked. */
function during(pid, n, date = TODAY) {
  const D = seeded(), log = buildLog(D, date, pid, Date.parse(NOW) - 40 * 60000);
  let left = n;
  for (const e of log.ex) for (const r of e.rows) if (left-- > 0) { r.k ||= WORKOUTS[pid].kind === 'gym' && !e.time ? '102.5' : ''; r.r ||= String(e.max); r.ok = true; }
  if (left >= 0) log.ended = Date.parse(NOW) - 60000;
  D.logs[logKey(date, pid)] = log;
  return D;
}
const timer = (D, pid, extra) => {
  const key = logKey(TODAY, pid);
  D.timer = { v: 2, kind: 'rest', key, ex: 0, set: 0, name: D.logs[key].ex[extra.ex ?? 0].n, side: 1, sides: 1, halfway: false, total: 180, end: Date.parse(NOW) + 150000, ...extra };
  return D;
};
const unverified = MEALS.map((m) => ({ id: m.id, i: m.swaps.findIndex((s) => !s.n) + 1 })).find((x) => x.i > 0);
const swapped = () => { const D = seeded(); D.mealSwaps = { [unverified.id]: unverified.i }; return D; };

/** Workouts of the user's own, with names as long as they can be. */
const SLED = typedEntry('Sled push', { weighted: true });
const PUSH = { title: 'Push day', kind: 'gym', warmup: '5 minutes on the bike.', exercises: [...['Barbell bench press', 'Lying dumbbell triceps extension', 'Plank'].map(libraryEntry), SLED, typedEntry('Copenhagen hold', { time: true, each: true })] };
const LONG = { title: 'Heavy chest, shoulders and triceps night', kind: 'gym', warmup: '', exercises: [typedEntry('Single-arm half-kneeling landmine press with', { weighted: true, each: true }), libraryEntry('Deadlift')] };
const WORD = { title: 'Pneumonoultramicroscopicsilicovolcanocon', kind: 'home', warmup: '', exercises: [libraryEntry('Push-up')] };
function own(day) {
  const D = seeded();
  for (const w of [PUSH, LONG, WORD]) saveWorkout(D, w, { now: 5 });
  setDay(D, dayIndex(TODAY), day ?? 100);
  return D;
}
const drafted = () => { const D = own(); D.builds = { new: { ...structuredClone(PUSH), title: 'Shoulders and triceps' } }; return D; }; // a name field scrolls when the name is longer than a small phone

const tap = (selector, options) => (page) => page.click(selector, options);
const SCREENS = {
  overview: '#/overview', gym: '#/gym', home: '#/home', food: '#/food', meal: `#/food/${MEALS[0].id}`, body: '#/body', history: '#/history', plan: '#/plan',
};
/** { name, data, hash, act, sheet } */
const STATES = [
  ...Object.entries(SCREENS).map(([name, hash]) => ({ name: `empty-${name}`, data: emptyData, hash })),
  ...Object.entries(SCREENS).map(([name, hash]) => ({ name, data: seeded, hash })),
  { name: 'exercise', data: seeded, hash: `#/history/${encodeURIComponent('Barbell bench press')}` },
  { name: 'exercise-hold', data: seeded, hash: `#/history/${encodeURIComponent('Side plank, each side')}` },
  { name: 'history-open', data: seeded, hash: '#/history', act: tap('.workout summary') },
  { name: 'gym-rest', data: () => timer(during(4, 2), 4, {}), hash: '#/gym/4' },
  { name: 'gym-rest-over', data: () => timer(during(4, 2), 4, { end: Date.parse(NOW) + 900 }), hash: '#/gym/4', act: (p) => p.waitFor('[data-mode="over"]') },
  { name: 'gym-long-name', data: () => { const D = seeded(); D.logs[logKey(TODAY, 3)] = Object.assign(buildLog(D, TODAY, 3, Date.parse(NOW)), { ex: buildLog(D, TODAY, 3, Date.parse(NOW)).ex.map((e, i) => (i ? e : { ...e, n: 'Overhead cable triceps extension', rows: Array.from({ length: 6 }, (_, x) => ({ k: '102.5', r: '12', ok: x < 2 })) })) }); return D; }, hash: '#/gym/3' },
  { name: 'gym-swapped', data: () => { const D = during(3, 0); D.logs[logKey(TODAY, 3)].ex[0] = { n: 'Lying dumbbell triceps extension', min: 10, max: 15, time: false, rows: [{ k: '7.5', r: '10', ok: false }, { k: '7.5', r: '10', ok: false }] }; return D; }, hash: '#/gym/3' },
  { name: 'gym-heavy', data: () => { const D = during(4, 1); D.logs[logKey(TODAY, 4)].ex[0].rows.forEach((x) => { x.k = '247.5'; x.r = '12'; }); return D; }, hash: '#/gym/4' },
  { name: 'home-hold', data: () => timer(during(2, 9), 2, { kind: 'hold', ex: 3, set: 0, sides: 2, total: 40, end: Date.parse(NOW) + 35000 }), hash: '#/home/2' },
  { name: 'home-side-two', data: () => timer(during(2, 9), 2, { kind: 'hold', ex: 3, set: 0, sides: 2, total: 40, end: Date.parse(NOW) + 900 }), hash: '#/home/2', act: (p) => p.waitFor('[data-mode="side"]') },
  { name: 'home-timed', data: seeded, hash: '#/home/2' },
  { name: 'keyboard', data: () => timer(during(4, 2), 4, {}), hash: '#/gym/4', act: (p) => p.evaluate(() => document.querySelector('[data-f^="r-"]').focus()), keyboard: true },
  { name: 'dock', data: () => timer(during(4, 2), 4, {}), hash: '#/food' },
  { name: 'dock-hold', data: () => timer(during(2, 9), 2, { kind: 'hold', ex: 3, set: 0, sides: 2, total: 40, end: Date.parse(NOW) + 35000 }), hash: '#/history' },
  { name: 'gym-done', data: () => during(4, 99), hash: '#/gym/4' },
  { name: 'overview-resume', data: () => timer(during(4, 7), 4, { ex: 2 }), hash: '#/overview' },
  { name: 'overview-done', data: () => during(4, 99), hash: '#/overview' },
  { name: 'backdated', data: seeded, hash: `#/gym/3?date=${addDays(TODAY, -1)}` },
  { name: 'gym-error', data: seeded, hash: '#/gym/4', act: async (p) => { await p.evaluate(() => { const k = document.querySelector('[data-f^="k-"]'); k.value = 'x'; k.dispatchEvent(new Event('input')); }); await p.click('[data-f="main"]'); await p.evaluate(() => document.activeElement.blur()); } },
  { name: 'toast-undo', data: () => timer(during(4, 3), 4, { set: 2 }), hash: '#/gym/4', act: async (p) => { await p.click('[data-f="set-0-2"], [data-f="prev"], [data-f="list-0"]'); await p.evaluate(() => { if (!document.querySelector('[data-f="rem-0"]')) document.querySelector('[data-f="prev"]').click(); document.querySelector('[data-f="rem-0"]').click(); }); await p.waitFor('.toast'); } },
  { name: 'toast-cleared', data: () => during(4, 2), hash: '#/gym/4', act: async (p) => { if (await p.evaluate(() => innerWidth < 1000)) await p.click('[data-f="list"]'); await p.click('[data-f="clear"]'); await p.waitFor('.toast'); } },
  { name: 'body-toast', data: seeded, hash: '#/body', act: async (p) => { await p.type('.body-add [name="k"]', '81.6'); await p.press('Enter'); } },
  { name: 'body-error', data: seeded, hash: '#/body', act: tap('.body-add .btn.primary') },
  { name: 'food-filtered', data: seeded, hash: '#/food', act: (p) => p.evaluate(() => { const s = document.querySelectorAll('.food-bar select'); for (const [el, v] of [[s[0], 'Breakfast'], [s[1], s[1].options[4].value]]) { el.value = v; el.dispatchEvent(new Event('change')); } }) },
  { name: 'food-no-saved', data: emptyData, hash: '#/food', act: tap('.food-bar button') },
  { name: 'meal-unverified', data: swapped, hash: `#/food/${unverified.id}` },
  { name: 'food-unverified', data: swapped, hash: '#/food' },
  { name: 'banners', data: seeded, hash: '#/overview', raw: '{broken', act: async (p) => { await p.setOffline(true); await p.waitFor(() => document.querySelectorAll('.banner').length > 1); } },
  { name: 'sheet-swap', data: seeded, hash: '#/gym/4', act: tap('[data-f="swap-0"]'), sheet: true },
  { name: 'sheet-how-to', data: seeded, hash: '#/gym/4', act: tap('[data-f="how-0"]'), sheet: true },
  { name: 'sheet-list', data: () => during(4, 5), hash: '#/gym/4', act: tap('[data-f="list"]'), sheet: true, below: 1000 },
  { name: 'sheet-warm-up', data: seeded, hash: '#/gym/4', act: tap('[data-f="warm"]'), sheet: true, below: 1000 },
  { name: 'sheet-day', data: seeded, hash: '#/gym/4', act: tap('[data-f="day"]'), sheet: true },
  { name: 'sheet-confirm', data: seeded, hash: '#/body', act: tap('.checkin .iconbtn[aria-label^="Delete"]'), sheet: true },
  { name: 'sheet-check-in', data: seeded, hash: '#/body', act: tap('.checkin .iconbtn[aria-label^="Edit"]'), sheet: true },
  { name: 'sheet-paste', data: seeded, hash: '#/plan', act: tap('.bk-pair .btn', { text: 'Paste text' }), sheet: true },
  {
    name: 'sheet-import', data: seeded, hash: '#/plan', sheet: true, after: '.bk-pair',
    act: async (p) => {
      await p.click('.bk-pair .btn', { text: 'Paste text' });
      await p.evaluate((t) => { document.querySelector('dialog textarea').value = t; }, exportText(during(2, 5)));
      await p.click('dialog .btn.primary'); await p.waitFor('dialog .bk-cmp');
    },
  },
  { name: 'build-empty', data: emptyData, hash: '#/build' },
  { name: 'build', data: drafted, hash: '#/build' },
  { name: 'build-open', data: drafted, hash: '#/build', act: async (p) => { await p.click('[data-f="ex-1"]'); await p.evaluate(() => document.querySelector('.bd-edit').scrollIntoView({ block: 'center' })); } },
  { name: 'build-own-exercise', data: drafted, hash: '#/build', act: async (p) => { await p.click('[data-f="ex-3"]'); await p.evaluate(() => document.querySelector('.bd-edit').scrollIntoView({ block: 'center' })); } },
  { name: 'build-errors', data: emptyData, hash: '#/build', act: async (p) => { await p.click('[data-f="save"]'); await p.evaluate(() => document.activeElement.blur()); } },
  { name: 'build-edit', data: () => own(), hash: '#/build/100' },
  { name: 'build-removed', data: drafted, hash: '#/build', act: async (p) => { await p.click('[data-f="ex-1"]'); await p.click('[data-f="remove-1"]'); await p.waitFor('.toast'); } },
  { name: 'build-missing', data: emptyData, hash: '#/build/555' },
  { name: 'build-saved', data: () => own(), hash: '#/build/100/saved' },
  { name: 'build-saved-long', data: () => own(), hash: '#/build/101/saved' },
  { name: 'build-saved-word', data: () => own(), hash: '#/build/102/saved' },
  { name: 'sheet-build-add', data: drafted, hash: '#/build', act: tap('[data-f="add"]'), sheet: true, below: 1400 },
  { name: 'sheet-build-own', data: drafted, hash: '#/build', act: async (p) => { await p.click('[data-f="add"]'); await p.type('.bd-find input', 'wood chop'); await p.click('.bd-own'); }, sheet: true, below: 1400 },
  { name: 'build-own-form', data: drafted, hash: '#/build', act: async (p) => { if (await p.evaluate(() => innerWidth >= 1400)) await p.click('.bd-own'); } },
  { name: 'sheet-build-copy', data: () => own(), hash: '#/build', act: tap('[data-f="copy"]'), sheet: true },
  { name: 'plan-own', data: drafted, hash: '#/plan' },
  { name: 'gym-own', data: () => own(), hash: '#/gym/100' },
  { name: 'gym-own-long', data: () => own(), hash: '#/gym/101' },
  { name: 'home-own-word', data: () => own(), hash: '#/home/102' },
  { name: 'sheet-list-own', data: () => own(), hash: '#/gym/101', act: tap('[data-f="list"]'), sheet: true, below: 1000 },
  { name: 'overview-own', data: () => own(), hash: '#/overview' },
  { name: 'overview-own-long', data: () => own(101), hash: '#/overview' },
  { name: 'overview-own-word', data: () => own(102), hash: '#/overview' },
].filter((s) => list('ONLY', [s.name]).includes(s.name));

/* Checks, run inside the page. Each returns readable problems. */

function audit({ contrast, zoomed, roomy }) {
  for (const a of document.getAnimations()) try { a.finish(); } catch { /* endless */ }
  const out = [], add = (rule, text) => out.push(`${rule}: ${text}`);
  const dialog = [...document.querySelectorAll('dialog[open]')].at(-1), scope = dialog ?? document.body;
  const clean = (s) => (s ?? '').replace(/\s+/g, ' ').trim();
  const id = (el) => `<${el.localName}${el.classList.length ? `.${[...el.classList].join('.')}` : ''}> "${clean(el.innerText || el.getAttribute?.('aria-label') || el.value).slice(0, 40)}"`;
  const shown = (el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !el.closest('.sr, .skip') && !clippedAway(el);
  // Line clamping and ellipses are deliberate, and so is a heading kept only for screen readers.
  const clippedAway = (el) => { for (let p = el; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).clipPath !== 'none' && p.offsetWidth <= 1) return true; return false; };
  const shrink = (r, x, y) => ({ left: r.left + x, right: r.right - x, top: r.top + y, bottom: r.bottom - y });
  const meets = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const all = [...scope.querySelectorAll('*')].filter((el) => shown(el));

  // Sideways scrolling
  const root = document.documentElement;
  if (root.scrollWidth > innerWidth) add('scroll', `page is ${root.scrollWidth}px wide in ${innerWidth}`);
  for (const el of all) if (/auto|scroll/.test(getComputedStyle(el).overflowX) && !(el.matches('.wk-sets ol') && (roomy || el.children.length > 3)) && el.scrollWidth > el.clientWidth + 1 && el.localName !== 'textarea') add('scroll', `${id(el)} scrolls sideways`);

  // Lines of text, as drawn
  const cutOnPurpose = '.warm-line, .meal-desc, .t-info span, select, option, textarea';
  const lines = [];
  for (const el of all) {
    const own = [...el.childNodes].filter((n) => n.nodeType === 3 && clean(n.data));
    if (!own.length || el.matches('option, optgroup')) continue;
    for (const n of own) {
      const range = document.createRange(); range.selectNodeContents(n);
      const size = parseFloat(getComputedStyle(el).fontSize);
      for (const r of range.getClientRects()) {
        if (r.width < 1) continue;
        const clamp = el.closest(cutOnPurpose)?.getBoundingClientRect();
        const pane = el.closest('.sheet-body, .food-list > .meals, .bd-side .bd-results, .wk-sets ol'), view = pane && getComputedStyle(pane).overflowY === 'auto' && pane.getBoundingClientRect();
        if (view && pane.matches('ol') && ((roomy || pane.children.length > 3) && (r.left < view.left || r.right > view.right))) continue;
        if (view && (r.top + r.bottom < view.top * 2 || r.top + r.bottom > view.bottom * 2)) continue; // scrolled out of its own pane
        if (clamp && (r.top + r.bottom > clamp.bottom * 2 || r.left > clamp.right)) continue;
        // Capital height only, so tight display lines are judged by their ink.
        const mid = (r.top + r.bottom) / 2, half = Math.min(r.height / 2, size * 0.36);
        lines.push({ el, left: r.left + 1, right: r.right - 1, top: mid - half, bottom: mid + half });
      }
    }
  }
  for (const l of lines) {
    if (l.el.closest(cutOnPurpose)) continue;
    if (l.left < -1 || l.right > innerWidth + 1) add('clipped', `${id(l.el)} runs off the screen`);
    for (let p = l.el; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (/auto|scroll/.test(s.overflowX + s.overflowY) && !p.matches('.wk-sets ol')) break; // cut only until it is scrolled
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const b = p.getBoundingClientRect();
      if (l.left < b.left - 1 || l.right > b.right + 1) add('clipped', `${id(l.el)} is cut by ${id(p)}`);
      if (s.overflowY === 'hidden' && (l.top < b.top - 1 || l.bottom > b.bottom + 1)) add('clipped', `${id(l.el)} is cut by ${id(p)}`);
    }
  }
  const fixed = (el) => el.closest('.nav, .dock, .toasts, dialog, .food-bar, .bd-foot')?.className;
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    const a = lines[i], b = lines[j];
    if (a.el === b.el || fixed(a.el) !== fixed(b.el) || !meets(a, b)) continue;
    add('overlap', `${id(a.el)} and ${id(b.el)}`);
  }

  // Controls
  const controls = all.filter((el) => el.matches('a[href], button, input, select, textarea, summary, [role=slider]'));
  const box = (el) => {
    const label = el.matches('input[type=radio], input[type=checkbox], .fctl select, .wk-stepper input') && el.closest('label');
    const r = (label || el).getBoundingClientRect();
    const after = getComputedStyle(el, '::after'); // a stretched link covers its positioned parent
    return after.position === 'absolute' && after.inset === '0px' && el.localName === 'a' ? el.closest('li, .card').getBoundingClientRect() : r;
  };
  // Parts of a scrolling pane that are out of sight for now are not on top of anything.
  const inView = (el) => { const pane = el.closest('.sheet-body, .food-list > .meals, .bd-side .bd-results, .wk-sets ol'), b = pane && getComputedStyle(pane).overflowY === 'auto' && pane.getBoundingClientRect(), r = el.getBoundingClientRect(); return !b || (r.top >= b.top - 1 && r.bottom <= b.bottom + 1 && r.left >= b.left - 1 && r.right <= b.right + 1); };
  const boxes = controls.filter(inView).map((el) => ({ el, ...shrink(box(el), 0, 0) }));
  for (const b of boxes) {
    const w = b.right - b.left, h = b.bottom - b.top;
    const least = zoomed ? 24 : 43.9; // at 200% zoom a CSS pixel is twice the size
    if (w < least || h < least) add('target', `${id(b.el)} is ${w.toFixed(1)} × ${h.toFixed(1)}`);
    if (b.left < -1 || b.right > innerWidth + 1) add('clipped', `${id(b.el)} runs off the screen`);
    if (b.el.matches('button, a') && !b.el.matches('.wk-chip, .wk-steps button') && b.el.scrollWidth > b.el.clientWidth + 1 && getComputedStyle(b.el).display !== 'inline') add('clipped', `${id(b.el)} content is ${b.el.scrollWidth - b.el.clientWidth}px too wide`);
    if (b.el.matches('input:not([type=checkbox], [type=radio], [type=file]), select, textarea') && parseFloat(getComputedStyle(b.el).fontSize) < 16) add('input', `${id(b.el)} text is under 16px`);
    if (b.el.matches('input[type=text]') && b.el.scrollWidth > b.el.clientWidth + 1) add('clipped', `${id(b.el)} value "${b.el.value}" does not fit`);
  }
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    if (a.el.contains(b.el) || b.el.contains(a.el) || fixed(a.el) !== fixed(b.el)) continue;
    if (a.el.matches('.meal h2 a') || b.el.matches('.meal h2 a')) continue; // the save button sits on the stretched link by design
    if (meets(shrink(a, 1, 1), b)) add('overlap', `controls ${id(a.el)} and ${id(b.el)}`);
  }

  // The equipment is decoration: hidden from assistive tech, with everything it shows written out
  for (const c of document.querySelectorAll('canvas')) if (!c.closest('[aria-hidden="true"]')) add('stage', 'the canvas is not hidden from assistive tech');
  if (!dialog && document.body.classList.contains('has-stage')) {
    const words = clean(document.querySelector('#main').textContent), tab = document.body.dataset.tab;
    if (tab === 'overview' && document.querySelectorAll('.day').length !== 7) add('stage', 'the week on the bar is not listed as seven days');
    const plates = document.querySelector('.wk-plates:not([hidden])');
    if (plates && !clean(plates.textContent)) add('stage', 'the plates are not described in words');
    if (document.querySelector('.view[data-timing="rest"], .view[data-timing="hold"]') && !document.querySelector('[role=timer]')) add('stage', 'the ring has no timer in text');
    if (!words) add('stage', 'no text beside the equipment');
  }

  // Names and headings
  for (const el of controls) {
    const by = el.getAttribute('aria-labelledby');
    const name = clean(el.getAttribute('aria-label') || (by && document.getElementById(by)?.textContent) || [...(el.labels ?? [])].map((l) => l.textContent).join(' ') || (el.matches('input, select, textarea') ? '' : el.textContent));
    if (!name) add('name', `${id(el)} has no accessible name`);
  }
  for (const el of all) if (el.matches('svg:not([aria-hidden="true"]):not([role])') && !el.closest('[aria-hidden="true"], [role=img]')) add('name', `an svg in ${id(el.parentElement)} is neither named nor hidden`);
  const heads = [...document.querySelectorAll('#main :is(h1, h2, h3, h4)')].filter((el) => el.checkVisibility());
  if (heads.filter((x) => x.localName === 'h1').length !== 1) add('heading', `${heads.filter((x) => x.localName === 'h1').length} h1 elements`);
  heads.reduce((was, el) => {
    const n = Number(el.localName[1]);
    if (n > was + 1) add('heading', `${id(el)} skips a level`);
    if (!clean(el.textContent)) add('heading', 'an empty heading');
    return n;
  }, 0);
  const ids = [...document.querySelectorAll('[id]')].map((e) => e.id), twice = ids.find((x, i) => ids.indexOf(x) !== i);
  if (twice) add('name', `duplicate id ${twice}`);
  if (contrast) colours();
  return [...new Set(out)];

  function colours() {
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const cache = new Map();
    const parse = (c) => {
      if (!cache.has(c)) { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data; cache.set(c, [r, g, b, a / 255]); }
      return cache.get(c);
    };
    const over = ([r, g, b, a], under) => [r, g, b].map((v, i) => v * a + under[i] * (1 - a));
    const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    /** Every colour that can lie behind an element, painted from the page upwards. */
    const behind = (el, self = true) => {
      const chain = [];
      for (let p = self ? el : el.parentElement; p; p = p.parentElement) chain.unshift(p);
      let under = [parse(getComputedStyle(document.documentElement).backgroundColor).slice(0, 3)];
      for (const p of chain) for (const pseudo of [null, '::before']) {
        const s = getComputedStyle(p, pseudo);
        if (pseudo && (s.content === 'none' || s.position !== 'absolute' || parseFloat(s.height) < p.clientHeight * 0.8 || parseFloat(s.width) < p.clientWidth * 0.5)) continue;
        const layers = s.backgroundImage.includes('gradient') ? s.backgroundImage.match(/(rgba?|color)\([^()]*\)/g) ?? [] : [];
        if (layers.length) under = layers.flatMap((c) => under.map((u) => over(parse(c), u)));
        else if (parse(s.backgroundColor)[3]) under = under.map((u) => over(parse(s.backgroundColor), u));
      }
      return under;
    };
    const opacity = (el) => { let o = 1; for (let p = el; p; p = p.parentElement) o *= Number(getComputedStyle(p).opacity); return o; };
    const worst = (color, el, self, o = 1) => Math.min(...behind(el, self).map((b) => ratio(over([...parse(color).slice(0, 3), parse(color)[3] * o], b), b)));
    for (const el of new Set(lines.map((l) => l.el))) {
      if (el.closest(':disabled, svg')) continue;
      const s = getComputedStyle(el), size = parseFloat(s.fontSize), need = size >= 24 || (size >= 18.66 && s.fontWeight >= 700) ? 3 : 4.5;
      const got = worst(s.color, el, true, opacity(el));
      if (got < need) add('contrast', `${id(el)} is ${got.toFixed(2)}, needs ${need}`);
    }
    for (const t of scope.querySelectorAll('svg text')) if (shown(t)) {
      const got = worst(getComputedStyle(t).fill, t.closest('svg').parentElement, true);
      if (got < 4.5) add('contrast', `chart label "${t.textContent}" is ${got.toFixed(2)}`);
    }
    for (const el of controls) {
      const s = getComputedStyle(el);
      if (el.matches('input:not([type=radio], [type=checkbox]), select, textarea') && s.opacity !== '0' && !(el.closest('[data-ok="true"]'))) {
        const got = worst(s.borderTopColor, el, false);
        if (got < 3) add('contrast', `the edge of ${id(el)} is ${got.toFixed(2)}, needs 3`);
      }
      const ico = el.querySelector(':scope > svg');
      if (ico && !el.matches(':disabled')) {
        const block = el.matches('.nav [aria-current]') && getComputedStyle(el, '::before').backgroundColor;
        const got = block ? ratio(parse(getComputedStyle(ico).color).slice(0, 3), parse(block).slice(0, 3)) : worst(getComputedStyle(ico).color, el, true, opacity(ico));
        if (got < 3) add('contrast', `the icon in ${id(el)} is ${got.toFixed(2)}, needs 3`);
      }
    }
  }
}

/* Words over the equipment, judged by the pixels really behind them */

function pixels(png) {
  const w = png.readUInt32BE(16), h = png.readUInt32BE(20), n = png[25] === 6 ? 4 : 3, data = [];
  for (let at = 8; at < png.length;) { const size = png.readUInt32BE(at); if (png.toString('latin1', at + 4, at + 8) === 'IDAT') data.push(png.subarray(at + 8, at + 8 + size)); at += size + 12; }
  const raw = inflateSync(Buffer.concat(data)), row = w * n, out = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) {
    const kind = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const a = x >= n ? out[y * row + x - n] : 0, b = y ? out[(y - 1) * row + x] : 0, c = x >= n && y ? out[(y - 1) * row + x - n] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      out[y * row + x] = raw[y * (row + 1) + 1 + x] + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][kind];
    }
  }
  return (x, y) => { const i = Math.min(h - 1, Math.max(0, y)) * row + Math.min(w - 1, Math.max(0, x)) * n; return [out[i], out[i + 1], out[i + 2]]; };
}
const light = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
function overStage() {
  const stage = document.querySelector('#stage:not([hidden])')?.getBoundingClientRect();
  if (!stage || !document.querySelector('#stage canvas')) return [];
  const out = [];
  for (const el of document.querySelectorAll('#main *, #banners *')) {
    if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || el.closest('.sr') || el.getBoundingClientRect().width <= 1) continue;
    const s = getComputedStyle(el);
    for (const n of el.childNodes) if (n.nodeType === 3 && n.data.trim()) {
      const range = document.createRange(); range.selectNodeContents(n);
      for (const r of range.getClientRects()) {
        const half = Math.min(r.height / 2, parseFloat(s.fontSize) * 0.36), mid = (r.top + r.bottom) / 2;
        const box = { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(mid - half), b: Math.round(mid + half) };
        if (box.b < stage.top || box.t > stage.bottom || box.r < stage.left || box.l > stage.right || box.t < 0 || box.b > innerHeight) continue;
        const under = [...document.querySelectorAll('.nav, .toast, .dock > *')].some((bar) => { const b = bar.getBoundingClientRect(); return box.b > b.top && box.t < b.bottom && box.r > b.left && box.l < b.right; });
        if (under) continue; // covered only until the page is scrolled or the toast goes
        const size = parseFloat(s.fontSize);
        out.push({ ...box, text: n.data.trim().slice(0, 30), color: s.color.match(/[\d.]+/g).slice(0, 3).map(Number), need: size >= 24 || (size >= 18.66 && s.fontWeight >= 700) ? 3 : 4.5 });
      }
    }
  }
  return out;
}
async function stageText(page) {
  const lines = await page.evaluate(overStage);
  if (!lines.length) return [];
  const css = async (text) => { await page.evaluate((t) => { (document.getElementById('probe') ?? document.head.appendChild(Object.assign(document.createElement('style'), { id: 'probe' }))).textContent = t; }, text); await page.settle(); };
  const blank = '#main *, #banners * { color: transparent !important; } #main svg { visibility: hidden !important; }';
  await css(blank); const withIt = pixels(await page.screenshot());
  await css(`${blank} #stage canvas { visibility: hidden !important; }`); const without = pixels(await page.screenshot());
  await css('');
  const dpr = SHOTS ? 2 : 1, out = [];
  for (const l of lines) {
    let touched = 0, dim = 0, all = 0;
    const mine = light(l.color);
    for (let y = l.t; y <= l.b; y += 2) for (let x = l.l; x <= l.r; x += 2) {
      const a = withIt(x * dpr, y * dpr), b = without(x * dpr, y * dpr), under = light(a);
      all++;
      if (Math.max(...a.map((v, i) => Math.abs(v - b[i]))) > 45) touched++;
      if ((Math.max(mine, under) + 0.05) / (Math.min(mine, under) + 0.05) < l.need) dim++;
    }
    if (touched / all > 0.03) out.push(`stage: the equipment is behind ${Math.round(touched / all * 100)}% of "${l.text}"`);
    if (dim / all > 0.02) out.push(`stage: ${Math.round(dim / all * 100)}% of "${l.text}" has too little contrast`);
  }
  return out;
}

/** At the end of the page the last words and controls must be clear of everything fixed. */
function endOfPage() {
  scrollTo(0, 1e6);
  const out = [], bars = [...document.querySelectorAll('.nav, .tdock, .toast')].filter((el) => el.checkVisibility()).map((el) => ({ el, r: el.getBoundingClientRect() }));
  const things = [...document.querySelectorAll('#main :is(p, a, button, input, select, li, summary, h2, dd)')].filter((el) => el.checkVisibility() && !el.closest('.sr') && el.getBoundingClientRect().width > 1);
  const pinned = (el) => { for (let p = el; p; p = p.parentElement) if (getComputedStyle(p).position === 'fixed') return true; return false; };
  const loose = things.filter((el) => !pinned(el) && !(el.closest('.meals') && getComputedStyle(el.closest('.meals')).overflowY === 'auto') && !el.closest('.bd-side .bd-results')); // those panes scroll by themselves
  for (const { el, r } of bars) {
    if (el.matches('.nav') && r.height > innerHeight / 2) continue; // the desktop sidebar
    const last = Math.max(...loose.filter((x) => { const b = x.getBoundingClientRect(); return !x.contains(el) && !el.contains(x) && b.left < r.right && b.right > r.left; }).map((x) => x.getBoundingClientRect().bottom));
    if (el.closest('#main')) continue; // the workout timer lives on the stage
    if (last > r.top + 0.5) out.push(`covered: at the end of the page ${el.className} hides the last ${Math.round(last - r.top)}px`);
  }
  for (const a of bars) for (const b of bars) if (a !== b && a.r.top < b.r.top && a.r.bottom > b.r.top + 0.5 && a.r.right > b.r.left && b.r.right > a.r.left) out.push(`covered: ${a.el.className} overlaps ${b.el.className}`);
  scrollTo(0, 0);
  return out;
}

/** What the keyboard is on, and whether that is visible. */
function focused() {
  for (const a of document.getAnimations()) try { a.finish(); } catch { /* endless */ }
  const el = document.activeElement;
  if (!el || el === document.body) return null;
  const ring = (n, pseudo) => { const s = getComputedStyle(n, pseudo); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2; };
  const label = el.closest('label');
  const r = (label && el.matches('.fctl select, [type=radio]') ? label : el).getBoundingClientRect();
  const row = el.closest('.wk-sets ol')?.getBoundingClientRect(); // a chip may be half out of its scrolling row
  const x = Math.min(Math.max(r.left + (row && r.right > row.right ? 20 : r.width / 2), 0), innerWidth - 1), y = Math.min(Math.max(r.top + Math.min(r.height / 2, 30), 0), innerHeight - 1), hit = document.elementFromPoint(x, y);
  return {
    key: [...document.querySelectorAll('*')].indexOf(el), inDialog: !!el.closest('dialog[open]'),
    what: `<${el.localName}.${[...el.classList].join('.')}> "${(el.getAttribute('aria-label') || el.innerText || el.name || '').slice(0, 40).replace(/\s+/g, ' ')}"`,
    ring: el.type === 'date' || (el.closest('.wk-stepper') && getComputedStyle(el.closest('.wk-stepper')).boxShadow.includes('0px 0px 0px 3px')) || ring(el) || ring(el, '::after') || !!(label && ring(label)),
    seen: r.bottom > 0 && r.top < innerHeight && (el.contains(hit) || !!label?.contains(hit) || !!hit?.closest('a, button, label, summary')?.contains(el)),
    over: hit ? `<${hit.localName}.${[...hit.classList].join('.')}>` : 'nothing',
  };
}
async function walk(page) {
  const out = [], visited = new Set();
  let was = null;
  await page.evaluate(() => { document.body.tabIndex = -1; document.body.focus(); document.body.removeAttribute('tabindex'); scrollTo(0, 0); });
  for (let i = 0; i < 160; i++) {
    await page.press('Tab');
    const f = await page.evaluate(focused);
    if (!f) { if (visited.size > 3) break; continue; }
    if (f.key === was) continue; // the parts of a date box
    if (visited.has(f.key)) break;
    was = f.key;
    visited.add(f.key);
    if (!f.ring) out.push(`focus: ${f.what} shows no focus ring`);
    if (!f.seen) out.push(`focus: ${f.what} is focused under ${f.over}`);
  }
  if (visited.size < 6) out.push(`focus: only ${visited.size} tab stops`);
  return out;
}
async function trap(page, openerKey) {
  const out = [];
  for (const key of [...Array(9).fill('Tab'), ...Array(9).fill('Shift+Tab')]) {
    await page.press(key);
    const f = await page.evaluate(focused);
    if (f && !f.inDialog) { out.push(`dialog: ${key} reached ${f.what} behind the sheet`); break; }
    if (f && !f.ring) out.push(`focus: ${f.what} shows no focus ring`);
  }
  await page.press('Escape');
  if (await page.evaluate(() => !!document.querySelector('dialog[open]'))) return [...out, 'dialog: Escape did not close it'];
  const f = await page.evaluate(focused);
  if (!f) out.push('dialog: focus was lost on closing');
  else if (openerKey != null && f.key !== openerKey) out.push(`dialog: focus went to ${f.what}, not the opener`);
  return out;
}

/* Stress passes: conditions a phone can add on top of the size */

const PASSES = {
  main: { sizes: SIZES, schemes: SCHEMES },
  // Before the web font arrives, or if it never does.
  'fallback-font': { sizes: [[360, 780], [402, 874], [1280, 800]], css: ':root{--display:"Segoe UI",Arial,sans-serif !important}' },
  insets: { schemes: ['dark'], sizes: [[402, 874]], css: ':root{--sat:59px !important;--sab:34px !important}' },
  'insets-landscape': { sizes: [[874, 402]], css: ':root{--sal:59px !important;--sar:59px !important;--sab:21px !important}' },
  zoom: { sizes: [[640, 450]] }, // 1280 × 900 at 200%
  'forced-colours': { sizes: [[402, 874]], forced: true },
  'flat-art': { sizes: [[402, 874], [874, 402], [1280, 800]], flat: true }, // no WebGL
  'large-text': { sizes: [[402, 874], [1280, 800]], css: 'html{font-size:125% !important}' },
};

const part = process.env.PART?.split('/').map(Number); // set in the workers
const wantedStates = (width) => STATES.filter((s) => !(s.below <= width));
const jobs = [];
for (const pass of list('PASSES', Object.keys(PASSES))) {
  const { sizes, schemes = ['light'] } = PASSES[pass];
  for (const size of sizes) for (const scheme of schemes) for (let half = 0; half < 2; half++) jobs.push([pass, size, scheme, wantedStates(size[0]).filter((_, i) => i % 2 === half)]);
}

if (!part) {
  const began = Date.now(), server = await startServer({ port: Number(process.env.PORT) || 0 });
  const total = Math.min(jobs.length, Number(process.env.WORKERS) || 8), found = new Map();
  let checks = 0, broken = 0;
  await Promise.all(Array.from({ length: total }, (_, i) => new Promise((done) => {
    const child = fork(fileURLToPath(import.meta.url), { env: { ...process.env, PART: `${i}/${total}`, URL_BASE: server.url } });
    let heard = false;
    child.on('message', (m) => { heard = true; checks += m.checks; for (const [k, v] of m.problems) found.set(k, [...(found.get(k) ?? []), ...v]); });
    child.on('exit', () => { if (!heard) broken++; done(); });
  })));
  await server.close();
  for (const [text, where] of [...found].sort()) console.error(`FAIL  ${text}\n      ${where.length > 4 ? `${where.slice(0, 4).join(', ')} and ${where.length - 4} more` : where.join(', ')}`);
  if (broken) console.error(`FAIL  ${broken} workers stopped early`);
  console.log(`${found.size ? `${found.size} problems in ${checks} checks` : `All ${checks} layout checks passed`} (${Math.round((Date.now() - began) / 1000)} s)`);
  process.exit(found.size || broken || !checks ? 1 : 0);
}

const browser = await launch({ args: ['--enable-unsafe-swiftshader'] });
const problems = new Map();
let checks = 0;
const report = (state, where, found) => { checks++; for (const text of found) { const k = `${state}  ${text}`; problems.set(k, [...(problems.get(k) ?? []), where]); } };

async function visit(page, state, { css, flat }) {
  await page.setOffline(false);
  await page.goto('about:blank');
  const record = state.raw ?? JSON.stringify({ schema: 2, rev: 1, savedAt: Date.parse(NOW), data: state.data() });
  await page.setClock(NOW);
  const remove = await page.addInitScript((value, extra, noGl) => {
    if (location.protocol === 'about:') return;
    localStorage.clear(); sessionStorage.clear(); localStorage.setItem('setform.v2', value);
    Object.defineProperty(navigator, 'serviceWorker', { value: undefined });
    if (extra) { const s = new CSSStyleSheet(); s.replaceSync(extra); document.adoptedStyleSheets = [s]; } // there before the app draws
    if (noGl) { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return /webgl/.test(kind) ? null : get.call(this, kind, ...rest); }; }
  }, record, css ?? '', !!flat);
  await page.goto(`${process.env.URL_BASE}${state.hash}`);
  await remove();
  await page.waitFor('#main h1, #main h2');
  await page.waitFor(() => new Promise((r) => setTimeout(() => r(true), 60)));
  if (state.act) await state.act(page);
  // Let the equipment arrive and stand still.
  if (!flat) await page.waitFor(() => { const c = document.querySelector('#stage canvas'); return document.querySelector('#stage[hidden]') || (c && c.width !== 300); }, { timeout: 4000 }).catch(() => {});
  await page.waitFor(() => new Promise((r) => setTimeout(() => r(true), 120)));
  await page.settle();
}

async function run([pass, [width, height], scheme, states]) {
  const options = PASSES[pass];
  const page = await browser.newPage({ width, height, touch: width < 1000, scheme, reducedMotion: true, dpr: SHOTS ? 2 : 1 });
  if (options.forced) await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
  const where = `${pass === 'main' ? '' : `${pass} `}${width}x${height} ${scheme}`;
  for (const state of states) {
    try {
      await visit(page, state, options);
      if (SHOTS && existsSync(SHOTS)) {
        const file = path.join(SHOTS, `${pass}-${width}-${scheme}-${state.name}`);
        await page.screenshot(`${file}.png`);
      }
      report(state.name, where, await page.evaluate(audit, { contrast: pass === 'main', zoomed: pass === 'zoom', roomy: pass === 'zoom' || pass === 'fallback-font' }));
      if (!state.sheet && ['main', 'insets', 'insets-landscape'].includes(pass)) report(state.name, where, await stageText(page));
      if (!state.sheet) report(state.name, where, await page.evaluate(endOfPage));
      if (pass === 'main' && scheme === 'light' && [402, 1280].includes(width)) {
        if (state.sheet) report(state.name, where, await trap(page));
        else if (!state.keyboard) report(state.name, where, await walk(page));
      }
      report(state.name, where, page.errors.splice(0).filter((e) => !/ERR_INTERNET_DISCONNECTED/.test(e.text) && !(state.raw && /setform|JSON/i.test(e.text))).map((e) => `console: ${e.text}`));
    } catch (e) { report(state.name, where, [`failed: ${e.message.split('\n')[0]}`]); }
  }
  await page.close();
}

const mine = jobs.filter((_, i) => i % part[1] === part[0]);
try {
  const next = async () => { for (let job; (job = mine.shift());) await run(job); };
  await Promise.all(Array.from({ length: 3 }, next));
} finally { await browser.close(); }
process.send({ checks, problems: [...problems] }, () => process.exit(0));
