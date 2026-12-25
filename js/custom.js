// The user's own workouts: checking, saving, versions, deleting and telling two tabs' apart. Pure functions over the data D.
//   D.custom     = { '100': { id, title, kind, warmup, exercises:[{name,sets,min,max,time,rest,weighted?,step?}], created, archived?, replaces? } }
//   D.customLast = the highest ID ever given out, so a deleted workout's ID is never used again
//   D.builds     = { new | '100': an unfinished workout from the builder }
import { FIRST_CUSTOM_ID, defaultsFor, exerciseInfo, libraryName, nameKey, ownWorkout, workoutOf, allWorkouts } from './programme.js';
import { planOf, standIn } from './training.js';

export const LIMITS = Object.freeze({
  title: 40, name: 60, warmup: 300, exercises: 20, workouts: 5000,
  sets: [1, 10], reps: [1, 200], seconds: [5, 3600], rest: [0, 900],
});
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
export const isCustomId = (id) => /^[1-9]\d{2,5}$/.test(id);

/** One line of visible text: no control, joining or direction-changing characters. */
export const plainText = (v) => String(v ?? '').replace(/[\p{Cc}\u2028\u2029]/gu, ' ').replace(/[\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
  .replace(/\s+/g, ' ').trim();
const whole = (v) => (typeof v === 'string' && /^\d{1,6}$/.test(v.trim()) ? Number(v) : v);

/* Checking */

function tidyExercise(e) {
  if (!isObject(e)) return e;
  const out = { ...e };
  if (typeof e.name === 'string') out.name = plainText(e.name);
  for (const f of ['sets', 'min', 'max', 'rest']) out[f] = whole(e[f]);
  out.time ??= false;
  if (exerciseInfo(out.name)) { delete out.weighted; delete out.step; } else {
    out.weighted = e.weighted === true;
    if (!(typeof e.step === 'number' && e.step > 0 && e.step <= 50)) delete out.step;
  }
  return out;
}
/** Tidies text and number types. Anything still wrong is reported by problems(). */
export function tidyWorkout(w) {
  const out = { ...w };
  if (typeof w.title === 'string') out.title = plainText(w.title);
  out.warmup = typeof w.warmup === 'string' ? plainText(w.warmup) : w.warmup ?? '';
  if (Array.isArray(w.exercises) && w.exercises.length <= LIMITS.exercises) out.exercises = w.exercises.map(tidyExercise);
  return out;
}

const inside = (v, [low, high]) => Number.isInteger(v) && v >= low && v <= high;
function exerciseProblem(e) {
  if (!isObject(e)) return 'is not in the expected format';
  if (typeof e.name !== 'string' || !e.name) return 'has no name';
  if (e.name.length > LIMITS.name) return `has a name longer than ${LIMITS.name} letters`;
  if (typeof e.time !== 'boolean') return 'does not say clearly whether it is timed';
  if (!inside(e.sets, LIMITS.sets)) return `needs ${LIMITS.sets.join(' to ')} sets`;
  const unit = e.time ? 'seconds' : 'reps', range = LIMITS[unit];
  if (!inside(e.min, range) || !inside(e.max, range)) return `needs ${range.join(' to ')} ${unit}`;
  if (e.min > e.max) return `has its ${unit} back to front`;
  if (!inside(e.rest, LIMITS.rest)) return `needs a rest of ${LIMITS.rest.join(' to ')} seconds`;
  return null;
}
/** What is wrong with a tidied workout: [{field:'title'|'kind'|'warmup'|'exercises'|index, message}]. */
export function problems(w) {
  const out = [], add = (field, message) => out.push({ field, message });
  if (typeof w.title !== 'string' || !w.title) add('title', 'Give the workout a name.');
  else if (w.title.length > LIMITS.title) add('title', `Use a name of up to ${LIMITS.title} letters.`);
  if (w.kind !== 'gym' && w.kind !== 'home') add('kind', 'Choose Gym or Home.');
  if (typeof w.warmup !== 'string' || w.warmup.length > LIMITS.warmup) add('warmup', `Keep the warm-up to ${LIMITS.warmup} letters.`);
  if (!Array.isArray(w.exercises) || !w.exercises.length) add('exercises', 'Add at least one exercise.');
  else if (w.exercises.length > LIMITS.exercises) add('exercises', `Use up to ${LIMITS.exercises} exercises.`);
  else w.exercises.forEach((e, i) => { const p = exerciseProblem(e); if (p) add(i, `${(typeof e?.name === 'string' && e.name.slice(0, LIMITS.name)) || `Exercise ${i + 1}`} ${p}.`); });
  return out;
}
/** True when another current workout already uses this name. */
export const nameTaken = (D, title, id = null) => allWorkouts(D).some((w) => w.id !== Number(id ?? -1) && w.title.toLowerCase() === plainText(title).toLowerCase());

/** An unfinished workout the builder can open: anything may be missing, but nothing may be damaged. */
export const isDraft = (d) => isObject(d) && typeof d.title === 'string' && d.title.length <= 200 && (d.kind === 'gym' || d.kind === 'home')
  && typeof d.warmup === 'string' && d.warmup.length <= 1000 && Array.isArray(d.exercises) && d.exercises.length <= LIMITS.exercises && !d.exercises.some(exerciseProblem);

/** Checks a whole D.custom, tidying as it goes. onBad(id, message) decides what a bad entry means; bad entries are left out. */
export function checkCustom(custom, onBad) {
  const out = {};
  for (const [id, raw] of Object.entries(custom)) {
    if (!isCustomId(id)) { onBad(id, 'does not have a valid number'); continue; }
    if (!isObject(raw)) { onBad(id, 'is not in the expected format'); continue; }
    const w = { ...tidyWorkout(raw), id: Number(id) }, [bad] = problems(w);
    if (bad) { onBad(typeof raw.title === 'string' && raw.title.trim() ? raw.title : id, `is not valid. ${bad.message}`); continue; }
    if (typeof w.archived !== 'boolean') delete w.archived;
    if (!Number.isFinite(w.created)) w.created = 0;
    if (w.replaces !== undefined && !isCustomId(w.replaces)) delete w.replaces;
    out[id] = w;
  }
  return out;
}

/* Choosing exercises */

/** An entry for the builder from a library name, with that exercise's usual targets. */
export const libraryEntry = (name) => ({ name, ...defaultsFor(name) });
/** An entry for a name the user typed. A name the library knows gives the library's exercise. */
export function typedEntry(typed, { time = false, weighted = false, each = false } = {}) {
  const known = libraryName(typed);
  if (known) return libraryEntry(known);
  const name = plainText(typed).replace(/,?\s*\(?each side\)?$/i, ''), side = each || /each side\)?$/i.test(plainText(typed));
  return { name: side ? `${name}, each side` : name, sets: 3, ...(time ? { min: 30, max: 45, time, rest: 45 } : { min: 8, max: 12, time: false, rest: weighted ? 90 : 60 }), weighted };
}
/** Exercises the user has added themselves, newest settings first, one of each. */
export function ownExercises(D) {
  const seen = new Map();
  for (const w of allWorkouts(D, { archived: true }).filter((x) => x.own).reverse()) for (const { swaps, ...e } of w.exercises) {
    if (!exerciseInfo(e.name) && !seen.has(nameKey(e.name))) seen.set(nameKey(e.name), e);
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Sets, and a fair guess at the seconds: about 4 a rep, the rests between sets, and a minute (20 s at home) to set up each exercise. */
export function estimate({ exercises, kind }) {
  let seconds = 0, sets = 0;
  for (const e of exercises) {
    const set = ((e.min + e.max) / 2) * (e.time ? 1 : 4) * (e.name.endsWith(', each side') ? 2 : 1);
    sets += e.sets; seconds += e.sets * (set + e.rest);
  }
  const last = exercises.at(-1);
  if (last) seconds += (exercises.length - 1) * (kind === 'home' ? 20 : 60) - last.rest;
  return { sets, seconds: Math.round(seconds) };
}

/* Saving */

export const hasLogs = (D, id) => Object.keys(D.logs ?? {}).some((key) => key.slice(11) === String(id));
function nextId(D) {
  const used = [D.customLast, ...Object.keys(D.custom ?? {}), ...Object.keys(D.logs ?? {}).map((k) => k.slice(11)), ...(Array.isArray(D.plan) ? D.plan : [])];
  return Math.max(FIRST_CUSTOM_ID - 1, ...used.filter(isCustomId).map(Number)) + 1;
}
/** What a workout says, to tell whether two are the same. */
export const content = ({ title, kind, warmup, exercises }) => JSON.stringify([title, kind, warmup ?? '',
  exercises.map((e) => [e.name, e.sets, e.min, e.max, e.time, e.rest, e.weighted ?? null, e.step ?? null])]);
function add(D, w, now) {
  const { archived, replaces, ...rest } = w, id = nextId(D);
  D.custom = { ...D.custom, [id]: { ...rest, id, created: now } };
  D.customLast = id;
  return id;
}
/**
 * Saves a workout and returns {id, status}: 'new', 'updated', 'same', or
 *  'version'  it has been logged, so past sessions keep the old one and the week moves to this one
 *  'separate' it was changed or deleted elsewhere since `base` was read, so this is saved beside it
 */
export function saveWorkout(D, spec, { id = null, base, now = Date.now() } = {}) {
  const old = id === null ? null : ownWorkout(D, id), next = tidyWorkout(spec);
  if (!old || old.archived || (base !== undefined && base !== content(old))) return { id: add(D, next, now), status: id === null ? 'new' : 'separate' };
  if (content(old) === content(next)) return { id: old.id, status: 'same' };
  if (!hasLogs(D, id)) {
    D.custom[id] = { ...old, ...next, id: old.id, created: old.created };
    return { id: old.id, status: 'updated' };
  }
  const plan = planOf(D), newId = add(D, { ...old, ...next }, now);
  D.custom[newId].replaces = old.id;
  D.custom[id] = { ...D.custom[id], archived: true };
  D.plan = plan.map((p) => (p === old.id ? newId : p));
  return { id: newId, status: 'version' };
}

/** Removes a workout, or only retires it when it has been logged. Returns what restoreWorkout needs to undo it. */
export function deleteWorkout(D, id) {
  const w = ownWorkout(D, id);
  if (!w) return null;
  const plan = planOf(D), days = plan.flatMap((p, i) => (p === w.id ? [i] : [])), gone = { workout: structuredClone(w), days, draft: D.builds?.[id] };
  if (hasLogs(D, id)) D.custom[id] = { ...w, archived: true }; else delete D.custom[id];
  D.customLast = Math.max(Number(D.customLast) || 0, w.id);
  for (const i of days) plan[i] = null;
  for (const i of days) plan[i] = standIn(plan, i, w.kind);
  D.plan = plan;
  if (D.builds) delete D.builds[id];
  return { ...gone, plan: [...plan] };
}
export function restoreWorkout(D, { workout, days, plan, draft }) {
  D.custom = { ...D.custom, [workout.id]: workout };
  // Days changed again since then stay as they are now.
  D.plan = planOf(D).map((p, i) => (days.includes(i) && p === plan[i] ? workout.id : p));
  if (draft) D.builds = { ...D.builds, [workout.id]: draft };
}

/* Two tabs */

/** Two tabs that had not heard from each other can give one ID to two workouts. Returns mine with those renumbered. */
export function renumber(base, mine, theirs) {
  const both = Object.keys(isObject(mine.custom) ? mine.custom : {}).filter((id) => ownWorkout(theirs, id) && !base?.custom?.[id]
    && theirs.custom[id].created !== mine.custom[id].created);
  if (!both.length) return mine;
  const D = structuredClone(mine);
  let next = Math.max(nextId(mine), nextId(theirs));
  for (const from of both) {
    const to = next++;
    const rename = (o) => { if (o && Object.hasOwn(o, from)) { o[to] = o[from]; delete o[from]; } };
    rename(D.custom); rename(D.builds);
    D.custom[to].id = to; D.customLast = to;
    for (const w of Object.values(D.custom)) if (w.replaces === Number(from)) w.replaces = to;
    D.plan = D.plan.map((p) => (p === Number(from) ? to : p));
    for (const key of Object.keys(D.logs)) if (key.slice(11) === from) {
      const log = D.logs[key], moved = key.slice(0, 11) + to;
      delete D.logs[key]; D.logs[moved] = log;
      if (isObject(log)) log.p = to;
      if (D.timer?.key === key) D.timer.key = moved;
    }
  }
  return D;
}
/** After combining tabs: a workout that is still planned or logged is never missing, whichever tab removed it. */
export function rescue(out, ...sources) {
  const logged = new Set(Object.keys(out.logs ?? {}).map((k) => k.slice(11))), planned = new Set((Array.isArray(out.plan) ? out.plan : []).map(String));
  for (const id of new Set([...logged, ...planned])) {
    if (!isCustomId(id) || workoutOf(out, id)) continue;
    const from = sources.find((s) => s && ownWorkout(s, id));
    if (from) out.custom = { ...out.custom, [id]: { ...from.custom[id], ...(planned.has(id) ? {} : { archived: true }) } };
  }
  const last = Math.max(0, ...[out, ...sources].map((s) => Number(s?.customLast) || 0));
  if (last) out.customLast = last;
  return out;
}
