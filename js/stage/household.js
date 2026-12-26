// The things on the stage that are not gym equipment: a bathroom scale and what a kitchen cooks with.
// Sizes in metres, each standing on y = 0. Parts are listed in the thing's own space and then put in the room.
import { arc, box, lathe, loft } from './geometry.js';
import { mul, upright } from './gl.js';
import { BLACK, CHROME, FONT, STEEL, WHITE, circle, corners } from './models.js';

const CREAM = [0.72, 0.66, 0.54], GRAPHITE = [0.045, 0.046, 0.05];

/** Moves, turns about the upright axis, then tips the far end up. */
const pose = (x, y, z, turn = 0, tip = 0) => {
  const c = Math.cos(turn), s = Math.sin(turn), p = Math.cos(tip), q = Math.sin(tip);
  return new Float32Array([c * p, q, -s * p, 0, -c * q, p, s * q, 0, s, 0, c, 0, x, y, z, 1]);
};
/** Lays an object's end face upwards, its lettering reading the right way up from the front. */
const flat = (x, y, z) => new Float32Array([0, 1, 0, 0, 0, 0, -1, 0, -1, 0, 0, 0, x, y, z, 1]);
/** Points an object's end face at the front. */
const facing = (x, y, z) => new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, x, y, z, 1]);
const put = (room, items) => items.map((it) => ({ ...it, m: mul(room, it.m) }));
const slab = (deep, wide, r) => [[-deep / 2, -wide / 2, r], [-deep / 2, wide / 2, r], [deep / 2, wide / 2, r], [deep / 2, -wide / 2, r]];

/* Bathroom scale */

function scale(R, value, unit) {
  const face = value || '0.0';
  return [
    { m: flat(0, 0, 0), ...BLACK, mesh: R.mesh('scale base', () => loft(slab(0.27, 0.29, 0.03), [[0, 0.5, 0], [0, 0.004, 0.003], [0.013, 0, 0.003], [0.013, 0.5, 0]], { core: 0.028, steps: 8 })) },
    { m: flat(0, 0.013, 0), col: [0.062, 0.068, 0.078], mat: [0, 0.16], mesh: R.mesh('scale top', () => loft(slab(0.3, 0.32, 0.042), [[0, 0.5, 0], [0, 0, 0.002], [0.011, 0, 0.004], [0.011, 0.5, 0]], { core: 0.038, steps: 10 })) },
    ...[-1, 1].map((s) => ({ m: flat(s * 0.092, 0.0236, 0.036), ...STEEL, col: [0.42, 0.43, 0.45], mat: [1, 0.38],
      mesh: R.mesh('scale pad', () => loft(slab(0.17, 0.082, 0.04), [[0, 0, 0], [0.0012, 0, 0.0008], [0.0012, 0.5, 0]], { core: 0.036, steps: 12 })) })),
    { m: flat(0, 0.0238, -0.098), col: [0.006, 0.007, 0.009], mat: [0, 0.1], ink: WHITE,
      mesh: R.mesh('scale screen', () => loft(slab(0.062, 0.15, 0.012), [[0, 0, 0], [0.0014, 0, 0.0008], [0.0014, 0.5, 0]], { core: 0.011, steps: 6 })),
      decal: { mode: 1, sx: 1 / 0.15, sy: 1 / 0.062, tex: R.texture(`scale ${face} ${unit}`, 1024, 424, (g, w, h) => {
        g.textBaseline = 'middle'; g.font = `700 270px ${FONT}`; const a = g.measureText(face).width; g.font = `600 96px ${FONT}`; const b = g.measureText(unit).width;
        const x = (w - a - b - 24) / 2; g.textAlign = 'left'; g.fillText(unit, x + a + 24, h / 2 + 62); g.font = `700 270px ${FONT}`; g.fillText(face, x, h / 2 + 14);
      }) } },
  ];
}

/* Kitchen */

function pan(R) {
  const turned = (key, points, o) => R.mesh(key, () => lathe(points, { segments: 144, sub: 0.012, ...o }));
  const grip = pose(0.244, 0.0585, 0, 0, 0.16), neck = pose(0.146, 0.0425, 0, 0, 0.16);
  return [
    { m: upright(0, 0, 0), ...STEEL, mat: [1, 0.24], mesh: turned('pan', [[0, 0.0001, 0], [0, 0.104, 0.012], [0.046, 0.134, 0.0015], [0.0462, 0.1305, 0.001], [0.04, 0.1262, 0]]) },
    { m: upright(0, 0, 0), col: [0.022, 0.022, 0.024], mat: [0, 0.36, 5], mesh: turned('pan inside', [[0.0415, 0.1275, 0], [0.004, 0.1015, 0.012], [0.004, 0.0001, 0]], { reach: 0.09 }) },
    { m: neck, ...STEEL, mat: [1, 0.24], mesh: R.mesh('pan neck', () => box(0.05, 0.007, 0.024, 0.003)) },
    { m: grip, ...BLACK, mesh: R.mesh('pan grip', () => loft([[-0.009, -0.013, 0.008], [-0.009, 0.013, 0.008], [0.009, 0.013, 0.008], [0.009, -0.013, 0.008]], [[-0.085, 0.5, 0], [-0.085, 0.002, 0.004], [0.085, 0, 0.007], [0.085, 0.5, 0]], { core: 0.0078, steps: 6 })) },
  ];
}

function pot(R) {
  const enamel = { col: CREAM, mat: [0, 0.16] }, m = upright(0, 0, 0);
  return [
    { m, ...enamel, mesh: R.mesh('pot', () => lathe([[0, 0.0001, 0], [0, 0.098, 0.016], [0.092, 0.112, 0.002], [0.0925, 0.1, 0]], { segments: 160, sub: 0.012 })) },
    { m, ...STEEL, mat: [1, 0.2], mesh: R.mesh('pot rim', () => lathe([[0.0915, 0.108, 0], [0.0915, 0.1135, 0.001], [0.0955, 0.1135, 0.001], [0.0955, 0.108, 0]], { segments: 160 })) },
    { m, ...enamel, mesh: R.mesh('pot lid', () => lathe([[0.0955, 0.1, 0], [0.0955, 0.1125, 0.002], [0.104, 0.1115, 0.005], [0.121, 0.062, 0.12], [0.127, 0.0001, 0]], { segments: 160, sub: 0.01, steps: 12 })) },
    { m, ...CHROME, mesh: R.mesh('pot knob', () => lathe([[0.1262, 0.013, 0], [0.13, 0.009, 0.003], [0.139, 0.009, 0.003], [0.143, 0.021, 0.004], [0.153, 0.021, 0.006], [0.155, 0.0001, 0]], { segments: 72 })) },
    // Loops of cast iron: the pot's wall hides the half inside.
    ...[-1, 1].map((s) => ({ m: upright(s * 0.112, 0.071, 0), ...enamel, mesh: R.mesh('pot handle', () => arc(0.029, 0.0072, 1)) })),
  ];
}

function fryer(R) {
  const w = 0.27, d = 0.29, dial = facing(0, 0.237, d / 2 - 0.0035);
  return [
    { m: flat(0, 0.006, 0), col: GRAPHITE, mat: [0, 0.4, 5], mesh: R.mesh('fryer', () => loft(slab(d, w, 0.075), [[0, 0.5, 0], [0, 0.01, 0.006], [0.02, 0, 0.012], [0.262, 0.002, 0.03], [0.302, 0.034, 0.034], [0.304, 0.5, 0]], { core: 0.07, steps: 12, reach: 0.05 })) },
    { m: flat(0, 0, 0), ...BLACK, mesh: R.mesh('fryer foot', () => loft(slab(d - 0.05, w - 0.05, 0.05), [[0, 0.5, 0], [0, 0, 0], [0.012, 0, 0]], { core: 0.045, steps: 8 })) },
    { m: flat(0, 0.3095, 0), col: [0.01, 0.01, 0.011], mat: [0, 0.14], mesh: R.mesh('fryer top', () => loft(slab(0.17, 0.15, 0.05), [[0, 0, 0], [0.0016, 0, 0.001], [0.0016, 0.5, 0]], { core: 0.045, steps: 10 })) },
    // The drawer: a curved front in its own steel frame, with the handle people pull
    { m: pose(0, 0.105, d / 2 - 0.0125), ...STEEL, mat: [1, 0.22], mesh: R.mesh('fryer frame', () => box(0.186, 0.158, 0.033, 0.012)) },
    { m: pose(0, 0.105, d / 2 - 0.0085), col: [0.02, 0.02, 0.022], mat: [0, 0.24], mesh: R.mesh('fryer drawer', () => box(0.178, 0.15, 0.033, 0.011)) },
    { m: pose(0, 0.118, d / 2 + 0.028), ...STEEL, mat: [1, 0.24], mesh: R.mesh('fryer arm', () => box(0.026, 0.022, 0.06, 0.005)) },
    { m: pose(0, 0.118, d / 2 + 0.066), ...BLACK, mesh: R.mesh('fryer grip', () => box(0.04, 0.034, 0.07, 0.013)) },
    { m: dial, ...CHROME, mesh: R.mesh('dial ring', () => lathe([[0, 0.034, 0], [0.006, 0.034, 0.002], [0.006, 0.029, 0.001], [0.004, 0.0285, 0]], { segments: 96 })) },
    { m: dial, ...STEEL, ink: WHITE, mesh: R.mesh('dial', () => lathe([[0.002, 0.0265, 0], [0.018, 0.024, 0.003], [0.018, 0.0001, 0]], { segments: 96 })),
      decal: { mode: 1, sx: 1 / 0.054, sy: 1 / 0.054, paint: 0, tex: R.texture('dial', 256, 256, (g) => { g.fillStyle = '#0f0'; g.save(); g.translate(128, 128); g.rotate(0.7); g.fillRect(-6, -104, 12, 58); g.restore(); }) } },
  ];
}

function tray(R) {
  const spud = [[-0.115, 0.05, 0.4], [-0.06, -0.045, 1.9], [-0.005, 0.055, 2.6], [0.055, -0.04, 0.9], [0.112, 0.045, 1.5], [-0.12, -0.05, 2.9], [0.12, -0.055, 0.2]];
  return [
    { m: flat(0, 0, 0), ...STEEL, col: [0.4, 0.4, 0.42], mat: [1, 0.3], mesh: R.mesh('tray', () => loft(slab(0.27, 0.38, 0.03), [[0, 0.5, 0], [0, 0.014, 0.004], [0.03, 0.004, 0.001], [0.03, 0, 0.001], [0.0325, 0, 0.001], [0.0325, 0.008, 0.001], [0.003, 0.018, 0.005], [0.003, 0.5, 0]], { core: 0.028, steps: 8, reach: 0.05 })) },
    // Roast potatoes, because an empty tray is nobody's dinner
    ...spud.map(([x, z, a], k) => ({ m: pose(x, 0.021, z, a, (k % 3 - 1) * 0.22), col: k % 2 ? [0.62, 0.32, 0.055] : [0.7, 0.4, 0.09], mat: [0, 0.45, 4], mesh: R.mesh(`spud ${k % 2}`, () => box(0.058 + k % 2 * 0.012, 0.036, 0.04, 0.0145)) })),
  ];
}

/* What the stage shows */

class Still {
  margin = [0.07, 0.08]; pivot = [0, 0, 0]; ground = -0.0004;
  set() {}
  step() { return false; }
}
class Scale extends Still {
  yaw = -0.42; pitch = 0.74; value = ''; unit = 'kg';
  set({ value = '', unit = 'kg' } = {}) { this.value = String(value).slice(0, 6); this.unit = unit; }
  scene(R) { return { items: scale(R, this.value, this.unit) }; }
  points() { return corners([-0.155, 0.155], [0, 0.026], [-0.145, 0.145]); }
}
class Pan extends Still {
  yaw = 0.5; pitch = 0.5; pivot = [0.06, 0, 0];
  scene(R) { return { items: pan(R) }; }
  points() { return [...circle(0, 0.134, 16).map(([, y, z]) => [y, 0.02, z]), [0.33, 0.075, 0], [-0.13, 0, 0]]; }
}
class Pot extends Still {
  yaw = -0.45; pitch = 0.34;
  scene(R) { return { items: pot(R) }; }
  points() { return [...circle(0, 0.114, 12).flatMap(([, y, z]) => [[y, 0, z], [y, 0.1, z]]), [-0.148, 0.07, 0], [0.148, 0.07, 0], [0, 0.156, 0]]; }
}
class Fryer extends Still {
  yaw = -0.52; pitch = 0.2;
  scene(R) { return { items: fryer(R) }; }
  points() { return [...corners([-0.12, 0.12], [0, 0.305], [-0.13, 0.13]), [0, 0.118, 0.245]]; }
}
class Tray extends Still {
  yaw = -0.5; pitch = 0.56;
  scene(R) { return { items: tray(R) }; }
  points() { return corners([-0.185, 0.185], [0, 0.04], [-0.13, 0.13]); }
}
class Kitchen extends Still {
  yaw = -0.3; pitch = 0.24; limit = 1.1;
  scene(R) { return { items: [...put(pose(-0.17, 0, -0.03, 0.12), fryer(R)), ...put(pose(0.145, 0, -0.06, -0.3), pot(R)), ...put(pose(0.12, 0, 0.2, 0.25), pan(R))] }; }
  points() { return [...corners([-0.3, -0.04], [0, 0.305], [-0.15, 0.1]), [-0.15, 0.1, 0.21], [0.29, 0.07, -0.06], [0.44, 0.08, 0.12], [0, 0, 0.27], [0.15, 0, 0.335]]; }
}

export const HOUSEHOLD = { scale: Scale, pan: Pan, pot: Pot, fryer: Fryer, tray: Tray, kitchen: Kitchen };
