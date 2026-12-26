// Pure food logic: no DOM and no storage. Functions take D, the saved data, and never change it unless they say so.
import { MEALS } from './meals.js';

const BY_ID = new Map(MEALS.map((m) => [m.id, m]));
export const TYPES = ['Breakfast', 'Lunch', 'Dinner', 'Basic'];

/** value, name in the menu, short name on the button, direction */
export const SORTS = [
  { value: 'default', label: 'Default order' },
  { value: 'time-up', label: 'Time, shortest first', short: 'Time', dir: 1 },
  { value: 'time-down', label: 'Time, longest first', short: 'Time', dir: -1 },
  { value: 'kcal-up', label: 'Calories, lowest first', short: 'Kcal', dir: 1 },
  { value: 'kcal-down', label: 'Calories, highest first', short: 'Kcal', dir: -1 },
  { value: 'protein-up', label: 'Protein, lowest first', short: 'Protein', dir: 1 },
  { value: 'protein-down', label: 'Protein, highest first', short: 'Protein', dir: -1 },
];

/** Accepts 26 or '26'. Null for retired or unknown IDs, which stay in the saved data untouched. */
export const findMeal = (id) => (/^\d+$/.test(String(id)) && BY_ID.get(Number(id))) || null;

/** What each meal is mainly cooked in, for the picture on its page. */
const KIT = {
  fryer: [26, 18, 115, 132, 135, 136, 137, 138],
  tray: [23, 39, 104, 107, 109, 110, 113, 116, 126, 128, 129, 130, 131],
  pot: [6, 12, 27, 29, 37, 38, 120, 121, 122, 123, 124, 125, 127, 134],
  pan: [15, 19, 40, 41, 101, 103, 105, 106, 108, 111, 112, 114, 117, 118, 119, 133],
};
/** The stage model for a meal. The whole kitchen stands in when nothing is being cooked, or nothing fits. */
export const kitFor = (id) => Object.keys(KIT).find((k) => KIT[k].includes(Number(id))) ?? 'kitchen';

/** Selected swap, 1-based. 0 means the original recipe, including when the stored value is not usable. */
export function swapIndex(D, id) {
  const i = Number(D?.mealSwaps?.[id]);
  return Number.isInteger(i) && i > 0 && i <= (findMeal(id)?.swaps.length ?? 0) ? i : 0;
}

/** The meal as it reads with swap `i`. `originalFigures` means figures and time belong to the original recipe. */
export function variant(meal, i) {
  const swap = meal.swaps[i - 1];
  const { swaps, original, ...base } = meal;
  if (!swap) return { ...base, swap: 0, label: original.label, qty: original.qty, originalFigures: false };
  const out = { ...base, summary: false, ...swap, swap: i, originalFigures: swap.figures === 'original' };
  if (out.originalFigures) Object.assign(out, { summary: true, links: base.links });
  return out;
}

/** The meal with the person's selected swap applied, or null for an unknown ID. */
export function resolveMeal(D, id) {
  const meal = findMeal(id);
  return meal && variant(meal, swapIndex(D, meal.id));
}

export const isSaved = (D, id) => !!D?.stars?.some((s) => String(s) === String(id));

/** Changes D. Call inside store.update. */
export function toggleSaved(D, id) {
  if (isSaved(D, id)) D.stars = D.stars.filter((s) => String(s) !== String(id));
  else (D.stars ??= []).push(findMeal(id)?.id ?? id);
}
/** Changes D. 0 returns to the original by removing the entry. */
export function selectSwap(D, id, i) {
  const meal = findMeal(id);
  if (!meal) return;
  if (i > 0 && i <= meal.swaps.length) (D.mealSwaps ??= {})[meal.id] = i;
  else if (D.mealSwaps) delete D.mealSwaps[meal.id];
}

/** Words to look for: lower case, without accents. */
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const SEARCH = new Map(MEALS.map((m) => [m.id, plain([m, ...m.swaps].map((x) => `${x.title} ${x.desc}`).join(' '))]));

/** Resolved meals after filtering, searching and sorting. Every word must appear in the meal or one of its swaps.
 *  Ties keep the default order in both directions. */
export function listMeals(D, { type = 'all', saved = false, sort = 'default', query = '' } = {}) {
  const words = plain(query).split(/\s+/).filter(Boolean);
  const list = MEALS
    .filter((m) => (type === 'all' || m.type === type) && (!saved || isSaved(D, m.id)) && words.every((w) => SEARCH.get(m.id).includes(w)))
    .map((m) => resolveMeal(D, m.id));
  const { dir } = SORTS.find((s) => s.value === sort) ?? {};
  if (!dir) return list;
  const key = sort.split('-')[0];
  const value = (m) => (key === 'time' ? m.time : m.n[key]);
  return list.sort((a, b) => dir * (value(a) - value(b)));
}

/** Change in each figure against the original, or null when the swap has no verified figures. */
export function delta(meal, i) {
  const v = variant(meal, i);
  if (!v.swap || v.originalFigures) return null;
  return Object.fromEntries(Object.keys(meal.n).map((k) => [k, Math.round((v.n[k] - meal.n[k]) * 10) / 10]));
}

/** 70 -> '1 hr 10 min' */
export function duration(min) {
  const h = Math.floor(min / 60), m = min % 60;
  return [h && `${h} hr`, (m || !h) && `${m} min`].filter(Boolean).join(' ');
}
export const timeText = (m) => (m.originalFigures ? `${duration(m.time)} original prep time` : duration(m.time));
export const steps = (method) => method.split(/(?<=\.)\s+(?=[A-Z])/);

const IDEAS = MEALS.filter((m) => m.type !== 'Basic');
const STRIDE = 5; // shares no factor with the 44 ideas, so all appear before any repeats

/** One meal a day for Overview, chosen by the local date and shown with the selected swap. */
export function mealIdea(D, date) {
  const day = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86400000) || 0;
  const count = IDEAS.length;
  const m = resolveMeal(D, IDEAS[(((day * STRIDE) % count) + count) % count].id);
  const figures = `${m.n.kcal} kcal, ${m.n.protein}g protein`;
  return {
    id: m.id, title: m.title, href: `#/food/${m.id}`,
    meta: `${m.type} · ${timeText(m)} · ${m.originalFigures ? `Original recipe figures: ${figures}` : figures}`,
  };
}
