// Procedural meshes. Everything round is a lathe about the x axis; prisms are lofted along it.
// A mesh is { v: Float32Array of [position 3, normal 3, occlusion 1], i: Uint32Array }.

const hypot = Math.hypot;

/** Rounds the corners of a path [[x, y, radius], …]. The outside is on the left. Returns [{ x, y, nx, ny }]. */
export function rounded(points, { closed = false, steps = 5, sub = 0 } = {}) {
  const n = points.length, out = [];
  const push = (x, y, nx, ny) => {
    const last = out.at(-1);
    if (last && sub) {
      const parts = Math.floor(hypot(x - last.x, y - last.y) / sub);
      if (last.nx * nx + last.ny * ny > 0.999) for (let k = 1; k < parts; k++) out.push({ x: last.x + (x - last.x) * k / parts, y: last.y + (y - last.y) * k / parts, nx, ny });
    }
    out.push({ x, y, nx, ny });
  };
  const dir = (a, b) => { const l = hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l, l]; };
  for (let k = 0; k < n; k++) {
    const p = points[k], before = closed || k > 0, after = closed || k < n - 1;
    const a = before ? dir(points[(k + n - 1) % n], p) : null, b = after ? dir(p, points[(k + 1) % n]) : null;
    if (!a || !b) { const d = a ?? b; push(p[0], p[1], -d[1], d[0]); continue; }
    const cross = a[0] * b[1] - a[1] * b[0], turn = Math.atan2(cross, a[0] * b[0] + a[1] * b[1]);
    if (!p[2] || Math.abs(turn) < 1e-3) {
      push(p[0], p[1], -a[1], a[0]); push(p[0], p[1], -b[1], b[0]); continue;
    }
    const t = Math.min(p[2] * Math.tan(Math.abs(turn) / 2), a[2] * 0.499, b[2] * 0.499), r = t / Math.tan(Math.abs(turn) / 2), s = Math.sign(turn);
    const sx = p[0] - a[0] * t, sy = p[1] - a[1] * t, cx = sx - a[1] * r * s, cy = sy + a[0] * r * s;
    for (let j = 0; j <= steps; j++) {
      const q = turn * j / steps, nx = -a[1] * Math.cos(q) - a[0] * Math.sin(q), ny = a[0] * Math.cos(q) - a[1] * Math.sin(q);
      push(cx - nx * r * s, cy - ny * r * s, nx, ny);
    }
  }
  if (closed) out.push({ ...out[0] });
  return out;
}

/** How much of the sky each profile point sees, by casting rays across the section. */
function occlusion(path, reach) {
  const rays = 14;
  return path.map((p) => {
    let open = 0, sum = 0;
    for (let k = 0; k < rays; k++) {
      const a = ((k + 0.5) / rays - 0.5) * Math.PI, c = Math.cos(a), s = Math.sin(a);
      const dx = p.nx * c - p.ny * s, dy = p.nx * s + p.ny * c, ox = p.x + p.nx * 1e-5, oy = p.y + p.ny * 1e-5;
      let hit = reach;
      for (let j = 1; j < path.length; j++) {
        const q = path[j - 1], ex = path[j].x - q.x, ey = path[j].y - q.y, den = dx * ey - dy * ex;
        if (Math.abs(den) < 1e-12) continue;
        const t = ((q.x - ox) * ey - (q.y - oy) * ex) / den, u = ((q.x - ox) * dy - (q.y - oy) * dx) / den;
        if (t > 1e-6 && t < hit && u >= 0 && u <= 1) hit = t;
      }
      sum += c; open += c * hit / reach;
    }
    return open / sum;
  });
}

function build(rows, columns, at) {
  const v = new Float32Array(rows * columns * 7), i = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) v.set(at(r, c), (r * columns + c) * 7);
  const P = (k) => [v[k * 7], v[k * 7 + 1], v[k * 7 + 2]];
  const tri = (a, b, c) => { // wound to agree with its normals; empty triangles are dropped
    const A = P(a), B = P(b), C = P(c), e = B.map((x, k) => x - A[k]), f = C.map((x, k) => x - A[k]);
    const g = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    if (hypot(...g) < 1e-13) return;
    let d = 0;
    for (const q of [a, b, c]) for (let k = 0; k < 3; k++) d += g[k] * v[q * 7 + 3 + k];
    if (d > 0) i.push(a, b, c); else i.push(a, c, b);
  };
  for (let r = 1; r < rows; r++) for (let c = 1; c < columns; c++) {
    const a = (r - 1) * columns + c - 1, b = a + 1, d = a + columns, e = d + 1;
    tri(a, b, d); tri(b, e, d);
  }
  return { v, i: new Uint32Array(i) };
}

/** Spins a profile [[x, radius, corner], …] about the x axis. */
export function lathe(points, { segments = 128, closed = false, steps = 5, sub = 0, reach = 0.04 } = {}) {
  const path = rounded(points, { closed, steps, sub }), ao = occlusion(path, reach);
  return build(path.length, segments + 1, (r, c) => {
    const p = path[r], a = c === segments ? 0 : c / segments * Math.PI * 2, s = Math.sin(a), k = Math.cos(a);
    return [p.x, p.y * k, p.y * s, p.nx, p.ny * k, p.ny * s, ao[r]];
  });
}

export function torus(radius, tube, options = {}) {
  const p = [];
  for (let k = 0; k < 8; k++) { const a = -k / 8 * Math.PI * 2; p.push([Math.cos(a) * tube * 1.0823, radius + Math.sin(a) * tube * 1.0823, tube]); }
  return lathe(p, { closed: true, steps: 2, ...options });
}

/** A prism along x. contour: [[y, z, corner], …] around the axis; profile: [[x, inset, corner], …] where inset 0 is the contour. */
export function loft(contour, profile, { core = 0.01, steps = 5, reach = 0.02 } = {}) {
  const ring = rounded(contour, { closed: true, steps });
  let area = 0;
  for (let k = 1; k < ring.length; k++) area += ring[k - 1].x * ring[k].y - ring[k].x * ring[k - 1].y;
  const out = area > 0 ? -1 : 1; // normals point outwards whichever way the contour runs
  const path = rounded(profile.map(([x, inset, r]) => [x, -inset, r]), { steps });
  const ao = occlusion(path, reach);
  return build(path.length, ring.length, (r, c) => {
    const p = path[r], q = ring[c], nx = q.nx * out, ny = q.ny * out, inset = -p.y, i = Math.min(inset, core);
    const f = inset > core ? Math.max(0, 1 - (inset - core) / (0.5 - core)) : 1; // beyond the corners it shrinks to the centre at 0.5
    return [p.x, (q.x - nx * i) * f, (q.y - ny * i) * f, p.nx, p.ny * nx, p.ny * ny, ao[r]];
  });
}

/** A box along x with bevelled edges. */
export function box(w, h, d, bevel) {
  const y = h / 2, z = d / 2, x = w / 2;
  return loft([[-y, -z, bevel], [-y, z, bevel], [y, z, bevel], [y, -z, bevel]],
    [[-x, 0.5, 0], [-x, 0, bevel], [x, 0, bevel], [x, 0.5, 0]], { core: bevel, steps: 3 });
}

/** A tube along part of a circle about the x axis, with round ends. Starts at the top and runs clockwise seen from +x. */
export function arc(radius, tube, fraction) {
  const sweep = Math.max(0.0001, Math.min(1, fraction)) * Math.PI * 2, along = Math.max(8, Math.ceil(sweep * 26)), cap = 6, sides = 14;
  const rows = [];
  for (let k = 0; k <= cap; k++) rows.push([0, k / cap * Math.PI / 2 - Math.PI / 2]);
  for (let k = 1; k < along; k++) rows.push([sweep * k / along, 0]);
  for (let k = 0; k <= cap; k++) rows.push([sweep, k / cap * Math.PI / 2]);
  return build(rows.length, sides + 1, (r, c) => {
    const [a, e] = rows[r], b = c / sides * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), ce = Math.cos(e), se = Math.sin(e);
    const nx = Math.cos(b) * ce, nr = Math.sin(b) * ce; // section normal, plus the end cap along the tangent
    const n = [nx, nr * ca - se * sa, -nr * sa - se * ca];
    return [n[0] * tube, radius * ca + n[1] * tube, -radius * sa + n[2] * tube, ...n, 1];
  });
}

/** An exercise mat of the given size: flat for `open` of its length, the rest rolled up at the +x end. */
export function mat(length, width, thick, open) {
  const path = [], flat = length * open, roll = length - flat, pitch = thick * 1.06, core = 0.024;
  const outer = Math.sqrt(core * core + roll * pitch / Math.PI); // radius that holds the rolled length
  const n = 24, half = thick / 2;
  for (let k = 0; k <= n; k++) path.push([flat * k / n, half, 0, 1]);
  if (roll > 0.002) {
    const turns = (outer - core) / pitch, m = Math.ceil(turns * 44) + 6;
    for (let k = 1; k <= m; k++) {
      const a = turns * Math.PI * 2 * k / m, r = outer - pitch * a / (Math.PI * 2);
      path.push([flat + Math.sin(a) * (r - half), outer - Math.cos(a) * (r - half), -Math.sin(a), Math.cos(a)]);
    }
  }
  // Section across the width: a slab with softly rounded edges.
  const w = width / 2, e = half * 0.8;
  const ring = rounded([[-w, -half, e], [-w, half, e], [w, half, e], [w, -half, e]], { closed: true, steps: 4 });
  const rows = path.length + 2;
  return build(rows, ring.length, (r, c) => {
    const p = path[Math.max(0, Math.min(path.length - 1, r - 1))], q = ring[c], end = r === 0 || r === rows - 1, f = end ? 0 : 1;
    const h = q.y * f, z = end ? 0 : q.x, tx = p[3], ty = -p[2], s = r === 0 ? -1 : 1;
    const deep = r > n + 6 ? Math.min(1, 0.45 + 0.55 * (hypot(p[0] - flat, p[1] - outer) / outer) ** 3) : 1;
    return [p[0] + p[2] * h, p[1] + p[3] * h, z, end ? tx * s : p[2] * q.ny, end ? ty * s : p[3] * q.ny, end ? 0 : q.nx, deep];
  });
}
