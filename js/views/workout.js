// Gym and Home. One exercise fills the screen, with the weight in your hands on the stage.
import { h, icon, btn, iconBtn, clear, sheet, toast, confirmDialog, extLink, announce, plural, num, places } from '../ui.js';
import { fmt, isDate, weekDays } from '../dates.js';
import { allWorkouts, exerciseInfo, ownGear, ownInfo, ownWorkout, videoUrl, workoutOf } from '../programme.js';
import {
  addSet, buildLog, getLog, logKey, monthBests, openOn, planOf, progress as progressOf, removeSet, suggest, swapExercise, swapOptions, trained, underWay, versions
} from '../training.js';
import {
  cancelTimer, clock, complete, getTimer, nextUp, onTimer, settle, showTimerIn, startHold, startRest, unlockAudio
} from '../timer.js';
import { platesFor } from '../plates.js';

const SHORT = ['Upper A', 'Lower A', 'Core', 'Upper B', 'Lower B', 'Full body', 'Mobility'];
const MAX = { k: 1000, r: 999, s: 3600 };
const DOUBLE_TAP = 450; // nobody finishes two sets this quickly
const MOVE_ON = 1100; // time to see the last set land before the next exercise arrives
const BAR = 20;
const wide = matchMedia('(min-width: 1000px)');

const base = name => name.replace(/, each side$/, '');
const eachSide = name => name.endsWith(', each side');
const tidy = v => { const n = num(v); return n === null || Number.isNaN(n) ? String(v ?? '') : String(Math.round(n * 100) / 100); };
const restText = s => (!s ? 'no rest' : s < 60 ? `${s} s rest` : `${clock(s)} rest`);
const hashFor = (kind, pid, date, today) => `#/${kind}/${pid}${date === today ? '' : `?date=${date}`}`;
const rangeText = e => `${e.min}–${e.max} ${e.time ? 'seconds' : 'reps'}${eachSide(e.n ?? e.name) ? ' a side' : ''}`;

/** "70 kg × 8, 8, 7" or "40, 40, 35 s". Neighbouring sets with one weight are grouped. */
function setsText(rows, time) {
  const groups = [];
  for (const r of rows) {
    const k = r.k ? tidy(r.k) : '', g = groups.at(-1);
    if (g && g.k === k) g.r.push(r.r); else groups.push({ k, r: [r.r] });
  }
  return groups.map(g => (g.k !== '' ? `${g.k} kg × ${g.r.join(', ')}` : `${g.r.join(', ')} ${time ? 's' : 'reps'}`)).join(' · ');
}

/** The number in a box, or the reason it cannot be used. */
function check(field, text, time) {
  const v = num(text), limit = MAX[field === 'k' ? 'k' : time ? 's' : 'r'];
  if (field === 'k') {
    if (v === null) return { blank: true, error: 'Enter a weight in kg, or 0 for none.' };
    if (Number.isNaN(v)) return { error: 'Use a number for the weight, such as 72.5.' };
    return v > limit ? { error: `Enter a weight up to ${limit} kg.` } : { value: v };
  }
  const what = time ? 'seconds' : 'reps';
  if (v === null) return { blank: true, error: `Enter the ${what} you did.` };
  if (!Number.isInteger(v)) return { error: `Enter whole ${what}.` };
  return v < 1 || v > limit ? { error: `Enter ${what} from 1 to ${limit}.` } : { value: v };
}

/** Which piece of equipment an exercise uses. */
function gear(name, weighted, own) {
  if (own) return ownGear(name, weighted);
  if (/pull-up|^hanging/i.test(name)) return 'bar';
  if (!weighted) return 'mat';
  if (/dumbbell|goblet|hammer curl/i.test(name)) return 'dumbbell';
  if (/barbell|deadlift/i.test(name)) return 'barbell';
  return 'stack';
}
/** The plates to load, in words. */
function platesText(k) {
  if (k === null || Number.isNaN(k)) return 'Pick a weight to see the plates';
  if (k < BAR) return k ? `Lighter than a ${BAR} kg bar` : 'No weight';
  const { perSide, remainder } = platesFor(k, { bar: BAR });
  const runs = [];
  for (const p of perSide) { const r = runs.at(-1); if (r?.p === p) r.n++; else runs.push({ p, n: 1 }); }
  const short = Math.round(remainder * 100) / 100;
  return `${runs.length ? `Each side: ${runs.map(r => (r.n > 1 ? `${r.n} × ${r.p}` : r.p)).join(' + ')}` : 'Empty bar'}${short ? `, ${short} kg short` : ''} · ${BAR} kg bar`;
}

export function render(root, params, ctx) {
  const { store } = ctx, kind = params.tab === 'home' ? 'home' : 'gym', askedDate = params.query.get('date');
  let today = ctx.today(), week = weekDays(today);
  const want = { pid: params[0] ?? null, date: askedDate }, picked = openOn(store.data, kind, want), { pid } = picked;
  let { date } = picked, key = logKey(date, pid);
  // Tidy the address, unless that would open something else next time.
  const canonical = hashFor(kind, pid, date, today), again = openOn(store.data, kind, { pid, date: date === today ? null : date });
  if ((params[0] !== undefined || askedDate || date !== today) && location.hash !== canonical && again.date === date) history.replaceState(null, '', canonical);

  const W = workoutOf(store.data, pid), isToday = date === today;
  const progress = (log, id) => progressOf(log, id, store.data);
  /** Details for an exercise in this workout, whether from the library or added by the user. */
  const infoOf = e => exerciseInfo(e.n) ?? ownInfo(W.exercises.find(x => x.name === e.n));
  // The user's own workout may be edited in another tab while this one is open.
  const definition = D => JSON.stringify(ownWorkout(D, pid)), opened = definition(store.data);
  let draft = buildLog(store.data, date, pid), own = false, alive = true, moveT = 0, lastTap = -DOUBLE_TAP, dismissToast = null, pressing = false, timing = null, slide = 0, wasOpen = false;
  const inherited = new Set(), typedIn = new Set(); // which weights followed an earlier set, and which were chosen
  const log = () => getLog(store.data, date, pid) ?? draft;
  // A workout started late in the evening keeps its timers after midnight.
  const live = () => date === ctx.today() || underWay(getLog(store.data, date, pid), date);

  // What is on screen: an exercise and one of its sets, or the summary when cur is null.
  let cur = nextUp(log())?.ex ?? null, sel = 0;
  const freeSet = i => { const { rows } = log().ex[i], s = rows.findIndex(r => r.ok !== true); return s < 0 ? rows.length - 1 : s; };
  if (cur !== null) sel = freeSet(cur);

  /** Left open past midnight with nothing entered: the workout belongs to the new day. */
  function newDay() {
    if (!isToday || date === ctx.today() || getLog(store.data, date, pid)) return;
    today = date = draft.date = ctx.today(); week = weekDays(today); key = logKey(date, pid);
    hostTimer(); paintTop();
  }
  /** Every change goes through here. The first one is what saves the workout. */
  function change(fn) {
    let out;
    newDay();
    own = true;
    try {
      store.update(D => {
        let L = getLog(D, date, pid);
        if (!L && definition(D) !== opened) return; // the redraw that follows shows what it is now
        if (!L) { L = structuredClone(draft); L.started = Date.now(); D.logs[key] = L; }
        out = fn(L, D);
        settle(L, key);
      });
    } finally { own = false; }
    return out;
  }
  /** Changes one exercise, unless another tab has swapped it for something else. */
  const edit = (i, name, fn) => change((L, D) => (L.ex[i]?.n === name ? fn(L.ex[i], L, D) : undefined));

  /* Page furniture */

  const title = h('h1', { tabindex: '-1' }), dayBtn = h('button', { type: 'button', class: 'wk-day', 'data-f': 'day', 'aria-haspopup': 'dialog', onclick: pickDay });
  const where = places('Workouts', [['gym', 'Gym'], ['home', 'Home']], kind, { small: true });
  const top = h('header', { class: 'wk-top' }, title, where, dayBtn);
  const timerBox = h('div', { class: 'wk-timer', hidden: true }), note = h('div', { class: 'wk-note', hidden: true }), plates = h('p', { class: 'wk-plates' });
  const hud = h('div', { class: 'wk-hud thru' }, note, timerBox, plates);
  const steps = h('nav', { class: 'wk-steps', 'aria-label': 'Exercises' });
  const focusBox = h('section', { class: 'wk-focus' }), side = h('div', { class: 'wk-side' });
  root.dataset.kind = kind;
  root.append(top, hud, steps, focusBox, side);

  const setCount = () => { const p = progress(log(), pid); return `${p.done} of ${p.total} sets`; };
  function paintTop() {
    clear(title, wide.matches ? [h('span', null, W.title), h('small', null, setCount())]
      : h('button', { type: 'button', class: 'wk-title', 'data-f': 'list', 'aria-haspopup': 'dialog', onclick: openList },
        h('span', { class: W.title.length > 22 ? 'long' : W.title.length > 15 ? 'mid' : null, style: { 'font-stretch': W.title.length > 15 ? '74%' : '84%' } }, W.title), icon('down', 20), h('small', null, setCount())));
    dayBtn.className = `wk-day${isToday ? '' : ' past'}`;
    dayBtn.setAttribute('aria-label', `Logging to ${isToday ? 'today, ' : ''}${fmt(date, 'long')}. Change day`);
    clear(dayBtn, icon('calendar', 19), h('span', null, isToday ? 'Today' : fmt(date, 'short')));
    paintNote();
  }
  function paintNote() {
    const logged = getLog(store.data, date, pid), days = planOf(store.data);
    const planned = days[week.indexOf(today)] === pid ? null : week.find((d, i) => days[i] === pid && d > today);
    const did = week.filter(d => d !== date && d <= today && trained(getLog(store.data, d, pid))).at(-1);
    let words = null, act = null;
    if (!isToday) { words = live() ? `Still on ${fmt(date, 'weekday')}’s workout` : `Logging to ${fmt(date, 'weekday')}, no timers`; act = h('a', { href: `#/${kind}/${pid}?date=${today}` }, 'Use today'); }
    else if (!logged && did) {
      const p = progress(getLog(store.data, did, pid), pid);
      words = `${p.done} of ${p.total} sets done on ${fmt(did, 'weekday')}`; act = h('a', { href: hashFor(kind, pid, did, today) }, p.state === 'review' ? 'Review' : 'Carry on');
    } else if (!logged && planned) words = `Due ${fmt(planned, 'weekday')}. Start early and it logs to today.`;
    note.className = `wk-note${isToday ? '' : ' past'}`;
    note.hidden = !words || !!timing;
    clear(note, h('p', null, words), act);
  }

  function paintSteps() {
    const L = log();
    clear(steps, h('ol', null, L.ex.map((e, i) => {
      const done = e.rows.filter(r => r.ok).length, all = done === e.rows.length;
      return h('li', null, h('button', {
        type: 'button', 'data-f': `ex-${i}`, 'data-state': all ? 'done' : done ? 'part' : 'todo', 'aria-current': i === cur ? 'step' : null,
        'aria-label': `${i + 1}. ${e.n}, ${done} of ${e.rows.length} sets done`, onclick: () => go(i)
      }, all ? icon('check', 20) : h('b', { class: 'num' }, i + 1), h('span', { class: 'pips', 'aria-hidden': 'true' }, e.rows.map(r => h('i', { class: r.ok ? 'on' : null })))));
    })));
  }

  /** The other workouts, the warm-up and every exercise. A sheet on phones, always there on a wide screen. */
  function listBlock(close = () => {}) {
    const L = log(), D = store.data, plan = planOf(D);
    // A retired version stays in the list only while it is the one on screen.
    const choices = allWorkouts(D, { archived: true }).filter(w => w.kind === kind && (!w.archived || w.id === pid));
    return [
      h('nav', { class: `wk-switch${choices.some(w => w.own) ? ' many' : ''}`, 'aria-label': `${kind === 'gym' ? 'Gym' : 'Home'} workouts` }, choices.map(w => {
        const day = week[plan.indexOf(w.id)], did = versions(D, w.id).some(id => week.some(d => d <= today && trained(getLog(D, d, id))));
        const due = w.archived ? 'Earlier version' : day ? fmt(day, 'weekday') : 'Any day';
        return h('a', {
          href: hashFor(kind, w.id, date, today), 'aria-current': w.id === pid ? 'page' : null, onclick: () => close(),
          'aria-label': `${w.title}, ${due}${did ? ', done this week' : ''}`
        }, h('b', null, SHORT[w.id] ?? w.title), h('small', null, did && icon('check', 14), day && !w.archived ? due.slice(0, 3) : due));
      })),
      h('div', { class: 'wk-build' }, h('a', { class: 'link', href: `#/build?kind=${kind}`, onclick: () => close() }, icon('plus', 20), 'Build a workout'),
        W.own && !W.archived && h('a', { class: 'link', href: `#/build/${pid}`, onclick: () => close() }, icon('edit', 20), 'Edit this one')),
      W.warmup && h('details', { class: 'wk-warm', open: !progress(L, pid).done }, h('summary', null, 'Warm-up', icon('down', 20)), h('p', null, W.warmup)),
      h('ol', { class: 'wk-list' }, L.ex.map((e, i) => {
        const done = e.rows.filter(r => r.ok).length, all = done === e.rows.length, spec = W.exercises[i];
        return h('li', null, h('button', {
          type: 'button', 'data-f': `list-${i}`, 'data-state': all ? 'done' : done ? 'part' : 'todo', 'aria-current': i === cur ? 'step' : null, onclick: () => { close(); go(i); }
        }, h('span', { class: 'wk-n num' }, all ? icon('check', 22) : i + 1),
        h('span', { class: 'wk-w' }, h('b', null, base(e.n)),
          h('small', null, done ? setsText(e.rows.filter(r => r.ok), e.time) : `${e.rows.length} × ${rangeText(e)}, ${restText(spec?.rest ?? 60)}`)),
        done > 0 && !all && h('span', { class: 'wk-of' }, `${done} of ${e.rows.length}`)));
      })),
      h('p', { class: 'meta' }, 'Keep 1–3 reps in reserve on most sets. Sharp pain means stop and swap.'),
      getLog(store.data, date, pid) && btn('Clear workout', { kind: 'plain', ico: 'trash', class: 'small wk-clear', 'data-f': 'clear', onclick: () => { close(); clearWorkout(); } })
    ];
  }
  function openList() { stay(); const s = sheet(W.title, h('div', { class: 'wk-sheet', 'data-kind': kind }, W.focus && h('p', { class: 'meta' }, W.focus), listBlock(() => s.close()))); }
  const paintSide = () => (wide.matches ? clear(side, listBlock()) : clear(side));

  /* The exercise on screen */

  let boxes = {}; // the live figures: {k, r, fail}
  const isHeld = (i, s) => { const t = getTimer(); return t?.kind === 'hold' && t.key === key && t.ex === i && t.set === s && t.name === log().ex[i].n; };
  const isWeighted = e => infoOf(e)?.weighted ?? e.rows.some(r => r.k);
  const suggested = i => { const e = log().ex[i], info = infoOf(e); return suggest(store.data, e.n, { ...(info?.own && { weighted: info.weighted, step: info.step }), min: e.min, max: e.max, time: e.time, sets: W.exercises[i]?.sets ?? e.rows.length }, date); };

  function buildFocus() {
    const i = cur, L = log(), e = L.ex[i], weighted = isWeighted(e), info = infoOf(e), sg = suggested(i), row = e.rows[sel];
    const name = base(e.n), len = name.length, video = videoUrl(e.n), held = isHeld(i, sel);
    const err = h('p', { class: 'field-error', id: 'wk-err', role: 'alert' });
    const k = weighted ? stepper('k', i, sel, e, info, held) : null, r = stepper('r', i, sel, e, info, held);
    boxes = { k: k?.input, r: r.input, fail };
    /** Shows a problem under the figures and returns focus to the one at fault. */
    function fail(box, message, focus) {
      err.textContent = message || '';
      for (const b of [boxes.k, boxes.r]) { b?.removeAttribute('aria-invalid'); b?.removeAttribute('aria-describedby'); }
      if (!message) return;
      box.setAttribute('aria-invalid', 'true'); box.setAttribute('aria-describedby', err.id);
      if (focus) box.focus();
    }
    const last = sg.last && `Last time ${setsText(sg.last.rows, e.time)}.`;
    const tip = !sg.last ? (weighted ? 'First time. Leave 1–3 in reserve.' : `First time. Start at ${e.min}.`) : sg.up ? ` Up ${sg.step} kg today.` : ' Match or beat it.';
    return h('div', { class: 'wk-ex', 'data-slide': slide || null },
      h('div', { class: 'wk-name' },
        h('h2', { class: len > 34 ? 'long' : null, style: { 'font-stretch': len < 14 ? '128%' : len < 20 ? '108%' : len < 27 ? '92%' : '78%' } }, name),
        iconBtn('left', 'Previous exercise', () => go(cur - 1), { disabled: i === 0, 'data-f': 'prev' }),
        iconBtn('right', 'Next exercise', () => go(cur + 1), { disabled: i === L.ex.length - 1, 'data-f': 'next' })),
      h('p', { class: 'wk-aim' }, h('b', null, `Set ${sel + 1} of ${e.rows.length}`), h('span', null, rangeText(e)), h('span', null, restText(W.exercises[i]?.rest ?? 60))),
      h('p', { class: 'wk-last' }, last, h('b', null, tip)),
      h('div', { class: 'wk-steppers' }, k?.el, r.el), err,
      h('div', { class: 'wk-act' }, mainButtons(i, sel, e, row, held)),
      h('div', { class: 'wk-sets' },
        h('ol', { 'aria-label': 'Sets' }, e.rows.map((x, s) => h('li', null, h('button', {
          type: 'button', class: 'wk-chip', 'data-f': `set-${i}-${s}`, 'data-ok': String(x.ok === true), 'aria-current': s === sel ? 'true' : null,
          onclick: () => { stay(); sel = s; slide = 0; paint(); }
        })))),
        iconBtn('minus', 'Remove last set', () => removeOne(i), { disabled: e.rows.length < 2, 'data-f': `rem-${i}` }),
        iconBtn('plus', 'Add a set', () => addOne(i), { 'data-f': `add-${i}` })),
      h('div', { class: 'wk-tools' },
        W.warmup && !wide.matches && !progress(L, pid).done && h('button', { type: 'button', 'data-f': 'warm', 'aria-haspopup': 'dialog', onclick: () => sheet('Warm-up', h('p', null, W.warmup)) }, icon('timer', 21), h('span', null, 'Warm-up')),
        swapOptions(pid, i, e.n, store.data).length > 1 && h('button', { type: 'button', 'data-f': `swap-${i}`, 'aria-haspopup': 'dialog', onclick: () => swapMenu(i) }, icon('swap', 21), h('span', null, 'Swap')),
        extLink(h('span', null, video.search ? 'Find video' : 'Video'), video.url, { ico: 'video', class: '' }),
        info?.note && h('button', { type: 'button', 'data-f': `how-${i}`, 'aria-haspopup': 'dialog', onclick: () => howTo(e, info, sg) }, icon('info', 21), h('span', null, 'How to'))));
  }

  function stepper(field, i, s, e, info, held) {
    const isK = field === 'k', what = isK ? 'weight' : e.time ? 'seconds' : 'reps';
    const step = isK ? info?.step || 2.5 : e.time ? 5 : 1;
    const input = h('input', {
      type: 'text', inputmode: isK ? 'decimal' : 'numeric', class: 'num wide', maxlength: 7, autocomplete: 'off', enterkeyhint: isK ? 'next' : 'done', placeholder: '–',
      value: e.rows[s][field], readonly: held, 'data-f': `${field}-${i}-${s}`,
      'aria-label': `Set ${s + 1} ${isK ? `weight in kilograms${info?.perDumbbell ? ' per dumbbell' : ''}` : what}, ${e.n}`,
      onfocus: ev => { stay(); ev.target.select(); }, oninput: ev => typed(field, ev.target), onkeydown: ev => keys(ev, field, step)
    });
    const unit = isK ? (info?.perDumbbell ? 'kg per dumbbell' : 'kg') : `${what}${eachSide(e.n) ? ' a side' : ''}`;
    const nudge = (dir, ico) => {
      const b = iconBtn(ico, `${dir < 0 ? 'Take off' : 'Add'} ${step} ${isK ? 'kg' : what}`, null, { disabled: held, 'data-f': `${field}${dir < 0 ? '-' : '+'}`, class: 'wk-nudge' });
      holdable(b, () => bump(field, input, dir * step));
      return b;
    };
    fit(input);
    return { input, el: h('div', { class: 'wk-stepper', role: 'group', 'aria-label': isK ? 'Weight' : what }, nudge(-1, 'minus'), h('label', null, input, h('span', { 'aria-hidden': 'true' }, unit)), nudge(1, 'plus')) };
  }
  /** Longer figures use a narrower cut of the typeface instead of a smaller one. */
  const fit = input => { const n = input.value.length; input.style.fontStretch = n < 4 ? '125%' : n < 5 ? '105%' : n < 6 ? '85%' : '62%'; };

  /** One step per tap, and a steady run while held down. */
  function holdable(b, act) {
    let t = 0, ran = false;
    const stop = () => { clearTimeout(t); t = 0; };
    b.addEventListener('pointerdown', ev => {
      if (ev.button || b.disabled) return;
      ran = false; stop();
      const run = () => { if (!b.isConnected || b.disabled) return stop(); ran = true; act(); t = setTimeout(run, 95); };
      t = setTimeout(run, 420);
    });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(type, stop);
    b.addEventListener('contextmenu', ev => ev.preventDefault());
    b.addEventListener('click', ev => { stop(); if (ran && ev.detail) { ran = false; return; } ran = false; act(); });
  }

  /** The big button always does the next sensible thing. */
  function mainButtons(i, s, e, row, held) {
    const main = (act, label, fn, { ico, cls = 'kind', aria } = {}) => h('button', {
      type: 'button', class: `btn huge ${cls}`, 'data-f': 'main', 'data-act': act, 'aria-label': aria,
      onkeydown: ev => { if (ev.repeat && (ev.key === 'Enter' || ev.key === ' ')) ev.preventDefault(); },
      onclick: ev => { const now = ev.timeStamp; if (now - lastTap < DOUBLE_TAP) return; lastTap = now; fn(); }
    }, ico && icon(ico, 24), h('span', null, label));
    if (held) return main('stop', 'Stop', () => cancelTimer({ kind: 'hold', key, ex: i, set: s }), { ico: 'close', cls: 'solid' });
    if (row.ok) {
      const n = nextUp(log(), i), same = n?.ex === i;
      return [
        main('go', !n ? 'See summary' : same ? `Go to set ${n.set + 1}` : 'Next exercise', () => { if (n) go(n.ex, n.set); else finish(); },
          { cls: 'solid', aria: n && !same ? `Next exercise, ${log().ex[n.ex].n}` : null }),
        btn('Untick', { ico: 'undo', class: 'wk-second', 'data-f': 'untick', 'aria-label': `Untick set ${s + 1}`, onclick: untick })
      ];
    }
    if (e.time && live()) {
      const sides = eachSide(e.n) ? 2 : 1, side = sides === 2 && row.half ? 2 : 1;
      return [
        main('start', [sides === 2 ? `Start side ${side}` : 'Start', h('span', { class: 'wk-secs' })], () => begin(side, sides), { ico: 'play' }),
        btn('Log without timer', { class: 'wk-second', 'data-f': 'log-only', onclick: ev => { const now = ev.timeStamp; if (now - lastTap < DOUBLE_TAP) return; lastTap = now; tick(); } })
      ];
    }
    return main('log', `Log set ${s + 1}`, tick, { ico: 'check' });
  }

  /** Brings the parts that echo the figures up to date without rebuilding anything being touched. */
  function echo() {
    if (cur === null) return;
    const e = log().ex[cur], weighted = isWeighted(e);
    e.rows.forEach((x, s) => {
      const b = focusBox.querySelector(`[data-f="set-${cur}-${s}"]`);
      if (!b) return;
      const val = weighted ? [x.k === '' ? '–' : tidy(x.k), h('i', null, '×'), x.r || '–'] : `${x.r || '–'}${e.time ? ' s' : ''}`;
      clear(b, h('small', null, x.ok ? icon('check', 15) : null, `Set ${s + 1}`), h('b', { class: 'num' }, val));
      b.setAttribute('aria-label', `Set ${s + 1}${x.ok ? ', done' : x.half ? ', side 1 done' : ''}, ${weighted ? `${x.k || 'no'} kilograms, ` : ''}${x.r || 'no'} ${e.time ? 'seconds' : 'reps'}`);
    });
    const secs = focusBox.querySelector('.wk-secs');
    if (secs) secs.textContent = `${eachSide(e.n) ? ',' : ''} ${e.rows[sel].r || '–'} s`;
    const g = gear(e.n, weighted, infoOf(e)?.own);
    plates.hidden = g !== 'barbell';
    plates.textContent = g === 'barbell' ? platesText(num(boxes.k?.value)) : '';
    paintStage();
  }

  let staged = '';
  function paintStage() {
    let model, params3d;
    const L = log();
    if (cur === null) { model = 'trophy'; params3d = { kind }; }
    else if (timing && (timing.timer.kind === 'hold' || timing.mode === 'rest') && timing.mode !== 'side') { model = 'ring'; params3d = { fraction: timing.fraction, kind }; }
    else {
      const e = L.ex[cur], weighted = isWeighted(e);
      model = gear(e.n, weighted, infoOf(e)?.own);
      const k = num(boxes.k?.value ?? '');
      params3d = weighted ? { kg: Number.isNaN(k) || k === null ? 0 : Math.min(k, MAX.k), step: infoOf(e)?.step || 5 } : { progress: e.rows.filter(r => r.ok).length / e.rows.length };
    }
    if (staged === model) ctx.stage.update(params3d);
    else ctx.stage.show(model, params3d, { kind, size: cur === null ? 'half' : 'compact', immediate: !staged });
    staged = model;
  }

  function buildDone() {
    const L = log();
    let sets = 0, reps = 0, secs = 0, volume = 0;
    for (const e of L.ex) for (const r of e.rows) {
      sets++;
      if (e.time) secs += num(r.r) || 0;
      else { reps += num(r.r) || 0; volume += (num(r.k) || 0) * (num(r.r) || 0); }
    }
    const mins = L.ended && L.started ? Math.round((L.ended - L.started) / 60000) : 0;
    const names = new Set(L.ex.map(e => e.n));
    const best = monthBests(store.data, date).filter(b => b.date === date && names.has(b.name));
    const n = v => Math.round(v).toLocaleString('en-GB');
    const stat = (v, label) => h('div', null, h('dt', null, label), h('dd', { class: 'num' }, v));
    return h('div', { class: 'wk-done' },
      h('h2', { tabindex: '-1' }, 'Workout done'),
      h('dl', null, stat(sets, 'sets'), mins >= 2 && mins <= 300 && stat(mins, 'minutes'),
        volume > 0 ? stat(n(volume), 'kg lifted') : reps > 0 && stat(n(reps), 'reps'), !volume && secs > 0 && stat(clock(secs), 'under tension')),
      best.length > 0 && h('div', { class: 'wk-bests' }, h('h3', null, plural(best.length, 'new best')),
        h('ul', null, best.map(b => h('li', null, h('span', null, base(b.name)), h('b', null, setsText([b], b.time)))))),
      h('a', { class: 'btn huge kind', href: '#/overview' }, 'Back to Overview'),
      h('p', { class: 'meta' }, 'Everything stays editable. Pick an exercise to change a set.'));
  }

  /* Logging */

  /** Saves what is in a box as it is typed. Later sets that nobody has touched follow a new weight. */
  function typed(field, box) {
    const i = cur, s = sel, e = log().ex[i], ok = e.rows[s].ok === true, c = check(field, box.value, e.time), id = `${i}.${s}`;
    fit(box);
    if (field === 'k') { inherited.delete(id); typedIn.add(id); }
    // A logged set keeps its last good number; an open one may be blank for now.
    if (c.error && (ok || !c.blank)) return boxes.fail(box, c.error);
    boxes.fail(box, '');
    const text = c.blank ? '' : ok ? tidy(box.value) : box.value.trim().replace(',', '.'), plan = field === 'k' ? suggested(i).rows : [];
    const first = !getLog(store.data, date, pid);
    edit(i, e.n, x => {
      const { rows } = x, was = rows[s]?.[field];
      if (!rows[s]) return;
      rows[s][field] = text;
      if (field !== 'k') return;
      for (let n = s + 1; n < rows.length; n++) {
        const to = `${i}.${n}`;
        if (typedIn.has(to) && rows[n].k !== '') break; // sets after a chosen weight follow that one
        const untouched = rows[n].k === was && plan[n]?.k === was;
        if (rows[n].ok || (rows[n].k !== '' && !inherited.has(to) && !untouched)) continue;
        rows[n].k = text; inherited.add(to);
      }
    });
    if (first) { paintTop(); paintSide(); }
    echo();
  }
  function bump(field, box, by) {
    const v = num(box.value), low = field === 'k' ? 0 : 1, high = MAX[field === 'k' ? 'k' : log().ex[cur].time ? 's' : 'r'];
    // From an empty box, a barbell lift starts at the bar.
    const blank = field === 'k' && gear(log().ex[cur].n, true, infoOf(log().ex[cur])?.own) === 'barbell' ? BAR : Math.max(low, by);
    box.value = tidy(v === null || Number.isNaN(v) ? blank : Math.min(high, Math.max(low, v + by)));
    stay(); typed(field, box);
    clearTimeout(bump.t); bump.t = setTimeout(() => alive && announce(`${box.value} ${field === 'k' ? 'kilograms' : ''}`), 500);
  }
  function keys(ev, field, step) {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      if (ev.repeat) return; // holding the key down must not log set after set
      if (field === 'k') return boxes.r.focus();
      const at = `${cur}.${sel}`;
      if (!log().ex[cur].rows[sel].ok) { if (ev.timeStamp - lastTap < DOUBLE_TAP) return; lastTap = ev.timeStamp; tick(); }
      if (`${cur}.${sel}` !== at) (boxes.k ?? boxes.r).focus();
    } else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
      ev.preventDefault();
      if (!ev.target.readOnly) bump(field, ev.target, ev.key === 'ArrowUp' ? step : -step);
    }
  }

  const hideKeyboard = () => { if (root.contains(document.activeElement) && document.activeElement.matches('input')) document.activeElement.blur(); };
  function tick() {
    const i = cur, s = sel, e = log().ex[i], { k, r, fail } = boxes;
    for (const [box, field] of [[k, 'k'], [r, 'r']]) {
      const c = box && check(field, box.value, e.time);
      if (c?.error) { lastTap = -DOUBLE_TAP; fail(box, c.error, true); return; }
    }
    stay(); dismissToast?.(); dismissToast = null;
    const values = { k: k ? tidy(k.value) : '', r: tidy(r.value) };
    const result = edit(i, e.n, (x, L) => {
      const row = x.rows[s];
      if (!row) return null;
      Object.assign(row, values, { ok: true }); delete row.half;
      return { done: complete(L) };
    });
    hideKeyboard();
    if (!result) return paint();
    inherited.delete(`${i}.${s}`); typedIn.add(`${i}.${s}`); // a logged weight is a chosen one, even if unticked later
    unlockAudio();
    const t = getTimer();
    if (result.done) cancelTimer({ key });
    else {
      cancelTimer({ kind: 'hold', key, ex: i, set: s });
      if (live() && getTimer()?.kind !== 'hold') { if (!startRest({ key, ex: i, set: s }) && t?.key === key) cancelTimer({ key }); }
    }
    announce(result.done ? 'Set logged. Workout complete.' : `Set ${s + 1} logged`);
    logged(i, s);
  }
  /** A set has just been logged, by hand or by its timer: show the next one. */
  function logged(i, s) {
    const next = log().ex[i].rows.findIndex(x => !x.ok);
    slide = 0;
    if (cur === i && sel === s && next >= 0) sel = next; // a timer must not pull someone off another set
    paint();
    focusBox.querySelector(`[data-f="set-${i}-${s}"]`)?.classList.add('pop');
    if (cur !== i || next >= 0) return;
    const move = () => {
      if (!alive || document.querySelector('dialog[open]') || (root.contains(document.activeElement) && document.activeElement.matches('input'))) return;
      if (pressing) { moveT = setTimeout(move, 300); return; } // wait for the finger to lift, and for its tap to count
      lastTap = performance.now();
      const n = nextUp(log(), i);
      if (n) { go(n.ex, n.set); announce(`Next: ${log().ex[n.ex].n}`); } else finish();
    };
    moveT = setTimeout(move, MOVE_ON);
  }
  function untick() {
    const i = cur, s = sel;
    stay();
    edit(i, log().ex[i].n, x => { if (x.rows[s]) { x.rows[s].ok = false; delete x.rows[s].half; } });
    cancelTimer({ key, ex: i, set: s });
    slide = 0; paint();
    focus('main'); announce(`Set ${s + 1} unticked`);
  }
  function begin(side, sides) {
    const i = cur, s = sel, e = log().ex[i], c = check('r', boxes.r.value, true);
    if (c.error) { lastTap = -DOUBLE_TAP; return boxes.fail(boxes.r, c.error, true); }
    stay(); hideKeyboard();
    // Saved first, so the finished hold has a set to tick.
    if (!edit(i, e.n, x => { x.rows[s].r = String(c.value); return true; })) return paint();
    startHold({ key, ex: i, set: s, name: e.n, seconds: c.value, side, sides, halfway: !!exerciseInfo(e.n)?.halfway });
  }

  function addOne(i) {
    stay();
    edit(i, log().ex[i].n, (_, L) => { addSet(L, i); });
    inherited.add(`${i}.${log().ex[i].rows.length - 1}`);
    sel = freeSet(i); slide = 0; paint(); announce(`${plural(log().ex[i].rows.length, 'set')} now`);
  }
  function removeOne(i) {
    stay();
    const { n: name, rows } = log().ex[i], s = rows.length - 1;
    const gone = edit(i, name, (_, L) => { const r = removeSet(L, i); return r && structuredClone(r); });
    if (!gone) return;
    inherited.delete(`${i}.${s}`); typedIn.delete(`${i}.${s}`);
    cancelTimer({ kind: 'hold', key, ex: i, set: s });
    if (complete(log())) cancelTimer({ key });
    sel = Math.min(sel, log().ex[i].rows.length - 1); slide = 0; paint();
    if (document.activeElement === document.body) focus(`add-${i}`); // the button is off at one set
    if (gone.ok) offerUndo(`Set ${s + 1} removed`, () => { edit(i, name, x => { x.rows.splice(s, 0, gone); }); return () => { if (cur === null) cur = i; paint(); }; });
    else announce(`${plural(log().ex[i].rows.length, 'set')} now`);
  }

  function offerUndo(text, undo) {
    // Undo can be pressed after moving on, when this workout may be open again in a newer view.
    dismissToast = toast(text, { action: 'Undo', onAction: () => { stay(); const then = undo(); if (alive) then(); else ctx.refresh(); } });
  }

  function swapMenu(i) {
    stay();
    const e = log().ex[i];
    const s = sheet('Swap exercise', h('ul', { class: 'wk-picks', 'data-kind': kind }, swapOptions(pid, i, e.n, store.data).map(o => {
      const last = suggest(store.data, o.name, o, date).last;
      return h('li', null, h('button', { type: 'button', 'aria-current': o.current ? 'true' : null, onclick: () => { s.close(); if (!o.current) swapTo(i, e.n, o.name); } },
        h('span', null, h('b', null, base(o.name)), h('small', null, `${o.sets} × ${rangeText(o)}${o.original ? (W.own ? ', in your workout' : ', in the plan') : ''}`), last && h('small', null, `Last time ${setsText(last.rows, o.time)}`)),
        o.current ? h('span', { class: 'now' }, icon('check', 20), 'Current') : icon('right', 20)));
    })));
  }
  async function swapTo(i, from, name) {
    const n = log().ex[i].rows.filter(r => r.ok).length;
    if (n && !await confirmDialog('Replace logged sets?', `You have logged ${plural(n, 'set')} of ${base(from)} here. Swapping to ${base(name)} clears ${n === 1 ? 'it' : 'them'}.`, { yes: 'Swap and clear', no: 'Keep sets', danger: true })) return;
    let old;
    if (!alive || !edit(i, from, (x, L, D) => { old = structuredClone(x); return swapExercise(D, L, i, name); })) return;
    forget(i);
    cancelTimer({ kind: 'hold', key, ex: i });
    cur = i; sel = freeSet(i); slide = 0; paint(); focus(`swap-${i}`);
    offerUndo(`Swapped to ${base(name)}`, () => {
      cancelTimer({ kind: 'hold', key, ex: i });
      edit(i, name, (_, L) => { L.ex[i] = old; });
      return () => { forget(i); cur = i; sel = freeSet(i); paint(); };
    });
  }
  const forget = i => { for (const set of [inherited, typedIn]) for (const id of [...set]) if (id.startsWith(`${i}.`)) set.delete(id); };

  function clearWorkout() {
    stay(); cancelTimer({ key });
    let before = null;
    own = true;
    store.update(D => { const L = getLog(D, date, pid); before = L && structuredClone(L); delete D.logs[key]; });
    own = false;
    if (!before) return;
    restart(); title.focus({ preventScroll: true });
    offerUndo('Workout cleared', () => {
      cancelTimer({ key });
      own = true; store.update(D => { D.logs[key] = before; }); own = false;
      return restart;
    });
  }
  function restart() {
    draft = buildLog(store.data, date, pid); inherited.clear(); typedIn.clear();
    cur = nextUp(log())?.ex ?? null; sel = cur === null ? 0 : freeSet(cur); slide = 0; paint();
  }

  function pickDay() {
    stay();
    const s = sheet('Which day was this?', h('ul', { class: 'wk-picks', 'data-kind': kind }, [...new Set([date, ...week])].sort().filter(d => d <= today && isDate(d)).reverse().map(d => {
      const L = getLog(store.data, d, pid), p = L && progress(L, pid);
      return h('li', null, h('button', { type: 'button', 'aria-current': d === date ? 'true' : null, onclick: () => { s.close(); if (d !== date) ctx.go(`#/${kind}/${pid}?date=${d}`); } },
        h('span', null, h('b', null, d === today ? 'Today' : fmt(d, 'weekday')), h('small', null, `${fmt(d, 'dm')}${p?.done ? `, ${p.done} of ${p.total} sets logged` : ''}`)),
        d === date ? h('span', { class: 'now' }, icon('check', 20), 'Selected') : icon('right', 20)));
    })));
  }
  function howTo(e, info, sg) {
    stay();
    const video = videoUrl(e.n);
    sheet(base(e.n), h('div', { class: 'wk-how' }, h('p', null, info.note), h('p', null, sg.text),
      h('p', { class: 'meta' }, 'Keep 1–3 reps in reserve on most sets. Sharp pain means stop and swap.'), extLink(video.search ? 'Find a video on YouTube' : 'Watch the video', video.url)));
  }

  /* Moving about */

  /** Cancels the automatic move to the next exercise: the person is doing something. */
  function stay() { clearTimeout(moveT); }
  function go(i, s) {
    if (!log().ex[i]) return;
    stay();
    slide = cur === null || i === cur ? 0 : i > cur ? 1 : -1;
    cur = i; sel = s ?? freeSet(i); paint();
  }
  function finish() {
    stay(); hideKeyboard();
    cur = null; slide = 0; paint();
    scrollTo({ top: 0 }); focusBox.querySelector('h2')?.focus({ preventScroll: true });
  }
  let from = null;
  focusBox.addEventListener('touchstart', ev => {
    const t = ev.touches[0], strip = ev.target.closest('.wk-sets ol');
    from = ev.touches.length > 1 || cur === null || ev.target.closest('input') || (strip && strip.scrollWidth > strip.clientWidth) ? null : { x: t.clientX, y: t.clientY, at: ev.timeStamp };
  }, { passive: true });
  // Sideways drags are ours. Otherwise the browser starts a fling of its own and the next tap only stops that.
  focusBox.addEventListener('touchmove', ev => {
    if (!from || !ev.cancelable) return;
    const x = Math.abs(ev.touches[0].clientX - from.x), y = Math.abs(ev.touches[0].clientY - from.y);
    if (x > 3 && x > 1.5 * y) ev.preventDefault();
  }, { passive: false });
  focusBox.addEventListener('touchend', ev => {
    if (!from) return;
    const t = ev.changedTouches[0], x = t.clientX - from.x, y = t.clientY - from.y, quick = ev.timeStamp - from.at < 700;
    from = null;
    if (quick && Math.abs(x) > 60 && Math.abs(x) > 2 * Math.abs(y)) go(cur + (x < 0 ? 1 : -1));
  }, { passive: true });

  /* Painting */

  const focus = f => root.querySelector(`[data-f="${f}"]`)?.focus({ preventScroll: true });
  /** Redraws the screen without losing the focused control, what is typed in it, or the caret. */
  function paint() {
    const a = document.activeElement, f = root.contains(a) ? a.dataset?.f : null;
    const typing = f && a.matches('input') ? { text: a.value, bad: a.hasAttribute('aria-invalid'), at: [a.selectionStart, a.selectionEnd] } : null;
    if (cur === null && !complete(log())) { cur = nextUp(log()).ex; sel = freeSet(cur); }
    if (cur !== null) { if (!log().ex[cur]) cur = 0; sel = Math.min(sel, log().ex[cur].rows.length - 1); }
    wasOpen = cur !== null && !log().ex[cur].rows[sel].ok;
    document.body.dataset.wk = cur === null ? 'done' : 'focus';
    focusBox.setAttribute('aria-label', cur === null ? 'Workout complete' : log().ex[cur].n);
    if (cur === null) { boxes = {}; plates.hidden = true; clear(focusBox, buildDone()); } else clear(focusBox, buildFocus());
    paintTop(); paintSteps(); paintSide(); echo(); if (cur === null) paintStage();
    if (f && !root.contains(document.activeElement)) {
      const el = root.querySelector(`[data-f="${CSS.escape(f)}"]`);
      el?.focus({ preventScroll: true });
      if (typing && el?.matches('input')) { if (typing.bad) { el.value = typing.text; typed(f[0], el); } el.setSelectionRange(...typing.at); }
    }
    requestAnimationFrame(place);
  }
  /** Keeps the equipment behind its gap in the page, whatever banners are above it. */
  function place() {
    if (alive && root.isConnected) document.body.style.setProperty('--wk-y', `${Math.round(hud.getBoundingClientRect().top + scrollY)}px`);
  }
  const turned = () => requestAnimationFrame(place);
  addEventListener('resize', turned);
  const banners = new ResizeObserver(place);
  banners.observe(hud); banners.observe(root);
  if (document.getElementById('banners')) banners.observe(document.getElementById('banners'));

  let release;
  function hostTimer() {
    release?.();
    release = showTimerIn(timerBox, key, state => {
      if (!alive) return;
      const was = timing?.mode;
      timing = state;
      root.dataset.timing = state?.mode ?? '';
      if (was !== state?.mode) paintNote();
      paintStage();
    });
  }
  // The first paint decides what is on the stage; the timer may then take it over.
  paint(); hostTimer();

  const offTimer = onTimer(({ type, timer }) => {
    if (timer.key !== key || !alive) return;
    if (type === 'show') { const n = nextUp(log(), timer.ex); if (n) go(n.ex, n.set); scrollTo(0, 0); return; }
    if (timer.kind !== 'hold') return;
    if (type === 'set' || type === 'side') lastTap = performance.now(); // a tap meant for Stop must not start the next one
    if (type === 'set') logged(timer.ex, timer.set); else { slide = 0; paint(); }
  });
  const offStore = store.subscribe((_, { source }) => {
    if (own || !alive || (source !== 'external' && source !== 'replace')) return;
    if (!getLog(store.data, date, pid) && definition(store.data) !== opened) return ctx.refresh();
    if (!getLog(store.data, date, pid)) draft = buildLog(store.data, date, pid);
    inherited.clear(); // the weights may now be ones chosen in the other tab
    // Another tab has logged the set on show: move to the next one, unless something is being typed.
    if (wasOpen && log().ex[cur]?.rows[sel]?.ok && !document.activeElement?.matches('input')) sel = freeSet(cur);
    slide = 0; paint();
  });
  const relayout = () => { slide = 0; paint(); };
  wide.addEventListener('change', relayout);
  const press = ev => { pressing = ev.type === 'pointerdown'; }, presses = ['pointerdown', 'pointerup', 'pointercancel'];
  for (const type of presses) addEventListener(type, press, true);
  return () => {
    alive = false; clearTimeout(moveT); offTimer(); offStore(); banners.disconnect(); for (const type of presses) removeEventListener(type, press, true); wide.removeEventListener('change', relayout); release();
    removeEventListener('resize', turned); delete document.body.dataset.wk; document.body.style.removeProperty('--wk-y');
  };
}
