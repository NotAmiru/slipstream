// Rest and hold timers. D.timer is the only source of truth, and time left always comes from its end
// time, so a timer carries on through a locked phone, a reload or another tab.
import { store } from './store.js';
import { todayStr } from './dates.js';
import { kindOf, workoutOf } from './programme.js';
import { underWay } from './training.js';
import { h, icon, clear, announce } from './ui.js';

const OVER_MS = 8000; // how long "Rest over" stays up
const SIDE_MS = 90000; // how long the dock offers "Start side 2"
const SWAP_MS = 5000; // how long the halfway cue stays up
const LATE_MS = 15000; // a rest that ended longer ago than this is cleared without a fuss

let dock = null, host = null, loop = 0, flash = null, seen = null, painted = '', paintedSecond = -1, parts = {};
const listeners = new Set();

/* Reading the log */

const pidOf = key => Number(key.slice(11));
const rowOf = (D, t) => {
  const ex = D.logs?.[t.key]?.ex?.[t.ex];
  return ex && ex.n === t.name ? ex.rows?.[t.set] ?? null : null;
};
export const restFor = (key, i) => workoutOf(store.data, pidOf(key))?.exercises[i]?.rest ?? 60;
export const complete = log => log.ex.every(e => e.rows.every(r => r.ok === true));

/** The set to do next, starting from exercise i and wrapping round. Null when everything is ticked. */
export function nextUp(log, i = 0) {
  const n = log.ex.length;
  for (let step = 0; step < n; step++) {
    const x = (i + step) % n, s = log.ex[x].rows.findIndex(r => r.ok !== true);
    if (s >= 0) return { ex: x, set: s };
  }
  return null;
}
/** Records when a workout was finished, for the time taken. Not for one logged to an earlier day. */
export function settle(log, key, at = Date.now()) {
  if (!complete(log)) delete log.ended;
  else if (!log.ended && underWay(log, key.slice(0, 10), at)) log.ended = at;
}
export const workoutHash = (key) => {
  const date = key.slice(0, 10), pid = pidOf(key);
  return `#/${kindOf(store.data, pid) ?? 'gym'}/${pid}${date === todayStr() ? '' : `?date=${date}`}`;
};
export const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const spoken = s => {
  const m = Math.floor(s / 60), r = s % 60;
  return [m && `${m} minute${m === 1 ? '' : 's'}`, r && `${r} second${r === 1 ? '' : 's'}`].filter(Boolean).join(' ');
};
const shortName = n => n.replace(/, each side$/, '');

/* Public API */

export const getTimer = () => store.data.timer;
/** fn({type:'start'|'cancel'|'side'|'set'|'over'|'show', timer}) -> unsubscribe */
export function onTimer(fn) { listeners.add(fn); return () => listeners.delete(fn); }
const emit = (type, timer) => { for (const fn of [...listeners]) { try { fn({ type, timer }); } catch (e) { console.error(e); } } };

function restTimer(D, key, ex, set, from) {
  const log = D.logs?.[key], total = restFor(key, ex);
  if (!log || !total || complete(log)) return null;
  const end = from + total * 1000;
  return end <= Date.now() ? null
    : { v: 2, kind: 'rest', key, ex, set, name: log.ex[ex].n, side: 1, sides: 1, halfway: false, total, end };
}
/** Starts the rest that follows a set. Does nothing when there is no rest or no set left. */
export function startRest({ key, ex, set }) {
  unlockAudio();
  let t = null;
  store.update(D => { t = restTimer(D, key, ex, set, Date.now()); D.timer = t; });
  flash = null; sync();
  if (t) { announce(`Rest, ${spoken(t.total)}`); emit('start', t); }
  return !!t;
}
export function startHold({ key, ex, set, name, seconds, side = 1, sides = 1, halfway = false }) {
  unlockAudio();
  const t = { v: 2, kind: 'hold', key, ex, set, name, side, sides, halfway, total: seconds, end: Date.now() + seconds * 1000 };
  store.update(D => { D.timer = t; });
  flash = null; sync();
  announce(`${sides === 2 ? `Side ${side}` : 'Hold'}, ${spoken(seconds)}`);
  emit('start', t);
}
/** Cancels the running timer, or only one matching e.g. {kind:'hold', key, ex, set}. */
export function cancelTimer(match = {}) {
  if (flash && Object.entries(match).every(([k, v]) => k === 'kind' || flash.timer[k] === v)) { flash = null; sync(); }
  const t = store.data.timer;
  if (!t || !Object.entries(match).every(([k, v]) => t[k] === v)) return false;
  store.update(D => { if (same(D.timer, t)) D.timer = null; });
  sync(); emit('cancel', t);
  return true;
}
export function addTime(seconds = 15) {
  store.update(D => { const t = D.timer; if (t?.kind === 'rest') { t.total += seconds; t.end += seconds * 1000; } });
  if (seen) seen.ten = false;
  sync();
  const t = store.data.timer;
  if (t) announce(`${spoken(Math.max(1, Math.ceil((t.end - Date.now()) / 1000)))} left`);
}

/* Engine */

const same = (a, b) => !!a && !!b && ['kind', 'key', 'ex', 'set', 'name', 'side', 'end'].every(k => a[k] === b[k]);

function finish(t) {
  const late = Date.now() - t.end;
  let result = null, rest = null;
  store.update(D => {
    if (!same(D.timer, t)) return; // another tab got here first
    D.timer = null;
    if (t.kind === 'rest') { result = late > LATE_MS ? 'gone' : 'over'; return; }
    result = 'gone';
    const row = rowOf(D, t);
    if (!row || row.ok === true) return;
    if (t.sides === 2 && t.side === 1) { row.half = true; result = 'side'; return; }
    row.ok = true; row.r = String(t.total); delete row.half;
    settle(D.logs[t.key], t.key, t.end);
    rest = D.timer = restTimer(D, t.key, t.ex, t.set, t.end);
    result = 'set';
  });
  if (result === 'over') {
    const next = nextLabel(t);
    flash = { mode: 'over', timer: t, title: 'Rest over', text: next && `Next: ${next}`, until: Date.now() + OVER_MS };
    tones([660, 880, 1100]); buzz([180, 90, 180]);
    announce(`Rest over.${next ? ` Next: ${next}` : ''}`);
  } else if (result === 'side') {
    flash = { mode: 'side', timer: t, title: 'Side 1 done', text: shortName(t.name), until: Date.now() + SIDE_MS };
    tones([880, 660]); buzz([250, 120, 250]);
    announce('Side 1 done. Swap over, then start side 2.');
  } else if (result === 'set') {
    if (late < LATE_MS) { tones([880, 880, 1320]); buzz([400]); }
    announce(`Set ${t.set + 1} done.${rest ? ` Rest, ${spoken(Math.ceil((rest.end - Date.now()) / 1000))}` : ''}`);
  }
  if (result) emit(result === 'gone' ? 'cancel' : result, t);
}

/** Brings the dock in line with the data and books the next look. Safe to call at any time. */
function sync() {
  clearTimeout(loop);
  let t = store.data.timer;
  if (t && t.v !== 2) t = null;
  if (t) {
    const left = t.end - Date.now();
    if (left <= 0) { finish(t); return sync(); }
    // Only possible if the device clock was moved back.
    if (left > t.total * 1000 + 3000) { cancelTimer(); return; }
    const id = `${t.kind}${t.key}${t.ex}.${t.set}.${t.side}`;
    if (seen?.id !== id) {
      // Reloading well into the second side must not say "swap" again.
      const past = t.halfway && left < t.total * 500 - SWAP_MS;
      seen = { id, left, ten: false, half: past ? 1 : 0 };
    }
    if (t.kind === 'hold' && t.halfway && !seen.half && left <= t.total * 500) {
      seen.half = Date.now() + SWAP_MS;
      tones([740, 740]); buzz([200, 100, 200]); announce('Halfway. Swap sides.');
    }
    if (!seen.ten && t.total >= 20 && left <= 10000) { if (seen.left > 10000) announce('10 seconds left'); seen.ten = true; }
    seen.left = left;
    paint(t, left);
    loop = setTimeout(sync, (left % 1000) + 8);
  } else {
    seen = null;
    if (flash && Date.now() >= flash.until) flash = null;
    paint(null, 0);
    if (flash) loop = setTimeout(sync, Math.min(1000, flash.until - Date.now() + 8));
  }
  holdScreen(t?.kind === 'hold');
}

/* Dock */

/**
 * Shows the timer for one workout inside its own screen instead of the dock. onState gets
 * {mode, timer, left, total, fraction} each second (fraction 1 -> 0), or null when there is nothing to show.
 * Returns a function that hands the timer back to the dock.
 */
export function showTimerIn(el, key, onState) {
  const mine = host = { el, key, onState };
  painted = ''; el.hidden = true;
  sync();
  return () => { if (host !== mine) return; host = null; painted = ''; clear(el); sync(); };
}
export const dismissTimer = () => { flash = null; sync(); };

function nextLabel(t) {
  const log = store.data.logs?.[t.key], n = log && nextUp(log, t.ex);
  if (!n) return '';
  const ex = log.ex[n.ex];
  return n.ex === t.ex ? `Set ${n.set + 1} of ${ex.rows.length}` : shortName(ex.n);
}
function dockButton(label, cls, onclick, aria) {
  return h('button', { type: 'button', class: `t-btn ${cls}`, 'aria-label': aria, onclick }, label);
}
function paint(t, left) {
  const src = t || flash?.timer, inView = !!host && src?.key === host.key, box = inView ? host.el : dock;
  if (dock && box !== dock && !dock.hidden) { dock.hidden = true; clear(dock); }
  if (host && !inView && !host.el.hidden) { host.el.hidden = true; clear(host.el); }
  if (!src || !box) {
    if (!painted) return;
    painted = '';
    if (dock) { dock.hidden = true; clear(dock); }
    host?.onState(null);
    return;
  }
  const swapping = t?.halfway && seen.half > Date.now();
  const mode = t ? (swapping ? 'swap' : t.kind) : flash.mode;
  const title = !t ? flash.title : t.kind === 'rest' ? 'Rest'
    : swapping ? 'Swap sides' : t.sides === 2 ? `Side ${t.side} of 2`
      : t.halfway ? (seen.half ? 'Second side' : 'First side') : `Set ${t.set + 1}`;
  const next = t?.kind === 'rest' ? nextLabel(t) : '';
  const text = !t ? flash.text : t.kind === 'rest' ? next && `Next: ${next}` : shortName(t.name);
  const sig = [inView, mode, title, text, src.key, src.ex, src.set, src.side].join('|'), fresh = sig !== painted;
  if (fresh) {
    if (painted && host && !inView) host.onState(null);
    const hadFocus = box.contains(document.activeElement) && document.activeElement.dataset.t;
    painted = sig; paintedSecond = -1;
    parts.time = h('span', { class: 't-time num', role: 'timer', 'aria-live': 'off' });
    parts.bar = h('i');
    const act = (label, cls, fn, aria, id) => { const b = dockButton(label, cls, fn, aria); b.dataset.t = id; return b; };
    const words = [h('b', null, title), text && h('span', null, text)];
    clear(box, h('section', { class: 'tdock', 'aria-label': 'Timer', dataset: { mode, kind: kindOf(store.data, pidOf(src.key)) ?? 'gym' } },
      h('div', { class: 't-bar', 'aria-hidden': 'true' }, t && parts.bar),
      t ? parts.time : icon(mode === 'side' ? 'swap' : 'check', 30),
      inView ? h('p', { class: 't-info' }, words)
        : h('a', { class: 't-info', href: workoutHash(src.key), dataset: { t: 'info' }, onclick: () => setTimeout(() => emit('show', src)) },
          words, h('span', { class: 'sr' }, '. Open workout')),
      t?.kind === 'rest' && act('+15 s', 't-add', () => addTime(15), 'Add 15 seconds', 'add'),
      t && act(t.kind === 'rest' ? 'Skip' : 'Cancel', 'strong t-end', () => cancelTimer(), t.kind === 'rest' ? 'Skip rest' : 'Cancel hold', 'end'),
      mode === 'side' && act('Start side 2', 'strong t-end', () => startSide2(src), null, 'end'),
      !t && h('button', { type: 'button', class: 't-btn t-close', 'aria-label': 'Dismiss', onclick: dismissTimer }, icon('close', 22))));
    box.hidden = false;
    if (hadFocus) box.querySelector(`[data-t="${hadFocus}"], .t-close, [data-t]`)?.focus({ preventScroll: true });
  }
  const second = t ? Math.ceil(left / 1000) : 0;
  if (t && second !== paintedSecond) {
    parts.time.textContent = clock(second);
    parts.bar.style.transform = `scaleX(${Math.max(0, (second - 1) / t.total)})`;
  }
  if (inView && (fresh || second !== paintedSecond)) host.onState({ mode, timer: src, left: second, total: src.total, fraction: t ? Math.max(0, second / t.total) : 0 });
  paintedSecond = second;
}
function startSide2(t) {
  const row = rowOf(store.data, t);
  if (!row || row.ok) { flash = null; return sync(); }
  startHold({ ...t, seconds: t.total, side: 2 });
}

/* Sound, vibration and screen */

let audio = null;
/** Browsers only allow sound after a tap, so call this from tap handlers. */
export function unlockAudio() {
  if (!store.data.sound) return;
  try {
    if (!audio) {
      // Mix with music rather than stopping it.
      if (navigator.audioSession) navigator.audioSession.type = 'ambient';
      audio = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audio.state !== 'running') audio.resume().catch(() => {});
  } catch { audio = null; }
}
function tones(list) {
  if (!store.data.sound || !audio) return;
  const play = () => list.forEach((f, i) => {
    const at = audio.currentTime + 0.02 + i * 0.2, o = audio.createOscillator(), g = audio.createGain();
    o.type = 'triangle'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.5, at + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, at + (i === list.length - 1 ? 0.42 : 0.17));
    o.connect(g).connect(audio.destination); o.start(at); o.stop(at + 0.45);
  });
  try {
    if (audio.state === 'running') play();
    else { const asked = Date.now(); audio.resume().then(() => { if (Date.now() - asked < 1500) play(); }).catch(() => {}); }
  } catch { /* sound is a bonus */ }
}
/** Plays the end-of-rest sound from a tap, for the settings screen. */
export function testSound() { unlockAudio(); tones([660, 880]); }
const buzz = pattern => { try { if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(pattern); } catch { /* not allowed */ } };

let lock = null, wantLock = false, asking = false;
async function holdScreen(want) {
  wantLock = want;
  if (!want) { lock?.release().catch(() => {}); lock = null; return; }
  if (lock || asking || !navigator.wakeLock || document.visibilityState !== 'visible') return;
  asking = true;
  try {
    const l = await navigator.wakeLock.request('screen');
    l.addEventListener('release', () => { if (lock === l) lock = null; });
    if (wantLock) lock = l; else l.release().catch(() => {});
  } catch { /* low battery or not allowed */ } finally { asking = false; }
}

export function initTimer(dockEl) {
  dock = dockEl;
  store.subscribe(() => sync());
  const wake = () => { if (document.visibilityState === 'visible') sync(); };
  document.addEventListener('visibilitychange', wake);
  addEventListener('pageshow', wake); addEventListener('focus', wake);
  // After a reload the first tap anywhere brings sound back for a timer already running.
  const tap = () => { if (store.data.timer) unlockAudio(); };
  addEventListener('click', tap); addEventListener('keydown', tap);
  sync();
}
