// Layout and accessibility checks on every screen and main state, at every size, light and dark.
//   node tests/e2e/layout.mjs
// Optional: ONLY=gym-rest,food  SIZES=402x874,360x780  SCHEMES=dark  SHOTS=folder  PORT=8123  PASSES=main,wide-font
import { existsSync } from 'node:fs';
import path from 'node:path';
import { startServer } from '../serve.mjs';
import { launch } from './browser.mjs';
import { addDays, dayIndex } from '../../js/dates.js';
import { WORKOUTS } from '../../js/programme.js';
import { buildLog, logKey } from '../../js/training.js';
import { emptyData } from '../../js/store.js';
import { exportText } from '../../js/backup.js';
import { MEALS } from '../../js/meals.js';

const list = (v, all) => (process.env[v] ? process.env[v].split(',') : all);
const TODAY = '2026-12-25', NOW = `${TODAY}T10:00:00`; // a Friday: Lower body B
const SIZES = [[320, 640], [360, 780], [390, 844], [402, 874], [430, 932], [874, 402], [820, 1180], [1280, 800], [1440, 900]]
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
  { name: 'home-hold', data: () => timer(during(2, 9), 2, { kind: 'hold', ex: 3, set: 0, sides: 2, total: 40, end: Date.parse(NOW) + 35000 }), hash: '#/home/2' },
  { name: 'home-timed', data: seeded, hash: '#/home/2' },
  { name: 'gym-next-exercise', data: () => timer(during(4, 3), 4, { set: 2 }), hash: '#/gym/4' },
  { name: 'gym-done', data: () => during(4, 99), hash: '#/gym/4' },
  { name: 'overview-resume', data: () => timer(during(4, 7), 4, { ex: 2 }), hash: '#/overview' },
  { name: 'overview-done', data: () => during(4, 99), hash: '#/overview' },
  { name: 'backdated', data: seeded, hash: `#/gym/3?date=${addDays(TODAY, -1)}` },
  { name: 'gym-error', data: seeded, hash: '#/gym/4', act: async (p) => { await p.type('[data-f="k-0-0"]', 'x'); await p.evaluate(() => document.activeElement.blur()); } },
  { name: 'toast-undo', data: () => timer(during(4, 2), 4, {}), hash: '#/gym/4', act: (p) => p.evaluate(() => document.querySelector('[data-f="rem-0"]').click()).then(() => p.click('[data-f="clear"]')) },
  { name: 'body-toast', data: seeded, hash: '#/body', act: async (p) => { await p.type('.body-add [name="k"]', '81.6'); await p.press('Enter'); } },
  { name: 'body-error', data: seeded, hash: '#/body', act: tap('.body-add .btn.primary') },
  { name: 'food-filtered', data: seeded, hash: '#/food', act: (p) => p.evaluate(() => { const s = document.querySelectorAll('.food-bar select'); for (const [el, v] of [[s[0], 'Breakfast'], [s[1], s[1].options[4].value]]) { el.value = v; el.dispatchEvent(new Event('change')); } }) },
  { name: 'food-no-saved', data: emptyData, hash: '#/food', act: tap('.food-bar button') },
  { name: 'meal-unverified', data: swapped, hash: `#/food/${unverified.id}` },
  { name: 'food-unverified', data: swapped, hash: '#/food' },
  { name: 'banners', data: seeded, hash: '#/overview', raw: '{broken', act: async (p) => { await p.setOffline(true); await p.waitFor(() => document.querySelectorAll('.banner').length > 1); } },
  { name: 'sheet-swap', data: seeded, hash: '#/gym/4', act: tap('[data-f="swap-0"]'), sheet: true },
  { name: 'how-to', data: seeded, hash: '#/gym/4', act: (p) => p.evaluate(() => document.querySelector('[data-f="how-0"]')?.click()) },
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
].filter((s) => list('ONLY', [s.name]).includes(s.name));

/* Checks, run inside the page. Each returns readable problems. */

function audit({ contrast }) {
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
  for (const el of all) if (/auto|scroll/.test(getComputedStyle(el).overflowX) && el.scrollWidth > el.clientWidth + 1 && el.localName !== 'textarea') add('scroll', `${id(el)} scrolls sideways`);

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
        const pane = el.closest('.sheet-body, .food-detail'), view = pane && getComputedStyle(pane).overflowY === 'auto' && pane.getBoundingClientRect();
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
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const b = p.getBoundingClientRect();
      if (l.left < b.left - 1 || l.right > b.right + 1) add('clipped', `${id(l.el)} is cut by ${id(p)}`);
      if (s.overflowY === 'hidden' && (l.top < b.top - 1 || l.bottom > b.bottom + 1)) add('clipped', `${id(l.el)} is cut by ${id(p)}`);
    }
  }
  const fixed = (el) => el.closest('.nav, .dock, .toasts, dialog, .food-bar')?.className;
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    const a = lines[i], b = lines[j];
    if (a.el === b.el || fixed(a.el) !== fixed(b.el) || !meets(a, b)) continue;
    add('overlap', `${id(a.el)} and ${id(b.el)}`);
  }

  // Controls
  const controls = all.filter((el) => el.matches('a[href], button, input, select, textarea, summary, [role=slider]'));
  const box = (el) => {
    const label = el.matches('input[type=radio], input[type=checkbox], .fctl select') && el.closest('label');
    const r = (label || el).getBoundingClientRect();
    const after = getComputedStyle(el, '::after'); // a stretched link covers its positioned parent
    return after.position === 'absolute' && after.inset === '0px' && el.localName === 'a' ? el.closest('li, .card').getBoundingClientRect() : r;
  };
  const boxes = controls.map((el) => ({ el, ...shrink(box(el), 0, 0) }));
  for (const b of boxes) {
    const w = b.right - b.left, h = b.bottom - b.top;
    if (w < 43.9 || h < 43.9) add('target', `${id(b.el)} is ${w.toFixed(1)} × ${h.toFixed(1)}`);
    if (b.left < -1 || b.right > innerWidth + 1) add('clipped', `${id(b.el)} runs off the screen`);
    if (b.el.matches('button, a') && b.el.scrollWidth > b.el.clientWidth + 1 && getComputedStyle(b.el).display !== 'inline') add('clipped', `${id(b.el)} content is ${b.el.scrollWidth - b.el.clientWidth}px too wide`);
    if (b.el.matches('input:not([type=checkbox], [type=radio], [type=file]), select, textarea') && parseFloat(getComputedStyle(b.el).fontSize) < 16) add('input', `${id(b.el)} text is under 16px`);
    if (b.el.matches('input[type=text]') && b.el.scrollWidth > b.el.clientWidth + 1) add('clipped', `${id(b.el)} value "${b.el.value}" does not fit`);
  }
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    if (a.el.contains(b.el) || b.el.contains(a.el) || fixed(a.el) !== fixed(b.el)) continue;
    if (a.el.matches('.meal h2 a') || b.el.matches('.meal h2 a')) continue; // the save button sits on the stretched link by design
    if (meets(shrink(a, 1, 1), b)) add('overlap', `controls ${id(a.el)} and ${id(b.el)}`);
  }

  // Artwork: whole, inside its card, and clear of words and the button
  const art = !dialog && document.querySelector('.ov-today svg');
  if (art) {
    const card = document.querySelector('.ov-title').getBoundingClientRect();
    for (const shape of art.querySelectorAll('path, rect, circle, ellipse, polygon, line')) {
      if (shape.closest('defs, clipPath, mask')) continue;
      const r = shape.getBoundingClientRect();
      if (r.left < card.left || r.right > card.right || r.top < card.top || r.bottom > card.bottom) { add('art', 'the equipment leaves its card'); break; }
      const hit = lines.find((l) => l.el.closest('.today') && meets(r, l));
      if (hit) { add('art', `the equipment touches ${id(hit.el)}`); break; }
    }
    const a = art.getBoundingClientRect();
    if (a.height < 70) add('art', `the equipment is only ${Math.round(a.height)}px tall`);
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
        const got = worst(getComputedStyle(ico).color, el, true, opacity(ico));
        if (got < 3) add('contrast', `the icon in ${id(el)} is ${got.toFixed(2)}, needs 3`);
      }
    }
  }
}

/** At the end of the page the last words and controls must be clear of everything fixed. */
function endOfPage() {
  scrollTo(0, 1e6);
  const out = [], bars = [...document.querySelectorAll('.nav, .tdock, .toast')].filter((el) => el.checkVisibility()).map((el) => ({ el, r: el.getBoundingClientRect() }));
  const things = [...document.querySelectorAll('#main :is(p, a, button, input, select, li, summary, h2, dd)')].filter((el) => el.checkVisibility() && !el.closest('.sr') && el.getBoundingClientRect().width > 1);
  const last = Math.max(...things.map((el) => el.getBoundingClientRect().bottom));
  for (const { el, r } of bars) {
    if (el.matches('.nav') && r.height > innerHeight / 2) continue; // the desktop sidebar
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
  const x = Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1), y = Math.min(Math.max(r.top + Math.min(r.height / 2, 30), 0), innerHeight - 1), hit = document.elementFromPoint(x, y);
  return {
    key: [...document.querySelectorAll('*')].indexOf(el), inDialog: !!el.closest('dialog[open]'),
    what: `<${el.localName}.${[...el.classList].join('.')}> "${(el.getAttribute('aria-label') || el.innerText || el.name || '').slice(0, 40).replace(/\s+/g, ' ')}"`,
    ring: el.type === 'date' || ring(el) || ring(el, '::after') || !!(label && ring(label)),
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
  // Avenir Next Condensed is wider and heavier than the Windows face, so nothing may depend on a narrow fit.
  'wide-font': { sizes: [[320, 640], [360, 780], [402, 874], [874, 402], [1280, 800]], css: ':root{--display:"Segoe UI",Arial,sans-serif !important}' },
  insets: { sizes: [[402, 874]], css: ':root{--sat:59px !important;--sab:34px !important}' },
  'insets-landscape': { sizes: [[874, 402]], css: ':root{--sal:59px !important;--sar:59px !important;--sab:21px !important}' },
  zoom: { sizes: [[640, 450]] }, // 1280 × 900 at 200%
  'large-text': { sizes: [[402, 874], [1280, 800]], css: 'html{font-size:125% !important}' },
};

const server = await startServer({ port: Number(process.env.PORT) || 0 });
const browser = await launch();
const problems = new Map();
let checks = 0;
const report = (state, where, found) => { checks++; for (const text of found) { const k = `${state}  ${text}`; problems.set(k, [...(problems.get(k) ?? []), where]); } };

async function visit(page, state, css) {
  await page.setOffline(false);
  await page.goto('about:blank');
  const record = state.raw ?? JSON.stringify({ schema: 2, rev: 1, savedAt: Date.parse(NOW), data: state.data() });
  await page.setClock(NOW);
  const remove = await page.addInitScript((value, extra) => {
    if (location.protocol === 'about:') return;
    localStorage.clear(); sessionStorage.clear(); localStorage.setItem('setform.v2', value);
    Object.defineProperty(navigator, 'serviceWorker', { value: undefined });
    if (extra) document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = extra; document.head.append(s); });
  }, record, css ?? '');
  await page.goto(`${server.url}${state.hash}`);
  await remove();
  await page.waitFor('#main h1, #main h2');
  await page.waitFor(() => new Promise((r) => setTimeout(() => r(true), 60)));
  if (state.act) await state.act(page);
  await page.settle();
}

async function run([pass, [width, height], scheme, states]) {
  const { css } = PASSES[pass];
  const page = await browser.newPage({ width, height, touch: width < 1000, scheme, reducedMotion: true, dpr: SHOTS ? 2 : 1 });
  const where = `${pass === 'main' ? '' : `${pass} `}${width}x${height} ${scheme}`;
  for (const state of states) {
    try {
      await visit(page, state, css);
      if (SHOTS && existsSync(SHOTS)) {
        const file = path.join(SHOTS, `${pass}-${width}-${scheme}-${state.name}`);
        await page.screenshot(`${file}.png`);
      }
      report(state.name, where, await page.evaluate(audit, { contrast: pass === 'main' }));
      if (!state.sheet) report(state.name, where, await page.evaluate(endOfPage));
      if (pass === 'main' && scheme === 'light' && [402, 1280].includes(width)) {
        if (state.sheet) report(state.name, where, await trap(page));
        else report(state.name, where, await walk(page));
      }
      report(state.name, where, page.errors.splice(0).filter((e) => !/ERR_INTERNET_DISCONNECTED/.test(e.text) && !(state.raw && /setform|JSON/i.test(e.text))).map((e) => `console: ${e.text}`));
    } catch (e) { report(state.name, where, [`failed: ${e.message.split('\n')[0]}`]); }
  }
  await page.close();
}

const jobs = [];
for (const pass of list('PASSES', Object.keys(PASSES))) {
  const { sizes, schemes = ['light'] } = PASSES[pass];
  for (const size of sizes) for (const scheme of schemes) jobs.push([pass, size, scheme, STATES]);
}
try {
  const next = async () => { for (let job; (job = jobs.shift());) await run(job); };
  await Promise.all(Array.from({ length: 6 }, next));
} finally {
  await browser.close();
  await server.close();
}
for (const [text, where] of [...problems].sort()) console.error(`FAIL  ${text}\n      ${where.length > 4 ? `${where.slice(0, 4).join(', ')} and ${where.length - 4} more` : where.join(', ')}`);
console.log(problems.size ? `${problems.size} problems in ${checks} checks` : `All ${checks} layout checks passed`);
process.exitCode = problems.size ? 1 : 0;
