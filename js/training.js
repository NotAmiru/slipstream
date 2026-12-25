// Training rules: suggestions, progress, weeks, streaks and records. Pure functions over the data D.
import { addDays, dayIndex, isDate, todayStr, weekDays, weekStart } from './dates.js';
import { DEFAULT_PLAN, WORKOUTS, exerciseInfo } from './programme.js';

const STREAK_DAYS = 3;
const CARRY_MS = 5 * 3600e3; // how long a workout started late in the evening may run on past midnight

/** A number from a weight or reps box; blank or unreadable text gives 0. Accepts a decimal comma. */
export function num(v) {
  const n = Number.parseFloat(String(v ?? '').trim().replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}
const tidy = (n) => String(Math.round(n * 1000) / 1000);
const isLog = (log) => !!log && typeof log === 'object' && Array.isArray(log.ex)
  && log.ex.every((e) => e && typeof e === 'object' && Array.isArray(e.rows));
const ticked = (rows) => rows.filter((r) => r?.ok === true);
const setCount = (log) => log.ex.reduce((n, e) => n + ticked(e.rows).length, 0);
const startedMs = (log) => new Date(log.started ?? 0).getTime() || 0;
const kindOf = (pid) => WORKOUTS[pid]?.kind ?? null;

// Retired exercises are not in the programme, so their own rows say whether they used weight.
const isWeighted = (name, rows) => exerciseInfo(name)?.weighted ?? rows.some((r) => num(r?.k) > 0);

/** Every readable log, oldest first. The key is the authority on date and workout. */
function entries(D) {
  const out = [];
  for (const [key, log] of Object.entries(D?.logs ?? {})) {
    const date = key.slice(0, 10);
    if (key[10] !== '_' || !isDate(date) || !isLog(log)) continue;
    const id = key.slice(11);
    out.push({ key, date, pid: /^\d+$/.test(id) ? Number(id) : id, log });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : startedMs(a.log) - startedMs(b.log)));
}

/** Ticked sets of each exercise in each log, oldest first. Repeats within one log are merged. */
function sessions(D, only) {
  const out = [];
  for (const { date, pid, log } of entries(D)) {
    const byName = new Map();
    for (const e of log.ex) {
      if (only !== undefined && e.n !== only) continue;
      const rows = ticked(e.rows);
      if (!rows.length) continue;
      const seen = byName.get(e.n);
      if (seen) seen.rows.push(...rows);
      else byName.set(e.n, { name: e.n, date, pid, time: !!e.time, rows: [...rows] });
    }
    for (const s of byName.values()) {
      s.weighted = isWeighted(s.name, s.rows);
      out.push(s);
    }
  }
  return out;
}

/* Logs */

export const logKey = (date, pid) => `${date}_${pid}`;

export function getLog(D, date, pid) {
  const key = logKey(date, pid);
  const log = Object.hasOwn(D?.logs ?? {}, key) ? D.logs[key] : null;
  return isLog(log) ? log : null;
}

const freshRows = (D, spec, sets, date) => suggest(D, spec.name, { ...spec, sets }, date)
  .rows.map(({ k, r }) => ({ k, r, ok: false }));

/** A new, unsaved log with suggestions filled in and nothing ticked. */
export function buildLog(D, date, pid, now = Date.now()) {
  return {
    date,
    p: Number(pid),
    started: Number(now),
    ex: WORKOUTS[pid].exercises.map((e) => ({
      n: e.name, min: e.min, max: e.max, time: e.time, rows: freshRows(D, e, e.sets, date),
    })),
  };
}

/**
 * What to do next, from the most recent earlier date with ticked sets of this exact exercise.
 * `last.rows` holds only ticked sets.
 */
export function suggest(D, name, { min, max, time = false, sets }, date) {
  const info = exerciseInfo(name);
  const step = info?.step ?? null;
  const unit = time ? 'seconds' : 'reps';

  let source = null;
  for (const { date: d, log } of entries(D)) {
    if (d >= date) break;
    const e = log.ex.find((x) => x.n === name && ticked(x.rows).length);
    if (e) source = { date: d, rows: e.rows };
  }

  if (!source) {
    return {
      rows: Array.from({ length: sets }, () => ({ k: '', r: String(min) })),
      last: null,
      up: false,
      step,
      text: info?.weighted
        ? `First time: pick a weight that leaves 1–3 ${unit} in reserve, starting at ${min} ${unit}.`
        : `First time: aim for ${min} ${unit} and build towards ${max}.`,
    };
  }

  const done = ticked(source.rows);
  const weighted = isWeighted(name, done);
  const top = done.length >= sets && done.every((r) => num(r.r) >= max);
  const up = top && step !== null && done.every((r) => num(r.k) > 0);

  // Each set follows the same set last time; a set that was missed follows the one before it.
  let from = done[0];
  const rows = Array.from({ length: sets }, (_, i) => {
    if (source.rows[i]?.ok === true) from = source.rows[i];
    if (up) return { k: tidy(num(from.k) + step), r: String(min) };
    return {
      k: weighted ? String(from.k ?? '') : '',
      r: top && !weighted ? String(max) : String(from.r ?? ''),
    };
  });

  let text;
  if (up) {
    const each = info.perDumbbell ? ' per dumbbell' : '';
    text = `You reached ${max} ${unit} on every set last time, so add ${step} kg${each} and start again at ${min}.`;
  } else if (top && !weighted) {
    text = `You reached ${max} ${unit} on every set last time. Stay at ${max} and keep it controlled.`;
  } else if (top) {
    text = `You reached ${max} ${unit} on every set last time. Enter the weight you used so it can go up next time.`;
  } else if (weighted) {
    text = `Repeat last time’s weight until every set reaches ${max} ${unit}.`;
  } else {
    text = `Repeat last time and build towards ${max} ${unit} on every set.`;
  }
  return {
    rows,
    last: { date: source.date, rows: done.map((r) => ({ k: String(r.k ?? ''), r: String(r.r ?? '') })) },
    up,
    step,
    text,
  };
}

/** The original exercise followed by its swaps, each with its target for this slot. */
export function swapOptions(pid, i, currentName) {
  const e = WORKOUTS[pid]?.exercises[i];
  if (!e) return [];
  return [e, ...e.swaps].map(({ name, min, max, time }) => ({
    name, min, max, time, sets: e.sets, rest: e.rest, original: name === e.name, current: name === currentName,
  }));
}

/** Changes slot i to another of its options, with fresh suggestions. Returns false if not possible. */
export function swapExercise(D, log, i, name) {
  const ex = log.ex[i];
  const spec = swapOptions(log.p, i).find((o) => o.name === name);
  if (!ex || !spec) return false;
  Object.assign(ex, {
    n: name, min: spec.min, max: spec.max, time: spec.time, rows: freshRows(D, spec, spec.sets, log.date),
  });
  return true;
}

export function addSet(log, i) {
  const { rows, min } = log.ex[i];
  const last = rows.at(-1);
  const row = { k: last?.k ?? '', r: last?.r ?? String(min ?? ''), ok: false };
  rows.push(row);
  return row;
}

/** Removes and returns the last set, or returns null when only one is left. */
export function removeSet(log, i) {
  const { rows } = log.ex[i];
  return rows.length > 1 ? rows.pop() : null;
}

export function progress(log, pid) {
  const valid = isLog(log);
  const done = valid ? setCount(log) : 0;
  const total = valid
    ? log.ex.reduce((n, e) => n + e.rows.length, 0)
    : (WORKOUTS[pid]?.exercises ?? []).reduce((n, e) => n + e.sets, 0);
  return { done, total, state: done === 0 ? 'start' : done < total ? 'resume' : 'review' };
}

export const trained = (log) => isLog(log) && setCount(log) > 0;

/** True while a workout is being done: started on its own date, and at most a few hours ago if that was yesterday. */
export function underWay(log, date, now = Date.now()) {
  const at = isLog(log) ? startedMs(log) : 0;
  if (!at || todayStr(at) !== date) return false;
  return todayStr(now) === date || (now > at && now - at < CARRY_MS);
}

/* Weeks */

function trainedDates(D) {
  const map = new Map();
  for (const { date, pid, log } of entries(D)) {
    const sets = setCount(log);
    if (!sets) continue;
    const day = map.get(date) ?? { gym: false, home: false, sets: 0 };
    if (kindOf(pid)) day[kindOf(pid)] = true;
    day.sets += sets;
    map.set(date, day);
  }
  return map;
}

function summarise(map, date) {
  const out = { start: weekStart(date), days: 0, gym: 0, home: 0, both: 0, sets: 0, byDate: {} };
  for (const d of weekDays(date)) {
    const day = map.get(d);
    if (!day) continue;
    out.byDate[d] = { ...day };
    out.days += 1;
    out.gym += day.gym ? 1 : 0;
    out.home += day.home ? 1 : 0;
    out.both += day.gym && day.home ? 1 : 0;
    out.sets += day.sets;
  }
  return out;
}

/** gym/home/both count distinct dates; byDate lists only the dates with a ticked set. */
export const weekSummary = (D, date) => summarise(trainedDates(D), date);

export function eightWeeks(D, today) {
  const map = trainedDates(D);
  return Array.from({ length: 8 }, (_, i) => summarise(map, addDays(weekStart(today), (i - 7) * 7)));
}

export function streak(D, today) {
  const map = trainedDates(D);
  const counts = (week) => weekDays(week).filter((d) => map.has(d)).length >= STREAK_DAYS;
  let week = weekStart(today);
  let n = counts(week) ? 1 : 0;
  for (week = addDays(week, -7); counts(week); week = addDays(week, -7)) n += 1;
  return n;
}

const planOf = (D) => (Array.isArray(D?.plan) && D.plan.length === 7 ? D.plan : DEFAULT_PLAN);

export const pidFor = (D, date) => planOf(D)[dayIndex(date)];

/** Gives a day a workout by trading places with the day that had it. Returns false if not possible. */
export function setDay(D, dayIdx, pid) {
  const plan = [...planOf(D)];
  const from = plan.indexOf(Number(pid));
  if (from < 0 || !Number.isInteger(dayIdx) || dayIdx < 0 || dayIdx > 6) return false;
  [plan[dayIdx], plan[from]] = [plan[from], plan[dayIdx]];
  D.plan = plan;
  return true;
}

/**
 * Which workout a Gym or Home tab opens on. `date` is when it is due, so it is later than today
 * when nothing of this kind was started or planned today.
 */
export function landing(D, kind, today) {
  const all = entries(D);
  const started = all.filter((e) => e.date === today && kindOf(e.pid) === kind).at(-1);
  if (started) return { pid: started.pid, date: today };
  if (kindOf(pidFor(D, today)) === kind) return { pid: pidFor(D, today), date: today };

  const monday = weekStart(today);
  const doneThisWeek = new Set(all
    .filter((e) => e.date >= monday && e.date <= today && trained(e.log))
    .map((e) => e.pid));
  const upcoming = Array.from({ length: 13 }, (_, i) => addDays(today, i + 1))
    .filter((date) => kindOf(pidFor(D, date)) === kind);
  const date = upcoming.find((d) => d >= addDays(monday, 7) || !doneThisWeek.has(pidFor(D, d)));
  return { pid: pidFor(D, date), date };
}

/**
 * Which workout and day a Gym or Home screen shows: {pid, date}. Safe to call again on every redraw.
 * pid and date are what the address asks for, if anything. A workout under way at midnight stays on
 * the day it was started, even from Sunday into Monday; otherwise only this week's days can be opened.
 */
export function openOn(D, kind, { pid = null, date = null } = {}, now = Date.now()) {
  const today = todayStr(now);
  const yesterday = addDays(today, -1);
  const asked = pid !== null && pid !== '' && kindOf(pid) === kind ? Number(pid) : null;
  const running = (id) => underWay(getLog(D, yesterday, id), yesterday, now);
  if (isDate(date) && date <= today) {
    const id = asked ?? landing(D, kind, today).pid;
    if (date >= weekStart(today) || (date === yesterday && running(id))) return { pid: id, date };
  }
  if (asked !== null) return { pid: asked, date: !getLog(D, today, asked) && running(asked) ? yesterday : today };
  const next = landing(D, kind, today).pid;
  const late = getLog(D, today, next) ? null : WORKOUTS
    .filter((w) => w.kind === kind && running(w.id) && progress(getLog(D, yesterday, w.id), w.id).state !== 'review')
    .sort((a, b) => startedMs(getLog(D, yesterday, b.id)) - startedMs(getLog(D, yesterday, a.id)))[0];
  return late ? { pid: late.id, date: yesterday } : { pid: next, date: today };
}

/* Records */

/** True when a beats b: heavier load first, then more reps (or seconds). */
export function better(a, b, weighted) {
  if (!a) return false;
  if (!b) return true;
  const load = weighted ? num(a.k) - num(b.k) : 0;
  return load !== 0 ? load > 0 : num(a.r) > num(b.r);
}

/** The best ticked set as {k, r}, or null. */
export function bestSet(rows, weighted) {
  let best = null;
  for (const row of ticked(rows ?? [])) if (better(row, best, weighted)) best = row;
  return best && { k: weighted ? String(best.k ?? '') : '', r: String(best.r ?? '') };
}

/** Walks every session in date order, reporting each record as it is set. */
function records(D, onRecord) {
  const best = new Map();
  for (const s of sessions(D)) {
    const set = bestSet(s.rows, s.weighted);
    const previous = best.get(s.name);
    if (!better(set, previous, s.weighted || previous?.weighted)) continue;
    const record = { ...set, date: s.date, time: s.time, weighted: s.weighted };
    best.set(s.name, record);
    onRecord?.(s.name, record, previous);
  }
  return best;
}

export const bests = (D) => Object.fromEntries(records(D));

/** Records set this month that beat an earlier date's record, newest first. */
export function monthBests(D, today) {
  const month = today.slice(0, 7);
  const out = new Map();
  const before = new Map(); // best from dates earlier than the current record's date
  records(D, (name, record, previous) => {
    if (previous && previous.date < record.date) before.set(name, previous);
    const prev = before.get(name);
    if (prev && record.date.startsWith(month) && record.date <= today) out.set(name, { name, ...record, previous: prev });
  });
  return [...out.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.name.localeCompare(b.name)));
}

/* History */

/** `sets` is the number of ticked sets and `rows` the sets themselves. */
export const exerciseHistory = (D, name) => sessions(D, name).reverse().map((s) => ({
  date: s.date,
  pid: s.pid,
  best: bestSet(s.rows, s.weighted),
  sets: s.rows.length,
  rows: s.rows.map((r) => ({ k: String(r.k ?? ''), r: String(r.r ?? '') })),
  time: s.time,
  weighted: s.weighted,
}));

export const loggedExercises = (D) => [...new Set(sessions(D).map((s) => s.name))]
  .sort((a, b) => a.localeCompare(b));

export const pastWorkouts = (D) => entries(D).filter((e) => trained(e.log)).reverse()
  .map(({ key, date, pid, log }) => {
    const { done, total } = progress(log, pid);
    return { key, date, pid, title: WORKOUTS[pid]?.title ?? 'Earlier workout', kind: WORKOUTS[pid]?.kind ?? 'gym', done, total, log };
  });

/** Volume is weight × reps exactly as logged, so one dumbbell counts once. */
export function totals(D) {
  const out = { days: trainedDates(D).size, workouts: 0, sets: 0, reps: 0, seconds: 0, volume: 0 };
  for (const { log } of entries(D)) if (trained(log)) out.workouts += 1;
  for (const s of sessions(D)) {
    out.sets += s.rows.length;
    for (const r of s.rows) {
      if (s.time) out.seconds += num(r.r);
      else {
        out.reps += num(r.r);
        if (s.weighted) out.volume += num(r.k) * num(r.r);
      }
    }
  }
  out.volume = Math.round(out.volume * 100) / 100;
  return out;
}
