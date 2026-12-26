/* Setform service worker: a versioned, offline-first app shell.
   VERSION is written by `node tests/stamp.mjs`. Run it after changing any shell file. */
const VERSION = '2aaec704faad';

const FILES = [
  'js/stage/stage.js',
  'js/stage/models.js',
  'js/stage/household.js',
  'js/stage/geometry.js',
  'js/stage/gl.js',
  'fonts/anybody-italic.woff2',
  'fonts/anybody.woff2',
  'index.html',
  'css/base.css',
  'css/workout.css',
  'css/overview.css',
  'css/records.css',
  'css/food.css',
  'css/builder.css',
  'js/app.js',
  'js/ui.js',
  'js/icons.js',
  'js/dropdown.js',
  'img/fryer-dark.webp',
  'img/fryer-light.webp',
  'img/tray-dark.webp',
  'img/tray-light.webp',
  'img/pot-dark.webp',
  'img/pot-light.webp',
  'img/pan-dark.webp',
  'img/pan-light.webp',
  'img/kitchen-dark.webp',
  'img/kitchen-light.webp',
  'js/dates.js',
  'js/programme.js',
  'js/training.js',
  'js/custom.js',
  'js/store.js',
  'js/backup.js',
  'js/timer.js',
  'js/charts.js',
  'js/meals.js',
  'js/foodlogic.js',
  'js/pwa.js',
  'js/art.js',
  'js/plates.js',
  'js/views/overview.js',
  'js/views/plan.js',
  'js/views/builder.js',
  'js/views/workout.js',
  'js/views/food.js',
  'js/views/body.js',
  'js/views/history.js',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/favicon-32.png',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
];

const SCOPE = new URL(self.registration.scope);
// A github.io origin is shared by all of a user's sites, so the prefix includes this app's path.
const PREFIX = `setform-shell:${SCOPE.pathname}:`;
const CACHE = PREFIX + VERSION;
const INDEX = new URL('index.html', SCOPE).href;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const existed = await caches.has(CACHE);
    const cache = await caches.open(CACHE);
    try {
      // addAll is all-or-nothing: one missing file fails the install and the old version stays.
      await cache.addAll(FILES.map((f) => new Request(new URL(f, SCOPE), { cache: 'reload' })));
    } catch (error) {
      if (!existed) await caches.delete(CACHE); // never one the current worker is using
      throw error;
    }
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith(PREFIX) && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

// A new version waits until the user accepts it, so a workout is never interrupted.
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  if (url.origin !== SCOPE.origin || !url.pathname.startsWith(SCOPE.pathname)) return;
  event.respondWith(request.mode === 'navigate' ? page(request, url) : asset(request));
});

async function fromCache(key) {
  const cache = await caches.open(CACHE);
  return cache.match(key);
}

async function page(request, url) {
  const isApp = url.pathname === SCOPE.pathname || url.href.split(/[?#]/)[0] === INDEX;
  const hit = await fromCache(isApp ? INDEX : request);
  if (hit) return hit;
  try {
    return await fetch(request);
  } catch (error) {
    const index = await fromCache(INDEX);
    if (index) return index;
    throw error;
  }
}

async function asset(request) {
  return (await fromCache(request)) || fetch(request);
}
