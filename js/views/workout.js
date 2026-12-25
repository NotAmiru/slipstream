// Gym and Home: log a workout set by set.
import { h, icon, btn, clear, sheet, toast, confirmDialog, extLink, announce, kindTag, plural, reducedMotion, num } from '../ui.js';
import { addDays, fmt, isDate, weekDays } from '../dates.js';
import { WORKOUTS, exerciseInfo, videoUrl } from '../programme.js';
import {
  addSet, buildLog, getLog, landing, logKey, monthBests, progress, removeSet, suggest, swapExercise, swapOptions, trained, underWay
} from '../training.js';
import { cancelTimer, clock, complete, getTimer, nextUp, onTimer, settle, startHold, startRest, unlockAudio } from '../timer.js';

const SHORT = ['Upper A', 'Lower A', 'Core', 'Upper B', 'Lower B', 'Full body', 'Mobility'];
const MAX = { k: 1000, r: 999, s: 3600 };
const DOUBLE_TAP = 350;
const wide = matchMedia('(min-width: 960px)');

const base = name => name.replace(/, each side$/, '');
const eachSide = name => name.endsWith(', each side');
const tidy = v => { const n = num(v); return n === null || Number.isNaN(n) ? v : String(Math.round(n * 100) / 100); };
const restText = s => (!s ? 'no rest' : s < 60 ? `${s} s rest` : `${clock(s)} rest`);
const hashFor = (kind, pid, date, today) => `#/${kind}/${pid}${date === today ? '' : `?date=${date}`}`;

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

export function render(root, params, ctx) {
  const { store } = ctx, kind = params.tab === 'home' ? 'home' : 'gym', before = addDays(ctx.today(), -1);
  let today = ctx.today(), week = weekDays(today);

  // Which workout and which day. Anything out of range falls back to the usual landing workout today.
  const asked = /^\d$/.test(params[0] ?? '') && WORKOUTS[params[0]]?.kind === kind ? Number(params[0]) : null;
  const askedDate = params.query.get('date');
  // A workout still going at midnight stays on the day it was started, even from Sunday into Monday.
  const goingOn = id => underWay(getLog(store.data, before, id), before);
  const late = askedDate ? null : asked !== null ? (goingOn(asked) ? asked : null)
    : getLog(store.data, today, landing(store.data, kind, today).pid) ? null
      : WORKOUTS.find(w => w.kind === kind && goingOn(w.id) && !complete(getLog(store.data, before, w.id)))?.id ?? null;
  const pid = asked ?? late ?? landing(store.data, kind, today).pid;
  const allowed = isDate(askedDate) && askedDate <= today && (askedDate >= week[0] || (askedDate === before && goingOn(pid)));
  let date = late !== null ? before : allowed ? askedDate : today;
  if ((params[0] && asked === null) || late !== null || (askedDate && (date !== askedDate || date === today))) history.replaceState(null, '', hashFor(kind, pid, date, today));
  const W = WORKOUTS[pid], isToday = date === today;
  let key = logKey(date, pid);

  let draft = buildLog(store.data, date, pid), own = false, advanceT = 0, lastTap = { id: '', t: 0 }, dismissToast = null;
  const inherited = new Set(); // weights copied down from an earlier set, so still free to change
  const notesOpen = new Map();
  const log = () => getLog(store.data, date, pid) ?? draft;
  // A workout started late in the evening keeps its timers after midnight.
  const live = () => date === ctx.today() || underWay(getLog(store.data, date, pid), date);
  /** Left open past midnight with nothing entered: the workout belongs to the new day. */
  function newDay() {
    if (!isToday || date === ctx.today() || getLog(store.data, date, pid)) return;
    today = date = draft.date = ctx.today(); week = weekDays(today); key = logKey(date, pid);
    paintDay(); paintNotes(); paintSwitch();
  }
  let open = nextUp(log())?.ex ?? null;

  /** Every change goes through here. The first one is what saves the workout. */
  function change(fn) {
    let out;
    newDay();
    own = true;
    try {
      store.update(D => {
        let L = getLog(D, date, pid);
        if (!L) { L = structuredClone(draft); L.started = Date.now(); D.logs[key] = L; }
        out = fn(L, D);
        settle(L, key);
      });
    } finally { own = false; }
    return out;
  }

  /* Page furniture */

  const count = h('p', { class: 'wk-count' }), bar = h('span', { class: 'slats wk-bar', role: 'img' });
  const doneBox = h('div', { class: 'wk-donebox' }), list = h('ol', { class: 'exs' }), panel = h('div', { class: 'wk-panel' });
  const notes = h('div', { class: 'wk-notes' }), foot = h('div', { class: 'wk-foot' });
  const switcher = h('nav', { class: 'wk-switch', 'aria-label': `${kind === 'gym' ? 'Gym' : 'Home'} workouts` });
  const warm = h('details', { class: 'warm' }, h('summary', null, icon('timer', 20), h('b', null, 'Warm-up'), h('span', { class: 'warm-line' }, W.warmup), icon('down', 20)),
    h('p', null, W.warmup));

  const dayBtn = h('button', { type: 'button', class: `wk-day${isToday ? '' : ' past'}`, 'data-f': 'day', 'aria-haspopup': 'dialog', onclick: pickDay });
  function paintDay() {
    dayBtn.setAttribute('aria-label', `Logging to ${isToday ? 'today, ' : ''}${fmt(date, 'long')}. Change day`);
    clear(dayBtn, icon('calendar', 20), h('span', null, isToday ? 'Today' : fmt(date, 'weekday'), h('small', null, fmt(date, 'dm'))), icon('down', 18));
  }
  paintDay();

  const planned = week[(Array.isArray(store.data.plan) ? store.data.plan : []).indexOf(pid)];
  const due = isToday && planned > today && !week.some(d => trained(getLog(store.data, d, pid)));
  root.append(
    h('header', { class: 'wk-head', 'data-kind': kind },
      h('div', { class: 'wk-title' }, h('h1', { tabindex: '-1' }, W.title), h('p', { class: 'meta' }, W.focus)),
      h('div', { class: 'wk-when' }, kindTag(kind), dayBtn),
      h('div', { class: 'wk-prog' }, bar, count)),
    switcher, notes,
    h('div', { class: 'wk-grid', 'data-kind': kind }, h('div', { class: 'wk-list' }, warm, list), panel),
    foot);

  function paintSwitch() {
    clear(switcher, WORKOUTS.filter(w => w.kind === kind).map(w => {
      const day = week[store.data.plan.indexOf(w.id)], did = week.some(d => d <= today && trained(getLog(store.data, d, w.id)));
      return h('a', {
        href: hashFor(kind, w.id, date, today), 'aria-current': w.id === pid ? 'page' : null, 'data-kind': kind,
        'aria-label': `${w.title}, ${fmt(day, 'weekday')}${did ? ', done this week' : ''}`
      }, h('b', null, SHORT[w.id]), h('small', null, did && icon('check', 14), fmt(day, 'weekday').slice(0, 3)));
    }));
  }
  function paintNotes() {
    const other = !getLog(store.data, date, pid) && week.filter(d => d !== date && d <= today && trained(getLog(store.data, d, pid))).at(-1);
    const p = other && progress(getLog(store.data, other, pid), pid);
    clear(notes,
      !isToday && h('div', { class: 'wk-note past' }, icon('calendar', 22),
        h('p', null, h('b', null, `Logging to ${fmt(date, 'weekday')}`), live() ? 'You started before midnight.' : 'No timers for past days.'),
        h('a', { class: 'btn small solid', href: `#/${kind}/${pid}?date=${today}` }, 'Use today')),
      due && h('div', { class: 'wk-note' }, icon('calendar', 22), h('p', null, `Due ${fmt(planned, 'weekday')}. Start early and it logs to today.`)),
      other && h('div', { class: 'wk-note' }, icon('history', 22),
        h('p', null, `${p.done} of ${p.total} sets logged on ${fmt(other, 'weekday')}.`),
        h('a', { class: 'btn small quiet', href: hashFor(kind, pid, other, today) }, p.state === 'review' ? 'Review' : 'Carry on')));
  }
  function paintProgress() {
    const L = log(), p = progress(L, pid);
    clear(bar, L.ex.flatMap((e, i) => e.rows.map((r, s) => h('i', { class: [r.ok && 'on', !s && i && 'gap'].filter(Boolean).join(' ') || null }))));
    bar.setAttribute('aria-label', `${p.done} of ${p.total} sets done`);
    clear(count, h('b', { class: 'num' }, p.done), ` of ${p.total} sets`);
    clear(foot, h('p', { class: 'meta' }, 'Keep 1–3 reps in reserve on most sets. Sharp pain means stop and swap.'),
      getLog(store.data, date, pid) && btn('Clear workout', { kind: 'plain', ico: 'trash', class: 'small', 'data-f': 'clear', onclick: clearWorkout }));
    warm.hidden = p.done > 0;
  }

  function paintDone() {
    const L = log();
    if (!complete(L)) { clear(doneBox); return; }
    let sets = 0, reps = 0, secs = 0, volume = 0;
    for (const e of L.ex) for (const r of e.rows) {
      sets++;
      if (e.time) secs += num(r.r) || 0;
      else { reps += num(r.r) || 0; volume += (num(r.k) || 0) * (num(r.r) || 0); }
    }
    const mins = L.ended && L.started ? Math.round((L.ended - L.started) / 60000) : 0;
    const names = new Set(L.ex.map(e => e.n));
    const best = monthBests(store.data, date).filter(b => b.date === date && names.has(b.name));
    const stat = (v, label) => h('div', null, h('dt', null, label), h('dd', { class: 'num' }, v));
    const n = v => Math.round(v).toLocaleString('en-GB');
    clear(doneBox, h('section', { class: 'wk-done', 'data-kind': kind, 'aria-label': 'Workout complete' },
      h('span', { class: 'slats lg', 'aria-hidden': 'true' }, L.ex.map((_, i) => h('i', { style: { '--i': i } }))),
      h('h2', { tabindex: '-1' }, 'Workout done'),
      h('dl', null, stat(sets, 'Sets'), mins >= 2 && mins <= 300 && stat(mins, 'Minutes'),
        volume > 0 ? stat(n(volume), 'Kg lifted') : reps > 0 && stat(n(reps), 'Reps'),
        !volume && secs > 0 && stat(clock(secs), 'Hold time')),
      best.length > 0 && h('div', { class: 'wk-bests' }, h('h3', null, icon('trophy', 20), plural(best.length, 'new best')),
        h('ul', null, best.map(b => h('li', null, h('span', null, base(b.name)), h('b', null, setsText([b], b.time)))))),
      h('a', { class: 'btn done-go', href: '#/overview' }, h('span', null, 'Back to Overview'), icon('right', 20)),
      h('p', null, 'Open any exercise to change a set.')));
  }

  /* Exercises */

  const specOf = i => W.exercises[i];
  function headBits(e, i, { sub = true } = {}) {
    const spec = specOf(i), done = e.rows.every(r => r.ok);
    const target = `${spec?.sets ?? e.rows.length} × ${e.min}–${e.max} ${e.time ? 's' : 'reps'}${eachSide(e.n) ? ' each side' : ''}`;
    return [h('span', { class: 'ex-n num' }, done ? icon('check', 24) : i + 1),
      h('span', { class: 'ex-t' }, h('b', null, base(e.n)),
        sub && h('small', null, done && open !== i ? setsText(e.rows, e.time) : [target, ' · ', h('span', { class: 'nb' }, restText(spec?.rest ?? 60))]))];
  }
  function buildItem(i) {
    const e = log().ex[i], isOpen = open === i, done = e.rows.every(r => r.ok), some = e.rows.some(r => r.ok);
    const current = nextUp(log())?.ex === i;
    const head = h('button', {
      type: 'button', class: 'ex-h', 'data-f': `ex-${i}`, 'aria-expanded': wide.matches ? null : String(isOpen), 'aria-current': wide.matches && isOpen ? 'true' : null,
      'aria-label': `${i + 1}. ${e.n}. ${done ? `Done, ${setsText(e.rows, e.time)}` : `${e.rows.filter(r => r.ok).length} of ${e.rows.length} sets done`}`,
      onclick: () => show(wide.matches ? i : isOpen ? null : i)
    }, headBits(e, i), !isOpen && !done && some && h('span', { class: 'slats sm', 'aria-hidden': 'true' }, e.rows.map(r => h('i', { class: r.ok ? 'on' : null }))),
    h('span', { class: 'ex-c' }, icon(wide.matches ? 'right' : isOpen ? 'up' : 'down', 20)));
    return h('li', { class: 'ex', 'data-i': i, 'data-open': String(isOpen), 'data-state': done ? 'done' : current ? 'current' : 'todo' },
      h('h2', null, head), isOpen && !wide.matches && buildBody(i));
  }
  function buildPanel() {
    if (!wide.matches) return clear(panel);
    const e = open === null ? null : log().ex[open];
    return clear(panel, doneBox, e && h('section', { class: 'ex', 'data-open': 'true', 'aria-label': e.n },
      h('header', { class: 'ex-h' }, headBits(e, open)), buildBody(open)));
  }

  function buildBody(i) {
    const L = log(), e = L.ex[i], spec = specOf(i), info = exerciseInfo(e.n);
    const weighted = info ? info.weighted : e.rows.some(r => r.k);
    const sg = suggest(store.data, e.n, { min: e.min, max: e.max, time: e.time, sets: spec?.sets ?? e.rows.length }, date);
    const video = videoUrl(e.n), noteId = `how-${i}`, showNote = wide.matches || (notesOpen.get(e.n) ?? !sg.last);
    const note = h('p', { class: 'ex-note', id: noteId, hidden: !showNote }, info?.note);
    const how = info?.note && !wide.matches && h('button', {
      type: 'button', class: 'tool', 'data-f': `how-${i}`, 'aria-expanded': String(showNote), 'aria-controls': noteId,
      onclick: ev => { note.hidden = !note.hidden; notesOpen.set(e.n, !note.hidden); ev.currentTarget.setAttribute('aria-expanded', String(!note.hidden)); }
    }, icon('info', 20), h('span', null, 'How to'));
    const options = swapOptions(pid, i, e.n);
    const nextSet = e.rows.findIndex(r => !r.ok), timed = e.time && live();
    return h('div', { class: 'ex-b' },
      h('div', { class: 'ex-info' },
        sg.last && h('p', { class: 'wk-last' }, h('span', null, 'Last time', h('small', null, fmt(sg.last.date))), h('b', null, setsText(sg.last.rows, e.time))),
        h('p', { class: `wk-tip${sg.up ? ' up' : ''}` }, sg.up && icon('up', 20), h('span', null, sg.text))),
      h('div', { class: `wk-sets${weighted ? ' has-k' : ''}${timed ? ' has-time' : ''}` },
        h('div', { class: 'set-cols', 'aria-hidden': 'true' }, h('span', null, 'Set'),
          weighted && h('span', null, info?.perDumbbell ? 'kg per dumbbell' : 'kg'),
          h('span', null, e.time ? 'Seconds' : eachSide(e.n) ? 'Reps a side' : 'Reps'), timed && h('span'), h('span', null, 'Done')),
        e.rows.map((_, s) => buildRow(i, s, weighted, s === nextSet)),
        h('div', { class: 'set-edit' },
          h('button', { type: 'button', class: 'tool', 'data-f': `add-${i}`, onclick: () => addOne(i) }, icon('plus', 20), h('span', null, 'Add set')),
          h('button', { type: 'button', class: 'tool', 'data-f': `rem-${i}`, disabled: e.rows.length < 2, onclick: () => removeOne(i) }, icon('minus', 20), h('span', null, 'Remove set')))),
      h('div', { class: 'ex-tools' },
        h('div', { class: 'tools' },
          options.length > 1 && h('button', { type: 'button', class: 'tool', 'data-f': `swap-${i}`, 'aria-haspopup': 'dialog', onclick: () => swapMenu(i) }, icon('swap', 20), h('span', null, 'Swap')),
          extLink(h('span', null, video.search ? 'Find video' : 'Video'), video.url, { ico: 'video', class: 'tool' }), how),
        note));
  }

  function buildRow(i, s, weighted, isNext) {
    const e = log().ex[i], row = e.rows[s], info = exerciseInfo(e.n), t = getTimer();
    const holding = t?.kind === 'hold' && t.key === key && t.ex === i && t.set === s && t.name === e.n;
    const sides = e.time && eachSide(e.n) ? 2 : 1, err = h('p', { class: 'field-error', id: `err-${i}-${s}`, role: 'alert' });
    const input = field => h('input', {
      type: 'text', inputmode: field === 'k' ? 'decimal' : 'numeric', class: 'box num', maxlength: 7, autocomplete: 'off', enterkeyhint: field === 'k' ? 'next' : 'done',
      value: field === 'k' ? row.k : row.r, readonly: holding, 'data-f': `${field}-${i}-${s}`,
      'aria-label': field === 'k' ? `Set ${s + 1} weight in kilograms${info?.perDumbbell ? ' per dumbbell' : ''}, ${e.n}` : `Set ${s + 1} ${e.time ? 'seconds' : 'reps'}, ${e.n}`,
      onfocus: ev => { clearTimeout(advanceT); ev.target.select(); },
      oninput: ev => typed(i, s, field, ev.target, fail),
      onkeydown: ev => keys(ev, i, s, field, weighted)
    });
    const k = weighted && input('k'), r = input('r');
    /** Shows a problem under the row and returns focus to the box at fault. */
    function fail(box, message, focus) {
      err.textContent = message || '';
      for (const b of [k, r]) if (b) { b.removeAttribute('aria-invalid'); b.removeAttribute('aria-describedby'); }
      if (!message) return;
      box.setAttribute('aria-invalid', 'true'); box.setAttribute('aria-describedby', err.id);
      if (focus) box.focus();
    }
    const side2 = sides === 2 && row.half && !row.ok;
    return h('div', { class: 'wk-set', role: 'group', 'aria-label': `Set ${s + 1}`, 'data-ok': String(row.ok === true), 'data-next': String(isNext), 'data-hold': String(holding) },
      h('span', { class: 'set-n num', 'aria-hidden': 'true' }, s + 1), k, r,
      e.time && live() && (!row.ok ? h('button', {
        type: 'button', class: `hold${holding ? ' stop' : ''}`, 'data-f': `start-${i}-${s}`, 'aria-label': `${holding ? 'Stop' : side2 ? 'Start side 2' : sides === 2 ? 'Start side 1' : 'Start'}, set ${s + 1}, ${e.n}`,
        onclick: () => {
          // The second tap of a double tap must not stop what the first one started.
          const id = `hold ${i}.${s}`, now = performance.now();
          if (lastTap.id === id && now - lastTap.t < DOUBLE_TAP) return;
          lastTap = { id, t: now };
          if (holding) cancelTimer({ kind: 'hold', key, ex: i, set: s }); else begin(i, s, r, side2 ? 2 : 1, sides, fail);
        }
      }, icon(holding ? 'close' : 'play', 18), h('span', null, holding ? 'Stop' : side2 ? 'Side 2' : sides === 2 ? 'Side 1' : 'Start')) : h('span')),
      h('button', {
        type: 'button', class: 'tick', 'data-f': `tick-${i}-${s}`, 'aria-pressed': String(row.ok === true), 'aria-label': `Set ${s + 1} done, ${e.n}`,
        onclick: () => tick(i, s, k, r, fail)
      }, icon('check', 28)),
      side2 && !holding && h('p', { class: 'side-note' }, 'Side 1 done. Start side 2 when you’re ready.'), err);
  }

  /* Logging */

  function typed(i, s, field, box, fail) {
    const e = log().ex[i], c = check(field, box.value, e.time), ok = e.rows[s].ok === true;
    if (field === 'k') inherited.delete(`${i}.${s}`);
    // A logged set keeps its last good number; an open one may be blank for now.
    if (c.error && (ok || !c.blank)) return fail(box, c.error);
    fail(box, '');
    const text = c.blank ? '' : ok ? tidy(box.value) : box.value.trim().replace(',', '.'), filled = [];
    change(L => {
      const rows = L.ex[i]?.rows;
      if (!rows?.[s]) return;
      rows[s][field] = text;
      if (field !== 'k') return;
      for (let x = s + 1; x < rows.length; x++) {
        const id = `${i}.${x}`;
        if (rows[x].ok || (rows[x].k !== '' && !inherited.has(id))) continue;
        rows[x].k = text; inherited.add(id); filled.push(x);
      }
    });
    for (const x of filled) { const el = root.querySelector(`[data-f="k-${i}-${x}"]`); if (el) el.value = text; }
    if (!foot.querySelector('.btn')) paintProgress();
  }

  function keys(ev, i, s, field, weighted) {
    const find = f => root.querySelector(`[data-f="${f}"]`);
    if (ev.key === 'Enter') {
      ev.preventDefault();
      if (ev.repeat) return; // holding the key down must not tick set after set
      if (field === 'k') return find(`r-${i}-${s}`)?.focus();
      if (!log().ex[i].rows[s].ok) find(`tick-${i}-${s}`)?.click();
      if (log().ex[i].rows[s].ok) find(`${weighted ? 'k' : 'r'}-${i}-${s + 1}`)?.focus();
    } else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
      const e = log().ex[i], step = field === 'k' ? exerciseInfo(e.n)?.step || 2.5 : e.time ? 5 : 1, now = num(ev.target.value);
      if (now === null || Number.isNaN(now)) return;
      ev.preventDefault();
      ev.target.value = tidy(Math.max(field === 'k' ? 0 : 1, now + (ev.key === 'ArrowUp' ? step : -step)));
      ev.target.dispatchEvent(new Event('input'));
    }
  }

  function tick(i, s, k, r, fail) {
    const id = `${i}.${s}`, now = performance.now();
    if (now - lastTap.t < DOUBLE_TAP && (lastTap.id === id || lastTap.id === 'moved')) return;
    clearTimeout(advanceT);
    const was = log().ex[i].rows[s].ok === true;
    if (!was) {
      const time = log().ex[i].time;
      for (const [box, field] of [[k, 'k'], [r, 'r']]) {
        const c = box && check(field, box.value, time);
        if (c?.error) { fail(box, c.error, true); return; }
      }
    }
    lastTap = { id, t: now };
    dismissToast?.(); dismissToast = null;
    const values = was ? null : { k: k ? tidy(k.value) : '', r: tidy(r.value) };
    const done = change(L => {
      const row = L.ex[i]?.rows[s];
      if (!row) return false;
      row.ok = !was; delete row.half;
      if (values) Object.assign(row, values);
      return complete(L);
    });
    if (!was) unlockAudio();
    // Put the keyboard away so the rest timer is in view.
    if (root.contains(document.activeElement) && document.activeElement.matches('input')) document.activeElement.blur();
    const t = getTimer();
    if (t?.key === key && t.ex === i && t.set === s) cancelTimer({ key, ex: i, set: s });
    if (!was && done) cancelTimer({ key });
    else if (!was && live() && getTimer()?.kind !== 'hold') startRest({ key, ex: i, set: s });
    if (!was) announce(done ? 'Set done. Workout complete.' : `Set ${s + 1} done`);
    repaint([i]);
    if (!was) { root.querySelector(`[data-f="tick-${i}-${s}"]`)?.classList.add('pop'); moveOn(i); keepNextInView(); }
  }

  /** The timer dock has just appeared, so make sure it is not covering the next set. */
  function keepNextInView() {
    setTimeout(() => root.querySelector('.wk-set[data-next="true"]')?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' }), 80);
  }
  /** After the last set of an exercise, folds it away and opens the next one. */
  function moveOn(i) {
    clearTimeout(advanceT);
    if (open !== i || !log().ex[i].rows.every(r => r.ok)) return;
    advanceT = setTimeout(() => {
      lastTap = { id: 'moved', t: performance.now() };
      const next = nextUp(log(), i);
      show(next?.ex ?? null, true);
    }, 750);
  }

  function begin(i, s, box, side, sides, fail) {
    const e = log().ex[i], c = check('r', box.value, true);
    if (c.error) return fail(box, c.error, true);
    clearTimeout(advanceT); box.blur();
    // Saved first, so the finished hold has a set to tick.
    change(L => { L.ex[i].rows[s].r = String(c.value); });
    startHold({ key, ex: i, set: s, name: e.n, seconds: c.value, side, sides, halfway: !!exerciseInfo(e.n)?.halfway });
    keepNextInView();
  }

  function addOne(i) {
    clearTimeout(advanceT);
    change(L => { addSet(L, i); });
    repaint([i]); announce(`${plural(log().ex[i].rows.length, 'set')} now`);
  }
  function removeOne(i) {
    clearTimeout(advanceT);
    const s = log().ex[i].rows.length - 1;
    const gone = change(L => { const r = removeSet(L, i); return r && structuredClone(r); });
    if (!gone) return;
    inherited.delete(`${i}.${s}`);
    cancelTimer({ kind: 'hold', key, ex: i, set: s });
    if (complete(log())) cancelTimer({ key });
    repaint([i]);
    if (document.activeElement === document.body) focus(`add-${i}`); // the button is off at one set
    if (gone.ok) dismissToast = toast(`Set ${s + 1} removed`, { action: 'Undo', onAction: () => { change(L => { L.ex[i].rows.splice(s, 0, gone); }); if (reopened()) return; repaint([i]); } });
    else announce(`${plural(log().ex[i].rows.length, 'set')} now`);
  }

  function swapMenu(i) {
    clearTimeout(advanceT);
    const e = log().ex[i];
    const s = sheet('Swap exercise', h('ul', { class: 'swaps' }, swapOptions(pid, i, e.n).map(o => {
      const last = suggest(store.data, o.name, o, date).last;
      return h('li', null, h('button', { type: 'button', 'aria-current': o.current ? 'true' : null, onclick: () => { s.close(); if (!o.current) swapTo(i, o.name); } },
        h('span', null, h('b', null, base(o.name)),
          h('small', null, `${o.sets} × ${o.min}–${o.max} ${o.time ? 's' : 'reps'}${eachSide(o.name) ? ' each side' : ''}${o.original ? ' · In the plan' : ''}`),
          last && h('small', null, `Last: ${setsText(last.rows, o.time)}`)),
        o.current ? h('span', { class: 'now' }, icon('check', 20), 'Current') : icon('right', 20)));
    })));
  }
  async function swapTo(i, name) {
    const was = log().ex[i], n = was.rows.filter(r => r.ok).length;
    if (n && !await confirmDialog('Replace logged sets?', `You have logged ${plural(n, 'set')} of ${base(was.n)} here. Swapping to ${base(name)} clears ${n === 1 ? 'it' : 'them'}.`, { yes: 'Swap and clear', no: 'Keep sets', danger: true })) return;
    const old = structuredClone(log().ex[i]); // a hold may have ticked a set while the question was up
    if (!root.isConnected || !change((L, D) => swapExercise(D, L, i, name))) return;
    for (const id of [...inherited]) if (id.startsWith(`${i}.`)) inherited.delete(id);
    cancelTimer({ kind: 'hold', key, ex: i });
    open = i; repaint();
    focus(`swap-${i}`);
    dismissToast = toast(`Swapped to ${base(name)}`, { action: 'Undo', onAction: () => {
      cancelTimer({ kind: 'hold', key, ex: i });
      change(L => { L.ex[i] = old; }); if (reopened()) return; repaint();
    } });
  }

  function clearWorkout() {
    clearTimeout(advanceT);
    const before = getLog(store.data, date, pid) && structuredClone(getLog(store.data, date, pid));
    if (!before) return;
    cancelTimer({ key });
    own = true;
    store.update(D => { delete D.logs[key]; });
    own = false;
    restart();
    scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
    root.querySelector('h1').focus({ preventScroll: true });
    dismissToast = toast('Workout cleared', { action: 'Undo', onAction: () => {
      cancelTimer({ key });
      own = true; store.update(D => { D.logs[key] = before; }); own = false;
      if (!reopened()) restart();
    } });
  }
  /** Undo can be pressed after moving on, when this workout may be open again in a newer view. */
  function reopened() { if (root.isConnected) return false; ctx.refresh(); return true; }
  function restart() {
    draft = buildLog(store.data, date, pid); inherited.clear();
    open = nextUp(log())?.ex ?? null; repaint();
  }

  function pickDay() {
    const s = sheet('Which day was this?', h('ul', { class: 'swaps days' }, [...new Set([date, ...week])].sort().filter(d => d <= today).reverse().map(d => {
      const L = getLog(store.data, d, pid), p = L && progress(L, pid);
      return h('li', null, h('button', { type: 'button', 'aria-current': d === date ? 'true' : null, onclick: () => { s.close(); if (d !== date) ctx.go(`#/${kind}/${pid}?date=${d}`); } },
        h('span', null, h('b', null, d === today ? 'Today' : fmt(d, 'weekday')), h('small', null, `${fmt(d, 'dm')}${p?.done ? ` · ${p.done} of ${p.total} sets logged` : ''}`)),
        d === date ? h('span', { class: 'now' }, icon('check', 20), 'Selected') : icon('right', 20)));
    })));
  }

  /* Painting */

  const focus = f => root.querySelector(`[data-f="${f}"]`)?.focus({ preventScroll: true });
  /** Redraws some exercises, or everything, without losing the focused control or the caret. */
  function repaint(only) {
    const a = document.activeElement, f = root.contains(a) ? a.dataset?.f : null, caret = f && a.matches('input') ? [a.selectionStart, a.selectionEnd] : null;
    if (only) for (const i of only) list.children[i]?.replaceWith(buildItem(i));
    else clear(list, log().ex.map((_, i) => buildItem(i)));
    paintDone(); buildPanel();
    if (!wide.matches) root.querySelector('.wk-list').prepend(doneBox);
    // The "current" mark can move to another row.
    const cur = nextUp(log())?.ex;
    [...list.children].forEach((li, i) => { if (li.dataset.state !== 'done') li.dataset.state = i === cur ? 'current' : 'todo'; });
    paintProgress(); paintNotes(); paintSwitch();
    if (f && !root.contains(document.activeElement)) {
      const el = root.querySelector(`[data-f="${f}"]`);
      el?.focus({ preventScroll: true });
      if (caret && el?.matches('input')) el.setSelectionRange(...caret);
    }
  }
  function show(i, moved = false) {
    clearTimeout(advanceT);
    const inside = moved && root.contains(document.activeElement);
    open = i; repaint();
    if (i === null) {
      if (!moved) return;
      doneBox.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
      doneBox.querySelector('h2')?.focus({ preventScroll: true });
      return;
    }
    if (inside) focus(`ex-${i}`);
    if (!wide.matches || moved) reveal(moved);
  }
  /** Brings the open exercise to the top of the screen if its controls are not all in view. */
  function reveal(always) {
    const el = wide.matches ? panel : list.children[open];
    if (!el) return;
    const b = el.getBoundingClientRect(), bottom = innerHeight - (parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) || 0);
    if (b.top >= 0 && (b.bottom <= bottom || (always && b.top < 120))) return;
    el.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
  }

  repaint();
  // Coming back mid-workout: go straight to the set that is next.
  requestAnimationFrame(() => {
    if (!root.isConnected || scrollY > 0 || open === null || !progress(log(), pid).done) return;
    const b = root.querySelector('.wk-set[data-next="true"]')?.getBoundingClientRect();
    if (b && b.bottom > innerHeight - 130) list.children[open]?.scrollIntoView({ block: 'start', behavior: 'instant' });
  });

  const offTimer = onTimer(({ type, timer }) => {
    if (timer.key !== key || !root.isConnected) return;
    if (type === 'show') { const n = nextUp(log(), timer.ex); if (n) show(n.ex); reveal(); return; }
    if (timer.kind !== 'hold') return;
    repaint([timer.ex]);
    if (type === 'set') moveOn(timer.ex);
  });
  const offStore = store.subscribe((_, { source }) => {
    if (own || !root.isConnected || (source !== 'external' && source !== 'replace')) return;
    if (!getLog(store.data, date, pid)) draft = buildLog(store.data, date, pid);
    if (open !== null && !log().ex[open]) open = 0;
    repaint();
  });
  const relayout = () => { if (wide.matches && open === null && !complete(log())) open = nextUp(log())?.ex ?? 0; repaint(); };
  wide.addEventListener('change', relayout);
  return () => { clearTimeout(advanceT); offTimer(); offStore(); wide.removeEventListener('change', relayout); };
}
