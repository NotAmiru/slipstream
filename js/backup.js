// Backup files: writing, and strict checking of anything brought in from outside.
import { isDate, todayStr } from './dates.js';
import { LIMITS, checkCustom, isCustomId, isDraft } from './custom.js';
import { DEFAULT_PLAN, allWorkouts, isBuiltIn, workoutOf } from './programme.js';
import { planOf, totals, trained } from './training.js';

/** Far more than a device can store, so nobody's own backup is ever refused for its size. */
export const MAX_SIZE = 25 * 1024 * 1024;
const MAX_DEPTH = 40;
const MAX_WARNINGS = 50;
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const emptyData = () => ({
  plan: [...DEFAULT_PLAN],
  logs: {},
  body: {},
  profile: { ft: '', inch: '', dob: '' },
  draft: {},
  stars: [],
  sound: true,
  mealSwaps: {},
  timer: null,
});

export const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** Seven workout numbers: a built-in one at most once, the user's own as often as they like. */
export const isPlan = (p) => Array.isArray(p) && p.length === 7
  && p.every((id, i) => Number.isInteger(id) && (isCustomId(id) || (isBuiltIn(id) && p.indexOf(id) === i)));
const isWorkoutId = (id) => /^[0-6]$/.test(id) || isCustomId(id);
export const isTimer = (t) => isObject(t) && t.v === 2 && (t.kind === 'rest' || t.kind === 'hold')
  && typeof t.name === 'string' && /^\d{4}-\d{2}-\d{2}_/.test(t.key) && isWorkoutId(t.key.slice(11)) && Number.isInteger(t.ex) && Number.isInteger(t.set)
  && Number.isFinite(t.end) && Number.isFinite(t.total);

export function exportText(D, now = new Date()) {
  return JSON.stringify({ setform: 1, data: D, exported: now.toISOString() }, null, 2);
}

/** Accepts a 'YYYY-MM-DD' string, a Date or nothing for today. */
export function fileName(date) {
  return `setform-backup-${isDate(date) ? date : todayStr(date)}.json`;
}

class BackupError extends Error {}
const fail = (message) => { throw new BackupError(message); };
const quote = (v) => {
  const s = typeof v === 'string' ? v : JSON.stringify(v) ?? String(v);
  return `“${s.length > 40 ? `${s.slice(0, 40)}…` : s}”`;
};

export function readBackup(text) {
  try {
    return check(text);
  } catch (e) {
    if (e instanceof BackupError) return { ok: false, error: e.message };
    return { ok: false, error: 'This backup could not be read. Nothing has been changed.' };
  }
}

function check(input) {
  const text = String(input ?? '').replace(/^\uFEFF/, '').trim();
  if (!text) fail('There is nothing to read. Choose a backup file or paste its full text.');
  if (text.length > MAX_SIZE) fail('This file is larger than 25 MB, so it is unlikely to be a Setform backup.');

  let json;
  try {
    json = JSON.parse(text);
  } catch {
    fail(/^\{\s*[“”]/.test(text)
      ? 'The quotation marks were changed to curly ones when this was copied. Copy the backup again, or use the file.'
      : 'This is not a complete backup. Check that all of the text was copied, from the first { to the last }.');
  }
  if (!isObject(json)) fail('This is not a Setform backup.');
  checkKeys(json);

  let D = json;
  if (Object.hasOwn(json, 'setform')) {
    if (json.setform !== 1) fail('This backup uses a version of Setform that this app does not recognise.');
    if (!isObject(json.data)) fail('This backup has no data in it.');
    D = json.data;
  } else if (isObject(json.data) && !Object.hasOwn(json, 'logs') && !Object.hasOwn(json, 'plan')) {
    D = json.data;
  }
  if (!Object.hasOwn(D, 'logs') && !Object.hasOwn(D, 'plan')) fail('This is not a Setform backup: it has no workouts or weekly plan.');

  const warnings = [];
  let hidden = 0;
  const warn = (message) => { if (warnings.length < MAX_WARNINGS) warnings.push(message); else hidden += 1; };
  const data = validate(D, warn);
  if (hidden) warnings.push(`There are ${hidden} more notes like these.`);
  return { ok: true, data, summary: summarise(data), warnings };
}

/** Rejects keys that could tamper with JavaScript objects, and absurdly deep nesting. */
function checkKeys(root) {
  const queue = [[root, 0]];
  while (queue.length) {
    const [node, depth] = queue.pop();
    if (depth > MAX_DEPTH) fail('This file is nested too deeply to be a Setform backup.');
    for (const key of Object.keys(node)) {
      if (!Array.isArray(node) && UNSAFE_KEYS.has(key)) fail(`This file contains an unsafe field (${key}), so it was not opened.`);
      if (node[key] && typeof node[key] === 'object') queue.push([node[key], depth + 1]);
    }
  }
}

const parseNumber = (s) => (/^[+-]?(\d+([.,]\d*)?|[.,]\d+)$/.test(s) ? Number(s.replace(',', '.')) : NaN);

/** A box the user types in: kept as text. Impossible numbers are errors, odd text only a warning. */
function box(value, { where, what, max, likely }, warn) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string' && typeof value !== 'number') fail(`${where}: ${what} should be a number, not ${quote(value)}.`);
  const text = String(value);
  if (text.length > 30) fail(`${where}: ${what} is too long to be a number.`);
  if (!text.trim()) return text;
  const n = parseNumber(text.trim());
  if (Number.isNaN(n)) warn(`${where}: ${what} is ${quote(text)}, which is not a number. It has been kept as it is.`);
  else if (n < 0 || n > max) fail(`${where}: ${what} is ${quote(text)}, which is outside the possible range (0 to ${max}).`);
  else if (likely && (n < likely[0] || n > likely[1])) warn(`${where}: ${what} is ${quote(text)}, which looks unusual.`);
  return text;
}

function numeric(value, max) {
  const n = typeof value === 'string' && value.trim() ? parseNumber(value.trim()) : value;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= max ? n : null;
}

/** Checks parsed data and returns it with legacy types tidied. Unknown fields are left alone. */
function validate(D, warn) {
  const out = { ...emptyData(), ...D };
  if (!Object.hasOwn(D, 'plan')) warn('There is no weekly plan, so the standard week will be used.');
  if (!isPlan(out.plan)) fail('The weekly plan is damaged: it should be 7 days, with no built-in workout twice.');

  for (const [key, label] of [['logs', 'workout'], ['body', 'check-in'], ['profile', 'profile'], ['draft', 'draft'], ['mealSwaps', 'ingredient swap']]) {
    if (out[key] === null || out[key] === undefined) out[key] = emptyData()[key];
    if (!isObject(out[key])) fail(`The ${label} section is not in the expected format.`);
  }

  checkOwn(out, warn);
  for (const [key, log] of Object.entries(out.logs)) checkLog(key, log, out, warn);

  for (const [date, entry] of Object.entries(out.body)) {
    if (!isDate(date)) fail(`Check-in ${quote(date)} does not have a real date.`);
    if (!isObject(entry)) fail(`Check-in ${date} is not in the expected format.`);
    const where = `Check-in ${date}`;
    entry.k = box(entry.k, { where, what: 'weight', max: 1000, likely: [30, 350] }, warn);
    entry.fat = box(entry.fat, { where, what: 'body fat', max: 100, likely: [2, 70] }, warn);
    if (!entry.k.trim() && !entry.fat.trim()) warn(`${where} is empty.`);
  }

  const { ft, inch, dob } = out.profile;
  box(ft, { where: 'Profile', what: 'height in feet', max: 100, likely: [3, 8] }, warn);
  box(inch, { where: 'Profile', what: 'height in inches', max: 1000, likely: [0, 11.99] }, warn);
  if (dob !== undefined && dob !== null && dob !== '' && !isDate(dob)) warn(`Profile: date of birth ${quote(dob)} is not a real date.`);

  if (out.stars === null) out.stars = [];
  if (!Array.isArray(out.stars)) fail('The saved meals section is not in the expected format.');
  out.stars = out.stars.map((id) => {
    const n = numeric(id, 1e9);
    if (!Number.isInteger(n)) fail(`Saved meal ${quote(id)} is not a valid meal number.`);
    return n;
  });

  const swaps = {};
  for (const [id, value] of Object.entries(out.mealSwaps)) {
    if (!/^\d+$/.test(id)) fail(`Ingredient swap ${quote(id)} is not a valid meal number.`);
    const n = value === null ? 0 : numeric(value, 1000);
    if (!Number.isInteger(n)) fail(`The ingredient swap for meal ${id} is not valid.`);
    if (n === 0) warn(`Meal ${id} had no swap chosen, so it uses the original recipe.`);
    else swaps[id] = n;
  }
  out.mealSwaps = swaps;

  if (typeof out.sound !== 'boolean') {
    if (out.sound !== null && out.sound !== undefined) warn('The timer sound setting was not recognised, so sound is on.');
    out.sound = true;
  }

  if (out.timer !== null) {
    if (!isTimer(out.timer) || out.timer.end <= Date.now()) {
      if (out.timer !== undefined) warn('An old timer in this backup was left out.');
      out.timer = null;
    }
  }
  return out;
}

/** The user's own workouts, the plan's use of them, and anything unfinished in the builder. */
function checkOwn(out, warn) {
  if (out.custom === null || out.custom === undefined) delete out.custom;
  else {
    if (!isObject(out.custom)) fail('Your own workouts are not in the expected format.');
    if (Object.keys(out.custom).length > LIMITS.workouts) fail(`This backup has more than ${LIMITS.workouts} workouts of your own, which is too many to be real.`);
    out.custom = checkCustom(out.custom, (name, problem) => fail(`Your workout ${quote(name)} ${problem}${problem.endsWith('.') ? '' : '.'}`));
  }
  if (out.customLast !== undefined && !(Number.isInteger(out.customLast) && isCustomId(out.customLast))) delete out.customLast;

  const plan = planOf(out);
  plan.forEach((id, i) => { if (id !== out.plan[i]) warn(`One day of the weekly plan used a workout that is not in this backup. It is now ${workoutOf(out, id).title}.`); });
  out.plan = plan;

  if (out.builds === null || out.builds === undefined) { delete out.builds; return; }
  const builds = isObject(out.builds) ? Object.entries(out.builds) : [], good = builds.filter(([id, d]) => (id === 'new' || isCustomId(id)) && isDraft(d)).slice(0, LIMITS.workouts);
  if (!isObject(out.builds) || good.length < builds.length) warn('An unfinished workout in the builder could not be read, so it was left out.');
  out.builds = Object.fromEntries(good);
}

function checkLog(key, log, D, warn) {
  const date = key.slice(0, 10);
  const id = key.slice(11);
  if (!isDate(date) || key[10] !== '_' || !id) fail(`Workout ${quote(key)} does not have a real date.`);
  if (!isObject(log)) fail(`Workout ${key} is not in the expected format.`);
  const workout = workoutOf(D, id), known = !!workout;
  if (!known) warn(`Workout ${key} is not in the current programme. It has been kept.`);

  if (log.date === undefined) log.date = date;
  else if (!isDate(log.date)) fail(`Workout ${key} contains a date that is not real (${quote(log.date)}).`);
  else if (log.date !== date) warn(`Workout ${key} also mentions ${log.date}. It will count on ${date}.`);

  if (log.p === undefined || log.p === null) log.p = known ? Number(id) : id;
  else if (typeof log.p === 'string' && /^\d+$/.test(log.p)) log.p = Number(log.p);
  if (typeof log.p !== 'number' && typeof log.p !== 'string') fail(`Workout ${key} has an unreadable workout number.`);
  if (String(log.p) !== id) warn(`Workout ${key} is also labelled ${quote(log.p)}. It will count as ${workout?.title ?? id}.`);

  if (log.started !== undefined && log.started !== null && Number.isNaN(new Date(log.started).getTime())) {
    warn(`Workout ${key} has an unreadable start time. It has been kept as it is.`);
  }
  if (!Array.isArray(log.ex)) fail(`Workout ${key} has no list of exercises.`);
  if (log.ex.length > 100) fail(`Workout ${key} has too many exercises to be real.`);
  if (known && log.ex.length !== workout.exercises.length) {
    warn(`Workout ${key} lists ${log.ex.length} of the usual ${workout.exercises.length} exercises. It has been kept.`);
  }

  log.ex.forEach((e, i) => {
    const place = `Workout ${key}, exercise ${i + 1}`;
    if (!isObject(e)) fail(`${place} is not in the expected format.`);
    if (typeof e.n !== 'string' || !e.n.trim() || e.n.length > 200) fail(`${place} has no valid name.`);
    const where = `Workout ${key}, ${e.n}`;
    for (const field of ['min', 'max']) {
      if (e[field] === undefined || e[field] === null) { warn(`${where} has no ${field === 'min' ? 'lower' : 'upper'} target.`); continue; }
      const n = numeric(e[field], 100000);
      if (n === null) fail(`${where}: the target ${quote(e[field])} is not valid.`);
      e[field] = n;
    }
    if (e.min > e.max) warn(`${where}: the target range is back to front.`);
    if (e.time === undefined || e.time === null) e.time = false;
    if (typeof e.time !== 'boolean') fail(`${where} does not say clearly whether it is timed.`);
    if (!Array.isArray(e.rows)) fail(`${where} has no list of sets.`);
    if (e.rows.length > 100) fail(`${where} has too many sets to be real.`);
    e.rows.forEach((row, s) => {
      const at = `${where}, set ${s + 1}`;
      if (!isObject(row)) fail(`${at} is not in the expected format.`);
      row.k = box(row.k, { where: at, what: 'weight', max: 2000 }, warn);
      row.r = box(row.r, { where: at, what: e.time ? 'seconds' : 'reps', max: 100000 }, warn);
      if (row.ok === undefined || row.ok === null) row.ok = false;
      if (typeof row.ok !== 'boolean') fail(`${at} does not say clearly whether it was done.`);
      if (row.half !== undefined && typeof row.half !== 'boolean') warn(`${at} has an unreadable first-side marker.`);
    });
  });
}

/** What a set of records holds, for comparing a backup with this device. */
export function summarise(D) {
  const { workouts, sets } = totals(D);
  const dates = [
    ...Object.entries(D.logs).filter(([, log]) => trained(log)).map(([key]) => key.slice(0, 10)),
    ...Object.keys(D.body),
  ].sort();
  return {
    workouts,
    sets,
    checkins: Object.keys(D.body).length,
    meals: D.stars.length,
    own: allWorkouts(D).filter((w) => w.own).length,
    from: dates[0] ?? null,
    to: dates.at(-1) ?? null,
  };
}
