// History: all-time totals, past workouts and the best set of every session.
import { h, btn, clear, confirmDialog, empty, icon, kindTag, pageHead, plural, segmented, toast } from '../ui.js';
import { fmt, weekStart } from '../dates.js';
import { shortDate, tidy, trendChart } from '../charts.js';
import { WORKOUTS, exerciseInfo } from '../programme.js';
import { bests, better, exerciseHistory, loggedExercises, num, pastWorkouts, totals } from '../training.js';

const PAGE = 30;
const fresh = () => ({ tab: 'workouts', shown: PAGE, q: '', open: new Set(), y: 0, from: '' });
// Kept while looking at one exercise, so coming back lands in the same place.
let state = fresh(), keep = false;

const SIDE = ', each side';
const baseName = n => String(n).endsWith(SIDE) ? String(n).slice(0, -SIDE.length) : String(n);
const eachSide = n => String(n).endsWith(SIDE);
const nameLabel = n => [baseName(n), eachSide(n) && h('small', null, ' each side')];
const exerciseHref = n => `#/history/${encodeURIComponent(n)}`;
const unitOf = time => time ? 'sec' : 'reps';
const knownKind = pid => Object.hasOwn(WORKOUTS, pid) ? WORKOUTS[pid].kind : null;

/** "80 kg × 8", "12 reps", "45 sec". */
function setText({ k, r }, time) {
  const count = tidy(num(r));
  const one = !time && num(r) === 1;
  return num(k) > 0 ? `${tidy(num(k))}\u00a0kg × ${count}${time ? '\u00a0sec' : ''}` : `${count}\u00a0${one ? 'rep' : unitOf(time)}`;
}
/** Sets at the same weight are run together: "80 kg × 8, 8, 7". */
function setsText(rows, time) {
  const groups = [];
  for (const row of rows) {
    const k = num(row.k), last = groups.at(-1);
    if (last && last.k === k) last.r.push(tidy(num(row.r))); else groups.push({ k, r: [tidy(num(row.r))] });
  }
  return groups.map(g => g.k > 0 ? `${tidy(g.k)}\u00a0kg × ${g.r.join(', ')}${time ? ' sec' : ''}` : `${g.r.join(', ')} ${g.r.length === 1 && g.r[0] === '1' && !time ? 'rep' : unitOf(time)}`).join('  ·  ');
}
function duration(s) {
  const m = Math.round(s / 60);
  return s < 60 ? `${Math.round(s)} sec` : m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`;
}

export function render(root, params, ctx) {
  const off = ctx.store.subscribe((D, info) => { if (info?.source === 'external' || info?.source === 'replace') { keep = true; ctx.refresh(); } });
  const done = params[0] === undefined ? list(root, ctx) : exercise(root, params[0], ctx);
  return () => { off(); done?.(); };
}

/* ---- Everything ---- */
function list(root, ctx) {
  const { store } = ctx;
  if (!keep) state = fresh();
  const back = keep && state.from;
  keep = false;
  const past = pastWorkouts(store.data);
  if (!past.length) {
    root.append(pageHead('History'), h('section', { class: 'card' },
      empty('Nothing logged yet', 'Tick your first set in Gym or Home. Every workout, record and total then builds up here.',
        h('a', { class: 'btn primary', href: '#/gym' }, 'Go to Gym'))));
    return null;
  }
  const sum = h('section', { class: 'totals', 'aria-label': 'All-time totals' });
  const workouts = h('section', { class: 'hist-workouts', 'aria-label': 'Past workouts' });
  const exercises = h('section', { class: 'card hist-exercises', 'aria-label': 'Exercises' });
  const panels = h('div', { class: 'hist', 'data-show': state.tab }, workouts, exercises);
  root.append(pageHead('History'), sum,
    segmented('Show', [{ value: 'workouts', label: 'Workouts' }, { value: 'exercises', label: 'Exercises' }], state.tab,
      v => { state.tab = v; panels.dataset.show = v; }, { class: 'hist-tabs' }), panels);

  paintTotals(sum, store.data, past);
  paintWorkouts(workouts, past, ctx, () => ctx.refresh());
  paintExercises(exercises, store.data);
  if (back) {
    const { y } = state;
    state.from = '';
    // After the router has put focus on the heading and scrolled to the top.
    requestAnimationFrame(() => {
      if (!root.isConnected) return;
      scrollTo(0, y);
      [...root.querySelectorAll('a[data-name]')].find(a => a.dataset.name === back && a.getClientRects().length)?.focus({ preventScroll: true });
    });
  }
  return () => { state.y = scrollY; };
}

function paintTotals(el, D, past) {
  const t = totals(D), kinds = { gym: 0, home: 0, other: 0 };
  for (const w of past) kinds[knownKind(w.pid) ?? 'other'] += 1;
  const lifted = Math.round(t.volume);
  const hero = lifted > 0 ? [tidy(lifted, 0), 'kg', 'weight lifted, as logged'] : [tidy(t.sets), '', t.sets === 1 ? 'set done' : 'sets done'];
  const facts = [
    [tidy(t.days), t.days === 1 ? 'day trained' : 'days trained'],
    [tidy(t.workouts), t.workouts === 1 ? 'workout' : 'workouts'],
    lifted > 0 && [tidy(t.sets), t.sets === 1 ? 'set' : 'sets'],
    t.seconds > 0 && [duration(t.seconds), 'timed work']
  ].filter(Boolean);
  const band = [['gym', kinds.gym, 'Gym'], ['home', kinds.home, 'Home'], ['', kinds.other, 'Earlier']].filter(x => x[1]);
  // Fit the figure to the space, whichever condensed typeface the device has.
  const big = h('span', { class: 'num' }, hero[0], hero[1] && h('small', null, ` ${hero[1]}`));
  let width = 0;
  new ResizeObserver(() => {
    if (!el.clientWidth || el.clientWidth === width) return;
    width = el.clientWidth;
    big.style.fontSize = '100px';
    const room = width * (width > 640 ? .78 : .98), size = room / big.offsetWidth * 100;
    big.style.fontSize = `${Math.min(168, Math.max(56, Math.floor(size)))}px`;
  }).observe(el);
  clear(el,
    h('p', { class: 'total-hero' }, big, ' ', h('span', { class: 'total-label' }, hero[2])),
    h('ul', { class: 'total-facts' }, facts.map(([n, label]) => h('li', null, h('b', { class: 'num' }, n), ' ', label))),
    h('ul', { class: 'total-band', 'aria-label': 'Workouts by place' }, band.map(([kind, n, label]) =>
      h('li', { 'data-kind': kind || null, style: { '--n': n } }, h('span', null, h('b', { class: 'num' }, tidy(n)), ' ', label)))));
}

function paintWorkouts(el, past, ctx, changed) {
  const today = ctx.today(), monday = weekStart(today);
  function draw(focusAt) {
    const months = [];
    for (const w of past.slice(0, state.shown)) {
      const m = w.date.slice(0, 7);
      if (months.at(-1)?.m !== m) months.push({ m, items: [] });
      months.at(-1).items.push(w);
    }
    const counts = {};
    for (const w of past) counts[w.date.slice(0, 7)] = (counts[w.date.slice(0, 7)] || 0) + 1;
    const left = past.length - state.shown;
    clear(el, months.map(({ m, items }) => h('section', { class: 'month' },
      h('header', null, h('h2', null, `${fmt(items[0].date, 'month')} `, h('span', null, m.slice(0, 4))), h('p', { class: 'meta' }, plural(counts[m], 'workout'))),
      h('div', { class: 'card rows' }, items.map(row)))),
      left > 0 && btn(`Show ${Math.min(PAGE, left)} more`, { class: 'wide more', onclick: () => { const at = state.shown; state.shown += PAGE; draw(at); } }));
    if (focusAt) el.querySelectorAll('summary')[focusAt]?.focus({ preventScroll: true });
  }
  function row(w) {
    const kind = knownKind(w.pid);
    const body = h('div', { class: 'workout-body' });
    const fill = () => { if (!body.childNodes.length) clear(body, detail(w)); };
    const isOpen = state.open.has(w.key);
    if (isOpen) fill();
    return h('details', { class: 'workout', 'data-kind': kind, open: isOpen, dataset: { key: w.key },
      ontoggle: e => { e.target.open ? (state.open.add(w.key), fill()) : state.open.delete(w.key); } },
      h('summary', null,
        h('span', { class: 'workout-day' }, h('b', { class: 'num' }, Number(w.date.slice(8))), h('span', { class: 'sr' }, ` ${fmt(w.date, 'month')}`)),
        h('span', { class: 'grow' }, h('strong', null, w.title), h('span', { class: 'meta' }, fmt(w.date, 'weekday'), ' · ',
          w.done < w.total ? `${w.done} of ${plural(w.total, 'set')}` : plural(w.total, 'set'))),
        icon('down', 20)), body);
  }
  function detail(w) {
    const lifts = w.log.ex.map(e => [e, e.rows.filter(r => r?.ok === true)]).filter(x => x[1].length);
    const current = w.date >= monday && w.date <= today && knownKind(w.pid);
    return [
      h('ul', { class: 'lifts' }, lifts.map(([e, rows]) => h('li', null,
        h('a', { href: exerciseHref(e.n), dataset: { name: e.n }, onclick: () => { state.from = e.n; } }, nameLabel(e.n)),
        h('span', { class: 'sets' }, setsText(rows, e.time))))),
      h('div', { class: 'workout-acts' },
        current && h('a', { class: 'btn quiet small', href: `#/${current}/${w.pid}?date=${w.date}` }, 'Open workout'),
        btn('Delete workout', { kind: 'danger', class: 'small', ico: 'trash', onclick: () => remove(w) }))];
  }
  async function remove(w) {
    const { store } = ctx;
    if (!await confirmDialog('Delete this workout?', `${w.title} on ${fmt(w.date, 'long')}, with ${plural(w.done, 'logged set')}. Totals, records and suggestions will change to match.`, { yes: 'Delete', danger: true })) return;
    let saved = store.data.logs[w.key];
    if (!saved) return;
    const at = past.findIndex(x => x.key === w.key);
    const next = (past[at + 1] ?? past[at - 1])?.key;
    store.update(D => {
      saved = D.logs[w.key] ?? saved; // with anything another tab has just added
      delete D.logs[w.key];
      if (D.timer?.key === w.key) D.timer = null;
    });
    state.open.delete(w.key);
    keep = true; changed();
    // The screen is redrawn asynchronously, so move focus once it is there.
    setTimeout(() => document.querySelector(next ? `details[data-key="${CSS.escape(next)}"] summary` : '.view-history h1')?.focus({ preventScroll: true }), 60);
    toast('Workout deleted', { action: 'Undo', onAction: () => {
      let back = false;
      store.update(D => { if (!Object.hasOwn(D.logs, w.key)) { D.logs[w.key] = saved; back = true; } });
      if (location.hash.startsWith('#/history')) { keep = true; changed(); }
      toast(back ? 'Workout restored' : 'That workout has been started again, so the old one was not restored.', back ? {} : { kind: 'error', ms: 8000 });
    } });
  }
  draw();
}

function paintExercises(el, D) {
  const best = bests(D), names = loggedExercises(D);
  const input = h('input', { type: 'search', placeholder: 'Find an exercise', 'aria-label': 'Find an exercise', autocomplete: 'off', enterkeyhint: 'search', value: state.q });
  const out = h('ul', { class: 'rows' }), none = h('p', { class: 'none', role: 'status' });
  const rows = names.map(n => {
    const b = Object.hasOwn(best, n) ? best[n] : null;
    return { find: n.toLowerCase(), el: h('li', null, h('a', { class: 'row lift', href: exerciseHref(n), dataset: { name: n }, onclick: () => { state.from = n; } },
      h('span', { class: 'grow' }, h('strong', null, nameLabel(n)), b && h('span', { class: 'meta' }, shortDate(b.date))),
      b && h('span', { class: 'lift-best num' }, setText(b, b.time)), icon('right', 18))) };
  });
  const filter = () => {
    const words = state.q.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = rows.filter(r => words.every(w => r.find.includes(w)));
    clear(out, hits.map(r => r.el));
    none.textContent = hits.length ? '' : `No logged exercise matches “${state.q.trim()}”.`;
  };
  input.addEventListener('input', () => { state.q = input.value; filter(); });
  clear(el, h('header', { class: 'cardhead' }, h('h2', null, 'Best sets'), h('p', { class: 'meta' }, plural(names.length, 'exercise'))),
    names.length > 7 && h('div', { class: 'find' }, input), out, none);
  filter();
}

/* ---- One exercise ---- */
function exercise(root, name, ctx) {
  const D = ctx.store.data, sessions = exerciseHistory(D, name);
  state.from = name;
  const back = h('a', { class: 'link back', href: '#/history' }, icon('left', 20), 'History');
  const leave = () => { keep = location.hash === '#/history'; };
  if (!sessions.length) {
    root.append(back, pageHead(baseName(name)), h('section', { class: 'card' },
      empty('No sets logged', 'This exercise appears here once you tick a set of it.')));
    return leave;
  }
  const kind = knownKind(sessions[0].pid), info = exerciseInfo(name);
  const record = bests(D)[name];
  // One point a day: the better of two workouts on the same date.
  const loaded = sessions.some(s => num(s.best.k) > 0), byDate = new Map();
  for (const s of sessions) {
    if (loaded ? !(num(s.best.k) > 0) : s.time !== sessions[0].time) continue;
    const seen = byDate.get(s.date);
    if (!seen || better(s.best, seen.best, loaded)) byDate.set(s.date, s);
  }
  const points = [...byDate.values()].map(s => ({ date: s.date, value: num(loaded ? s.best.k : s.best.r), text: setText(s.best, s.time) }));
  const unit = loaded ? 'kg' : unitOf(sessions[0].time);
  const big = num(record.k) > 0 ? [tidy(num(record.k)), 'kg', `× ${tidy(num(record.r))}${record.time ? ' sec' : ''}`] : [tidy(num(record.r)), num(record.r) === 1 && !record.time ? 'rep' : unitOf(record.time), ''];

  const listEl = h('section', { class: 'card ex-sessions', 'aria-label': 'Best set every session' });
  let shown = PAGE;
  const draw = focusAt => {
    const left = sessions.length - shown;
    clear(listEl, h('header', { class: 'cardhead' }, h('h2', null, 'Every session'), h('p', { class: 'meta' }, plural(sessions.length, 'session'))),
      h('ol', { class: 'rows' }, sessions.slice(0, shown).map(s => {
        const top = s.date === record.date && setText(s.best, s.time) === setText(record, record.time);
        return h('li', { class: 'row session', tabindex: '-1' },
          h('div', { class: 'grow' }, h('p', { class: 'session-best num' }, setText(s.best, s.time), top && h('span', { class: 'tag' }, 'Record')),
            h('p', { class: 'meta' }, s.rows.length > 1 ? setsText(s.rows, s.time) : '1 set')),
          h('p', { class: 'session-date' }, shortDate(s.date, 'short')));
      })),
      left > 0 && btn(`Show ${Math.min(PAGE, left)} more`, { class: 'wide more', onclick: () => { const at = shown; shown += PAGE; draw(at); } }));
    if (focusAt) listEl.querySelectorAll('.session')[focusAt]?.focus({ preventScroll: true });
  };
  draw();
  root.append(back, pageHead(baseName(name), { meta: [eachSide(name) && 'Each side', !info && 'No longer in your programme'].filter(Boolean).join(' · ') || null }),
    h('div', { class: 'ex-grid' },
      h('section', { class: 'record', 'data-kind': kind, 'aria-label': 'Record' },
        h('p', { class: 'record-label' }, 'Best set'),
        h('p', { class: 'record-set num' }, big[0], h('small', null, ` ${big[1]}`), big[2] && h('span', null, ` ${big[2]}`)),
        h('p', { class: 'record-date' }, `${fmt(record.date, 'long')}${info?.perDumbbell && num(record.k) > 0 ? '. Weight of one dumbbell' : ''}`)),
      h('section', { class: 'card ex-trend' }, h('header', { class: 'cardhead' }, h('h2', null, 'Trend'), h('p', { class: 'meta' }, `Best set each session, ${unit}`)),
        trendChart(points, { label: 'Best set each session', unit, kind, table: false, lead: 'Latest session' })),
      listEl));
  return leave;
}
