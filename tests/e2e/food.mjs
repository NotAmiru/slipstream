// Food: filters, sorting, saving, swaps, unverified figures, links to a meal, and where focus goes.
//   node tests/e2e/food.mjs [port]      SHOTS=folder also saves screenshots
import assert from 'node:assert/strict';
import path from 'node:path';
import { startServer } from '../serve.mjs';
import { launch } from './browser.mjs';
import { emptyData } from '../../js/backup.js';
import { MEALS } from '../../js/meals.js';

const server = await startServer({ port: Number(process.argv[2] ?? 0) });
const browser = await launch();
const results = [];

const PHONE = { width: 390, height: 844, touch: true }, DESKTOP = { width: 1280, height: 800 };
async function open(hash, { data = {}, ...size } = {}) {
  const page = await browser.newPage(size);
  await page.addInitScript((D) => {
    if (!localStorage.getItem('setform.v2')) localStorage.setItem('setform.v2', JSON.stringify({ schema: 2, rev: 1, savedAt: '', data: D }));
  }, { ...emptyData(), ...data });
  await page.goto(server.url + hash);
  await page.waitFor(hash.split('/')[2] ? '.food-detail h2' : '.meal');
  await page.settle();
  page.use = size.touch ? page.tap.bind(page) : page.click.bind(page);
  return page;
}
const test = async (name, hash, options, fn) => {
  let page;
  try {
    page = await open(hash, options);
    await fn(page);
    assert.deepEqual(page.errors.filter((e) => !e.url?.endsWith('/favicon.ico')), [], 'no errors in the console');
    results.push(true); console.log(`ok    ${name}`);
  } catch (e) { results.push(false); console.error(`FAIL  ${name}\n      ${e.stack}`); }
};

const names = (p) => p.evaluate(() => [...document.querySelectorAll('.meal h2')].filter((e) => e.checkVisibility()).map((e) => e.textContent));
const saved = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('setform.v2')).data);
const text = (p, selector) => p.evaluate((s) => document.querySelector(s)?.textContent, selector);
const focused = (p) => p.evaluate(() => document.activeElement.textContent);
const choose = (p, label, value) => p.evaluate((l, v) => {
  const el = document.querySelector(`select[aria-label="${l}"]`);
  el.focus(); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true }));
}, label, value);

const all = [
  test('filters and sorting share one row, survive a reload and reset', '#/food', { ...PHONE, width: 360 }, async (p) => {
    assert.equal((await names(p)).length, MEALS.length);
    const boxes = await p.evaluate(() => [...document.querySelectorAll('.food-bar > *')].map((e) => { const r = e.getBoundingClientRect(); return [r.top, r.height, r.width]; }));
    assert.equal(boxes.length, 3);
    assert.ok(boxes.every(([y, h, w]) => y === boxes[0][0] && h >= 44 && w >= 44));
    await choose(p, 'Meal type', 'Dinner'); await choose(p, 'Sort by', 'protein-down');
    const dinners = MEALS.filter((m) => m.type === 'Dinner').sort((a, b) => b.n.protein - a.n.protein);
    assert.equal((await names(p))[0], dinners[0].title);
    assert.equal(await text(p, '.food-count'), `${dinners.length} meals · Protein, highest first`);
    await p.reload(); await p.waitFor('.meal');
    assert.equal((await names(p)).length, dinners.length);
    await p.use('.food-reset');
    assert.equal((await names(p)).length, MEALS.length);
  }),
  test('search finds meals and swaps, survives opening one, and clears', '#/food', { ...PHONE, width: 320 }, async (p) => {
    const type = (value) => p.evaluate((v) => {
      const el = document.querySelector('.food-search');
      el.focus(); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);
    const box = await p.evaluate(() => { const el = document.querySelector('.food-search'); return [el.offsetHeight, parseFloat(getComputedStyle(el).fontSize)]; });
    assert.ok(box[0] >= 44 && box[1] >= 16);
    await type('mutton');
    assert.deepEqual(await names(p), ['Slow-cooked lamb nihari']);
    assert.equal(await p.evaluate(() => document.activeElement.className), 'food-search', 'typing keeps its focus');
    await p.use('[data-f="open-124"]');
    await p.use('.food-back');
    await p.waitFor(() => location.hash === '#/food' && document.querySelector('.meal')?.checkVisibility());
    assert.deepEqual(await names(p), ['Slow-cooked lamb nihari']);
    await type('zzz');
    assert.match(await text(p, '.food-none'), /No meals found/);
    await p.use('.food-none .btn');
    assert.equal((await names(p)).length, MEALS.length);
  }),
  test('a swap with its own recipe is not called the original recipe', '#/food/122', { ...PHONE, data: { mealSwaps: { 122: 1 } } }, async (p) => {
    assert.match(await text(p, '.food-method'), /Open the full recipe/);
  }),
  test('Saved: empty states, undo, and retired meals are kept', '#/food', { ...PHONE, data: { stars: [998] } }, async (p) => {
    await p.use('.food-bar button');
    assert.match(await text(p, '.food-none'), /No saved meals yet/);
    await p.use('.food-none .btn');
    await p.use('.meal-save', { nth: 1 });
    assert.deepEqual((await saved(p)).stars, [998, MEALS[1].id]);
    await p.use('.food-bar button');
    assert.deepEqual(await names(p), [MEALS[1].title]);
    await choose(p, 'Meal type', 'Breakfast');
    assert.match(await text(p, '.food-none'), /No saved breakfast meals/);
    await p.use('.food-none .btn');
    await p.use('.meal-save');
    assert.deepEqual(await names(p), []);
    await p.use('.toast-act');
    assert.deepEqual(await names(p), [MEALS[1].title]);
    assert.deepEqual((await saved(p)).stars, [998, MEALS[1].id]);
  }),
  test('a swap saves at once, holds still under the finger, and every part follows', '#/food', PHONE, async (p) => {
    await p.use('[data-f="open-26"]');
    assert.equal(await focused(p), 'Chicken dippers & potato waffles');
    await p.evaluate(() => document.querySelector('.food-swaps').scrollIntoView({ block: 'center' }));
    const top = () => p.evaluate(() => document.querySelectorAll('.swap')[1].getBoundingClientRect().top);
    const before = await top();
    await p.use('.swap', { nth: 1 });
    assert.ok(Math.abs(await top() - before) < 1.5, 'the options do not move');
    assert.deepEqual((await saved(p)).mealSwaps, { 26: 1 });
    assert.equal(await text(p, '.food-detail h2'), 'Grilled chicken & potato waffles');
    assert.equal(await text(p, '.food-slab .fig-kcal dd'), '298');
    assert.match(await text(p, '.food-method'), /Measure out 100g/);
    await p.use('.swap-foot .btn');
    assert.deepEqual((await saved(p)).mealSwaps, {});
  }),
  test('going back returns to the same place and meal', '#/food', PHONE, async (p) => {
    await p.evaluate(() => document.querySelector('[data-f="open-29"]').scrollIntoView({ block: 'center' }));
    const y = await p.evaluate(() => scrollY);
    await p.use('[data-f="open-29"]');
    assert.equal(await p.evaluate(() => scrollY), 0);
    await p.use('.food-back');
    await p.waitFor(() => location.hash === '#/food' && document.querySelector('.meal')?.checkVisibility());
    await p.settle();
    assert.ok(Math.abs(await p.evaluate(() => scrollY) - y) < 3);
    assert.equal(await focused(p), 'Lamb bhuna');
    await p.use('[data-f="open-29"]');
    await p.use('nav [data-tab="food"]');
    await p.waitFor('.meal');
  }),
  test('swaps without verified figures say so in the list and on the meal', '#/food/27', { ...PHONE, data: { mealSwaps: { 27: 1 } } }, async (p) => {
    assert.equal(await focused(p), 'Beef penne Bolognese');
    assert.match(await text(p, '.food-slab'), /Original recipe figures.*Beef spaghetti Bolognese/);
    assert.match(await text(p, '.food-about'), /40 min original prep time/);
    await p.use('.food-back');
    assert.match(await text(p, '.meal[data-id="27"]'), /original prep time.*Original recipe figures/);
    assert.equal(await focused(p), 'Beef penne Bolognese');
  }),
  test('an unknown meal opens the menu', '#/food', PHONE, async (p) => {
    await p.goto(`${server.url}#/food/999`); await p.settle();
    assert.equal((await names(p)).length, MEALS.length);
  }),
  test('desktop: list and meal together, by keyboard, and the order follows a swap', '#/food', DESKTOP, async (p) => {
    await choose(p, 'Sort by', 'time-up');
    assert.equal(await text(p, '.food-detail h2'), 'Roast chicken wrap');
    await p.click('[data-f="open-12"]');
    await p.click('.food-save button');
    assert.deepEqual((await saved(p)).stars, [12], 'the open meal can be saved');
    await p.click('.swap', { nth: 1 });
    assert.equal((await names(p))[0], 'Long grain rice');
    await p.press('ArrowUp');
    assert.equal((await names(p))[0], 'Roast chicken wrap');
    assert.deepEqual((await saved(p)).mealSwaps, {});
  }),
  test('desktop: the drop-down opens in the app’s style and works by mouse and by keyboard', '#/food', DESKTOP, async (p) => {
    const sort = 'select[aria-label="Sort by"]', menu = () => p.evaluate(() => { const m = document.querySelector('.menu'); return m && [m.querySelectorAll('[role=option]').length, m.querySelector('.at').textContent]; });
    await p.click(sort);
    assert.deepEqual(await menu(), [7, 'Default order']);
    await p.click('.menu [role=option]', { text: 'Protein, highest first' });
    assert.equal(await menu(), null);
    assert.match(await text(p, '.food-count'), /Protein, highest first/);
    assert.equal(await p.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Sort by', 'focus goes back to the control');
    await p.press('Enter');
    assert.deepEqual(await menu(), [7, 'Protein, highest first']);
    await p.press('Home'); await p.press('ArrowDown');
    assert.deepEqual(await menu(), [7, 'Time, shortest first']);
    await p.press('Escape');
    assert.equal(await menu(), null);
    assert.match(await text(p, '.food-count'), /Protein, highest first/, 'Escape changes nothing');
    await p.press('ArrowDown'); await p.press('Home'); await p.press('Enter');
    assert.equal(await text(p, '.food-count'), `${MEALS.length} meals`);
    await p.click(sort); await p.click('.food-search');
    assert.equal(await menu(), null, 'a click elsewhere closes it');
  }),
  test('a phone keeps its own picker', '#/food', PHONE, async (p) => {
    await p.use('select[aria-label="Sort by"]');
    assert.equal(await p.evaluate(() => document.querySelector('.menu')), null);
  }),
  test('desktop: a link shows its meal although filters hid it', '#/food', DESKTOP, async (p) => {
    await choose(p, 'Meal type', 'Breakfast');
    await p.evaluate(() => { location.hash = '#/food/37'; });
    await p.waitFor('.meal.current[data-id="37"]'); await p.settle();
    assert.equal(await focused(p), 'Cajun beef rice');
    assert.ok(await p.evaluate(() => { const r = document.querySelector('.current').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }));
  }),
  ...[[320, 640], [390, 844], [820, 1180], [1000, 700], [1440, 900]].map(([width, height]) =>
    test(`every name and figure fits at ${width}px`, '#/food', { width, height, touch: width < 1000 }, async (p) => {
      const bad = [];
      const check = () => p.evaluate(() => {
        const out = document.documentElement.scrollWidth > innerWidth ? ['the page scrolls sideways'] : [];
        for (const el of document.querySelectorAll('.fit, .food-slab dd, .meal dd, .fctl')) {
          if (el.checkVisibility() && el.scrollWidth > el.clientWidth + 1) out.push(`${el.textContent}: ${el.scrollWidth} in ${el.clientWidth}`);
        }
        return out;
      });
      bad.push(...await check());
      for (const m of MEALS) {
        await p.evaluate((id) => { location.hash = `#/food/${id}`; }, m.id);
        await p.waitFor((t) => document.querySelector('.food-detail h2')?.textContent === t, { args: [m.title] });
        for (let i = 0; i <= m.swaps.length; i++) {
          await p.evaluate((n) => document.querySelectorAll('.swap input')[n].click(), i);
          bad.push(...(await check()).map((b) => `${m.id}/${i} ${b}`));
        }
      }
      assert.deepEqual(bad, []);
      if (process.env.SHOTS) await p.screenshot(path.join(process.env.SHOTS, `food-${width}.png`));
    })),
];
await Promise.all(all);
await browser.close();
await server.close();
console.log(`${results.filter(Boolean).length} of ${results.length} passed`);
process.exitCode = results.every(Boolean) ? 0 : 1;
