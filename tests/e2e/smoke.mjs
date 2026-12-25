// Proves the browser helper, the server and the service worker on a tiny throwaway site.
//   node tests/e2e/smoke.mjs
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../serve.mjs';
import { launch } from './browser.mjs';

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const site = await mkdtemp(path.join(os.tmpdir(), 'setform-smoke-'));
const swSource = await readFile(path.join(project, 'sw.js'), 'utf8');
const release = (v) => writeFile(path.join(site, 'sw.js'), swSource.replace(/const VERSION = '[^']*'/, `const VERSION = '${v}'`));

// A stand-in for every shell file, with the real worker and pwa.js.
for (const f of swSource.match(/const FILES = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)) {
  await mkdir(path.dirname(path.join(site, f[1])), { recursive: true });
  await writeFile(path.join(site, f[1]), '');
}
await cp(path.join(project, 'js/pwa.js'), path.join(site, 'js/pwa.js'));
await writeFile(path.join(site, 'js/app.js'), `
  import { initPwa } from './pwa.js';
  window.loads = Number(sessionStorage.loads = Number(sessionStorage.loads || 0) + 1);
  window.ready = []; window.updates = 0; window.offline = null;
  initPwa({ onReady: (r) => ready.push(r), onUpdate: (apply) => { updates++; window.apply = apply; }, onOffline: (o) => { offline = o; } });
`);
await writeFile(path.join(site, 'index.html'), `<!doctype html><meta name=viewport content="width=device-width">
  <link rel="icon" href="icons/favicon-32.png"><title>Smoke</title><style>body{margin:0;height:3000px} #cover{position:fixed;inset:0 0 auto;height:200px;background:#ccc}
  #low{position:absolute;top:2500px} #under{position:fixed;top:50px;left:50px} @media(prefers-color-scheme:dark){body{background:#111}}</style>
  <button id=under>Under</button><div id=cover></div><input id=field style="position:absolute;top:300px">
  <button id=low onclick="window.hits=(window.hits||0)+1;window.trusted=event.isTrusted">Low</button><button id=off disabled style="position:absolute;top:400px">Off</button>
  <script>window.stamp=new Date().getFullYear()</script><script type=module src="js/app.js"></script>`);
await release('one');

const results = [];
const step = async (name, fn) => {
  try { await fn(); results.push(true); console.log(`ok    ${name}`); } catch (e) { results.push(false); console.error(`FAIL  ${name}\n      ${e.stack}`); }
};

let server = await startServer({ root: site });
const { port, url } = server;
const browser = await launch();
try {
  const page = await browser.newPage({ width: 402, height: 874, dpr: 2, touch: true, scheme: 'dark', reducedMotion: true });

  await step('server: subpath, redirect, MIME type, 404, no traversal', async () => {
    const get = (p) => fetch(new URL(p, url), { redirect: 'manual' });
    assert.equal((await get('/setform')).headers.get('location'), '/setform/');
    assert.match((await get('js/app.js')).headers.get('content-type'), /^text\/javascript/);
    assert.match((await get('manifest.webmanifest')).headers.get('content-type'), /^application\/manifest\+json/);
    for (const p of ['/', 'missing.js', '%2e%2e%2fsecret']) assert.equal((await get(p)).status, 404, p);
  });

  await step('clock override applies before page scripts, ticks and advances', async () => {
    await page.setClock('2031-02-03T09:00:00');
    await page.goto(url);
    assert.equal(await page.evaluate('stamp'), 2031);
    assert.equal(await page.evaluate(() => new Date() instanceof Date && new Date(0).getTime()), 0);
    await page.advanceClock(86400000);
    assert.equal(await page.evaluate(() => new Date().getDate()), 4);
    await page.setClock(null);
    assert.ok(Math.abs(await page.evaluate(() => Date.now()) - Date.now()) < 2000);
  });

  await step('emulation: viewport, DPR, touch, dark, reduced motion', async () => {
    assert.deepEqual(await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio, navigator.maxTouchPoints,
      matchMedia('(prefers-color-scheme:dark)').matches, matchMedia('(prefers-reduced-motion:reduce)').matches, matchMedia('(hover:none)').matches]),
    [402, 874, 2, 5, true, true, true]);
  });

  await step('tap and click are trusted and scroll into view', async () => {
    await page.tap('#low');
    await page.click('button', { text: 'Low' });
    assert.deepEqual(await page.evaluate('[hits, trusted]'), [2, true]);
  });

  await step('covered, disabled and missing elements are refused', async () => {
    await assert.rejects(page.tap('#under', { timeout: 300 }), /covered by <div#cover>/);
    await assert.rejects(page.click('#off', { timeout: 300 }), /disabled/);
    await assert.rejects(page.click('#none', { timeout: 300 }), /no such element/);
  });

  await step('type replaces, press edits and moves focus', async () => {
    await page.type('#field', '82.5');
    await page.type('#field', 'Wow, 60 kg');
    await page.press('Backspace');
    assert.equal(await page.evaluate('field.value'), 'Wow, 60 k');
    await page.press('Shift+Tab');
    assert.notEqual(await page.evaluate('document.activeElement.id'), 'field');
  });

  await step('errors are collected', async () => {
    assert.deepEqual(page.errors, []);
    await page.evaluate(() => { console.error('spoken'); setTimeout(() => { throw new Error('thrown'); }); });
    await page.waitFor(() => new Promise((r) => setTimeout(() => r(true), 50)));
    assert.deepEqual(page.errors.map((e) => e.type), ['console', 'exception']);
    page.errors.length = 0;
  });

  await step('screenshot is a PNG at device resolution', async () => {
    const png = await page.screenshot();
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [804, 1748]);
  });

  await step('first install does not reload or announce an update', async () => {
    await page.waitFor(() => ready.length === 1 && navigator.serviceWorker.controller);
    assert.deepEqual(await page.evaluate('[loads, updates, ready[0].first]'), [1, 0, true]);
  });

  await step('offline: reload and hash routes work, state is reported', async () => {
    await page.setOffline(true);
    assert.equal(await page.evaluate('offline'), true);
    await server.close(); // the honest test: nothing is listening
    await page.reload();
    await page.goto(`${url}?from=icon#/gym/upper-a`);
    assert.equal(await page.evaluate('document.title + location.hash'), 'Smoke#/gym/upper-a');
    assert.equal(await page.evaluate('offline'), true);
    server = await startServer({ root: site, port });
    await page.setOffline(false);
    assert.equal(await page.evaluate('offline'), false);
  });

  await step('a missing shell file fails the whole install', async () => {
    const gone = path.join(site, 'css/food.css');
    await rm(gone);
    await release('broken');
    assert.equal(await page.evaluate(async () => {
      const r = await navigator.serviceWorker.getRegistration();
      const w = await r.update().then(() => r.installing);
      if (w && w.state === 'installing') await new Promise((done) => w.addEventListener('statechange', done, { once: true }));
      return (await caches.keys()).join();
    }), 'setform-shell:/setform/:one');
    await writeFile(gone, '');
  });

  await step('an update waits, then applies with exactly one reload, sparing other caches', async () => {
    await page.evaluate(() => Promise.all([caches.open('someone-elses-cache'), caches.open('setform-shell:/other/:x')]));
    const before = await page.evaluate('loads');
    await release('two');
    await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
    await page.waitFor(() => updates === 1);
    await page.waitFor(() => new Promise((r) => setTimeout(() => r(true), 300)));
    assert.equal(await page.evaluate('loads'), before);
    await page.evaluate(() => { apply(); apply(); });
    await page.waitFor((n) => window.loads === n, { args: [before + 1] });
    await page.waitFor(() => new Promise((r) => setTimeout(() => r(true), 700)));
    assert.deepEqual(await page.evaluate(async () => [loads, updates, (await caches.keys()).sort()]),
      [before + 1, 0, ['setform-shell:/other/:x', 'setform-shell:/setform/:two', 'someone-elses-cache']]);
  });

  await step('pages have separate storage unless they share a context', async () => {
    await page.evaluate(() => { localStorage.mark = 'x'; });
    const other = await browser.newPage();
    await other.goto(url);
    const twin = await browser.newPage({ context: page.context });
    await twin.goto(url);
    assert.deepEqual([await other.evaluate('localStorage.mark ?? null'), await twin.evaluate('localStorage.mark')], [null, 'x']);
    await other.close();
    await twin.close();
  });
} finally {
  await browser.close();
  await server.close();
  await rm(site, { recursive: true, force: true });
}
const failed = results.filter((r) => !r).length;
console.log(failed ? `${failed} of ${results.length} failed` : `All ${results.length} passed`);
process.exitCode = failed ? 1 : 0;
