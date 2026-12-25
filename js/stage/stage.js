// Real-time 3D stage. createStage() returns null without WebGL2, so callers can show a static fallback.
//   const stage = createStage(canvas, { onFail });
//   stage?.show('barbell', { kg: 62.5 });
// Models: week {days:[{kind,done,today}]}, barbell {kg}, dumbbell {kg}, stack {kg,step,max}, mat {progress},
// ring {fraction,kind}, bar {}, trophy {kind}. The canvas needs a CSS size; its background stays transparent.
import { Renderer, apply, frame, spinY } from './gl.js';
import { MODELS, Spring } from './models.js';

/** Plates for each side of the bar, heaviest first. remainder: kg that cannot be loaded, negative when kg is under the bar. */
export function platesFor(kg, { bar = 20, available = [25, 20, 15, 10, 5, 2.5, 1.25] } = {}) {
  const U = 200; // whole numbers of 5 g avoid float noise
  const total = Math.round((Number(kg) || 0) * U), empty = Math.round(bar * U);
  const sizes = [...available].filter((p) => p > 0).sort((a, b) => b - a);
  const perSide = [];
  let left = total - empty;
  for (const p of sizes) for (const pair = Math.round(p * U) * 2; left >= pair; left -= pair) perSide.push(p);
  return { perSide, bar, remainder: left / U };
}

const FOV = 0.42, OUT = 0.17, IN = 0.3, DRIFT = 9, TURNS = 2, TURNING = 18;
const TAU = Math.PI * 2, ease = (t) => 1 - (1 - t) ** 3;

/** onFail(error) is called when 3D cannot start or cannot come back; the stage then does nothing. */
export function createStage(canvas, { onFail } = {}) {
  let renderer;
  try { renderer = new Renderer(canvas); } catch (error) { onFail?.(error); return null; }

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const yaw = new Spring(0, 46, 11), leanX = new Spring(0, 90, 18), leanY = new Spring(0, 90, 18);
  let model = null, name = '', next = null, enter = 1, leave = 0; // 0..1
  let raf = 0, last = 0, paused = false, seen = true, dead = false, dirty = false, idle = 0, spun = 0, moving = false;
  let dpr = Math.min(2, devicePixelRatio || 1), slow = 0, drag = null, inertia = 0, swallow = false;

  const fail = (error) => { if (!dead) { dead = true; cancelAnimationFrame(raf); raf = 0; onFail?.(error); } };
  const wake = () => {
    dirty = true;
    if (!raf && !dead && !paused && seen && !document.hidden && !renderer.gl.isContextLost()) { last = 0; raf = requestAnimationFrame(tick); }
  };
  const sleep = () => { cancelAnimationFrame(raf); raf = 0; };

  function fit() {
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (w && h && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; }
    return w > 0 && h > 0;
  }

  function draw() {
    if (!model || dead || renderer.gl.isContextLost() || !fit()) return false;
    let drift = 0;
    if (model.spin) drift = ease(Math.min(1, spun / TURNING)) * TAU * TURNS;
    else if (idle < DRIFT) drift = Math.sin(idle / DRIFT * TAU) * 0.055 * Math.sin(idle / DRIFT * Math.PI);
    const swing = (1 - ease(enter)) * 0.32 - leave * leave * 0.18;
    const root = spinY(model.yaw + yaw.at + leanX.at + drift + swing, model.pivot, 0, 0);
    const points = model.points().map((p) => apply(root, p));
    const camera = frame(points, model.pitch + leanY.at, canvas.width / canvas.height, FOV * (1 + (1 - ease(enter)) * 0.1 + leave * 0.06), model.margin);
    try { renderer.render({ ...model.scene(renderer), root, camera, points, ground: model.ground, veil: ease(enter) * (1 - leave) }); } catch (error) { fail(error); return false; }
    dirty = false; stage.frames++;
    return true;
  }

  function begin({ name: to, params, immediate }) {
    const now = immediate || calm.matches;
    model = new MODELS[to](platesFor); name = to; next = null; leave = 0; enter = now ? 1 : 0;
    yaw.set(0, true); inertia = 0; idle = now ? DRIFT : 0; spun = now ? TURNING : 0;
    model.set(params, now);
  }

  function tick(time) {
    raf = 0;
    if (!renderer.ready()) { raf = requestAnimationFrame(tick); return; } // shaders still compiling in the background
    const gap = last ? (time - last) / 1000 : 1 / 60, dt = Math.min(gap, 0.05);
    if (last && gap < 0.25) pace(gap);
    last = time;
    let busy = false;
    if (next) {
      leave = Math.min(1, leave + dt / OUT); busy = true;
      if (leave >= 1) begin(next);
    } else if (enter < 1) { enter = Math.min(1, enter + dt / IN); busy = true; }
    if (!next || leave < 1) busy = !!model?.step(dt) || busy;
    if (drag?.on) busy = true;
    else if (Math.abs(inertia) > 0.4) { // spins on, slows, then springs home the short way
      yaw.at += inertia * dt; inertia *= Math.exp(-dt * 3.2); busy = true;
      if (model.limit && Math.abs(yaw.at) > model.limit) inertia = 0;
      if (Math.abs(inertia) <= 0.4) { yaw.v = inertia; inertia = 0; yaw.at -= Math.round(yaw.at / TAU) * TAU; }
    } else busy = yaw.step(dt) || busy;
    for (const s of [leanX, leanY]) busy = s.step(dt) || busy;
    if (!calm.matches && !drag?.on) {
      if (model?.spin ? spun < TURNING : idle < DRIFT) { idle += dt; spun += dt; busy = true; }
    }
    draw(); moving = busy;
    if (busy && !raf && !dead) raf = requestAnimationFrame(tick); else if (!raf) last = 0;
  }

  // Lowers the resolution when frames keep arriving late.
  function pace(gap) {
    slow = Math.max(0, slow + (gap > 0.024 ? 1 : -0.5));
    if (slow > 18 && dpr > 1) { dpr = Math.max(1, dpr * 0.8); slow = 0; }
  }

  /* Input: sideways drags turn the model, vertical ones stay with the page. */
  const down = (e) => { if (e.isPrimary && e.button === 0 && model) { drag = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, from: 0, t: e.timeStamp, v: 0 }; swallow = false; } };
  const move = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    if (!drag.on) {
      if (Math.abs(dx) < 7 || Math.abs(dx) < Math.abs(e.clientY - drag.y)) return;
      Object.assign(drag, { on: true, start: e.clientX, from: yaw.at, last: e.clientX }); inertia = 0; yaw.v = 0; swallow = true;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer has just gone */ }
    }
    let a = drag.from + (e.clientX - drag.start) / Math.max(200, canvas.clientWidth) * 3.4;
    if (model.limit) a = model.limit * Math.tanh(a / model.limit); // resists before the cut end of the bar shows
    const s = Math.max(4, e.timeStamp - drag.t) / 1000;
    drag.v = drag.v * 0.6 + (a - yaw.at) / s * 0.4; drag.t = e.timeStamp; yaw.at = a;
    wake();
  };
  const up = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.on) {
      if (calm.matches) yaw.set(0, true);
      else if (e.timeStamp - drag.t < 80) inertia = Math.max(-9, Math.min(9, drag.v)); else yaw.at -= Math.round(yaw.at / TAU) * TAU;
    }
    drag = null; wake();
  };
  const click = (e) => { if (swallow) { swallow = false; e.stopPropagation(); e.preventDefault(); } };
  const lost = (e) => { e.preventDefault(); sleep(); };
  const restored = () => { try { renderer.setup(); wake(); } catch (error) { fail(error); } };
  const visible = () => (document.hidden ? sleep() : dirty || unsettled() ? wake() : undefined);
  const unsettled = () => !!model && (moving || !!next || enter < 1 || idle < DRIFT);
  const settle = () => { if (calm.matches) { idle = DRIFT; spun = TURNING; } wake(); };

  const stage = {
    /** Frames drawn so far. */
    frames: 0,
    get model() { return next?.name ?? name; },
    /** Shows a model, or moves the current one to new parameters. */
    show(to, params = {}, { immediate = false } = {}) {
      if (!Object.hasOwn(MODELS, to)) throw new Error(`Unknown 3D model: ${to}`);
      if (dead) return;
      const now = immediate || calm.matches;
      if (to === name && !next) model.set(params, now);
      else if (!model || now) begin({ name: to, params, immediate });
      else next = { name: to, params, immediate };
      wake();
    },
    resize() { if (model && !paused && seen && !document.hidden && renderer.ready()) draw(); else wake(); },
    pause() { paused = true; sleep(); },
    resume() { paused = false; if (dirty || unsettled()) wake(); },
    setTheme(theme) { renderer.setTheme(theme); wake(); },
    /** Leans the view a little; x and y from -1 to 1. */
    tilt(x = 0, y = 0) { if (calm.matches) return; leanX.set(Math.max(-1, Math.min(1, x)) * 0.12); leanY.set(Math.max(-1, Math.min(1, y)) * 0.06); wake(); },
    /** Draws now, so that the canvas can be read in the same task. */
    draw,
    destroy() {
      dead = true; sleep(); watcher.disconnect(); sizes.disconnect(); calm.removeEventListener('change', settle);
      document.removeEventListener('visibilitychange', visible);
      for (const [type, fn] of events) canvas.removeEventListener(type, fn, type === 'click');
      renderer.destroy();
    },
  };

  const events = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['click', click], ['dragstart', (e) => e.preventDefault()], ['webglcontextlost', lost], ['webglcontextrestored', restored]];
  for (const [type, fn] of events) canvas.addEventListener(type, fn, type === 'click');
  canvas.style.touchAction = 'pan-y';
  const watcher = new IntersectionObserver((entries) => { seen = entries.at(-1).isIntersecting; if (!seen) sleep(); else if (dirty || unsettled()) wake(); });
  watcher.observe(canvas);
  const sizes = new ResizeObserver(() => stage.resize());
  sizes.observe(canvas);
  calm.addEventListener('change', settle);
  document.addEventListener('visibilitychange', visible);
  return stage;
}
