// The 3D stage: plate sums, a picture for every model, no work at rest, recovery after losing the GPU, reduced motion.
//   node tests/e2e/stage.mjs [port]
import assert from 'node:assert/strict';
import { startServer } from '../serve.mjs';
import { launch } from './browser.mjs';
import { platesFor } from '../../js/stage/stage.js';

const results = [];
const step = async (name, fn) => {
  try { await fn(); results.push(true); console.log(`ok    ${name}`); } catch (e) { results.push(false); console.error(`FAIL  ${name}\n      ${e.stack}`); }
};

await step('plates for a weight', () => {
  const is = (kg, perSide, remainder = 0, options) => assert.deepEqual(platesFor(kg, options), { perSide, bar: options?.bar ?? 20, remainder }, `${kg} kg`);
  is(20, []); is(22.5, [1.25]); is(62.5, [20, 1.25]); is(60, [20]); is(100, [25, 15]); is(180, [25, 25, 25, 5]);
  is(101.25, [25, 15], 1.25); is(21, [], 1);
  is(15, [], -5); is(0, [], -20); is(NaN, [], -20); is(undefined, [], -20); // under the bar: an empty bar
  is(20 + 0.1 * 25, [1.25]); is(0.1 + 0.2 + 62.2, [20, 1.25]); is(62.50000000001, [20, 1.25]); is(62.49999999999, [20, 1.25]);
  is(50, [15, 2.5], 0, { bar: 15 }); is(40, [5, 5], 0, { available: [5] }); is(60, [10, 10], 0, { available: [1.25, 10] });
});

const server = await startServer({ port: Number(process.argv[2] ?? 8131) });
const browser = await launch({ args: ['--enable-unsafe-swiftshader'] }); // a software GPU where there is no real one
const days = (n) => ['gym', 'gym', 'home', 'gym', 'gym', 'home', 'home'].map((kind, k) => ({ kind, done: k < n, today: k === n }));
const MODELS = {
  week: { days: days(3) }, barbell: { kg: 62.5 }, dumbbell: { kg: 22.5 }, stack: { kg: 45, step: 5, max: 80 },
  mat: { progress: 0.5 }, ring: { fraction: 0.6, kind: 'home' }, bar: {}, trophy: { kind: 'gym' },
  scale: { value: '80.2', unit: 'kg' }, pan: {}, pot: {}, fryer: {}, tray: {}, kitchen: {},
};

async function open(options = {}) {
  const page = await browser.newPage({ width: 402, height: 874, dpr: 2, ...options });
  await page.goto(server.url + 'manifest.webmanifest');
  await page.evaluate(async (url) => {
    document.body.innerHTML = '<div style="height:3000px"><canvas style="display:block;width:402px;height:430px"></canvas></div>';
    const { createStage } = await import(`${url}js/stage/stage.js`);
    window.canvas = document.querySelector('canvas'); window.failures = [];
    window.stage = createStage(canvas, { onFail: (e) => failures.push(String(e)) });
    window.same = (a, b) => { // GPUs may vary a few edge pixels between identical frames
      let n = 0; for (let k = 0; k < a.length; k += 4) if (Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2]) > 30) n++;
      return n < 20;
    };
    window.look = () => { // coverage, lit pixels and the picture itself
      const c = document.createElement('canvas'); c.width = 100; c.height = 107;
      const g = c.getContext('2d', { willReadFrequently: true }); stage.draw(); g.drawImage(canvas, 0, 0, 100, 107);
      const d = g.getImageData(0, 0, 100, 107).data; let ink = 0, bright = 0;
      for (let k = 0; k < d.length; k += 4) { if (d[k + 3] > 200) ink++; if (d[k] + d[k + 1] + d[k + 2] > 300) bright++; }
      return { ink, bright, pic: d };
    };
    const real = requestAnimationFrame.bind(window); window.frames = 0;
    window.requestAnimationFrame = (f) => { window.frames++; return real(f); };
    window.later = (ms) => new Promise((r) => { setTimeout(r, ms); });
  }, server.url);
  assert.equal(await page.evaluate(() => !!stage), true, 'WebGL2 works here');
  return page;
}
const clean = async (page) => {
  assert.deepEqual(page.errors.filter((e) => !e.url?.endsWith('/favicon.ico')), [], 'no errors in the console');
  assert.deepEqual(await page.evaluate(() => failures), [], 'no failures');
  assert.equal(await page.evaluate(() => canvas.getContext('webgl2').getError()), 0, 'no WebGL errors');
  await page.close();
};

for (const theme of ['dark', 'light']) {
  await step(`every model is drawn, ${theme}`, async () => {
    const page = await open();
    for (const [name, params] of Object.entries(MODELS)) {
      const look = await page.evaluate((t, n, p) => { stage.setTheme(t); stage.show(n, p, { immediate: true }); const { ink, bright, pic } = look(), fresh = !window.previous || !same(previous, pic); window.previous = pic; return { ink, bright, fresh }; }, theme, name, params);
      assert.ok(look.ink > 400 && look.ink < 9500, `${name} covers a sensible part of the canvas: ${look.ink}`);
      assert.ok(look.bright > 25, `${name} is lit: ${look.bright}`);
      assert.ok(look.fresh, `${name} is its own picture`);
    }
    await clean(page);
  });
}

await step('new parameters change the picture; awkward ones are safe', async () => {
  const page = await open();
  const changed = await page.evaluate((list) => list.every(([name, a, b]) => {
    stage.show(name, a, { immediate: true }); const x = look().pic; stage.show(name, b, { immediate: true }); return !same(x, look().pic);
  }), [['week', { days: days(2) }, { days: days(3) }], ['barbell', { kg: 60 }, { kg: 80 }], ['dumbbell', { kg: 8 }, { kg: 10 }], ['stack', { kg: 20 }, { kg: 45 }], ['mat', { progress: 0.2 }, { progress: 0.9 }], ['ring', { fraction: 0.9 }, { fraction: 0.2 }], ['trophy', { kind: 'gym' }, { kind: 'home' }]]);
  assert.ok(changed);
  await page.evaluate(() => {
    for (const [n, p] of [['week', {}], ['barbell', {}], ['barbell', { kg: 5 }], ['barbell', { kg: 900 }], ['dumbbell', { kg: 0 }], ['stack', { kg: 0 }], ['stack', { kg: 400, step: 2.5, max: 100 }], ['mat', { progress: 7 }], ['mat', { progress: 0 }], ['ring', { fraction: 0 }], ['ring', { fraction: 1 }]]) { stage.show(n, p, { immediate: true }); if (look().ink < 100) throw new Error(`${n} ${JSON.stringify(p)} is blank`); }
  });
  await clean(page);
});

await step('changes animate, then the page rests', async () => {
  const page = await open();
  const r = await page.evaluate(async (a, b) => {
    stage.show('week', { days: a }, { immediate: true }); await later(1500);
    const still = window.frames; await later(400); const idle = window.frames - still;
    const before = look().pic; stage.show('week', { days: b }); await later(300);
    const moving = window.frames - still, during = look().pic; await later(1500);
    const rest = window.frames; await later(400);
    return { idle, moving, changed: !same(before, during) && !same(during, look().pic), after: window.frames - rest };
  }, days(3), days(4));
  assert.equal(r.idle, 0, 'no frames requested at rest'); assert.ok(r.moving > 1, 'frames while moving'); assert.ok(r.changed); assert.equal(r.after, 0, 'at rest again');
  const drift = await page.evaluate(async () => { stage.show('dumbbell', { kg: 10 }); await later(11500); const n = window.frames; await later(500); return [n, window.frames - n]; });
  assert.ok(drift[0] > 20); assert.equal(drift[1], 0, 'the drift ends');
  await clean(page);
});

await step('nothing runs while paused or off screen', async () => {
  const page = await open();
  const r = await page.evaluate(async () => {
    const count = async () => { await later(150); const n = window.frames; await later(300); return window.frames - n; };
    stage.show('trophy', { kind: 'gym' }); await later(900);
    const on = await count(); stage.pause(); const paused = await count(); stage.resume(); const back = await count();
    scrollTo(0, 1500); const away = await count(); scrollTo(0, 0); const home = await count();
    stage.destroy(); return { on, paused, back, away, home, gone: await count() };
  });
  assert.ok(r.on > 2 && r.back > 2 && r.home > 2, JSON.stringify(r)); assert.deepEqual([r.paused, r.away, r.gone], [0, 0, 0]);
  await page.close();
});

await step('sideways drags turn it, vertical ones scroll, taps pass through', async () => {
  const page = await open({ touch: true });
  const swipe = async (dx, dy) => {
    await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: 250 }] });
    for (let k = 1; k <= 8; k++) await page.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 200 + dx * k / 8, y: 250 + dy * k / 8 }] });
  };
  const end = () => page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.evaluate(() => { window.clicks = 0; canvas.addEventListener('click', () => clicks++); stage.show('dumbbell', { kg: 20 }, { immediate: true }); window.hero = look().pic; });
  await swipe(120, 5);
  assert.equal(await page.evaluate(() => same(hero, look().pic)), false, 'it turned');
  await end();
  await page.waitFor(() => same(hero, look().pic), { timeout: 8000 }); // springs back to the hero angle
  assert.equal(await page.evaluate(() => scrollY), 0);
  await swipe(5, -160); await end(); await page.evaluate(() => later(300));
  assert.ok(await page.evaluate(() => scrollY) > 60, 'the page scrolled');
  await page.evaluate(() => later(800)); // the fling ends
  await page.evaluate(() => { scrollTo(0, 0); return later(200); }); await page.tap('canvas'); await page.evaluate(() => later(400));
  assert.equal(await page.evaluate(() => clicks), 1, 'a tap is a click, a drag is not');
  await clean(page);
});

await step('it comes back after losing the GPU', async () => {
  const page = await open();
  const r = await page.evaluate(async () => {
    stage.show('barbell', { kg: 100 }, { immediate: true }); const before = look();
    const gpu = canvas.getContext('webgl2').getExtension('WEBGL_lose_context');
    gpu.loseContext(); await later(200); stage.show('barbell', { kg: 60 }, { immediate: true }); await later(100);
    gpu.restoreContext(); await later(1500); const other = look(); stage.show('barbell', { kg: 100 }, { immediate: true });
    const after = look();
    return { before: before.ink, other: other.ink, moved: !same(before.pic, other.pic), back: same(before.pic, after.pic) };
  });
  assert.ok(r.before > 400 && r.other > 400); assert.ok(r.moved, 'shows the change made meanwhile'); assert.ok(r.back, 'the same picture as before');
  await clean(page);
});

await step('reduced motion: changes are immediate and nothing drifts', async () => {
  const page = await open({ reducedMotion: true });
  const r = await page.evaluate(async (a, b) => {
    stage.show('week', { days: a }); const first = look().pic; stage.show('week', { days: b }); const x = look().pic; await later(700); const y = look().pic;
    stage.show('trophy', { kind: 'gym' }); const t = look().pic; await later(700); const n = window.frames; await later(300);
    return { changed: !same(first, x), done: same(x, y), still: same(t, look().pic), frames: window.frames - n };
  }, days(3), days(5));
  assert.ok(r.changed && r.done && r.still, JSON.stringify(r)); assert.equal(r.frames, 0);
  await clean(page);
});

await step('without WebGL2 the caller is told', async () => {
  const page = await browser.newPage();
  await page.goto(server.url + 'manifest.webmanifest');
  const r = await page.evaluate(async (url) => {
    const { createStage } = await import(`${url}js/stage/stage.js`), c = document.createElement('canvas'); let error = null;
    c.getContext = () => null;
    return [createStage(c, { onFail: (e) => { error = e; } }), !!error];
  }, server.url);
  assert.deepEqual(r, [null, true]);
  await page.close();
});

await browser.close();
await server.close();
if (results.includes(false)) process.exitCode = 1;
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
