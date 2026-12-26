// History: all-time totals, past workouts and the best set of every session.
import { h, btn, clear, confirmDialog, icon, pageHead, progressPlaces, plural, segmented, toast } from '../ui.js';
import { fmt, weekStart } from '../dates.js';
import { fit, shortDate, tidy, trendChart } from '../charts.js';
import { infoFor, kindOf, ownGear } from '../programme.js';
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

/** What to put on the stage for an exercise at a weight. Names decide, so retired and swapped lifts work too. */
export function equipment(name, kg, info) {
  const own = info?.own && ownGear(name, kg > 0);
  if (own && own !== 'stack') return [own, own === 'mat' ? { progress: 1 } : own === 'bar' ? {} : { kg: own === 'barbell' ? Math.max(kg, 20) : kg }];
  const barbell = /barbell|deadlift|trap bar|hip thrust/i;
  if (/dumbbell|goblet|hammer curl/i.test(name)) return ['dumbbell', { kg }];
  if (barbell.test(name)) return ['barbell', { kg: Math.max(kg, 20) }];
  if (/pull-up|hanging/i.test(name)) return ['bar', {}];
  if (kg > 0) return info ? ['stack', { kg, step: 5, max: Math.max(100, Math.ceil(kg / 50) * 50) }] : ['barbell', { kg: Math.max(kg, 20) }];
  return ['mat', { progress: 1 }];
}
/** Long names use the narrow end of the typeface instead of shrinking. */
const titled = (name, props) => {
  const head = pageHead(baseName(name), props), long = Math.max(...baseName(name).split(/\s+/).map(w => w.length));
  head.querySelector('h1').style.fontStretch = `${long > 11 || name.length > 26 ? 78 : name.length > 16 ? 100 : 125}%`;
  return head;
};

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
    ctx.stage.show('barbell', { kg: 20 }, { size: 'half' });
    root.append(h('div', { class: 'stage-space' }), progressPlaces('history'), h('div', { class: 'hist-hero thru' }, pageHead('History'),
      h('p', { class: 'hist-first' }, 'Nothing on the bar yet.')),
    h('p', { class: 'hist-lead' }, 'Tick your first set and the workout, the weight and your best set are kept here.'),
    h('div', { class: 'hist-go' }, h('a', { class: 'btn primary huge', href: '#/gym' }, 'Go to Gym'), h('a', { class: 'btn quiet huge', href: '#/home' }, 'Go to Home')));
    return null;
  }
  const latest = past[0].kind;
  ctx.stage.show('trophy', { kind: latest }, { kind: latest, size: 'half' });
  const sum = h('section', { class: 'totals', 'aria-label': 'All-time totals' });
  const workouts = h('section', { class: 'hist-workouts', 'aria-label': 'Past workouts' });
  const exercises = h('section', { class: 'hist-exercises', 'aria-label': 'Exercises' });
  const panels = h('div', { class: 'hist', 'data-show': state.tab }, workouts, exercises);
  root.append(h('div', { class: 'stage-space' }), progressPlaces('history'), sum,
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
  for (const w of past) kinds[kindOf(D, w.pid) ?? 'other'] += 1;
  const lifted = Math.round(t.volume);
  const hero = lifted > 0 ? [tidy(lifted, 0), 'kg', 'weight lifted, as logged'] : [tidy(t.sets), '', t.sets === 1 ? 'set done' : 'sets done'];
  const facts = [
    [tidy(t.days), t.days === 1 ? 'day trained' : 'days trained'],
    [tidy(t.workouts), t.workouts === 1 ? 'workout' : 'workouts'],
    lifted > 0 && [tidy(t.sets), t.sets === 1 ? 'set' : 'sets'],
    t.seconds > 0 && [duration(t.seconds), 'timed work']
  ].filter(Boolean);
  const band = [['gym', kinds.gym, 'gym'], ['home', kinds.home, 'home'], ['', kinds.other, 'earlier']].filter(x => x[1]);
  const big = fit(h('p', { class: 'hero num wide' }, hero[0], hero[1] && h('small', null, ` ${hero[1]}`)), { min: 48, max: () => innerHeight < 500 ? 96 : 170 });
  clear(el,
    h('div', { class: 'hist-hero thru' }, pageHead('History'), h('div', { class: 'hero-fit' }, big), h('p', { class: 'hero-label' }, hero[2])),
    h('ul', { class: 'total-facts' }, facts.map(([n, label]) => h('li', null, h('b', { class: 'num' }, n), ' ', label))),
    h('div', { class: 'split' },
      h('div', { class: 'split-bar', 'aria-hidden': 'true' }, band.map(([kind, n]) => h('i', { 'data-kind': kind || null, style: { '--n': n } }))),
      h('ul', { 'aria-label': 'Workouts by place' }, band.map(([kind, n, label]) => h('li', { 'data-kind': kind || null }, icon(kind || 'history', 20), h('b', null, tidy(n)), ` ${label}`)))));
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
    clear(el, months.map(({ m, items }) => h('section', { class: 'card month' },
      h('header', { class: 'cardhead' }, h('h2', null, `${fmt(items[0].date, 'month')} `, h('span', null, m.slice(0, 4))), h('p', { class: 'meta' }, plural(counts[m], 'workout'))),
      h('div', { class: 'rows' }, items.map(row)))),
      left > 0 && btn(`Show ${Math.min(PAGE, left)} more`, { class: 'wide more', onclick: () => { const at = state.shown; state.shown += PAGE; draw(at); } }));
    if (focusAt) el.querySelectorAll('summary')[focusAt]?.focus({ preventScroll: true });
  }
  function row(w) {
    const kind = kindOf(ctx.store.data, w.pid);
    const body = h('div', { class: 'workout-body' });
    const fill = () => { if (!body.childNodes.length) clear(body, detail(w)); };
    const isOpen = state.open.has(w.key);
    if (isOpen) fill();
    return h('details', { class: 'workout', 'data-kind': kind, open: isOpen, dataset: { key: w.key },
      ontoggle: e => { e.target.open ? (state.open.add(w.key), fill()) : state.open.delete(w.key); } },
      h('summary', null,
        h('span', { class: 'workout-day' }, h('b', { class: 'num' }, Number(w.date.slice(8))), h('span', { class: 'sr' }, ` ${fmt(w.date, 'month')}`)),
        h('span', { class: 'grow' }, h('strong', null, w.title), h('span', { class: 'meta' }, fmt(w.date, 'weekday'), kind && `, ${kind}`, ' · ',
          w.done < w.total ? `${w.done} of ${plural(w.total, 'set')}` : plural(w.total, 'set'))),
        icon('down', 20)), body);
  }
  function detail(w) {
    const lifts = w.log.ex.map(e => [e, e.rows.filter(r => r?.ok === true)]).filter(x => x[1].length);
    const current = w.date >= monday && w.date <= today && kindOf(ctx.store.data, w.pid);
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
    let saved;
    const at = past.findIndex(x => x.key === w.key);
    const next = (past[at + 1] ?? past[at - 1])?.key;
    store.update(D => {
      saved = D.logs[w.key]; // with anything another tab has just added
      delete D.logs[w.key];
      if (D.timer?.key === w.key) D.timer = null;
    });
    if (!saved) { keep = true; changed(); return; }
    state.open.delete(w.key);
    keep = true; changed();
    // The screen is redrawn asynchronously, so move focus once it is there.
    setTimeout(() => document.querySelector(next ? `details[data-key="${CSS.escape(next)}"] summary` : '.view-history h1')?.focus({ preventScroll: true }), 60);
    toast('Workout deleted', { action: 'Undo', onAction: () => {
      let back = false;
      store.update(D => { if (saved && !Object.hasOwn(D.logs, w.key)) { D.logs[w.key] = saved; back = true; } });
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
      b && h('span', { class: 'lift-best num' }, setText(b, b.time)))) };
  });
  const filter = () => {
    const words = state.q.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = rows.filter(r => words.every(w => r.find.includes(w)));
    clear(out, hits.map(r => r.el));
    none.textContent = hits.length ? '' : `No logged exercise matches “${state.q.trim()}”.`;
  };
  input.addEventListener('input', () => { state.q = input.value; filter(); });
  clear(el, h('header', { class: 'cardhead card' }, h('h2', null, 'Best sets'), h('p', { class: 'meta' }, plural(names.length, 'exercise'))),
    names.length > 7 && h('div', { class: 'find' }, input), out, none);
  filter();
}

/* ---- One exercise ---- */
function exercise(root, name, ctx) {
  const D = ctx.store.data, sessions = exerciseHistory(D, name);
  state.from = name;
  const back = h('a', { class: 'link back', href: '#/history' }, icon('left', 20), 'History');
  const space = h('div', { class: 'stage-space' });
  const leave = () => { keep = location.hash === '#/history'; };
  if (!sessions.length) {
    ctx.stage.show(...equipment(name, 0, null), { size: 'half' });
    root.append(space, h('div', { class: 'ex-hero thru' }, back, titled(name)), h('p', { class: 'hist-lead' }, 'No sets logged. Tick a set of this exercise and your best is kept here.'));
    return leave;
  }
  const kind = kindOf(D, sessions[0].pid), info = infoFor(D, name);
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

  const kg = num(record.k), [model, params] = equipment(name, kg, info);
  ctx.stage.show(model, params, { kind, size: 'half' });
  // The plates on the stage, in words.
  const plates = h('p', { class: 'ex-plates' });
  if (model === 'barbell' && kg > 20 && !/trap bar/i.test(name)) import('../plates.js').then(({ platesFor }) => {
    const { perSide, remainder } = platesFor(kg);
    if (!remainder && perSide.length) plates.textContent = `${perSide.map(p => tidy(p)).join(' + ')} kg each side of a 20 kg bar`;
  }).catch(() => {});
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
  const hero = fit(h('p', { class: 'hero num wide' }, big[0], h('small', null, ` ${big[1]}`), big[2] && h('span', null, ` ${big[2]}`)), { min: 48, max: () => innerHeight < 500 ? 96 : 170 });
  root.append(space,
    h('section', { class: 'ex-hero thru', 'data-kind': kind, 'aria-label': 'Best set' }, back,
      titled(name, { meta: [eachSide(name) && 'Each side', !info && 'No longer in your programme'].filter(Boolean).join(' · ') || null }),
      h('div', { class: 'hero-fit' }, hero),
      h('p', { class: 'hero-label' }, `Best set, ${fmt(record.date, 'long')}`, info?.perDumbbell && kg > 0 && '. Weight of one dumbbell.'), plates),
    h('section', { class: 'card ex-trend' }, h('header', { class: 'cardhead' }, h('h2', null, 'Trend'), h('p', { class: 'meta' }, `Best set each session, ${unit}`)),
      trendChart(points, { label: 'Best set each session', unit, kind, table: false, lead: 'Latest' })),
    listEl);
  return leave;
}
