// The things on the stage. Sizes in metres; bars and plates lie along the x axis with the loaded end at +x.
import { arc, box, lathe, loft, mat, torus } from './geometry.js';
import { outward, place, upright } from './gl.js';

const RED = [0.56, 0.012, 0.016], BLUE = [0.008, 0.075, 0.4], WHITE = [1.15, 1.15, 1.13], INK = [0.012, 0.012, 0.013];
const KIND = { gym: RED, home: BLUE };
const CHROME = { col: [0.86, 0.87, 0.89], mat: [1, 0.09] }, STEEL = { col: [0.62, 0.62, 0.63], mat: [1, 0.3, 3] };
const KNURL = { col: [0.6, 0.6, 0.61], mat: [1, 0.26, 2] }, BLACK = { col: [0.034, 0.034, 0.038], mat: [0, 0.42, 5] };
const RUBBER = [0, 0.5, 1];
const FONT = '-apple-system, "SF Pro Display", "Segoe UI", Roboto, Arial, sans-serif';
const PLATES = { // radius, thickness, hub radius, colour, ink
  25: [0.225, 0.054, 0.082, RED, WHITE], 20: [0.225, 0.046, 0.082, BLUE, WHITE], 15: [0.2, 0.04, 0.075, [0.75, 0.4, 0.008], INK],
  10: [0.1625, 0.034, 0.062, [0.008, 0.2, 0.055], WHITE], 5: [0.114, 0.027, 0.038, [0.7, 0.7, 0.68], INK],
  2.5: [0.096, 0.021, 0.036, RED, WHITE], 2: [0.09, 0.02, 0.036, BLUE, WHITE], 1.25: [0.08, 0.015, 0.036, null, INK],
};
const plateSpec = (kg) => PLATES[kg] ?? PLATES[Object.keys(PLATES).map(Number).sort((a, b) => Math.abs(a - kg) - Math.abs(b - kg))[0]];
const SLEEVE = 0.415;

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const circle = (x, r, n = 12) => Array.from({ length: n }, (_, k) => [x, r * Math.cos(k / n * Math.PI * 2), r * Math.sin(k / n * Math.PI * 2)]);
const corners = (x, y, z) => x.flatMap((a) => y.flatMap((b) => z.map((c) => [a, b, c])));
export const label = (kg) => String(Math.round(kg * 100) / 100);

/** A damped spring towards `to`. */
class Spring {
  constructor(at = 0, stiff = 170, damp = 24) { Object.assign(this, { at, to: at, v: 0, stiff, damp }); }
  set(to, jump) { this.to = to; if (jump) { this.at = to; this.v = 0; } }
  step(dt) {
    if (this.at === this.to && !this.v) return false;
    for (let left = dt; left > 0; left -= 1 / 240) { const h = Math.min(left, 1 / 240); this.v += ((this.to - this.at) * this.stiff - this.v * this.damp) * h; this.at += this.v * h; }
    if (Math.abs(this.to - this.at) < 1e-5 && Math.abs(this.v) < 1e-4) { this.at = this.to; this.v = 0; }
    return true;
  }
}

/* Artwork: red is paint, green is moulded in */
const bars = (g, x, y, size) => { // the slanted bars of the icon, centred
  const s = size / 56;
  for (const k of [22, 38, 54]) { g.beginPath(); [[k, 69], [k + 14, 31], [k + 24, 31], [k + 10, 69]].forEach(([a, b], j) => g[j ? 'lineTo' : 'moveTo'](x + (a - 50) * s, y + (b - 50) * s)); g.fill(); }
};
const words = (g, text, x, y, size, weight = 800) => { g.font = `${weight} ${size}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText(text, x, y + size * 0.36); };
const curved = (g, text, c, r, size, at, track = 1.12) => {
  g.font = `800 ${size}px ${FONT}`;
  const w = [...text].map((t) => g.measureText(t).width * track), total = w.reduce((a, b) => a + b) / r;
  let a = at - total / 2;
  [...text].forEach((t, k) => { const m = a + w[k] / r / 2; g.save(); g.translate(c + Math.sin(m) * r, c - Math.cos(m) * r); g.rotate(m); words(g, t, 0, 0, size); g.restore(); a += w[k] / r; });
};
const bolts = (g, c, r, size, n) => {
  g.strokeStyle = '#0f0';
  for (let k = 0; k < n; k++) {
    const a = (k + 0.5) / n * Math.PI * 2, x = c + Math.sin(a) * r, y = c + Math.cos(a) * r;
    g.lineWidth = size * 0.16; g.beginPath(); g.arc(x, y, size, 0, 7); g.stroke();
    g.fillStyle = '#0f0'; g.beginPath(); for (let j = 0; j < 6; j++) g.lineTo(x + Math.cos(j * Math.PI / 3 + a) * size * 0.5, y + Math.sin(j * Math.PI / 3 + a) * size * 0.5); g.fill();
  }
  g.fillStyle = '#f00';
};

function plateArt(R, kg, brand) {
  const [radius, , hub] = plateSpec(kg);
  return R.texture(`plate ${kg} ${brand}`, 1024, 1024, (g) => {
    const s = 512 / radius, c = 512, inner = (hub + 0.014) * s, outer = (radius - radius * 0.14) * s, mid = (inner + outer) / 2, h = outer - inner;
    if (brand) { for (const a of [0, Math.PI]) curved(g, 'SETFORM', c, mid, h * 0.62, a, 1.16); bars(g, c - mid, c, h * 0.78); bars(g, c + mid, c, h * 0.78); }
    else if (radius < 0.12) for (const a of [0, Math.PI]) curved(g, `${label(kg)} KG`, c, mid, h * 0.86, a, 1.1);
    else {
      curved(g, 'SETFORM', c, mid, h * 0.42, 0, 1.2); curved(g, 'KILOGRAMS', c, mid, h * 0.3, Math.PI, 1.25);
      const t = label(kg), size = h * (t.length > 3 ? 0.44 : t.length > 2 ? 0.6 : 0.92);
      words(g, t, c - mid, c, size, 900); words(g, t, c + mid, c, size, 900);
    }
    if (hub > 0.05) bolts(g, c, hub * 0.8 * s, hub * 0.075 * s, 6);
  });
}

function plateMeshes(R, kg) {
  const [r, thick, hub] = plateSpec(kg), h = thick / 2, small = r < 0.12, lip = r * 0.1, d = small ? 0.0025 : 0.006, e = small ? 0.003 : 0.0065;
  const both = (side) => [...side.map(([x, y, q]) => [-x, y, q]).reverse(), ...side];
  return {
    body: R.mesh(`plate ${kg}`, () => lathe(both([[h, r, e], [h, r - lip, 0.004], [h - d, r - lip - d * 1.1, 0.004], [h - d, hub + 0.01 + d, 0.004], [h - 0.0015, hub + 0.009, 0.002], [h - 0.0015, hub, 0]]), { closed: true, sub: 0.012, segments: 160 })),
    hub: R.mesh(`hub ${kg}`, () => lathe(both([[h - 0.002, hub - 0.0004, 0.0012], [h - 0.002, hub * 0.62, 0.002], [h - 0.0045, hub * 0.58, 0.0015], [h - 0.0045, 0.034, 0.001], [h + 0.0005, 0.0325, 0.001], [h + 0.0005, 0.0262, 0.0008]]), { closed: true, sub: 0.01, segments: 96 })),
  };
}

/** One plate at x, turned by `turn` about the bar. */
function plate(R, kg, x, { turn = 0, alpha = 1, colour, brand = false, rim } = {}) {
  const [r, thick, hub, own, ink] = plateSpec(kg), mesh = plateMeshes(R, kg), m = place(x + thick / 2, 0, 0, 1, turn);
  const decal = { mode: 1, sx: 0.5 / r, sy: 0.5 / r, tex: plateArt(R, kg, brand) }, col = colour ?? own;
  return {
    items: [{ mesh: mesh.hub, m, ...STEEL, decal: { ...decal, paint: 0 }, alpha }, col ? { mesh: mesh.body, m, col, mat: RUBBER, decal, ink, rim, alpha } : { mesh: mesh.body, m, ...STEEL, col: CHROME.col, decal, ink, alpha }],
    discs: alpha > 0.6 ? [{ x, r, side: -1, col: col ?? CHROME.col, hub }, { x: x + thick, r, side: 1, col: col ?? CHROME.col, hub }] : [],
  };
}

function bar(R) {
  const L = SLEEVE, m = place(), fade = [0, -0.08, -0.34];
  return [
    { m, fade, ...KNURL, mesh: R.mesh('shaft', () => lathe([[-0.7, 0.0142, 0], [-0.105, 0.0142, 0]], { segments: 64, sub: 0.03 })) },
    { m, fade, ...CHROME, mat: [1, 0.2], mesh: R.mesh('neck', () => lathe([[-0.105, 0.0136, 0], [-0.03, 0.0136, 0]], { segments: 64 })) },
    { m, ...CHROME, mesh: R.mesh('flange', () => lathe([[-0.036, 0.013, 0], [-0.036, 0.027, 0.003], [-0.028, 0.0365, 0.004], [-0.001, 0.0365, 0.0025], [-0.001, 0.024, 0]], { segments: 96, sub: 0.004 })) },
    { m, ...CHROME, mat: [1, 0.13], mesh: R.mesh('sleeve', () => lathe([[-0.001, 0.025, 0], [L - 0.02, 0.025, 0.0004], [L - 0.0195, 0.0238, 0.0004], [L - 0.0165, 0.0238, 0.0004], [L - 0.016, 0.025, 0.0004], [L, 0.025, 0.003], [L, 0.0185, 0.0008], [L - 0.003, 0.0178, 0.0008], [L - 0.003, 0.0001, 0]], { segments: 96, sub: 0.01 })) },
    { m: place(L - 0.0029), ...BLACK, shadow: false, mesh: R.mesh('cap', () => lathe([[0, 0.0172, 0], [0.0008, 0.0172, 0.0005], [0.0008, 0.0001, 0]], { segments: 48 })), ink: WHITE,
      decal: { mode: 1, sx: 1 / 0.036, sy: 1 / 0.036, tex: R.texture('cap', 256, 256, (g) => bars(g, 128, 128, 150)) } },
  ];
}

/** A plate being pushed on: it meets its neighbour, then settles. */
const DURATION = 0.62;
const travel = (x, thick) => clamp(SLEEVE - 0.03 - thick - x, 0.05, 0.28); // from the end of the sleeve
const slide = (t, far) => (t >= 1 ? 0 : t < 0.72 ? far * (1 - (t / 0.72) ** 1.7) : 0.02 * ((t - 0.72) / 0.28) * (1 - (t - 0.72) / 0.28) ** 2);
const advance = (p, dt) => {
  if (p.t === p.to) return false;
  if ((p.wait -= dt) > 0) return true;
  p.t = clamp(p.t + Math.sign(p.to - p.t) * dt / (p.to ? DURATION : DURATION * 0.6));
  return true;
};
/** Far plates first, so that a fading plate shows what is behind it. */
const layered = (parts) => parts.sort((a, b) => a.x - b.x).flatMap((p) => p.items);

const PITCH = 0.0572, FIRST = 0.0015, DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

class Week {
  yaw = -0.86; pitch = 0.2; limit = 0.75; margin = [0.075, 0.07]; pivot = [0.17, 0, 0]; ground = -0.2265;
  slots = DAYS.map((day) => ({ day, t: 0, to: 0, wait: 0, kind: 'gym', today: false }));
  set({ days = [] } = {}, jump) {
    let queue = 0;
    this.slots.forEach((s, k) => {
      const d = days[k] ?? {}, to = d.done ? 1 : 0;
      if (to !== s.to) s.wait = jump ? 0 : 0.16 * queue++;
      Object.assign(s, { kind: d.kind === 'home' ? 'home' : 'gym', today: !!d.today, to });
      if (jump) s.t = to;
    });
  }
  step(dt) { return this.slots.map((s) => advance(s, dt)).some(Boolean); }
  scene(R) {
    const items = bar(R), discs = [], parts = [], light = R.theme === 'light';
    this.slots.forEach((s, k) => {
      const x = FIRST + k * PITCH, blocked = this.slots.some((o, j) => j > k && o.t > 0.5), kg = s.kind === 'home' ? 20 : 25;
      if (s.t > 0) {
        const tex = R.texture(`day ${s.day}`, 128, 128, (g) => words(g, s.day, 64, 64, 112, 800));
        // With plates further out already on, it appears in place rather than passing through them.
        const p = plate(R, 25, x + slide(s.t, blocked ? 0.015 : travel(x, 0.054)), { colour: KIND[s.kind], brand: true, turn: (1 - s.t) * 0.5, alpha: clamp(s.t * (blocked ? 1.6 : 9)), rim: { at: 0.62, half: 0.0225, r: 0.225, tex } });
        parts.push({ x, items: p.items }); discs.push(...p.discs);
      }
      if (s.t < 1) {
        const rest = clamp(1 - s.t * 3), col = s.today ? KIND[s.kind].map((c) => c * 1.5 + 0.12) : light ? [0.12, 0.12, 0.13] : [0.42, 0.43, 0.46], h = 0.026;
        if (rest) parts.push({ x, items: (s.today ? [-1, 1] : [1]).map((side) => ({ mesh: R.mesh('wire', () => torus(0.2235, 0.0011, { segments: 160 })), m: place(x + 0.027 + side * h), col: s.today ? col.map((c) => c * 1.4) : col, mat: [0, 0.5], alpha: rest * (s.today ? 1 : 0.34), shadow: false })) });
      }
    });
    return { items: [...items, ...layered(parts)], discs };
  }
  points() { return [...circle(0, 0.226, 16), ...circle(FIRST + 7 * PITCH, 0.226, 16), [-0.33, 0, 0], [SLEEVE, 0, 0]]; }
}

class Barbell {
  yaw = -0.8; pitch = 0.2; limit = 0.75; margin = [0.05, 0.05]; pivot = [0.16, 0, 0]; ground = -0.2265;
  plates = []; size = new Spring(0.1, 120, 22); clip = new Spring(0.06, 210, 24);
  constructor(load) { this.load = load; }
  set({ kg = 20 } = {}, jump) {
    const want = this.load(kg).perSide, live = this.plates.filter((p) => p.to);
    let same = 0;
    while (same < want.length && live[same]?.kg === want[same]) same++;
    const off = live.slice(same).reverse();
    const free = live.length ? 0.14 : 0; // the collar comes off first
    off.forEach((p, k) => Object.assign(p, { to: 0, wait: free + 0.05 * k }));
    const start = free + (off.length ? 0.16 + 0.05 * off.length : 0);
    want.slice(same).forEach((q, k) => this.plates.push({ kg: q, t: jump ? 1 : 0, to: 1, wait: start + 0.16 * k, turn: 0.12 + (k * 0.37) % 0.2 }));
    if (jump) this.plates = this.plates.filter((p) => p.to);
    const thick = want.map((q) => plateSpec(q)[1] + 0.0008), total = thick.reduce((a, b) => a + b, 0);
    this.squeeze = Math.min(1, (SLEEVE - 0.075) / (total || 1)); // an impossible load still fits the sleeve
    let x = FIRST;
    this.plates.filter((p) => p.to).forEach((p, k) => { p.x = x; x += thick[k] * this.squeeze; });
    this.home = x + 0.0005; this.clip.set(this.home, jump); this.size.set(Math.max(0.1, ...want.map((q) => plateSpec(q)[0])), jump);
  }
  step(dt) {
    const a = this.plates.map((p) => advance(p, dt)).some(Boolean);
    this.plates = this.plates.filter((p) => p.to || p.t > 0);
    this.clip.set(this.plates.some((p) => !p.to || p.t < 0.6) ? SLEEVE - 0.056 : this.home); // off the end while plates move
    return [a, this.size.step(dt), this.clip.step(dt)].some(Boolean);
  }
  scene(R) {
    const items = bar(R), discs = [], parts = [];
    for (const p of this.plates) {
      const q = plate(R, p.kg, p.x + slide(p.t, travel(p.x, plateSpec(p.kg)[1])), { turn: p.turn + (1 - p.t) * 0.5, alpha: clamp(p.t * 9) });
      parts.push({ x: p.x, items: q.items }); if (p.t > 0.3) discs.push(...q.discs);
    }
    const x = this.clip.at, m = place(x, 0, 0, 1, 0.5);
    const collar = [
      { m, ...CHROME, mat: [1, 0.14], mesh: R.mesh('collar', () => lathe([[0.006, 0.0252, 0], [0.006, 0.042, 0.002], [0.017, 0.042, 0.002], [0.019, 0.037, 0.002], [0.036, 0.037, 0.002], [0.038, 0.041, 0.002], [0.05, 0.041, 0.003], [0.05, 0.0252, 0.001]], { sub: 0.004, segments: 96 })) },
      { m, ...BLACK, mesh: R.mesh('pad', () => lathe([[0, 0.0252, 0], [0, 0.041, 0.002], [0.0065, 0.041, 0.001], [0.0065, 0.026, 0]], { segments: 96 })) },
      { m: place(x + 0.0275, 0.044 * Math.cos(0.5), 0.044 * Math.sin(0.5), 1, 0.5), ...CHROME, mat: [1, 0.2], mesh: R.mesh('lever', () => box(0.013, 0.016, 0.05, 0.004)) },
    ];
    return { items: [...items, ...collar, ...layered(parts)], discs: discs.slice(-14) };
  }
  points() { const r = this.size.at; return [...circle(0, r, 16), ...circle(Math.max(0.33, this.home + 0.06), r, 16), [-0.31, 0, 0], ...circle(SLEEVE, 0.025, 6)]; }
}

class Dumbbell {
  yaw = -0.72; pitch = 0.24; margin = [0.07, 0.09]; pivot = [0, 0, 0]; ground = 0; kg = null; size = new Spring(1, 190, 17);
  set({ kg = 10 } = {}, jump) { this.kg = kg; this.size.set((0.045 + 0.0125 * Math.cbrt(clamp(kg, 0.5, 80))) / 0.07, jump); }
  step(dt) { return this.size.step(dt); }
  get half() { return 0.068; }
  scene(R) {
    const s = this.size.at, a = 0.07, L = 0.082, t = label(this.kg), hex = Array.from({ length: 6 }, (_, k) => { const q = (k + 0.5) / 6 * Math.PI * 2; return [Math.cos(q) * a / Math.cos(Math.PI / 6), Math.sin(q) * a / Math.cos(Math.PI / 6), 0.014]; });
    const head = R.mesh('hex', () => loft(hex, [[0, 0.5, 0], [0, 0.017, 0.004], [0.012, 0, 0.006], [L - 0.014, 0, 0.007], [L, 0.0165, 0.004], [L, 0.024, 0.0015], [L - 0.0022, 0.0265, 0.0015], [L - 0.0022, 0.5, 0]], { core: 0.0139, steps: 6 }));
    const tex = R.texture(`bell ${t}`, 1024, 1024, (g) => { words(g, t, 512, 500, t.length > 4 ? 200 : t.length > 3 ? 236 : t.length > 2 ? 280 : 340, 800); words(g, 'KG', 512, 706, 92, 700); bars(g, 512, 300, 110); });
    const y = a * s, items = [
      { m: place(0, y), ...KNURL, mesh: R.mesh('grip', () => lathe([[-0.058, 0.0148, 0], [-0.04, 0.0158, 0.05], [0, 0.0178, 0.09], [0.04, 0.0158, 0.05], [0.058, 0.0148, 0]], { segments: 72, sub: 0.004 })) },
    ], discs = [];
    for (const side of [-1, 1]) {
      const flip = side < 0 ? new Float32Array([-s, 0, 0, 0, 0, s, 0, 0, 0, 0, -s, 0, -this.half, y, 0, 1]) : place(this.half, y, 0, s);
      items.push({ m: flip, mesh: head, col: [0.021, 0.021, 0.023], mat: [0, 0.46, 1], ink: WHITE, decal: { mode: 1.25, sx: 0.5 / a, sy: 0.5 / a, tex } });
      items.push({ m: side < 0 ? new Float32Array([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, -0.056, y, 0, 1]) : place(0.056, y), ...CHROME, mesh: R.mesh('bush', () => lathe([[0, 0.0145, 0], [0, 0.021, 0.002], [0.006, 0.0225, 0.002], [0.014, 0.0225, 0]], { segments: 72 })) });
      discs.push({ x: side * this.half, r: 0.06 * s, side: -side, col: [0.02, 0.02, 0.022], y });
    }
    return { items, discs: [] };
  }
  points() { const s = this.size.at, x = this.half + 0.082 * s; return [-x, x].flatMap((q) => circle(q, 0.079 * s).map((p) => [p[0], p[1] + 0.07 * s, p[2]])); }
}

const ROW = 0.0285, BASE = 0.047;
class Stack {
  yaw = -0.42; pitch = 0.15; margin = [0.09, 0.05]; pivot = [0, 0, 0]; ground = 0; pin = new Spring(0, 150, 21); pull = new Spring(0, 260, 26); lifts = []; n = 0;
  set({ kg = 0, step = 5, max } = {}, jump) {
    const top = Math.max(max ?? kg + step * 4, kg, step), all = Math.max(1, Math.ceil(top / step - 1e-6)), n = Math.max(6, Math.min(13, all));
    const at = Math.max(0, Math.round(kg / step)) - 1, first = clamp(at - 7, 0, Math.max(0, all - n)); // long stacks show the part around the pin
    const fresh = n !== this.n;
    this.n = n; this.at = at - first;
    this.labels = Array.from({ length: n }, (_, k) => label(k === this.at && kg > 0 ? kg : (first + k + 1) * step));
    this.lifts = Array.from({ length: n }, (_, k) => (fresh ? new Spring(0, 130, 15) : this.lifts[k]));
    this.lifts.forEach((s, k) => s.set(k <= this.at ? 1 : 0, jump));
    const y = this.y(Math.max(0, this.at));
    if (!jump && !fresh && Math.abs(this.pin.to - y) > 0.001) { this.pull.at = Math.max(this.pull.at, 0.3); this.pull.v = 14; }
    this.pull.set(this.at < 0 ? 1 : 0, jump); this.pin.set(y, jump || fresh);
  }
  y(k) { return BASE + (this.n - 0.5 - k) * ROW; }
  step(dt) { return [this.pin, this.pull, ...this.lifts].map((s) => s.step(dt)).some(Boolean); }
  scene(R) {
    const up = 0.02, top = BASE + this.n * ROW, w = 0.3, d = 0.115, items = [], lift0 = this.lifts[0].at * up, tall = top + 0.15, fade = [1, tall - 0.08, tall];
    const slab = R.mesh('slab', () => box(w, 0.0262, d, 0.0026));
    this.labels.forEach((t, k) => {
      const tex = R.texture(`slab ${t}`, 1024, 90, (g, W, H) => {
        words(g, t, 190, H / 2, 80, 700); g.fillRect(330, H / 2 - 2, 90, 4); g.fillRect(W - 420, H / 2 - 2, 90, 4); words(g, 'KG', W - 190, H / 2, 54, 600);
        g.fillStyle = '#0f0'; g.beginPath(); g.arc(W / 2, H / 2, 25, 0, 7); g.fill();
      });
      const on = clamp(this.lifts[k].at);
      items.push({ mesh: slab, m: place(0, this.y(k) + this.lifts[k].at * up), col: [0.02 + on * 0.012, 0.02 + on * 0.012, 0.022 + on * 0.013], mat: [0, 0.42, 5], ink: [0.35 + on * 0.5, 0.35 + on * 0.5, 0.35 + on * 0.5], decal: { mode: 2, sx: 1 / w, sy: 1 / 0.0262, tex } });
    });
    items.push({ mesh: R.mesh('head', () => box(0.12, 0.022, 0.06, 0.004)), m: place(0, top + 0.0105 + lift0), ...STEEL, mat: [1, 0.26] });
    items.push({ mesh: R.mesh('foot', () => box(0.37, 0.03, 0.17, 0.005)), m: place(0, 0.015), ...BLACK });
    for (const x of [-0.115, 0.115]) {
      items.push({ mesh: R.mesh('stop', () => lathe([[0, 0.022, 0.002], [0.017, 0.02, 0.004], [0.017, 0.008, 0]], { segments: 48 })), m: upright(x, 0.03, 0), col: INK, mat: [0, 0.6, 1] });
      items.push({ mesh: R.mesh('rod', () => lathe([[0, 0.0095, 0], [0.8, 0.0095, 0]], { segments: 40, sub: 0.1 })), m: upright(x, 0.03, 0), ...CHROME, fade });
      items.push({ mesh: R.mesh('guide', () => lathe([[0, 0.0098, 0], [0, 0.017, 0.001], [0.005, 0.017, 0.0015], [0.005, 0.0098, 0]], { segments: 48 })), m: upright(x, top + lift0 - 0.0008, 0), ...CHROME });
    }
    items.push({ mesh: R.mesh('stem', () => lathe([[0, 0.013, 0], [0.012, 0.013, 0.002], [0.014, 0.0085, 0.001], [0.036, 0.0085, 0.002], [0.038, 0.012, 0.002], [0.05, 0.012, 0.003], [0.056, 0.004, 0.002]], { segments: 48 })), m: upright(0, top + 0.021 + lift0, 0), ...CHROME });
    items.push({ mesh: R.mesh('cable', () => lathe([[0, 0.0032, 0], [0.4, 0.0032, 0]], { segments: 20, sub: 0.1 })), m: upright(0, top + 0.07 + lift0, 0), col: INK, mat: [0, 0.4], fade });
    const m = outward(0, this.pin.at + clamp(this.lifts[Math.max(0, this.at)].at) * up, d / 2 + this.pull.at * 0.045);
    items.push({ m, ...CHROME, mesh: R.mesh('pin', () => lathe([[-0.05, 0.0001, 0], [-0.05, 0.0052, 0.002], [0.012, 0.0052, 0]], { segments: 32 })) });
    items.push({ m, ...CHROME, mesh: R.mesh('pinring', () => lathe([[0.001, 0.005, 0], [0.001, 0.0125, 0.001], [0.006, 0.0125, 0.001], [0.0075, 0.009, 0.001], [0.0075, 0.006, 0]], { segments: 48 })) });
    items.push({ m, col: RED, mat: [0, 0.24], mesh: R.mesh('knob', () => lathe([[0.007, 0.0001, 0], [0.007, 0.0092, 0.001], [0.013, 0.0095, 0.004], [0.02, 0.0155, 0.005], [0.037, 0.0155, 0.007], [0.037, 0.0001, 0]], { segments: 56, steps: 8 })) });
    return { items, discs: [] };
  }
  points() { return [...corners([-0.185, 0.185], [0, 0.03], [-0.085, 0.085]), ...corners([-0.13, 0.13], [BASE + this.n * ROW + 0.145], [-0.01, 0.01])]; }
}

class Mat {
  yaw = -0.78; pitch = 0.42; margin = [0.05, 0.08]; pivot = [0, 0, 0]; ground = -0.0002; open = new Spring(0, 40, 13);
  set({ progress = 0 } = {}, jump) { this.open.set(clamp(progress) * 0.985 + 0.0, jump); }
  step(dt) { return this.open.step(dt); }
  scene(R) {
    const f = clamp(this.open.at), mesh = R.mesh('mat', () => mat(1.5, 0.61, 0.0105, f), f);
    return { items: [{ mesh, m: place(-0.75), col: [0.01, 0.075, 0.33], mat: [0, 0.6, 4], ink: [0.05, 0.2, 0.62],
      decal: { mode: 3, sx: 1 / 1.5, sy: 1 / 0.61, tex: R.texture('mat', 1024, 416, (g, w, h) => { bars(g, 118, h / 2, 96); g.fillRect(24, 0, 5, h); g.fillRect(36, 0, 2, h); }) } }], discs: [] };
  }
  points() { const x = 1.5 * clamp(this.open.at) - 0.75; return [...corners([-0.75, x], [0, 0.012], [-0.305, 0.305]), ...corners([x - 0.09, x + 0.09], [0.17], [-0.305, 0.305]), ...corners([(x - 0.75) / 2 - 0.4, (x - 0.75) / 2 + 0.4], [0], [0])]; }
}

class Ring {
  yaw = -1.36; pitch = 0.1; margin = [0.06, 0.06]; pivot = [0, 0, 0]; ground = -0.2102; left = new Spring(1, 60, 16); colour = RED;
  set({ fraction = 1, kind = 'gym' } = {}, jump) { this.colour = KIND[kind] ?? RED; this.left.set(clamp(fraction), jump); }
  step(dt) { return this.left.step(dt); }
  scene(R) {
    const f = clamp(this.left.at), m = place(), h = 0.027, items = [
      { m, ...STEEL, mat: [1, 0.27, 3], ink: INK,
        mesh: R.mesh('ring', () => lathe([[-h, 0.148, 0.006], [-h, 0.21, 0.007], [h - 0.014, 0.21, 0.002], [h, 0.1865, 0.0015], [h - 0.011, 0.185, 0.003], [h - 0.011, 0.163, 0.003], [h, 0.1615, 0.0015], [h - 0.012, 0.148, 0.002]], { closed: true, segments: 200, sub: 0.004, reach: 0.02 })),
        decal: { mode: 1, sx: 1 / 0.42, sy: 1 / 0.42, paint: 0, tex: R.texture('ticks', 1024, 1024, (g) => {
          g.strokeStyle = '#0f0';
          for (let k = 0; k < 60; k++) { const a = k / 30 * Math.PI, big = k % 5 === 0; g.lineWidth = big ? 6 : 2.6; g.beginPath(); for (const r of [big ? 462 : 468, 486]) g.lineTo(512 + Math.sin(a) * r, 512 - Math.cos(a) * r); g.stroke(); }
        }) } },
      { m: place(h - 0.0108), ...BLACK, mesh: R.mesh('track', () => lathe([[0, 0.1845, 0], [0, 0.1635, 0]], { segments: 128 })), shadow: false },
    ];
    if (f > 0.002) items.push({ m: place(h - 0.0025), col: this.colour.map((c) => c * 1.25 + 0.004), mat: [0, 0.16], mesh: R.mesh('arc', () => arc(0.174, 0.0092, f), f) });
    return { items, discs: [] };
  }
  points() { return [...circle(-0.027, 0.21, 20), ...circle(0.027, 0.21, 20)]; }
}

class PullUpBar {
  yaw = 0.5; pitch = 0.1; limit = 0.7; margin = [0.06, 0.06]; pivot = [0, 0, 0];
  set() {} step() { return false; }
  scene(R) {
    const w = 0.34, L = 0.95, items = [], fade = [1, -0.2, -0.44];
    const tex = R.texture('holes', 2048, 128, (g) => { g.fillStyle = '#0f0'; for (let x = L - 0.04; x > 0; x -= 0.05) { g.beginPath(); g.ellipse(x / L * 2048, 64, 0.0085 / L * 2048, 0.0085 / 0.065 * 128, 0, 0, 7); g.fill(); } });
    for (const s of [-1, 1]) {
      items.push({ m: upright(s * w, -0.35, 0), ...BLACK, fade, mesh: R.mesh('post', () => box(L, 0.065, 0.065, 0.005)), decal: { mode: 2, sx: 1 / L, sy: 1 / 0.065, tex, paint: 0 } });
      const inner = s < 0 ? place(-w + 0.0325) : new Float32Array([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, w - 0.0325, 0, 0, 1]);
      items.push({ m: inner, ...STEEL, mat: [1, 0.24, 3], mesh: R.mesh('mount', () => lathe([[0, 0.031, 0], [0.007, 0.031, 0.0015], [0.007, 0.0215, 0.001], [0.026, 0.0205, 0.002], [0.026, 0.0158, 0]], { segments: 80, sub: 0.004 })), decal: { mode: 1, sx: 1 / 0.062, sy: 1 / 0.062, paint: 0, tex: R.texture('mount', 256, 256, (g) => bolts(g, 128, 106, 11, 4)) } });
      items.push({ m: place(s * 0.18), ...KNURL, mesh: R.mesh('hold', () => lathe([[-0.075, 0.016, 0], [0.075, 0.016, 0]], { segments: 72, sub: 0.02 })) });
    }
    items.push({ m: place(), ...CHROME, mat: [1, 0.24], mesh: R.mesh('rail', () => lathe([[-0.306, 0.0156, 0], [0.306, 0.0156, 0]], { segments: 72, sub: 0.03 })) });
    items.push({ m: place(0, 0.09, -0.008), ...BLACK, mesh: R.mesh('beam', () => box(0.616, 0.05, 0.04, 0.004)), ink: WHITE, decal: { mode: 2, sx: 1 / 0.22, sy: 1 / 0.05, tex: R.texture('beam', 1024, 256, (g) => { bars(g, 190, 128, 120); words(g, 'SETFORM', 590, 128, 118, 800); }) } });
    return { items, discs: [] };
  }
  points() { return [...corners([-0.375, 0.375], [0.128, -0.36], [-0.033, 0.033])]; }
}

class Trophy {
  yaw = -0.95; pitch = 0.12; margin = [0.09, 0.07]; pivot = [0, 0, 0]; ground = -0.2252; spin = true; colour = RED;
  set({ kind = 'gym' } = {}) { this.colour = KIND[kind] ?? RED; }
  step() { return false; }
  scene(R) { return plate(R, 25, -0.027, { colour: this.colour, brand: true }); }
  points() { return [...circle(-0.027, 0.225, 20), ...circle(0.027, 0.225, 20)]; }
}

export const MODELS = { week: Week, barbell: Barbell, dumbbell: Dumbbell, stack: Stack, mat: Mat, ring: Ring, bar: PullUpBar, trophy: Trophy };
export { Spring };
