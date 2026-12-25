// A small WebGL2 renderer for product shots: a studio of area lights evaluated in the shader,
// one shadow map for the key light and a blurred contact shadow on the ground.

/* Matrices, column-major */
export const mul = (a, b) => {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
};
/** Moves, then turns about the x axis, with an even scale. */
export const place = (x = 0, y = 0, z = 0, scale = 1, turn = 0) => {
  const c = Math.cos(turn) * scale, s = Math.sin(turn) * scale;
  return new Float32Array([scale, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, x, y, z, 1]);
};
/** Stands an object's x axis upright, or points it at the camera. */
export const upright = (x, y, z) => new Float32Array([0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
export const outward = (x, y, z) => new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, x, y, z, 1]);
export const spinY = (a, [x, y, z], lift = 0, lean = 0) => { // lean tips towards the camera, after the spin
  const c = Math.cos(a), s = Math.sin(a), p = Math.cos(lean), q = Math.sin(lean);
  const m = [c, s * q, -s * p, 0, 0, p, q, 0, s, -c * q, c * p, 0];
  return new Float32Array([...m, x - (m[0] * x + m[4] * y + m[8] * z), y - (m[1] * x + m[5] * y + m[9] * z) + lift, z - (m[2] * x + m[6] * y + m[10] * z), 1]);
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
const look = (eye, right, up, back) => new Float32Array([right[0], up[0], back[0], 0, right[1], up[1], back[1], 0, right[2], up[2], back[2], 0, -dot(right, eye), -dot(up, eye), -dot(back, eye), 1]);
const persp = (tx, ty, n, f) => new Float32Array([1 / tx, 0, 0, 0, 0, 1 / ty, 0, 0, 0, 0, (n + f) / (n - f), -1, 0, 0, 2 * n * f / (n - f), 0]);
const ortho = (w, h, n, f) => new Float32Array([1 / w, 0, 0, 0, 0, 1 / h, 0, 0, 0, 0, 2 / (n - f), 0, 0, 0, (n + f) / (n - f), 1]);
export const apply = (m, p) => [0, 1, 2].map((k) => m[k] * p[0] + m[4 + k] * p[1] + m[8 + k] * p[2] + m[12 + k]);

/** The nearest camera that keeps every point in frame. pitch: how far it looks down. */
export function frame(points, pitch, aspect, fov, [mx, my]) {
  const back = [0, Math.sin(pitch), Math.cos(pitch)], up = [0, Math.cos(pitch), -Math.sin(pitch)], right = [1, 0, 0];
  const ty = Math.tan(fov / 2), tx = ty * aspect, ax = tx * (1 - mx), ay = ty * (1 - my);
  let l = -1e9, r = -1e9, b = -1e9, t = -1e9, near = -1e9;
  for (const p of points) {
    const x = dot(p, right), y = dot(p, up), z = dot(p, back);
    r = Math.max(r, x + ax * z); l = Math.max(l, -x + ax * z);
    t = Math.max(t, y + ay * z); b = Math.max(b, -y + ay * z);
    near = Math.max(near, z);
  }
  const d = Math.max((l + r) / 2 / ax, (b + t) / 2 / ay, near + 0.05), sx = (r - l) / 2, sy = (t - b) / 2;
  const eye = [0, 1, 2].map((k) => right[k] * sx + up[k] * sy + back[k] * d);
  return { eye, vp: mul(persp(tx, ty, Math.max(0.02, (d - near) * 0.5), d + 4), look(eye, right, up, back)) };
}

/* The studio. Each light: centre, half-width vector, half-height vector, colour. The first is the key light. */
const LIGHTS = {
  dark: [
    [[-1.1, 1.9, 1.3], 0.9, 0.5, [9.6, 9.3, 8.8]],
    [[0.5, 1.9, -1.7], 1.7, 0.28, [9.5, 9.8, 10.4]],
    [[2.2, 0.6, 0.2], 0.22, 1.3, [8, 8.4, 9.2]],
    [[-2.3, 0.7, -0.5], 0.35, 1.2, [6, 5.9, 5.8]],
    [[0.9, 1.0, 3.0], 1.0, 0.6, [1.5, 1.5, 1.55]],
  ],
  light: [
    [[-1.1, 1.9, 1.3], 1.0, 0.6, [9.4, 9.2, 9]],
    [[0.5, 1.9, -1.7], 1.7, 0.35, [6.5, 6.6, 6.8]],
    [[2.3, 0.5, 0.5], 0.3, 1.3, [4.4, 4.5, 4.7]],
    [[-2.4, 0.6, 0.3], 0.4, 1.2, [3.4, 3.4, 3.4]],
    [[0.7, 0.25, 3.2], 0.9, 0.6, [0.9, 0.9, 0.9]],
  ],
};
// ground, horizon and ceiling radiance, exposure; then ground shadow strength and light pool
const ROOM = {
  dark: { sky: [0.022, 0.023, 0.026, 0.075, 0.078, 0.086, 0.03, 0.031, 0.036], exposure: 1, shade: 0.9, pool: 0.075 },
  light: { sky: [0.4, 0.4, 0.4, 0.12, 0.122, 0.128, 0.5, 0.5, 0.51], exposure: 0.92, shade: 0.62, pool: 0 },
};
const AIM = [0, 0.05, 0];

const VERT = `#version 300 es
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in float aA;
uniform mat4 uM, uRoot, uVP, uSun;
out vec3 vO, vN, vL, vW; out float vA; out vec4 vS;
void main() {
  vO = aP; vN = aN; vA = aA;
  vec4 l = uM * vec4(aP, 1.), w = uRoot * l;
  vL = l.xyz; vW = w.xyz;
  vS = uSun * vec4(w.xyz + mat3(uRoot) * mat3(uM) * aN * .0022, 1.);
  gl_Position = uVP * w;
}`;

const FADE = `uniform vec4 uFade; // axis, start, end, on
float fade(vec3 l) { return uFade.w > .5 ? clamp((l[int(uFade.x)] - uFade.z) / (uFade.y - uFade.z), 0., 1.) : 1.; }`;

const MAIN = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 vO, vN, vL, vW; in float vA; in vec4 vS;
uniform mat4 uM, uRoot; uniform vec3 uEye, uCol;
uniform vec4 uMat;   // metalness, roughness, surface, alpha
uniform vec4 uDec;   // decal: mode, scale x, scale y, paint
uniform vec3 uInk; uniform vec4 uRim;
uniform sampler2D uTex, uTex2; uniform sampler2DShadow uShadow;
uniform vec4 uDisc[14]; uniform vec3 uDiscCol[14]; uniform int uDiscs;
uniform vec3 uLC[5], uLU[5], uLV[5], uLN[5], uLI[5]; uniform vec2 uLS[5];
uniform vec3 uSky[3]; uniform float uExposure; uniform vec4 uMood; // centre, 1 / size
out vec4 frag;
${FADE}
float ef(float x) { return x / sqrt(1. + x * x); }
float hash(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float noise(vec3 p) {
  vec3 i = floor(p), f = p - i; f = f * f * (3. - 2. * f);
  vec2 e = vec2(0, 1);
  return mix(mix(mix(hash(i), hash(i + e.yxx), f.x), mix(hash(i + e.xyx), hash(i + e.yyx), f.x), f.y),
    mix(mix(hash(i + e.xxy), hash(i + e.yxy), f.x), mix(hash(i + e.xyy), hash(i + e.yyy), f.x), f.y), f.z);
}
vec3 sky(vec3 r, float a) {
  float w = .16 + a;
  vec3 c = mix(uSky[1], uSky[2], smoothstep(.1, .1 + w * 2.2, r.y));
  return mix(c, uSky[0], smoothstep(.02, .02 + w * .7, -r.y));
}
// Light arriving in a lobe of half-width a around r: each softbox is convolved with the lobe, so its edge is crisp on chrome.
vec3 studio(vec3 p, vec3 r, float a, float sun) {
  vec3 c = sky(r, a);
  for (int i = 0; i < 5; i++) {
    float d = dot(r, uLN[i]);
    if (d < .001) continue;
    float t = dot(uLC[i] - p, uLN[i]) / d, s = t * a + .012;
    vec3 q = p + r * t - uLC[i];
    float u = dot(q, uLU[i]), v = dot(q, uLV[i]); vec2 h = uLS[i];
    float k = .25 * (ef((u + h.x) / s) - ef((u - h.x) / s)) * (ef((v + h.y) / s) - ef((v - h.y) / s));
    vec2 g = vec2(u, v) / h;
    c += uLI[i] * k * mix(1., .55, min(1., dot(g, g) * .5)) * (i == 0 ? sun : 1.);
  }
  return c;
}
vec3 diffuse(vec3 p, vec3 n, float sun) {
  vec3 c = mix(uSky[0], uSky[2], n.y * .5 + .5) * .6 + uSky[1] * .2;
  for (int i = 0; i < 5; i++) {
    vec3 l = uLC[i] - p; float d2 = dot(l, l); l /= sqrt(d2);
    float w = i == 0 ? .05 : .2;
    c += uLI[i] * uLS[i].x * uLS[i].y * 4. * max(0., (dot(n, l) + w) / (1. + w)) * max(0., dot(l, uLN[i])) / (3.14159 * d2 + 2.) * (i == 0 ? sun : 1.);
  }
  return c;
}
float sunlight() {
  vec3 s = vS.xyz * .5 + .5; float l = 0.;
  if (any(greaterThan(abs(s - .5), vec3(.5)))) return 1.;
  float a = 6.283 * fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(.06711, .00584))));
  for (int i = 0; i < 9; i++) { float f = float(i), r = sqrt((f + .5) / 9.) * .0042, t = f * 2.4 + a * .16; l += texture(uShadow, vec3(s.xy + r * vec2(cos(t), sin(t)), s.z - .0012)); }
  return l / 9.;
}
void main() {
  vec3 n = normalize(vN), o = vO, base = uCol;
  float metal = uMat.x, rough = uMat.y, px = length(fwidth(o)), ao = vA, spread = 0.; int kind = int(uMat.z);
  float axial = abs(n.x), rad = length(o.yz);
  if (kind == 1) { // rubber: a fine moulded grain
    float f = clamp(1.4 - px * 1400., 0., 1.);
    vec3 q = o * 1150.; float a = noise(q);
    n = normalize(n + (vec3(noise(q + 7.), noise(q + 19.), noise(q + 31.)) - .5) * .17 * f);
    rough += (noise(o * 60.) - .5) * .06; base *= .94 + .12 * mix(.5, a, f);
  } else if (kind == 2) { // diamond knurling
    float t = atan(o.z, o.y) * rad; vec2 q = vec2(o.x + t, o.x - t) * 430.;
    float f = 1. - smoothstep(.25, .7, max(fwidth(q.x), fwidth(q.y)));
    vec2 g = abs(fract(q) - .5) * 2., s = sign(fract(q) - .5) * smoothstep(1., .75, g) * smoothstep(0., .2, g);
    vec3 e = vec3(0., -o.z, o.y) / rad;
    n = normalize(n + (vec3(1, 0, 0) * (s.x + s.y) + e * (s.x - s.y)) * .42 * f);
    rough = mix(.44, rough, f); ao *= mix(.72, 1. - .55 * smoothstep(.5, 1., max(g.x, g.y)), f);
  } else if (kind == 3) { // turned steel: grooves run round the axis, so reflections fan out from the centre
    float f = clamp(1.3 - px * 900., 0., 1.), g = noise(vec3(rad * 2600., o.x * 2600., 3.)) - .5;
    spread = .42 * smoothstep(.5, .95, axial); rough += g * .12 * f + noise(vec3(rad * 420., o.x * 420., 9.)) * .07; base *= 1. + g * .14 * f;
  } else if (kind == 4) { // closed-cell foam
    float f = clamp(1.5 - px * 700., 0., 1.); vec3 q = o * 420.;
    vec3 w = o * 170.;
    n = normalize(n + (vec3(noise(q), noise(q + 11.), noise(q + 23.)) - .5) * .35 * f + (vec3(noise(w), 0., noise(w + 23.)) - .5) * .16 * clamp(1.5 - px * 300., 0., 1.)); base *= .9 + .2 * noise(o * 300.);
  } else if (kind == 5) { // powder coat
    float f = clamp(1.4 - px * 900., 0., 1.); vec3 q = o * 800.;
    n = normalize(n + (vec3(noise(q), noise(q + 11.), noise(q + 23.)) - .5) * .16 * f);
  }
  if (uDec.x > .5) { // raised and printed lettering, moulded recesses
    vec3 T = vec3(1, 0, 0), B = vec3(0, 1, 0); vec2 uv; float on;
    if (uDec.x < 1.5) { float s = n.x < 0. ? -1. : 1.; T = vec3(0, 0, -s); uv = vec2(-o.z * s, o.y) * uDec.yz + .5; on = smoothstep(.75, .85, uDec.x > 1.2 ? n.x : axial); }
    else if (uDec.x > 2.5) { B = vec3(0, 0, -1); uv = vec2(o.x, -o.z) * uDec.yz + vec2(0, .5); on = smoothstep(.9, .95, n.y) * step(o.y, .02); }
    else { uv = o.xy * uDec.yz + .5; on = smoothstep(.75, .85, n.z); }
    vec2 e = vec2(1.6) / vec2(textureSize(uTex, 0)); e = max(e, fwidth(uv) * .7);
    vec2 m = texture(uTex, uv).rg;
    vec2 gx = texture(uTex, uv + vec2(e.x, 0)).rg - texture(uTex, uv - vec2(e.x, 0)).rg, gy = texture(uTex, uv + vec2(0, e.y)).rg - texture(uTex, uv - vec2(0, e.y)).rg;
    n = normalize(n - on * (T * (gx.x - gx.y) + B * (gy.x - gy.y)) * .55);
    base = mix(base, uInk, m.r * on * uDec.w); metal *= 1. - m.r * on * uDec.w; rough = mix(rough, .42, m.r * on * uDec.w);
    ao *= 1. - .86 * m.g * on; base *= 1. - .6 * m.g * on;
  }
  if (uRim.w > .5 && axial < .4) { // a letter printed on the rim
    vec2 uv = vec2(o.x, (atan(o.y, o.z) - uRim.x) * uRim.z) / uRim.y * .5 + .5;
    if (all(lessThan(abs(uv - .5), vec2(.5)))) { float m = texture(uTex2, uv).r; base = mix(base, uInk, m); }
  }
  mat3 R3 = mat3(uRoot) * mat3(uM);
  vec3 N = normalize(R3 * n), V = normalize(uEye - vW);
  float NV = max(dot(N, V), .02), sun = sunlight();
  // Plates on the same bar block and reflect each other.
  vec3 Ng = normalize(mat3(uM) * n), Rl = transpose(mat3(uRoot)) * reflect(-V, N), hitCol = vec3(0); float hit = 0., near = 1e9, shut = 0.; vec3 bounce = vec3(0);
  float lr = length(vL.yz);
  for (int i = 0; i < uDiscs; i++) {
    vec4 d = uDisc[i]; float g = d.x - vL.x;
    if (g * d.z > -.0004) continue; // only faces that look this way
    float t = g / Rl.x;
    if (t > 0. && t < near) {
      float c = smoothstep(-.004 - t * rough, .004 + t * rough, d.y - length(vL.yz + Rl.yz * t));
      if (c > .02) { near = t; hit = c / (1. + t * t * 400.); hitCol = mix(vec3(.5), uDiscCol[i], smoothstep(d.w - .002, d.w + .002, length(vL.yz + Rl.yz * t))); }
    }
    float over = d.y - lr, a = abs(g), s = Ng.x * sign(g);
    float k = max(0., s) * (.5 + .5 * ef(over / a)) + (1. - abs(s)) * .5 * (1. - a / sqrt(a * a + max(over, 0.) * max(over, 0.) + 1e-9));
    if (k > shut) { shut = k; bounce = uDiscCol[i]; }
  }
  // The key light is flagged off the lower half, so every form falls from light to dark.
  vec3 q = (vW - uMood.xyz) * uMood.w; float fall = mix(.34, 1.12, smoothstep(-.95, .75, dot(q, vec3(-.5, .75, -.25))));
  float open = ao * (1. - shut);
  vec3 f0 = mix(vec3(.04), base, metal), E = diffuse(vW, N, sun) * fall;
  vec3 col = base * (1. - metal) * (E * open + bounce * shut * .12);
  vec3 nx = dFdx(N), ny = dFdy(N); // bevels thinner than a pixel get a wider lobe instead of sparkling
  float a = rough * rough * 1.5 + .004; a = sqrt(a * a + min(.16, .3 * (dot(nx, nx) + dot(ny, ny)))); vec3 R = reflect(-V, N), L;
  float soft = mix(1., .35 + .65 * sun, smoothstep(.1, .5, rough));
  if (spread > .01) {
    vec3 S = R3 * vec3(0., o.yz / max(rad, 1e-4)); L = vec3(0);
    for (int i = -3; i <= 3; i++) { float k = float(i) / 3.; L += studio(vW, reflect(-V, normalize(N + S * k * spread)), a + .05, soft) * (1. - .55 * k * k); }
    L /= 5.29;
  } else L = studio(vW, R, a, soft);
  vec4 c = rough * vec4(-1, -.0275, -.572, .022) + vec4(1, .0425, 1.04, -.04);
  float a4 = min(c.x * c.x, exp2(-9.28 * NV)) * c.x + c.y; vec2 ab = vec2(-1.04, 1.04) * a4 + c.zw;
  float so = clamp(pow(NV + open, exp2(-16. * rough - 1.)) - 1. + open, 0., 1.);
  L *= mix(1., fall, .75 * smoothstep(.15, .45, rough));
  L = mix(L, hitCol * E * .55, hit) * mix(so, 1., metal * .25);
  col += L * (f0 * ab.x + ab.y);
  float alpha = uMat.w * fade(vL);
  col *= uExposure;
  // Khronos PBR neutral: keeps plate colours true and rolls highlights off to white.
  float x = min(col.r, min(col.g, col.b)), off = x < .08 ? x - 6.25 * x * x : .04; col -= off;
  float peak = max(col.r, max(col.g, col.b));
  if (peak > .76) { float d = .24, np = 1. - d * d / (peak + d - .76); col *= np / peak; col = mix(col, vec3(np), 1. - 1. / (.15 * (peak - np) + 1.)); }
  col = mix(12.92 * col, 1.055 * pow(max(col, 0.), vec3(1. / 2.4)) - .055, step(.0031308, col));
  col += (hash(vec3(gl_FragCoord.xy, 1.)) - .5) / 255.;
  frag = vec4(clamp(col, 0., 1.) * alpha, alpha);
}`;

const DEPTH = `#version 300 es
precision highp float; in vec3 vL; ${FADE}
void main() { if (fade(vL) < .5) discard; }`;
const CONTACT = `#version 300 es
precision highp float; in vec3 vL, vW; uniform float uGround; ${FADE} out vec4 frag;
void main() { float h = max(0., vW.y - uGround); frag = vec4(exp(-h * 55.), exp(-h * 6.), 0, 1) * fade(vL); }`;
const QUAD = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.), 0, 1); }`;
const BLUR = `#version 300 es
precision highp float; uniform sampler2D uTex; uniform vec2 uStep; out vec4 frag;
void main() { vec4 c = vec4(0); float w = 0.; for (int i = -9; i <= 9; i++) { float f = float(i), g = exp(-f * f * .028); c += g * texture(uTex, gl_FragCoord.xy / 256. + uStep * f); w += g; } frag = c / w; }`;
const GROUND = `#version 300 es
precision highp float; in vec3 vW; uniform sampler2D uTex, uTex2; uniform vec4 uArea; uniform vec3 uView; out vec4 frag;
void main() {
  vec2 uv = (vW.xz - uArea.xy) / uArea.z * .5 + .5; uv.y = 1. - uv.y;
  float near = texture(uTex, uv).r, wide = texture(uTex2, uv).g, r = length(uv - .5) * 2.;
  float s = (1. - (1. - near * .8) * (1. - wide * .75)) * uView.x * smoothstep(1., .55, r);
  float p = uArea.w * pow(max(0., 1. - r * 1.35), 1.7) * (1. - s);
  vec2 e = gl_FragCoord.xy / uView.yz; float k = smoothstep(vec2(0), vec2(.1), e).y * smoothstep(1.05, .5, length((e - .5) * vec2(2, 1.7)));
  float d = (fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(.06711, .00584)))) - .5) / 255.;
  frag = vec4(vec3(max(0., p * k + d * step(.002, p * k))), s * k);
}`;
const VEIL = `#version 300 es
precision mediump float; out vec4 frag; void main() { frag = vec4(0); }`;

const SHADOW = 1024, SMALL = 256;

export class Renderer {
  meshes = new Map(); textures = new Map();
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'default' });
    if (!gl) throw new Error('WebGL2 is not available');
    this.canvas = canvas;
    this.setup();
  }

  setup() {
    const { gl } = this;
    this.meshes.clear(); this.textures.clear(); this.parallel = gl.getExtension('KHR_parallel_shader_compile');
    const program = (vert, frag) => {
      const p = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
        const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(p, s); gl.deleteShader(s);
      }
      gl.linkProgram(p);
      return { p, u: null };
    };
    this.programs = { main: program(VERT, MAIN), depth: program(VERT, DEPTH), contact: program(VERT, CONTACT), ground: program(VERT, GROUND), blur: program(QUAD, BLUR), veil: program(QUAD, VEIL) };
    const target = (size, format) => {
      const tex = gl.createTexture(), fb = gl.createFramebuffer(), depth = format === gl.DEPTH_COMPONENT24;
      gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, format, size, size);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      if (depth) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, depth ? gl.DEPTH_ATTACHMENT : gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { tex, fb };
    };
    this.shadow = target(SHADOW, gl.DEPTH_COMPONENT24);
    this.soft = [0, 1, 2].map(() => target(SMALL, gl.RGBA8));
    this.blank = this.texture('', 1, 1, () => {});
    this.vao = gl.createVertexArray();
    this.floor = this.upload({ v: new Float32Array([-1, 0, -1, 0, 1, 0, 1, 1, 0, -1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 1, -1, 0, 1, 0, 1, 0, 1]), i: new Uint32Array([0, 2, 1, 0, 3, 2]) });
    this.setTheme(this.theme ?? 'dark');
  }

  setTheme(theme) {
    this.theme = theme === 'light' ? 'light' : 'dark';
    const flat = (k) => new Float32Array(this.lights.flatMap((l) => l[k]));
    this.lights = LIGHTS[this.theme].map(([c, hw, hh, colour]) => {
      const n = unit(c.map((x, k) => x - AIM[k])), u = unit(cross([0, 1, 0], n)), v = cross(n, u);
      return { c, n, u, v, s: [hw, hh], i: colour };
    });
    this.studio = { uLC: flat('c'), uLN: flat('n'), uLU: flat('u'), uLV: flat('v'), uLI: flat('i') };
    this.studioSize = flat('s'); this.room = ROOM[this.theme];
  }

  /** False while the browser is still compiling shaders off the main thread. */
  ready() { return !this.parallel || Object.values(this.programs).every((p) => p.u || this.gl.getProgramParameter(p.p, this.parallel.COMPLETION_STATUS_KHR)); }

  use(name) {
    const { gl } = this, p = this.programs[name];
    if (!p.u) {
      if (!gl.getProgramParameter(p.p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`3D shader ${name}: ${gl.getProgramInfoLog(p.p) || gl.getAttachedShaders(p.p).map((s) => gl.getShaderInfoLog(s)).join('\n')}`);
      p.u = {};
      for (let k = gl.getProgramParameter(p.p, gl.ACTIVE_UNIFORMS) - 1; k >= 0; k--) {
        const n = gl.getActiveUniform(p.p, k).name.replace('[0]', ''); p.u[n] = gl.getUniformLocation(p.p, n);
      }
    }
    gl.useProgram(p.p);
    return p.u;
  }

  upload(data, old) {
    const { gl } = this, m = old ?? { vao: gl.createVertexArray(), vb: gl.createBuffer(), ib: gl.createBuffer() };
    gl.bindVertexArray(m.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.vb); gl.bufferData(gl.ARRAY_BUFFER, data.v, old ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.i, old ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    [[3, 0], [3, 12], [1, 24]].forEach(([size, offset], k) => { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, size, gl.FLOAT, false, 28, offset); });
    gl.bindVertexArray(null);
    m.n = data.i.length;
    return m;
  }
  /** A mesh built once per key. Pass a changing version to rebuild it in place. */
  mesh(key, make, version = 0) {
    let m = this.meshes.get(key);
    if (!m || m.version !== version) { m = this.upload(make(), m); m.version = version; this.meshes.set(key, m); }
    return m;
  }
  /** A texture drawn once per key with a 2D canvas: red is paint, green is a recess. The least recently used are dropped. */
  texture(key, w, h, draw) {
    const { gl } = this;
    let t = this.textures.get(key);
    if (t) { this.textures.delete(key); this.textures.set(key, t); return t; }
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#f00'; g.globalCompositeOperation = 'lighter';
    draw(g, w, h);
    t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, gl.RG, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) gl.texParameteri(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    this.textures.set(key, t);
    if (this.textures.size > 40) for (const [k, old] of this.textures) { if (k) { gl.deleteTexture(old); this.textures.delete(k); break; } }
    return t;
  }

  /** Draws { items, discs, root, camera, ground, veil }. An item is { mesh, m, col, mat, fade, decal, ink, rim, shadow }. */
  render({ items, discs = [], root, camera, points, ground, veil = 1 }) {
    const { gl, room } = this, { width, height } = this.canvas;
    if (gl.isContextLost()) return;
    const bind = (unit, tex) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); };
    const draw = (u, it) => {
      gl.uniformMatrix4fv(u.uM, false, it.m); gl.uniform4fv(u.uFade, it.fade ? [...it.fade, 1] : [0, 0, 0, 0]);
      gl.bindVertexArray(it.mesh.vao); gl.drawElements(gl.TRIANGLES, it.mesh.n, gl.UNSIGNED_INT, 0);
    };
    let c = [0, 0, 0]; for (const p of points) c = c.map((x, k) => x + p[k] / points.length);
    const size = Math.max(...points.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]))) * 1.08;
    const solid = items.filter((it) => it.shadow !== false);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.depthMask(true);

    // What the key light sees
    const key = this.lights[0], sun = mul(ortho(size, size, 0, size * 2.4), look(c.map((x, k) => x + key.n[k] * size * 1.2), key.u, key.v, key.n));
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow.fb); gl.viewport(0, 0, SHADOW, SHADOW); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
    let u = this.use('depth');
    gl.uniformMatrix4fv(u.uRoot, false, root); gl.uniformMatrix4fv(u.uVP, false, sun);
    for (const it of solid) draw(u, it);
    gl.disable(gl.POLYGON_OFFSET_FILL);

    // Contact shadow: height above the ground seen from above, blurred twice
    const area = size * 1.9;
    if (ground !== undefined) {
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.viewport(0, 0, SMALL, SMALL); gl.clearColor(0, 0, 0, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.soft[0].fb); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND); gl.blendEquation(gl.MAX);
      u = this.use('contact');
      gl.uniformMatrix4fv(u.uRoot, false, root); gl.uniform1f(u.uGround, ground);
      gl.uniformMatrix4fv(u.uVP, false, mul(ortho(area, area, 0, 4), look([c[0], ground + 2, c[2]], [1, 0, 0], [0, 0, -1], [0, 1, 0])));
      for (const it of solid) draw(u, it);
      gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);
      u = this.use('blur'); gl.uniform1i(u.uTex, 0); gl.bindVertexArray(this.vao);
      const pass = (from, to, x, y) => { gl.bindFramebuffer(gl.FRAMEBUFFER, this.soft[to].fb); bind(0, this.soft[from].tex); gl.uniform2f(u.uStep, x / SMALL, y / SMALL); gl.drawArrays(gl.TRIANGLES, 0, 3); };
      pass(0, 1, 0.7, 0); pass(1, 0, 0, 0.7); pass(0, 1, 2.6, 0); pass(1, 2, 0, 2.6);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, width, height); gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (ground !== undefined) {
      u = this.use('ground'); gl.depthMask(false);
      bind(0, this.soft[0].tex); bind(1, this.soft[2].tex); gl.uniform1i(u.uTex, 0); gl.uniform1i(u.uTex2, 1);
      gl.uniformMatrix4fv(u.uRoot, false, place(c[0], ground, c[2], area)); gl.uniformMatrix4fv(u.uVP, false, camera.vp);
      gl.uniform4f(u.uArea, c[0], c[2], area, room.pool); gl.uniform3f(u.uView, room.shade, width, height);
      draw(u, { mesh: this.floor, m: place() });
      gl.depthMask(true);
    }

    u = this.use('main');
    for (const [k, v] of Object.entries(this.studio)) gl.uniform3fv(u[k], v);
    gl.uniform2fv(u.uLS, this.studioSize); gl.uniform3fv(u.uSky, room.sky); gl.uniform1f(u.uExposure, room.exposure);
    gl.uniformMatrix4fv(u.uRoot, false, root); gl.uniformMatrix4fv(u.uVP, false, camera.vp); gl.uniformMatrix4fv(u.uSun, false, sun); gl.uniform3fv(u.uEye, camera.eye);
    gl.uniform4f(u.uMood, ...c, 1 / size); gl.uniform1i(u.uTex, 0); gl.uniform1i(u.uTex2, 1); gl.uniform1i(u.uShadow, 2); bind(2, this.shadow.tex);
    const used = discs.slice(0, 14);
    gl.uniform1i(u.uDiscs, used.length);
    if (used.length) { gl.uniform4fv(u.uDisc, used.flatMap((d) => [d.x, d.r, d.side, d.hub ?? 0])); gl.uniform3fv(u.uDiscCol, used.flatMap((d) => d.col)); }
    for (const it of items) {
      const { col, mat, decal, rim } = it;
      gl.uniform3fv(u.uCol, col); gl.uniform4f(u.uMat, mat[0], mat[1], mat[2] ?? 0, it.alpha ?? 1);
      gl.uniform4f(u.uDec, decal?.mode ?? 0, decal?.sx ?? 0, decal?.sy ?? 0, decal?.paint ?? 1); gl.uniform3fv(u.uInk, it.ink ?? [0.8, 0.8, 0.78]);
      gl.uniform4f(u.uRim, ...(rim ? [rim.at, rim.half, rim.r, 1] : [0, 0, 0, 0]));
      bind(0, decal?.tex ?? this.blank); bind(1, rim?.tex ?? this.blank);
      draw(u, it);
    }
    gl.depthMask(true);
    if (veil < 1) { // fades the whole picture evenly
      this.use('veil'); gl.disable(gl.DEPTH_TEST); gl.blendColor(0, 0, 0, veil); gl.blendFunc(gl.ZERO, gl.CONSTANT_ALPHA);
      gl.bindVertexArray(this.vao); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.DEPTH_TEST);
    }
    gl.bindVertexArray(null);
  }

  destroy() {
    const { gl } = this;
    for (const m of [...this.meshes.values(), this.floor]) { gl.deleteVertexArray(m.vao); gl.deleteBuffer(m.vb); gl.deleteBuffer(m.ib); }
    for (const t of this.textures.values()) gl.deleteTexture(t);
    for (const t of [this.shadow, ...this.soft]) { gl.deleteFramebuffer(t.fb); gl.deleteTexture(t.tex); }
    for (const p of Object.values(this.programs)) gl.deleteProgram(p.p);
    this.meshes.clear(); this.textures.clear();
  }
}
