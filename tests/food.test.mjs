// node --test tests/food.test.mjs
// Set SETFORM_BRIEF to the path of the original brief to compare every meal with it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { MEALS } from '../js/meals.js';
import * as F from '../js/foodlogic.js';

const brief = existsSync(process.env.SETFORM_BRIEF ?? '') ? process.env.SETFORM_BRIEF : null;
const D = (extra) => ({ stars: [], mealSwaps: {}, ...extra });
const ids = (list) => list.map((m) => m.id);
const line = (time, n) => [time, n.kcal, n.protein, n.carbs, n.fat, n.fibre].join(' | ');
const urls = (s) => s.match(/https:\/\/\S+/g) ?? [];

test('catalogue matches Appendix B', { skip: !brief && 'brief not available' }, () => {
  const text = readFileSync(brief, 'utf8').replace(/\r/g, '').split('## Appendix B')[1].split('Begin now.')[0];
  const blocks = text.split('### ID ').slice(1);
  assert.equal(blocks.length, 15);
  assert.deepEqual(blocks.map((b) => parseInt(b, 10)), ids(MEALS));
  let swaps = 0;
  const check = (lines, item, where) => {
    const [title, desc] = lines[0].split(' — ');
    assert.equal(item.title, title, where);
    assert.equal(item.desc, desc, where);
    if (lines[1] === 'Original figures only') {
      assert.equal(item.figures, 'original', where);
      assert.equal(item.n, undefined, where);
      assert.equal(item.links, undefined, where);
      return;
    }
    assert.equal(line(item.time, item.n), lines[1], where);
    const rest = lines.slice(2), sources = rest.pop();
    assert.deepEqual(item.links.map((l) => l.url), urls(sources), where);
    for (const [k, part] of sources.split(' • ').entries()) {
      const name = part.replace(/https:\S+/, '').trim();
      if (name) assert.equal(item.links[k].name, name, where);
    }
    if (rest.length) assert.equal(item.method, rest.join(' '), where);
  };
  blocks.forEach((block, i) => {
    const m = MEALS[i], [head, ...body] = block.trim().split(/\nSwap \d+ · /);
    const lines = head.split('\n');
    assert.equal(lines.shift(), [m.id, m.type, m.veg && 'Vegetarian'].filter(Boolean).join(' · '));
    check(lines, m, `meal ${m.id}`);
    assert.equal(body.length, m.swaps.length);
    body.forEach((s, k) => {
      const [label, ...rest] = s.split('\n');
      assert.equal(m.swaps[k].label, label);
      check(rest, m.swaps[k], `meal ${m.id} swap ${k + 1}`);
      swaps++;
    });
  });
  assert.equal(swaps, 24);
});

test('every variant is complete and within the dietary preferences', () => {
  // Words that must not appear anywhere in the food copy.
  const avoid = /\b(pork|bacon|ham|salami|chorizo|sausage|fish|prawn|tuna|salmon|seafood|nuts?|peanut|almond|yogh?urt|cream|creamy|macaroni|meatballs?|porridge|cereal|salad|cucumber|banana|berr(y|ies)|turkey)\b/i;
  assert.equal(new Set(ids(MEALS)).size, 15);
  assert.equal(MEALS.flatMap((m) => m.swaps).length, 24);
  for (const m of MEALS) for (let i = 0; i <= m.swaps.length; i++) {
    const v = F.variant(m, i), where = `${m.id}/${i}`;
    assert.ok(v.title && v.desc && v.per && v.label && v.qty && v.method && v.links.length, where);
    assert.ok([v.time, ...Object.values(v.n)].every((x) => Number.isFinite(x) && x >= 0), where);
    assert.ok(v.links.every((l) => l.name && l.url.startsWith('https://')), where);
    assert.ok(!v.summary || v.links.some((l) => l.recipe), where);
    assert.doesNotMatch(JSON.stringify(v), avoid, where);
  }
});

test('swaps merge, and unverified ones keep the original figures', () => {
  assert.equal(F.resolveMeal(D(), 26).title, 'Chicken dippers & potato waffles');
  const v = F.resolveMeal(D({ mealSwaps: { 26: 2 } }), '26');
  assert.deepEqual([v.id, v.type, v.title, v.time, v.n.kcal, v.originalFigures], [26, 'Lunch', 'Breaded chicken & potato waffles', 20, 390, false]);
  const beef = F.resolveMeal(D({ mealSwaps: { 29: 1 } }), 29), lamb = F.resolveMeal(D(), 29);
  assert.equal(beef.title, 'Beef bhuna');
  assert.equal(beef.originalFigures, true);
  assert.deepEqual([beef.n, beef.time, beef.links, beef.per], [lamb.n, lamb.time, lamb.links, lamb.per]);
  assert.equal(F.timeText(beef), '3 hr 10 min original prep time');
  for (const bad of [0, -1, 9, 1.5, 'x', null]) assert.equal(F.swapIndex(D({ mealSwaps: { 29: bad } }), 29), 0);
  assert.equal(F.resolveMeal(D(), 999), null);
});

test('delta compares only verified figures', () => {
  assert.deepEqual(F.delta(F.findMeal(26), 1), { kcal: -114, protein: 10.4, carbs: -16.6, fat: -9.7, fibre: -0.9 });
  assert.equal(F.delta(F.findMeal(26), 0), null);
  assert.equal(F.delta(F.findMeal(29), 1), null);
});

test('filters and sorting', () => {
  assert.deepEqual(ids(F.listMeals(D())), ids(MEALS));
  assert.deepEqual(ids(F.listMeals(D(), { type: 'Lunch' })), [26, 34]);
  assert.deepEqual(ids(F.listMeals(D({ stars: [12, '26', 6] }), { type: 'Lunch', saved: true })), [26]);
  for (const key of ['time', 'kcal', 'protein']) for (const dir of [1, -1]) {
    const list = F.listMeals(D(), { sort: `${key}-${dir > 0 ? 'up' : 'down'}` });
    const val = (m) => (key === 'time' ? m.time : m.n[key]);
    assert.equal(list.length, 15);
    for (let i = 1; i < list.length; i++) {
      const gap = dir * (val(list[i]) - val(list[i - 1]));
      assert.ok(gap >= 0);
      if (gap === 0) assert.ok(ids(MEALS).indexOf(list[i - 1].id) < ids(MEALS).indexOf(list[i].id), 'ties keep the default order');
    }
  }
  assert.equal(F.listMeals(D(), { sort: 'time-up' })[0].id, 34);
  assert.equal(F.listMeals(D({ mealSwaps: { 12: 1 } }), { sort: 'time-up' })[0].id, 12, 'the selected swap decides the position');
});

test('saving and swapping keep retired IDs', () => {
  const d = D({ stars: [3, 26], mealSwaps: { 3: 2, 26: 1 }, extra: 'kept' });
  F.toggleSaved(d, 26); F.toggleSaved(d, 6);
  assert.deepEqual(d.stars, [3, 6]);
  F.selectSwap(d, 26, 0); F.selectSwap(d, 6, 2); F.selectSwap(d, 3, 1);
  assert.deepEqual(d.mealSwaps, { 3: 2, 6: 2 });
  assert.equal(d.extra, 'kept');
  assert.deepEqual(ids(F.listMeals(d, { saved: true })), [6]);
});

test('meal idea rotates daily, skips basics and follows the swap', () => {
  const day = (i) => new Date(Date.UTC(2026, 11, 25 + i)).toISOString().slice(0, 10);
  const seen = Array.from({ length: 13 }, (_, i) => F.mealIdea(D(), day(i)).id);
  assert.equal(new Set(seen).size, 13);
  assert.ok(seen.every((id) => F.findMeal(id).type !== 'Basic'));
  assert.deepEqual(F.mealIdea(D(), day(0)), F.mealIdea(D(), day(0)));
  const i = seen.indexOf(29);
  assert.deepEqual(F.mealIdea(D({ mealSwaps: { 29: 1 } }), day(i)), {
    id: 29, title: 'Beef bhuna', href: '#/food/29',
    meta: 'Dinner · 3 hr 10 min original prep time · Original recipe figures: 455 kcal, 31g protein',
  });
});

test('wording helpers', () => {
  assert.deepEqual([5, 60, 70, 190].map(F.duration), ['5 min', '1 hr', '1 hr 10 min', '3 hr 10 min']);
  assert.equal(F.steps(F.findMeal(41).method).length, 8);
});
