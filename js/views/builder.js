// The workout builder: name, exercises, sets and rests, then start it or give it a day.
import { dropdown } from '../dropdown.js';
import { h, icon, btn, iconBtn, card, clear, sheet, toast, field, segmented, empty, announce, plural } from '../ui.js';
import { AREAS, allWorkouts, exerciseInfo, libraryName, ownWorkout, usedAt, workoutOf } from '../programme.js';
import {
  LIMITS, content, deleteWorkout, estimate, hasLogs, libraryEntry, nameTaken, ownExercises, plainText, problems, restoreWorkout, saveWorkout, tidyWorkout, typedEntry
} from '../custom.js';
import { bests, planOf, setDay, versions } from '../training.js';
import { fmt, dayIndex, weekDays } from '../dates.js';
import { clock } from '../timer.js';
import { equipment } from './history.js';

const SIDE = ', each side';
const wide = matchMedia('(min-width: 1400px)');
const base = name => (name.endsWith(SIDE) ? name.slice(0, -SIDE.length) : name);
const eachSide = name => name.endsWith(SIDE);
const restText = s => (!s ? 'no rest' : s < 60 ? `${s} s rest` : `${clock(s)} rest`);
const targetText = e => `${e.sets} × ${e.min === e.max ? e.min : `${e.min}–${e.max}`} ${e.time ? 'seconds' : 'reps'}${eachSide(e.name) ? ' a side' : ''}, ${restText(e.rest)}`;
/** "5 exercises, 15 sets, about 40 min". To the nearest 5 minutes, because nobody can promise better. */
export function workoutFacts(w) {
  const { sets, seconds } = estimate(w), m = seconds / 60;
  const time = m < 10 ? Math.max(1, Math.round(m)) : Math.round(m / 5) * 5;
  return `${plural(w.exercises.length, 'exercise')}, ${plural(sets, 'set')}, about ${time < 60 ? `${time} min` : `${Math.floor(time / 60)} hr${time % 60 ? ` ${time % 60} min` : ''}`}`;
}
/** A copy to edit, without the parts that belong to the workout it came from. */
const copyOf = ({ title, kind, warmup, exercises }) => structuredClone({ title, kind, warmup: warmup ?? '', exercises: exercises.map(({ swaps, ...e }) => e) });
export const hasDraft = (D, key) => { const d = D.builds?.[key]; return !!d && (key !== 'new' || !!(d.title || d.warmup || d.exercises.length)); };

let opened = null; // the exercise being changed: {key, i}
let lastSave = null; // {id, status}, for the screen that follows

const back = () => h('a', { class: 'btn small quiet plan-back', href: '#/plan' }, icon('left', 20), 'Edit plan');

export function render(root, params, ctx) {
  const { store } = ctx;
  let id = params[0] ?? null;
  if (id !== null) {
    // An old address of a workout that has a newer version opens that one.
    if (!ownWorkout(store.data, id) || ownWorkout(store.data, id).archived) {
      const now = allWorkouts(store.data).findLast(w => w.own && versions(store.data, w.id).includes(Number(id)));
      if (!now) {
        root.append(h('header', { class: 'plan-head alone' }, back(), h('h1', { tabindex: '-1' }, 'Workout not found')),
          h('p', null, 'It has been deleted, or it belongs to another device.'), h('div', null, h('a', { class: 'btn primary', href: '#/build' }, 'Build a workout')));
        return null;
      }
      id = now.id;
      history.replaceState(null, '', `#/build/${id}${params[1] ? `/${params[1]}` : ''}`);
    }
    id = Number(id);
    if (params[1] === 'saved') return saved(root, id, ctx);
  }
  return builder(root, id, params, ctx);
}

/* ---- Building ---- */

function builder(root, id, params, ctx) {
  const { store } = ctx, key = id === null ? 'new' : String(id);
  const start = id === null ? { title: '', kind: params.query.get('kind') === 'home' ? 'home' : 'gym', warmup: '', exercises: [] }
    : { ...copyOf(ownWorkout(store.data, id)), base: content(ownWorkout(store.data, id)) };
  /** The unfinished workout. It lives in the saved data, so leaving or reloading loses nothing. */
  const now = () => store.data.builds?.[key] ?? start;
  let alive = true, own = false, dismiss = null;
  if (opened?.key !== key) opened = null;

  function edit(fn) {
    own = true;
    const ok = store.update(D => { (D.builds ??= {})[key] ??= structuredClone(start); fn(D.builds[key]); });
    own = false;
    if (!ok) toast(store.status.message, { kind: 'error', ms: 10000 });
  }
  /** Redraws here, or wherever the person is now if they have moved on. */
  const redraw = () => { if (alive) paint(); else ctx.refresh(); };

  /* Page */

  const note = h('p', { class: 'meta bd-note' });
  const name = h('input', {
    type: 'text', id: 'bd-name', maxlength: LIMITS.title, autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done', value: now().title,
    oninput: () => { edit(d => { d.title = name.value; }); nameField.error(''); paintNote(); }, onkeydown: e => { if (e.key === 'Enter') name.blur(); }
  });
  const nameField = field('Name', name);
  const place = segmented('Where', [{ value: 'gym', label: 'Gym', ico: 'gym' }, { value: 'home', label: 'Home', ico: 'home' }], now().kind, v => { edit(d => { d.kind = v; }); paint(); picker?.sync(); });
  const totals = h('p', { class: 'meta', role: 'status' }), list = h('ol', { class: 'bd-list' }), error = h('p', { class: 'field-error', role: 'alert' });
  const warm = h('textarea', { id: 'bd-warm', rows: 2, maxlength: LIMITS.warmup, value: now().warmup, oninput: () => { edit(d => { d.warmup = warm.value; }); paintNote(); } });
  const foot = h('div', { class: 'bd-foot' }), extra = h('div', { class: 'bd-extra' });
  const exercises = h('section', { class: 'card', 'aria-label': 'Exercises' }, h('header', { class: 'cardhead' }, h('h2', null, 'Exercises'), totals), list, error);
  const picker = wide.matches ? exercisePicker() : null;
  root.append(h('div', { class: 'stage-space' }), h('header', { class: 'plan-head thru' }, back(), h('h1', { tabindex: '-1' }, id === null ? 'Build a workout' : 'Edit workout'), note),
    h('div', { class: 'bd-cols' },
      h('div', { class: 'bd-main' }, h('div', { class: 'bd-top' }, nameField, place), exercises, field('Warm-up', warm, { hint: 'Optional. Shown before your first set.' }), foot, extra),
      picker && h('section', { class: 'card bd-side', 'aria-label': 'Add exercises' }, h('header', { class: 'cardhead' }, h('h2', null, 'Add exercises')), picker.el)));

  function paintNote() {
    const draft = hasDraft(store.data, key);
    note.textContent = draft ? 'Not saved yet. This draft is kept on this device.' : id !== null && hasLogs(store.data, id) ? 'Workouts you have already logged will not change.' : '';
    note.hidden = !note.textContent;
    clear(extra, draft && btn(id === null ? 'Discard draft' : 'Discard changes', { kind: 'plain', ico: 'undo', class: 'small', 'data-f': 'discard', onclick: discard }),
      id !== null && btn('Delete workout', { kind: 'plain', ico: 'trash', class: 'small', 'data-f': 'delete', onclick: remove }));
  }
  function paintTotals() {
    const d = now();
    totals.textContent = d.exercises.length ? `${workoutFacts(d).replace(/^\d+ exercises?, /, '')}${d.warmup ? ', without the warm-up' : ''}` : '';
  }
  /** The equipment for the open exercise, or else the last one in the list. */
  let staged = '';
  function paintStage() {
    const { exercises: all, kind } = now(), e = all[opened?.i] ?? all.at(-1), info = e && (exerciseInfo(e.name) ?? { own: true });
    const weighted = e && (info.own ? e.weighted : !e.time && !usedAt(e.name, 'home'));
    const [model, params] = e ? equipment(e.name, weighted ? Number(bests(store.data)[e.name]?.k) || 20 : 0, info) : kind === 'home' ? ['mat', { progress: 1 }] : ['barbell', { kg: 20 }];
    const at = model + kind;
    if (at !== staged) ctx.stage.show(model, params, { kind, size: 'compact' });
    staged = at;
  }
  function paint() {
    const a = document.activeElement, f = root.contains(a) ? a.dataset.f : null, d = now(), none = !d.exercises.length;
    root.dataset.kind = d.kind;
    place.setValue(d.kind);
    clear(list, d.exercises.map(row));
    list.hidden = none;
    exercises.querySelector('.empty')?.remove();
    if (none) list.after(empty('No exercises yet', null, btn('Copy a workout', { ico: 'copy', class: 'small', 'data-f': 'copy', 'aria-haspopup': 'dialog', onclick: copySheet })));
    clear(foot, !wide.matches && btn('Add exercises', { kind: none ? 'kind' : 'quiet', ico: 'plus', 'data-f': 'add', 'aria-haspopup': 'dialog', onclick: addSheet }),
      btn(id === null ? 'Save workout' : 'Save changes', { kind: none ? 'quiet' : 'kind', 'data-f': 'save', onclick: save }));
    paintTotals(); paintNote(); paintStage();
    if (f && !root.contains(document.activeElement)) focus(f);
  }
  const focus = f => root.querySelector(`[data-f="${f}"]`)?.focus({ preventScroll: true });

  /* One exercise */

  function row(e, i, all) {
    const open = opened?.i === i, n = all.length, words = h('small', null, targetText(e));
    return h('li', { class: open ? 'open' : null },
      h('div', { class: 'bd-row' },
        h('button', { type: 'button', class: 'bd-name', 'data-f': `ex-${i}`, 'aria-expanded': String(open), onclick: () => { opened = open ? null : { key, i }; paint(); } },
          h('span', { class: 'bd-n num', 'aria-hidden': 'true' }, i + 1), h('span', { class: 'bd-w' }, h('b', null, base(e.name)), words)),
        iconBtn('up', `Move ${base(e.name)} up`, () => move(i, -1), { disabled: i === 0, class: 'bare', 'data-f': `up-${i}` }),
        iconBtn('down', `Move ${base(e.name)} down`, () => move(i, 1), { disabled: i === n - 1, class: 'bare', 'data-f': `down-${i}` })),
      open && details(e, i, words));
  }
  function details(e, i, words) {
    const unit = e.time ? 'seconds' : 'reps', ofRow = fn => edit(d => { const x = d.exercises[i]; if (x?.name === e.name) fn(x); });
    const box = (label, f, step, range) => {
      const value = () => now().exercises[i][f];
      /** Keeps the range the right way round by taking the other end along. */
      const set = (v, x) => { x[f] = v; if (f === 'min' && x.max < v) x.max = v; if (f === 'max' && x.min > v) x.min = v; };
      const read = () => { const v = /^\d+$/.test(input.value.trim()) ? Number(input.value) : NaN; return v >= range[0] && v <= range[1] ? v : null; };
      let was = value();
      const input = h('input', {
        type: 'text', inputmode: 'numeric', class: 'num', maxlength: 4, autocomplete: 'off', enterkeyhint: 'done', value: value(), 'data-f': `${f}-${i}`, 'aria-label': `${label}, ${base(e.name)}`,
        onfocus: () => { was = value(); input.select(); },
        oninput: () => {
          const v = read(), x = now().exercises[i];
          if (v === null || (f === 'min' && v > x.max) || (f === 'max' && v < x.min)) return; // perhaps only half typed
          ofRow(y => { y[f] = v; }); words.textContent = targetText(now().exercises[i]); paintTotals(); paintNote();
        },
        onchange: () => {
          const v = read();
          if (v === null) { ofRow(x => set(was, x)); dismiss = toast(`${label}: use ${range.join(' to ')}.`); } else ofRow(x => set(v, x));
          paint();
        },
        onkeydown: ev => {
          if (ev.key === 'Enter') input.blur();
          else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') { ev.preventDefault(); nudge(ev.key === 'ArrowUp' ? 1 : -1); }
        }
      });
      const nudge = dir => {
        const v = Math.min(range[1], Math.max(range[0], (Math.floor(value() / step) + (dir < 0 && value() % step ? 0 : dir)) * step));
        if (v !== value()) { ofRow(x => set(v, x)); announce(`${label} ${v}`); }
        paint();
      };
      return h('div', { class: 'bd-box', role: 'group', 'aria-label': label }, h('span', { 'aria-hidden': 'true' }, label),
        h('div', null, iconBtn('minus', `Less: ${label}`, () => nudge(-1), { 'data-f': `${f}-less-${i}` }), input, iconBtn('plus', `More: ${label}`, () => nudge(1), { 'data-f': `${f}-more-${i}` })));
    };
    const step = e.time ? 5 : 1, range = LIMITS[unit], known = !!exerciseInfo(e.name), Unit = e.time ? 'Seconds' : 'Reps';
    return h('div', { class: 'bd-edit' },
      box('Sets', 'sets', 1, LIMITS.sets), box('Rest, seconds', 'rest', 15, LIMITS.rest), box(`${Unit} from`, 'min', step, range), box(`${Unit} to`, 'max', step, range),
      !known && h('div', { class: 'bd-kind' },
        segmented('Count', [{ value: 'reps', label: 'Reps' }, { value: 'time', label: 'Seconds' }], e.time ? 'time' : 'reps', v => {
          ofRow(x => { const { min, max } = typedEntry('x', { time: v === 'time' }); Object.assign(x, { time: v === 'time', min, max }); }); paint();
        }),
        segmented('Load', [{ value: 'yes', label: 'Weight' }, { value: 'no', label: 'Bodyweight' }], e.weighted ? 'yes' : 'no', v => { ofRow(x => { x.weighted = v === 'yes'; }); paint(); })),
      btn('Remove', { kind: 'plain', ico: 'trash', class: 'small bd-remove', 'data-f': `remove-${i}`, 'aria-label': `Remove ${base(e.name)}`, onclick: () => take(i) }));
  }
  function move(i, by) {
    const to = i + by, moved = now().exercises[i];
    edit(d => { [d.exercises[i], d.exercises[to]] = [d.exercises[to], d.exercises[i]]; });
    if (opened?.i === i) opened.i = to; else if (opened?.i === to) opened.i = i;
    paint();
    const mine = root.querySelector(`[data-f="${by < 0 ? 'up' : 'down'}-${to}"]`);
    focus(mine.disabled ? `${by < 0 ? 'down' : 'up'}-${to}` : mine.dataset.f);
    announce(`${base(moved.name)}, now ${to + 1} of ${now().exercises.length}`);
  }
  function take(i) {
    const gone = now().exercises[i];
    edit(d => { d.exercises.splice(i, 1); });
    opened = null; paint(); picker?.sync();
    focus(now().exercises.length ? `ex-${Math.min(i, now().exercises.length - 1)}` : 'copy');
    dismiss = toast(`${base(gone.name)} removed`, { action: 'Undo', onAction: () => {
      edit(d => { if (!d.exercises.some(e => e.name === gone.name) && d.exercises.length < LIMITS.exercises) d.exercises.splice(i, 0, gone); });
      redraw(); if (alive) { picker?.sync(); focus(`ex-${i}`); }
    } });
  }

  /* Choosing exercises */

  function exercisePicker() {
    return makePicker({
      data: () => store.data, kind: () => now().kind, chosen: () => now().exercises,
      add(e) { edit(d => { d.exercises.push(structuredClone(e)); }); error.textContent = ''; redraw(); },
      drop(n) { const i = now().exercises.findIndex(e => e.name === n), e = now().exercises[i]; opened = null; edit(d => { d.exercises.splice(i, 1); }); redraw(); return e; }
    });
  }
  function addSheet() {
    const p = exercisePicker(), done = btn('Done', { kind: 'primary', onclick: () => s.close() });
    const s = sheet('Add exercises', p.el, { class: 'bd-sheet', actions: [done] });
  }
  function copySheet() {
    const s = sheet('Copy a workout', h('ul', { class: 'wk-picks' }, allWorkouts(store.data).map(w => h('li', { 'data-kind': w.kind }, h('button', {
      type: 'button', onclick: () => {
        const c = copyOf(w);
        s.close(); edit(d => Object.assign(d, c, { title: d.title || `${c.title} copy`.slice(0, LIMITS.title).trim() }));
        name.value = now().title; warm.value = now().warmup; nameField.error(''); error.textContent = '';
        redraw(); picker?.sync(); name.focus({ preventScroll: true }); announce(`Copied ${w.title}`);
      }
    }, h('span', null, h('b', null, w.title), h('small', null, `${w.kind === 'gym' ? 'Gym' : 'Home'}, ${workoutFacts(w)}`)), icon('right', 20))))));
  }

  /* Finishing */

  function save() {
    const { base: from, ...spec } = tidyWorkout(now()), bad = problems(spec), of = f => bad.find(p => p.field === f)?.message ?? '';
    const title = of('title') || (nameTaken(store.data, spec.title, id) ? 'You already have a workout with this name.' : '');
    const rest = bad.find(p => p.field !== 'title')?.message ?? '';
    nameField.error(title); error.textContent = rest;
    if (title) { name.focus(); return; }
    if (rest) { error.scrollIntoView({ block: 'center' }); focus(root.querySelector('[data-f="add"]') ? 'add' : 'copy'); return; }
    dismiss?.();
    own = true;
    const ok = store.update(D => { lastSave = saveWorkout(D, spec, { id, base: from }); if (D.builds) { delete D.builds[key]; if (!Object.keys(D.builds).length) delete D.builds; } });
    own = false; opened = null;
    ctx.go(`#/build/${lastSave.id}/saved`);
    if (!ok) toast(store.status.message, { kind: 'error', ms: 10000 });
  }
  function discard() {
    const draft = structuredClone(store.data.builds[key]);
    store.update(D => { delete D.builds[key]; if (!Object.keys(D.builds).length) delete D.builds; });
    opened = null; ctx.refresh();
    toast(id === null ? 'Draft discarded' : 'Changes discarded', { action: 'Undo', onAction: () => {
      store.update(D => { (D.builds ??= {})[key] ??= draft; }); ctx.refresh();
    } });
  }
  function remove() {
    const { title } = ownWorkout(store.data, id);
    let gone;
    dismiss?.(); own = true;
    store.update(D => { gone = deleteWorkout(D, id); });
    own = false; ctx.go('#/plan');
    if (!gone) return;
    const names = gone.days.map(i => `${fmt(weekDays(ctx.today())[i], 'weekday')} is now ${workoutOf(null, gone.plan[i]).title}.`);
    toast([`${title} deleted.`, ...names].join(' '), { action: 'Undo', onAction: () => { store.update(D => restoreWorkout(D, gone)); ctx.refresh(); announce(`${title} is back`); } });
  }

  paint();
  const shape = () => JSON.stringify([store.data.builds?.[key], store.data.custom]);
  let drawn = shape();
  const off = store.subscribe((_, { source }) => {
    const is = shape(), changed = is !== drawn;
    drawn = is;
    if (changed && !own && alive && (source === 'external' || source === 'replace')) ctx.refresh();
  });
  const turned = () => ctx.refresh();
  wide.addEventListener('change', turned);
  return () => { alive = false; off(); wide.removeEventListener('change', turned); };
}

/* ---- The exercise picker: beside the workout on a wide screen, in a sheet on a phone ---- */

function makePicker({ data, kind, chosen, add, drop }) {
  const has = n => chosen().some(e => e.name === n), kept = new Map(); // settings of anything tapped off, in case it is tapped back on
  const find = h('input', { type: 'search', placeholder: 'Find an exercise', 'aria-label': 'Find an exercise', autocomplete: 'off', enterkeyhint: 'search', oninput: () => draw(), onkeydown: e => { if (e.key === 'Enter') find.blur(); } });
  const area = dropdown(h('select', { 'aria-label': 'Muscle area', onchange: () => draw() }, h('option', { value: '' }, 'All areas'), Object.keys(AREAS).map(a => h('option', { value: a }, a))));
  const out = h('div', { class: 'bd-results' }), status = h('p', { class: 'bd-count', role: 'status' }), tools = h('div', { class: 'bd-find' }, find, area, status);
  const el = h('div', { class: 'bd-picker' }, tools, out);
  const count = text => { status.textContent = text ?? (chosen().length ? `${plural(chosen().length, 'exercise')} in this workout` : 'Tap to add'); status.classList.toggle('bad', !!text); };

  function put(e) {
    if (chosen().length >= LIMITS.exercises) { count(`A workout holds up to ${LIMITS.exercises} exercises.`); return false; }
    add(kept.get(e.name) ?? e); count();
    return true;
  }
  function item(e, tag) {
    const b = h('button', { type: 'button', 'aria-pressed': String(has(e.name)), dataset: { name: e.name }, onclick: () => { if (has(e.name)) { kept.set(e.name, drop(e.name)); count(); } else put(e); mark(); } },
      h('span', { class: 'bd-w' }, h('b', null, base(e.name)), h('small', null, `${targetText(e)}${tag ? `, ${tag}` : ''}`)), h('span', { class: 'bd-tick' }));
    return h('li', null, b);
  }
  const mark = () => { for (const b of out.querySelectorAll('[aria-pressed]')) { const on = has(b.dataset.name); b.setAttribute('aria-pressed', String(on)); clear(b.lastChild, icon(on ? 'check' : 'plus', 20)); } };
  function draw() {
    const typed = find.value.trim(), words = typed.toLowerCase().replaceAll('-', ' ').split(/\s+/).filter(Boolean), at = kind(), known = libraryName(typed);
    const fits = (name, group) => name === known || words.every(w => `${name} ${group}`.toLowerCase().replaceAll('-', ' ').includes(w));
    const mine = area.value ? [] : ownExercises(data()).filter(e => fits(e.name, ''));
    for (const e of area.value ? [] : chosen()) if (!exerciseInfo(e.name) && fits(e.name, '') && !mine.some(m => m.name === e.name)) mine.push(e);
    const groups = [['Your exercises', mine], ...Object.entries(AREAS).filter(([a]) => !area.value || a === area.value)
      // What suits the place comes first.
      .map(([a, names]) => [a, [...names].sort((x, y) => usedAt(y, at) - usedAt(x, at)).filter(n => fits(n, a)).map(libraryEntry)])].filter(([, items]) => items.length);
    clear(out, groups.map(([title, items]) => h('section', { 'aria-label': title }, h('h3', null, title), h('ul', null, items.map(e => item(e, at === 'home' && exerciseInfo(e.name) && !usedAt(e.name, 'home') && 'needs a gym'))))),
      !groups.length && h('p', { class: 'bd-none' }, `Nothing here matches “${typed}”.`),
      btn(typed && !known ? `Add “${plainText(typed).slice(0, 30)}” as your own` : 'Add your own exercise', { ico: 'plus', class: 'wide bd-own', onclick: () => ownForm(known ? '' : plainText(typed)) }));
    mark(); count();
  }
  function ownForm(typed) {
    let time = false, weighted = kind() === 'gym';
    const name = h('input', { type: 'text', maxlength: LIMITS.name - SIDE.length, autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done', value: typed, oninput: () => { f.error(''); same(); }, onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } } });
    const f = field('Exercise name', name), hint = h('p', { class: 'hint', role: 'status' }), side = h('input', { type: 'checkbox', class: 'switch', role: 'switch', id: 'bd-each' });
    const choices = h('div', { class: 'bd-kind' },
      segmented('Count', [{ value: 'reps', label: 'Reps' }, { value: 'time', label: 'Seconds' }], 'reps', v => { time = v === 'time'; }),
      segmented('Load', [{ value: 'yes', label: 'Weight' }, { value: 'no', label: 'Bodyweight' }], weighted ? 'yes' : 'no', v => { weighted = v === 'yes'; }));
    const each = h('div', { class: 'row' }, h('label', { class: 'grow', for: 'bd-each' }, 'One side at a time'), side);
    const same = () => { const known = libraryName(name.value); hint.textContent = known ? `${base(known)} is in the library, so its usual settings are used.` : ''; choices.hidden = each.hidden = !!known; };
    const close = () => { tools.hidden = false; draw(); out.querySelector('.bd-own').focus({ preventScroll: true }); };
    function submit() {
      if (!plainText(name.value)) { f.error('Give the exercise a name.'); name.focus(); return; }
      const e = typedEntry(name.value, { time, weighted, each: side.checked });
      if (has(e.name)) { f.error(`${base(e.name)} is already in this workout.`); name.focus(); return; }
      if (!put(e)) { f.error(status.textContent); return; }
      find.value = ''; area.value = ''; close();
      announce(`${base(e.name)} added`);
    }
    tools.hidden = true;
    clear(out, h('div', { class: 'bd-form' }, h('h3', null, 'Your own exercise'), f, hint, choices, each,
      h('div', { class: 'bd-pair' }, btn('Back', { onclick: close }), btn('Add exercise', { kind: 'solid', onclick: submit }))));
    same(); name.focus({ preventScroll: true });
  }
  draw();
  return { el, sync: () => { if (!tools.hidden) draw(); } };
}

/* ---- Saved: start it, or give it a day ---- */

function saved(root, id, ctx) {
  const { store } = ctx, w = workoutOf(store.data, id), names = weekDays(ctx.today()).map(d => fmt(d, 'weekday')), today = dayIndex(ctx.today());
  const status = lastSave?.id === id ? lastSave.status : null;
  const why = { version: ' Workouts you have already logged keep the old version.', separate: ' It was changed in another tab, so this one was saved beside it.' }[status] ?? '';
  const days = h('ul', { class: 'bd-days' });
  const long = Math.max(...w.title.split(' ').map(x => x.length));
  root.dataset.kind = w.kind;
  ctx.stage.show('trophy', { kind: w.kind }, { kind: w.kind, size: 'compact' });
  root.append(h('div', { class: 'stage-space' }), h('header', { class: 'plan-head thru' }, back(), h('h1', { tabindex: '-1', class: long > 11 || w.title.length > 24 ? 'long' : null }, w.title),
    h('p', { class: 'meta' }, `${status ? 'Saved. ' : ''}${workoutFacts(w)}.${why}`)),
  h('div', { class: 'bd-cols' }, h('div', { class: 'bd-main' },
    h('a', { class: 'btn huge kind', href: `#/${w.kind}/${id}` }, 'Start workout'),
    h('div', { class: 'bd-pair' }, h('a', { class: 'btn quiet', href: `#/build/${id}` }, icon('edit', 20), 'Edit'), h('a', { class: 'btn quiet', href: '#/build' }, icon('plus', 20), 'Build another'))),
  card('Add to a day', {}, days)));
  const draw = () => {
    const plan = planOf(store.data), f = root.contains(document.activeElement) ? document.activeElement.dataset.f : null;
    clear(days, names.map((n, i) => {
      const there = workoutOf(store.data, plan[i]), on = there.id === id;
      return h('li', { 'data-kind': there.kind }, h('button', { type: 'button', 'data-f': `day-${i}`, 'aria-pressed': String(on), onclick: () => { if (!on) put(i); } },
        h('span', { class: `plate${on ? ' on' : ''}`, 'aria-hidden': 'true' }, icon(there.kind, 19)),
        h('span', { class: 'bd-w' }, h('b', null, i === today ? `${n}, today` : n), h('small', null, there.title)), icon(on ? 'check' : 'plus', 20)));
    }));
    if (f) days.querySelector(`[data-f="${f}"]`)?.focus({ preventScroll: true });
  };
  function put(i) {
    let before;
    const ok = store.update(D => { before = planOf(D); setDay(D, i, id); });
    draw();
    if (!ok) return toast(store.status.message, { kind: 'error', ms: 10000 });
    toast(`${names[i]} is now ${w.title}, instead of ${workoutOf(store.data, before[i]).title}.`, { action: 'Undo', onAction: () => { store.update(D => { D.plan = before; }); ctx.refresh(); announce('Week put back as it was'); } });
  }
  draw();
  return store.subscribe((_, { source }) => { if (source === 'external' || source === 'replace') ctx.refresh(); });
}
