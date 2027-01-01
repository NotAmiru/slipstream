// What the app knows and remembers. Everything stays in this browser.
import { EXERCISES, WORKOUTS, MEALS as SOURCED, ALIAS } from './setform.js';
/** Meals asked for by name, with no recipe. Their figures are rough estimates, and the app says so. */
const GONE = [12]; // quinoa, taken out on request
const MEALS = [...SOURCED.filter((m) => !GONE.includes(m.id)), { id: 201, type: 'Dinner', rough: true, n: 'Chicken Sunday roast', d: '', k: 680, p: 55, c: 64, f: 22, b: 6, with: 'Chicken', swaps: [{ with: 'Lamb', n: 'Lamb Sunday roast', d: '', k: 760, p: 52, c: 64, f: 33, b: 6 }] }];
/** Four gym days, one at home and two off. The two leg days are three days apart. Full body and Mobility are there to swap in. */
const PLAN = ['s0', 's2', 's1', null, 's3', 's4', null], OLD = WORKOUTS.map((w) => w.id).join();
const KEY = DEMO ? 'slipstream.example' : 'slipstream.v1'; // the example build keeps its made-up figures apart from yours
export const iso = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const shift = (s, n) => { const d = new Date(`${s}T12:00`); d.setDate(d.getDate() + n); return iso(d); };
export const weekday = (s) => (new Date(`${s}T12:00`).getDay() + 6) % 7; // Monday is 0
export const monday = (s) => shift(s, -weekday(s));

/** Every exercise in Setform: what it uses (bar, db, stack, body, mat), how to do it, and by how much it goes up. */
export const LIBRARY = EXERCISES;
const BY_NAME = new Map(LIBRARY.map((e) => [e.name, e]));
export const infoOf = (name) => BY_NAME.get(name) ?? { name, area: 'Your own', how: '', swaps: [], ...(/barbell|deadlift/i.test(name) ? { kit: 'bar', step: 2.5 } : /dumbbell|kettlebell/i.test(name) ? { kit: 'db', step: 2 } : /cable|machine|pull.?down|push.?down/i.test(name) ? { kit: 'stack', step: 2.5 } : { kit: 'mat', step: null }) };
/** The video for an exercise. One you added yourself opens a YouTube search instead. */
export const filmOf = (name) => { const f = infoOf(name).film; return f ? { url: `https://www.youtube.com/watch?v=${f[0]}`, by: f[1] } : { url: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${name.replace(/, each side$/, '')} exercise how to`)}`, by: null }; };
/** Another exercise in the same place. It keeps the target it replaces, unless one is timed and the other is not. */
export const swapTo = (e, name) => { const n = infoOf(name), same = !!n.time === !!e.time && !['Wall sit', 'Hanging knee raise'].includes(name), { time, ...rest } = e; return { ...rest, name, lo: same ? e.lo : n.lo, hi: same ? e.hi : n.hi, ...(n.time && { time: true }) }; };

export const TYPES = ['Breakfast', 'Lunch', 'Dinner', 'Basic'];
/** A meal with the swap you chose. Some swaps have no figures of their own, so they show the original recipe's. */
export function mealOf(id) { const m = MEALS.find((x) => x.id === +id); if (!m) return null; const i = D.swaps?.[id] ?? 0, s = m.swaps[i - 1]; return s ? { ...m, brief: false, ...s, swaps: m.swaps, first: m.with, i, ...(s.orig && { links: m.links, brief: true }) } : { ...m, first: m.with, i: 0 }; }
export const foods = () => MEALS.map((m) => mealOf(m.id));
/** Up to three foods that fit in the calories left and add the most protein for them. */
/** Search looks through a meal's name, description and swaps, ignoring accents. */
const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), WORDS = new Map(MEALS.map((m) => [m.id, plain([m, ...m.swaps].map((x) => `${x.n} ${x.d} ${x.with}`).join(' '))]));
export const search = (list, q) => { const w = plain(q).split(/\s+/).filter(Boolean), named = (f) => w.every((x) => plain(f.n).includes(x)); return list.filter((f) => named(f) || (f.id && w.every((x) => WORDS.get(f.id).includes(x)))).sort((a, b) => named(b) - named(a)); };
export const SORTS = [['usual order'], ['most protein first', (a, b) => b.p - a.p], ['fewest calories first', (a, b) => a.k - b.k], ['quickest first', (a, b) => (a.m ?? 1e3) - (b.m ?? 1e3)]];
export const nextFoods = (kLeft, pLeft) => foods().filter((f) => f.k <= kLeft).map((f) => ({ f, s: pLeft > 0 ? Math.min(f.p, pLeft) / (f.k + 260) : -f.k })).sort((a, b) => b.s - a.s).slice(0, 3).map((x) => x.f);

const blank = () => ({ v: 1, sample: false, workouts: structuredClone(WORKOUTS), from: 'setform3', plan: [...PLAN], logs: [], days: {}, weight: [], goals: { kcal: 2400, protein: 140, water: 8 }, mine: [], favs: [], swaps: {}, live: null });

/** Eight weeks of made-up training for the example build. The app itself starts empty. */
function sample(now = iso()) {
  const D = blank(); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; D.sample = true;
  const base = { 'Bench press': 60, 'Seated cable row': 45, 'Dumbbell shoulder press': 16, 'Lat pulldown': 45, 'Lateral raise': 6, 'Triceps pushdown': 20, 'Dumbbell curl': 9, 'Back squat': 75, 'Romanian deadlift': 60, 'Leg extension': 35, 'Lying leg curl': 30, 'Standing calf raise': 50, 'Cable crunch': 25, 'Barbell row': 50, 'Incline dumbbell press': 18, 'Close-grip pulldown': 42.5, 'Cable fly': 10, 'Face pull': 15, 'Hammer curl': 10, 'Overhead triceps extension': 17.5, Deadlift: 90, 'Leg press': 110, 'Hip thrust': 70, 'Seated leg curl': 32.5, 'Seated calf raise': 30 };
  for (let ago = 55; ago > 0; ago--) {
    const d = shift(now, -ago), wk = DEMO ? [0, 1, 3, 2, 4, 3, 5, 7][7 - Math.floor(ago / 7)] : 7 - Math.floor(ago / 7), w = D.workouts.find((x) => x.id === D.plan[weekday(d)]);
    if (ago % (DEMO ? 4 : 5) === 0) D.weight.push({ d, k: Math.round((82.6 - (55 - ago) * 0.045 + rnd() * (DEMO ? 0.9 : 0.5)) * 10) / 10 });
    D.days[d] = { water: 5 + Math.floor(rnd() * 4), food: ago > 6 ? [] : [[[15, '08:05'], [34, '12:40'], [117, '18:50'], [132, '20:10']], [[105, '08:20'], [111, '13:00'], [120, '19:05']]][ago % 2].map(([id, t]) => { const { n, k, p } = MEALS.find((x) => x.id === id); return { n, k, p, t }; }) };
    if (!w || rnd() < (ago > 35 ? 0.3 : 0.08)) continue;
    D.logs.push({ d, id: w.id, name: w.name, min: (w.easy ? 14 : w.ex.length < 6 ? 28 : 46) + Math.floor(rnd() * 14), ex: w.ex.map((e) => ({ name: e.name, sets: Array.from({ length: e.sets }, () => ({ k: base[e.name] ? base[e.name] + Math.floor(wk * (infoOf(e.name).step > 2 ? 0.9 : 0.4)) * infoOf(e.name).step : 0, r: e.time ? e.lo + 5 * Math.floor(rnd() * ((e.hi - e.lo) / 5 + 1)) : e.lo + Math.floor(rnd() * (e.hi - e.lo + 1)) })) })) });
  }
  D.days[now] = { water: 3, food: [[15, '08:10'], [34, '12:45']].map(([id, t]) => { const { n, k, p } = MEALS.find((x) => x.id === id); return { n, k, p, t }; }) };
  if (DEMO) { D.made = now; D.favs = ['38', '105', 'Paprika chicken and rice'].filter((f) => MEALS.some((m) => String(m.id) === f || m.n === f)); D.days[now].water = 5; }
  return D;
}
const call = (n) => ALIAS[n] ?? String(n);
/** Data saved while the app used Setform's longer names. */
function relabel(x) { if (x.sample) return blank(); const w0 = new Map(WORKOUTS.map((w) => [w.id, w.name])), ex = (l) => l.forEach((e) => { e.name = call(e.name); }); for (const w of x.workouts) { ex(w.ex); if (w.short) { w.name = w0.get(w.id) ?? w.name; delete w.short; } } for (const l of x.logs) { ex(l.ex); l.name = w0.get(l.id) ?? l.name; } if (x.live) { ex(x.live.ex); x.live.name = w0.get(x.live.id) ?? x.live.name; } for (const w of x.workouts) { const o = WORKOUTS.find((y) => y.id === w.id); if (o) w.kind = o.kind; } if (x.plan.join() === OLD) x.plan = [...PLAN]; return { ...x, from: 'setform3' }; }
/** Data from before the Setform programme: examples are made again, your own records and workouts stay. */
function renew(x) { if (x.sample) return blank(); return { ...blank(), ...x, from: 'setform3', live: null, plan: [...PLAN], workouts: [...structuredClone(WORKOUTS), ...x.workouts.filter((w) => /^w\d/.test(w.id))] }; }
/** Reads a backup saved from Setform: ticked sets, check-ins, the weekly plan, your own workouts and meal swaps. Null for anything else. */
function fromSetform(file) {
  const S = file?.setform === 1 ? file.data : null; if (!S || typeof S.logs !== 'object') return null;
  const n = (v) => { const x = Number.parseFloat(String(v ?? '').replace(',', '.')); return x >= 0 && x < 1e4 ? x : 0; }, isDay = (s) => /^\d{4}-\d\d-\d\d$/.test(s), id = (p) => (+p < 7 ? `s${+p}` : `w${+p}`), out = D.sample ? blank() : structuredClone(D);
  const own = Object.entries(S.custom ?? {}).filter(([, w]) => Array.isArray(w?.exercises)).map(([p, w]) => ({ id: id(p), name: String(w.title ?? 'My workout'), kind: w.kind === 'home' ? 'home' : 'gym', gone: !!w.archived, ex: w.exercises.map((e) => ({ name: call(e.name), sets: n(e.sets) || 3, lo: n(e.min) || 8, hi: n(e.max) || 12, rest: n(e.rest), ...(e.time && { time: true }) })) }));
  const all = [...WORKOUTS, ...own], logs = Object.entries(S.logs).filter(([k, l]) => isDay(k.slice(0, 10)) && Array.isArray(l?.ex)).map(([k, l]) => { const p = id(k.slice(11)), mins = Math.round((l.ended - l.started) / 60000); return { d: k.slice(0, 10), id: p, name: all.find((w) => w.id === p)?.name ?? 'Workout', min: mins > 0 && mins < 600 ? mins : 0, ex: l.ex.map((e) => ({ name: call(e.n), sets: (e.rows ?? []).filter((x) => x?.ok === true).map((x) => ({ k: n(x.k), r: n(x.r) })) })).filter((e) => e.sets.length) }; }).filter((l) => l.ex.length);
  const has = new Set(logs.map((l) => l.d + l.id)), days = Object.entries(S.body ?? {}).filter(([d, b]) => isDay(d) && n(b?.k)).map(([d, b]) => ({ d, k: n(b.k) })), weighed = new Set(days.map((x) => x.d)), byDay = (a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
  return { ...out, sample: false, live: null, workouts: [...structuredClone(WORKOUTS), ...own.filter((w) => !w.gone), ...out.workouts.filter((w) => /^w\d/.test(w.id) && !own.some((o) => o.id === w.id))], plan: Array.isArray(S.plan) && S.plan.length === 7 && S.plan.map(id).join() !== OLD ? S.plan.map(id) : out.plan, logs: [...out.logs.filter((l) => !has.has(l.d + l.id)), ...logs].sort(byDay), weight: [...out.weight.filter((x) => !weighed.has(x.d)), ...days].sort(byDay), favs: [...new Set([...out.favs, ...(S.stars ?? []).map(String).filter((i) => MEALS.some((m) => String(m.id) === i))])], swaps: { ...out.swaps, ...Object.fromEntries(Object.entries(S.mealSwaps ?? {}).filter(([m, i]) => MEALS.find((x) => x.id === +m)?.swaps[i - 1])) } };
}
/** The first version began with examples. This takes out what still matches them exactly and keeps the rest: your own entries, workouts, plan, goals and favourites. */
function unsample(x) {
  const first = Object.keys(x.days).sort()[0], S = sample(first ? shift(first, 55) : iso()), same = (list) => { const all = new Set(list.map((y) => JSON.stringify(y))); return (y) => !all.has(JSON.stringify(y)); }, days = {};
  for (const [d, day] of Object.entries(x.days)) { const s = S.days[d] ?? { water: 0, food: [] }, water = Math.max(0, day.water - s.water), food = day.food.filter(same(s.food)); if (water || food.length) days[d] = { water, food }; }
  return { ...x, sample: false, days, logs: x.logs.filter(same(S.logs)), weight: x.weight.filter(same(S.weight)) };
}
let D, kept = true, moved = false;
/** The first time this opens where Setform used to be, its entries come across. Setform's own record is only read, never changed. */
function moveIn() {
  try { const old = JSON.parse(localStorage.getItem('setform.v2')); D = blank(); const x = fromSetform({ setform: 1, data: old?.data }); if (!x || !(x.logs.length || x.weight.length || x.workouts.length > WORKOUTS.length)) return null; localStorage.setItem(KEY, JSON.stringify(x)); moved = true; return x; } catch { return null; }
}
const valid = (x) => x && x.v === 1 && Array.isArray(x.logs) && Array.isArray(x.workouts) && Array.isArray(x.plan) && x.days && x.goals && Array.isArray(x.weight);
try { const x = JSON.parse(localStorage.getItem(KEY)); D = DEMO ? (valid(x) && x.sample && x.made === iso() ? x : sample()) : valid(x) ? (x.from === 'setform3' ? (x.sample ? unsample(x) : x) : x.from ? relabel(x) : renew(x)) : x === null ? moveIn() ?? blank() : blank(); if (!DEMO && x?.sample) localStorage.setItem(KEY, JSON.stringify(D)); } catch { D = DEMO ? sample() : blank(); }
export const db = {
  get d() { D.mine ??= []; D.swaps ??= {}; D.favs ??= []; return D; }, get kept() { return kept; }, get moved() { return moved; },
  save() { try { localStorage.setItem(KEY, JSON.stringify(D)); kept = true; } catch { kept = false; } },
  day(s = iso()) { return (D.days[s] ??= { water: 0, food: [] }); },
  clear() { D = blank(); this.save(); },
  replace(x) { x = fromSetform(x) ?? x; if (!valid(x)) return false; D = { ...blank(), ...x }; this.save(); return true; },
};
export const setsIn = (log) => log.ex.reduce((n, e) => n + e.sets.length, 0);
export const lastOf = (name) => { for (let i = D.logs.length - 1; i >= 0; i--) { const e = D.logs[i].ex.find((x) => x.name === name && x.sets.length); if (e) return { d: D.logs[i].d, sets: e.sets }; } return null; };
/** Next target: the same weight until every set reaches the top of the range, then a little more. */
export function target(e) {
  const last = lastOf(e.name), { kit, step } = infoOf(e.name), unit = e.time ? 'seconds' : 'reps';
  if (!last) return { k: !step ? 0 : kit === 'bar' ? 20 : step < 2 ? 5 : kit === 'db' ? 8 : 20, r: e.lo, why: step ? 'First time. Start light.' : 'First time.' };
  const k = Math.max(...last.sets.map((s) => s.k)), full = last.sets.length >= e.sets && last.sets.every((s) => s.r >= e.hi && s.k >= k);
  if (full && step) return { k: k + step, r: e.lo, why: `Up ${step} kg. You hit every rep last time.` };
  return { k, r: Math.max(e.lo, Math.min(e.hi, Math.min(...last.sets.map((s) => s.r)) + (e.time ? 5 : 1))), why: `Last time ${last.sets.map((s) => s.r).join(', ')} ${unit}${k ? ` at ${k} kg` : ''}.` };
}
export function weeks(n = 8) { const m = monday(iso()); return Array.from({ length: n }, (_, i) => { const a = shift(m, (i - n + 1) * 7), b = shift(a, 7), l = D.logs.filter((x) => x.d >= a && x.d < b); return { start: a, sets: l.reduce((s, x) => s + setsIn(x), 0), days: new Set(l.map((x) => x.d)).size }; }); }
/** Each lift as a line: its heaviest set on every day it was trained. Lifts without a weight count reps. Most improved first. */
export function lifts() {
  const m = new Map();
  for (const l of D.logs) for (const e of l.ex) { if (!e.sets.length) continue; const top = e.sets.reduce((a, s) => (s.k > a.k || (s.k === a.k && s.r > a.r) ? s : a)); if (!m.has(e.name)) m.set(e.name, []); m.get(e.name).push({ d: l.d, k: top.k, r: top.r }); }
  return [...m].map(([name, p]) => { const kg = p.some((x) => x.k > 0), v = p.slice(-16).map((x) => ({ d: x.d, v: kg ? x.k : x.r, r: x.r })); return { name, unit: kg ? 'kg' : infoOf(name).time ? 's' : 'reps', pts: v, up: Math.round((v.at(-1).v - v[0].v) * 10) / 10 }; }).sort((a, b) => (b.unit === 'kg') - (a.unit === 'kg') || b.up / (b.pts[0].v || 1) - a.up / (a.pts[0].v || 1));
}
