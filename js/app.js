import { store } from './store.js';
import { todayStr } from './dates.js';
import { kindOf } from './programme.js';
import { pickToday } from './training.js';
import { h, icon, mark, btn, clear, toast, empty } from './ui.js';

const TABS = [
  ['overview', 'Overview'], ['workout', 'Workout'], ['food', 'Food'], ['progress', 'Progress']
];
const TAB_OF = { plan: 'overview', build: 'overview', gym: 'workout', home: 'workout', body: 'progress', history: 'progress' };
const lastIn = {}; // tab -> {screen, day}: where each shared tab was left
const VIEWS = {
  overview: () => import('./views/overview.js'), plan: () => import('./views/plan.js'), build: () => import('./views/builder.js'),
  gym: () => import('./views/workout.js'), home: () => import('./views/workout.js'),
  food: () => import('./views/food.js'), body: () => import('./views/body.js'), history: () => import('./views/history.js')
};
const main = document.getElementById('main'), nav = document.getElementById('nav'), banners = document.getElementById('banners');
let cleanup, seq = 0, shown = '', day = todayStr();

/** #/workout and #/progress open the screen last used there today; a workout otherwise follows the plan. */
function settle(tab) {
  const was = lastIn[tab], today = todayStr();
  const to = was?.day === today ? was.screen : tab === 'progress' ? 'history' : kindOf(store.data, pickToday(store.data, today).pick.pid) ?? 'gym';
  history.replaceState(null, '', `#/${to}`);
}
const route = () => {
  const shared = /^#\/(workout|progress)\b/.exec(location.hash);
  if (shared) settle(shared[1]);
  const [path, q = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const parts = path.split('/').filter(Boolean).map(p => { try { return decodeURIComponent(p); } catch { return p; } });
  const tab = VIEWS[parts[0]] ? parts[0] : 'overview';
  const params = VIEWS[parts[0]] ? parts.slice(1) : [];
  params.query = new URLSearchParams(q);
  params.tab = tab;
  return { tab, params };
};
const ctx = {
  store, today: () => todayStr(),
  go(hash) { if (location.hash === hash) render(true); else location.hash = hash; },
  refresh: () => render(false),
  /** The 3D stage. show(model, params, {kind, size}) with size 'hero' | 'half' | 'compact' | 'inset'; update(params) animates; hide(). */
  stage: { show: showStage, update: params => stageNow && showStage(stageNow.model, params, stageNow), hide: () => { stageNow = null; layoutStage(); } }
};

// ---- 3D stage: one canvas for the whole app. It is decoration, so a failure falls back to flat artwork. ----
const stageEl = document.getElementById('stage');
let stage3d, stageNow = null, stageFailed = false;
function layoutStage() {
  document.body.classList.toggle('has-stage', !!stageNow);
  stageEl.hidden = !stageNow;
  if (!stageNow) { stage3d?.pause(); return; }
  document.body.dataset.stage = stageNow.size;
  stageEl.dataset.kind = stageNow.kind || '';
}
function showStage(model, params = {}, { kind, size = 'hero', immediate } = {}) {
  stageNow = { model, params, kind, size };
  layoutStage();
  // Any of these calls can discover that the graphics have failed, and none of them may stop a view.
  try {
    stage3d?.resize(); stage3d?.resume(); stage3d?.show(model, params, { immediate });
  } catch (e) { console.error(e); flatStage(); }
  if (stageFailed) flatStage();
}
async function flatStage() {
  stageFailed = true; stage3d = null;
  const model = stageNow?.model, kind = model === 'scale' ? 'scale' : stageNow?.size === 'inset' ? 'kitchen' : stageNow?.kind === 'home' ? 'home' : 'gym';
  if (stageEl.firstChild?.dataset?.art === kind) return;
  let art;
  try { ({ art } = await import('./art.js')); } catch (e) { console.error(e); stageEl.replaceChildren(); return; }
  const t = document.createElement('template');
  t.innerHTML = `<div class="stage-art" data-art="${kind}">${art(kind)}</div>`;
  stageEl.replaceChildren(t.content);
}
async function startStage() {
  try {
    const { createStage } = await import('./stage/stage.js');
    const canvas = h('canvas', { 'aria-hidden': 'true' });
    stageEl.replaceChildren(canvas);
    const dark = matchMedia('(prefers-color-scheme: dark)');
    stage3d = createStage(canvas, { onFail: flatStage });
    if (!stage3d) return flatStage();
    const theme = () => stage3d?.setTheme(dark.matches ? 'dark' : 'light');
    theme(); dark.addEventListener('change', theme);
    new ResizeObserver(() => stageNow && stage3d?.resize()).observe(stageEl);
    if (stageNow) stage3d.show(stageNow.model, stageNow.params, { immediate: true }); else stage3d.pause();
  } catch (e) { console.error(e); flatStage(); }
}

function buildNav() {
  nav.append(
    h('a', { class: 'brand', href: '#/overview', 'aria-label': 'Setform, overview' }, mark(38), h('span', { class: 'wordmark' }, 'Setform')),
    h('ul', null, TABS.map(([id, label]) => h('li', null, h('a', { href: `#/${id}`, dataset: { tab: id } }, icon(id === 'workout' ? 'gym' : id, 23), h('span', null, label))))));
  // Tapping the current tab returns to its starting screen. A shared tab always changes the address, so it needs no help.
  nav.addEventListener('click', e => { const a = e.target.closest('a'); if (a && a.getAttribute('href') === location.hash) render(true); });
}
async function render(navigated) {
  const mine = ++seq, { tab, params } = route(), y = scrollY;
  const active = TAB_OF[tab] ?? tab;
  if (active !== tab) lastIn[active] = { screen: tab, day: todayStr() };
  for (const a of nav.querySelectorAll('[data-tab]')) a.dataset.tab === active ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  document.body.dataset.tab = tab;
  let view;
  try {
    view = await VIEWS[tab]();
    if (mine !== seq) return;
    runCleanup();
    const root = h('div', { class: `view view-${tab}` }), back = navigated ? null : focusKeeper();
    const before = stageNow; stageNow = null;
    cleanup = view.render(root, params, ctx);
    if (!stageNow && before) layoutStage();
    clear(main, root);
    back?.();
  } catch (err) {
    console.error(err);
    if (mine !== seq) return;
    ctx.stage.hide();
    clear(main, h('div', { class: 'view' }, h('h1', { tabindex: '-1' }, 'This screen did not open'),
      h('p', null, 'Your records are still saved on this device. Try again, or open another tab.'),
      btn('Try again', { kind: 'primary', onclick: () => location.reload() })));
  }
  const title = main.querySelector('h1');
  document.title = tab === 'overview' || !title ? 'Setform' : `${title.textContent} · Setform`;
  if (navigated) { scrollTo(0, 0); if (shown) title?.focus({ preventScroll: true }); } else scrollTo(0, y);
  shown = location.hash;
}
/** Another tab can cause a refresh in the middle of a word, so put the cursor and the text back. */
function focusKeeper() {
  const a = document.activeElement;
  if (!main.contains(a) || a === main) return null;
  const i = [...main.querySelectorAll(a.localName)].indexOf(a);
  const text = a.matches('input') && a.type === 'text' ? [a.value, a.selectionStart, a.selectionEnd] : null;
  return () => {
    const el = main.querySelectorAll(a.localName)[i];
    if (!el || document.querySelector('dialog[open]')) return;
    el.focus({ preventScroll: true });
    if (text && el.type === 'text') { el.value = text[0]; el.setSelectionRange(text[1], text[2]); }
  };
}
function runCleanup() { try { cleanup?.(); } catch (e) { console.error(e); } cleanup = null; }

// ---- Banners: storage trouble, offline, update ready ----
const notes = new Map();
export function banner(id, content) {
  content ? notes.set(id, content) : notes.delete(id);
  clear(banners, [...notes.values()]);
}
const note = (kind, ico, text, ...acts) => h('div', { class: `banner ${kind}`, role: kind === 'error' ? 'alert' : null }, icon(ico, 20), h('p', null, text), acts);
let lastNote;
function storageBanner() {
  const s = store.status;
  if (s.message === lastNote) return;
  lastNote = s.message;
  banner('storage', s.state === 'ok' ? null : note(s.state === 'recovered' ? 'info' : 'error', 'warn', s.message,
    h('a', { class: 'link', href: '#/plan/backup' }, 'Back up now')));
}
async function platform() {
  const { initPwa, isStandalone } = await import('./pwa.js');
  // Asks the browser not to clear records when the device runs short of space.
  if (isStandalone()) navigator.storage?.persist?.().catch(() => {});
  initPwa({
    onOffline: off => banner('offline', off ? note('info', 'offline', 'Offline. Logging still works and saves on this device.') : null),
    onUpdate: apply => banner('update', note('info', 'download', 'A new version is ready. Your records stay as they are.',
      h('button', { type: 'button', class: 'btn quiet small', onclick: apply }, 'Update')))
  });
}
async function timers() {
  const { initTimer } = await import('./timer.js');
  initTimer(document.getElementById('dock'), ctx);
}

// ---- Start ----
const st = store.init();
buildNav();
storageBanner();
store.subscribe(storageBanner);
document.getElementById('skip').addEventListener('click', () => (main.querySelector('h1') || main).focus());
addEventListener('hashchange', () => render(true));
// Coming back the next morning should show the new day.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && todayStr() !== day) { day = todayStr(); render(false); }
});
// Hide the bottom bar while a phone keyboard is open. It comes back a moment late: a tap on Save takes the cursor out of its box
// first, and a bar returning under the finger would swallow the tap.
let kbTimer;
const typing = e => e.target.matches?.('input:not([type=checkbox]):not([type=radio]):not([type=file]),textarea');
addEventListener('focusin', e => { if (typing(e)) { clearTimeout(kbTimer); document.body.classList.add('kb'); } });
addEventListener('focusout', e => { if (typing(e)) { clearTimeout(kbTimer); kbTimer = setTimeout(() => document.body.classList.remove('kb'), 350); } });
// Keep content clear of the timer dock whatever its height.
const dock = document.getElementById('dock');
new ResizeObserver(() => document.documentElement.style.setProperty('--dock-h', `${dock.hidden ? 0 : dock.offsetHeight}px`)).observe(dock);

if (!location.hash) history.replaceState(null, '', '#/overview');
await render(true);
startStage();
timers().catch(e => { console.error(e); toast('Timers could not start. Reload to try again.', { kind: 'error' }); });
platform().catch(e => console.error(e));
