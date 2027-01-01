/* Slipstream offline support. VERSION is written by build.mjs: change this file, not sw.js. */
const VERSION = 'b9adf5ca2961', FILES = ['index.html', 'manifest.webmanifest', 'icons/icon.svg', 'icons/favicon-32.png', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];
const SCOPE = new URL(self.registration.scope), INDEX = new URL('index.html', SCOPE).href;
// github.io is shared by all of a person's sites, so the prefix includes this one's path. The first word dates from Setform.
const PREFIX = `setform-shell:${SCOPE.pathname}:`, CACHE = PREFIX + VERSION;
const plain = (url) => url.split(/[?#]/)[0];

self.addEventListener('install', (event) => event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(new URL(f, SCOPE), { cache: 'reload' }))))));
self.addEventListener('activate', (event) => event.waitUntil((async () => { for (const n of await caches.keys()) if (n.startsWith(PREFIX) && n !== CACHE) await caches.delete(n); await self.clients.claim(); })()));
// Setform asks before it updates, and sends this once the answer is yes.
self.addEventListener('message', (event) => { if (event.data?.type === 'SKIP_WAITING') self.skipWaiting(); });

self.addEventListener('fetch', (event) => {
  const { request } = event, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== SCOPE.origin || !url.pathname.startsWith(SCOPE.pathname)) return;
  event.respondWith(request.mode === 'navigate' ? page(request) : caches.open(CACHE).then(async (c) => (await c.match(plain(request.url))) ?? fetch(request)));
});
/** The newest page when there is a good connection, the stored one when there is not. */
async function page(request) {
  const c = await caches.open(CACHE), isApp = [SCOPE.href, INDEX].includes(plain(request.url)); if (!isApp) return fetch(request);
  const fresh = fetch(INDEX, { cache: 'no-cache' }).then(async (r) => { if (!r.ok) throw new Error(String(r.status)); await c.put(INDEX, r.clone()); return r; });
  const stored = await c.match(INDEX); if (!stored) return fresh;
  return Promise.race([fresh, new Promise((done) => setTimeout(done, 3000, stored))]).catch(() => stored);
}
