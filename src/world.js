// One stream of light that takes a new shape for every page, seen through liquid glass panels.
// The panels are drawn here, from the position of the page's own elements, so that they can bend the scene, merge.
import * as THREE from 'three';
import { createMetal } from './metal.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const PLATES = [[25, 0.225, 0.066], [20, 0.225, 0.056], [15, 0.225, 0.046], [10, 0.225, 0.036], [5, 0.115, 0.03], [2.5, 0.095, 0.022], [1.25, 0.078, 0.017]];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), damp = (a, b, r, dt) => a + (b - a) * (1 - Math.exp(-r * dt)), ease = (t) => t * t * (3 - 2 * t), TAU = Math.PI * 2, rnd = Math.random;
export function platesFor(kg, bar = 20) { let side = Math.max(0, (kg - bar) / 2); const out = []; for (const [w] of PLATES) while (side >= w - 0.001 && out.length < 7) { out.push(w); side -= w; } return out; }
/** sky, glow near the ground, glass tint, then the three colours of the stream */
export const LOOK = {
  today: ['#0a1120', '#7a2a1c', '#1d1720', '#ff4f36', '#ffae3b', '#fff0d2'], train: ['#0d0d16', '#6d1531', '#20131b', '#ff2f58', '#ff7d4a', '#ffe0d0'], fuel: ['#041319', '#0d6470', '#0a2429', '#16c9d6', '#79efcb', '#effff9'],
  progress: ['#070d20', '#1c479c', '#101b33', '#3f7dff', '#ffb648', '#fff2d2'],
};
const FIT = { today: [4.35, 2.7, 0.3], moon: [4.35, 2.7, 0.3], home: [4.35, 2.7, 0.3], stack: [3.1, 2.75, 0.14], mat: [3.3, 2.3, 0.42], bar: [4.1, 2.5, 0.16], db: [3.1, 2.4, 0.3], body: [3.1, 2.6, 0], fuel: [4.6, 2.5, 0.08], progress: [4.4, 2.75, 0.24], rest: [4.1, 3.1, 0.1] };
const N = 56, S = 180, GAP = 1.52;

export function createWorld(canvas) {
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); renderer.autoClear = true;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80), C = (c) => new THREE.Color(c);
  const now = LOOK.today.map(C), goal = LOOK.today.map(C);
  /* Reflections for the metal: softboxes in a dark room */
  const mirror = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const reflect = () => { const room = new THREE.Scene(), panel = (w, h, x, y, z, c, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: C(c).multiplyScalar(k), side: 2 })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
    room.add(new THREE.Mesh(new THREE.SphereGeometry(20), new THREE.MeshBasicMaterial({ color: '#10131a', side: THREE.BackSide }))); panel(8, 1.6, 0, 7, 3, '#ffffff', 9); panel(0.8, 9, -8, 1, 3, '#cfe4ff', 8); panel(0.8, 9, 8, 0, 2, '#ffe1c8', 8); panel(7, 0.6, 0, -5, 5, '#ffffff', 1.6); panel(4, 4, 3, 2, -9, '#ffffff', 1.4);
    scene.environment = new THREE.PMREMGenerator(renderer).fromScene(room, 0.012).texture; scene.environmentIntensity = 1.35; new THREE.CubeCamera(0.1, 50, mirror).update(renderer, room); };
  reflect(); canvas.addEventListener('webglcontextrestored', () => { reflect(); wake(); }); // a phone may drop the graphics while the app is in the background, and the reflections with them
  const lampA = new THREE.PointLight('#fff', 11, 0, 1.6), lampB = new THREE.PointLight('#fff', 9, 0, 1.6); lampA.position.set(-2.4, 1.6, 1.6); lampB.position.set(2.4, -0.5, 1.4); scene.add(lampA, lampB);

  /* Sky */
  const sky = new THREE.Mesh(new THREE.SphereGeometry(40, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { a: { value: now[0] }, b: { value: now[1] }, t: { value: 0 } }, vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform vec3 a,b;uniform float t;varying vec3 d;void main(){vec3 n=normalize(d);float h=n.y+.05*sin(n.x*5.+t*.15)+.03*sin(n.x*11.-t*.1);float g=exp(-pow(abs(h+.09)*4.6,1.4));gl_FragColor=vec4(mix(a,b,g*.62)*(1.-.5*smoothstep(-.1,-.7,h)),1.);}' })); sky.renderOrder = -5; scene.add(sky);

  /* The stream: ribbons whose points come from two textures, the shape it had and the shape it is taking */
  const blank = () => { const t = new THREE.DataTexture(new Float32Array(N * S * 4), S, N, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
  const from = blank(), into = blank(), U = { A: { value: from }, B: { value: into }, m: { value: 1 }, t: { value: 0 }, c0: { value: now[3] }, c1: { value: now[4] }, c2: { value: now[5] }, cut: { value: 1 }, size: { value: 1 }, open: { value: 0 }, kick: { value: 0 }, dim: { value: 1 }, wide: { value: 0.03 } };
  const strip = new THREE.InstancedBufferGeometry(); { const p = [], ix = []; for (let i = 0; i < S; i++) { p.push(i, -1, 0, i, 1, 0); if (i < S - 1) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } } strip.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); strip.setIndex(ix); strip.instanceCount = N; strip.setAttribute('id', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: N }, (_, i) => i)), 1)); }
  const vert = `precision highp float;uniform sampler2D A,B;uniform float m,t,size,kick,wide;attribute float id;varying float u,v,lit,s;
    float h(float n){return fract(sin(n*91.7)*4375.5);}
    vec4 at(int i){ivec2 c=ivec2(clamp(i,0,${S - 1}),int(id));float q=clamp(m*1.35-(id/55.)*.35,0.,1.);q=q*q*q*(q*(q*6.-15.)+10.);vec4 a=texelFetch(A,c,0),b=texelFetch(B,c,0),p=mix(a,b,q);float w=float(i)/${S - 1}.;
      float sw=sin(q*3.14159265);sw*=sw;p.xyz+=sw*.34*vec3(sin(w*5.+id*.09),cos(w*4.+id*.07),sin(w*3.5+id*.11));
      p.xyz*=size;p.xyz+=(.012+kick*.07)*vec3(sin(w*14.+id*1.7+t*1.6),sin(w*11.+id*2.3-t*1.3),cos(w*13.+id*1.1+t));return p;}
    void main(){int i=int(position.x);vec4 p=at(i),a=at(i-1),b=at(i+1);vec4 P=modelViewMatrix*vec4(p.xyz,1.),Q=modelViewMatrix*vec4(a.xyz,1.),R=modelViewMatrix*vec4(b.xyz,1.);vec2 d=R.xy-Q.xy;d=length(d)>1e-5?normalize(d):vec2(1.,0.);
      P.xy+=vec2(-d.y,d.x)*position.y*wide*(.55+.9*h(id+7.));u=position.x/${S - 1}.;v=position.y;lit=p.w;s=id/${N - 1}.;gl_Position=projectionMatrix*P;}`;
  const frag = `precision highp float;uniform vec3 c0,c1,c2;uniform float t,cut,open,dim,kick;varying float u,v,lit,s;float h(float n){return fract(sin(n*91.7)*4375.5);}
    void main(){if(u>cut)discard;float r=h(floor(s*${N - 1}.+.5));float e=fract(u*(1.+floor(r*2.))-t*(.09+r*.12)-r*5.);float go=pow(e,7.);float x=exp(-v*v*9.)-.0001;float hot=exp(-v*v*70.);
      vec3 c=s<.5?mix(c0,c1,smoothstep(0.,1.,s*2.)):mix(c1,c2,smoothstep(0.,1.,s*2.-1.));c=mix(c,c1,.35*sin(u*6.283+s*4.)*.5+.17);
      float k=(.05+lit*(.34+go*2.6+kick*1.2))*mix(1.,smoothstep(0.,.16,u)*smoothstep(1.,.84,u),open);float g=dot(c,vec3(.33));c=mix(vec3(g)*vec3(.7,.85,1.),c,smoothstep(0.,.35,lit));
      gl_FragColor=vec4((c*x*1.1+mix(c,vec3(1.),.22+.4*go)*hot*(.5+go))*k*dim,1.);}`;
  const beam = (o) => new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: { ...U, dim: { value: o } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const stream = new THREE.Group(), body = new THREE.Mesh(strip, beam(0.95)); body.frustumCulled = false; body.renderOrder = 4; stream.add(body); scene.add(stream);
  const tide = new THREE.DataTexture(new Float32Array(N * S * 4), S, N, THREE.RGBAFormat, THREE.FloatType), run = { value: 0 }; let push = 0;
  for (let s = 0; s < N; s++) for (let i = 0; i < S; i++) { const k = s / N, w = i / (S - 1), x = -7.5 + w * 15, g = s % 3; tide.image.data.set([x, -2.1 + Math.sin(x * 0.55 + g * 0.9) * 0.95 + x * 0.16 + (k - 0.5) * (0.5 + 0.9 * Math.abs(Math.sin(x * 0.4 + g))) + g * 0.25, -2.2 + Math.cos(x * 0.5 + g) * 0.9, 0.5], (s * S + i) * 4); } tide.needsUpdate = true;
  const drift = new THREE.Mesh(strip, new THREE.ShaderMaterial({ ...{ vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }, uniforms: { ...U, A: { value: tide }, B: { value: tide }, m: { value: 1 }, size: { value: 1 }, cut: { value: 1 }, open: { value: 1 }, t: run, dim: { value: 0.55 }, wide: { value: 0.05 } } })); drift.frustumCulled = false; drift.renderOrder = 3; scene.add(drift);

  /* What each shape is. s is the ribbon, u how far along it; the fourth number is how brightly it is lit */
  let done = [], day = 0, pour = 0, line = [0.5, 0.5], spot = 1, seen = null, pick = () => {};
  /** Height of the graph at u, eased between points so that it never swings past a real value */
  /** A smooth line through every entry that never swings past one */
  const heightAt = (u) => { const n = line.length - 1, x = u * n, i = Math.min(n - 1, Math.floor(x)), f = x - i, rise = (j) => (j < 0 || j >= n ? 0 : line[j + 1] - line[j]), lean = (j) => { const a = rise(j - 1), b = rise(j); return a * b > 0 ? 2 * a * b / (a + b) : 0; }, g = f * f, h = g * f; return line[i] * (2 * h - 3 * g + 1) + lean(i) * (h - 2 * g + f) + line[i + 1] * (3 * g - 2 * h) + lean(i + 1) * (h - g); }, LOW = -0.86, TALL = 1.62, HALF = 1.95, OVER = 0.2;
  const SHAPES = {
    today: (s, u) => { const d = Math.floor(s / 8), k = s % 8, a = u * TAU + d * 0.6, r = 1.02 + d * 0.172 + (k - 3.5) * 0.011, q = 1.2 + Math.sin(d * 1.3) * 0.1, y = Math.sin(a) * r, z = (k % 3 - 1) * 0.022; return [Math.cos(a) * r, y * Math.cos(q) - z + Math.cos(a) * r * 0.1, -y * Math.sin(q), done[d] ? 1 : d === day ? 0.24 : 0]; },
    bar: (s, u) => { const side = s < N / 2 ? -1 : 1, k = (s % (N / 2)) / (N / 2), a = k * TAU, w = u - 0.45; return [side * (1.22 + (k - 0.5) * 0.2 + w * w * 1.7), w * 2.2 + Math.sin(a) * 0.3 - 0.05, -0.35 - w * w * 5 + Math.cos(a) * 0.4, 0.75]; },
    db: (s, u) => { const k = s / N, a = u * TAU * 1.5 + k * 1.3, r = 0.95 + k * 0.55; return [Math.cos(a) * r, (u - 0.5) * 2.2 + (k - 0.5) * 0.4, Math.sin(a) * r, 0.75]; },
    body: (s, u) => { const side = s % 2 ? 1 : -1, k = Math.floor(s / 2) / 28, a = u * TAU; return [side * 0.72 + Math.cos(a) * (0.5 + k * 0.3), -0.45 + Math.sin(a) * (0.5 + k * 0.3), Math.sin(a * 2 + k * 5) * 0.25, 0.75]; },
    stack: (s, u) => { const side = s % 2 ? 1 : -1, k = Math.floor(s / 2) / 28, a = u * TAU * 1.1 + k * 0.9, r = 0.92 + k * 0.42; return [side * (0.25 + Math.abs(Math.cos(a)) * r * 0.9), (u - 0.5) * 2.5 + (k - 0.5) * 0.3, Math.sin(a) * r - 0.2, 0.7]; },
    mat: (s, u) => { const k = s / N, a = u * TAU + k * 0.5, r = 1.25 + (k - 0.5) * 0.5; return [Math.cos(a) * r, -0.42 + Math.sin(a * 2 + k * 2) * 0.09 + (k - 0.5) * 0.12, Math.sin(a) * r * 0.85, 0.7]; },
    rest: (s, u) => { const a = Math.PI / 2 - u * TAU, r = 1.32 + ((s % 14) - 6.5) * 0.018; return [Math.cos(a) * r, Math.sin(a) * r, (Math.floor(s / 14) - 1.5) * 0.05 + 0.5, 0.42]; },
    fuel: (s, u) => { const o = s % 3, k = Math.floor(s / 3) / 19, X = (o - 1) * GAP, r = 0.66 + k * 0.09, orbit = (v, turns) => { const a = v * TAU * turns + k * TAU; const c = (k * 19 + 0.5) / 20, q = Math.sqrt(1 - c * c), f = k * 19 * 2.4 + o, nx = Math.cos(f) * q, ny = c, nz = Math.sin(f) * q, l = Math.hypot(nz, nx) || 1, ux = nz / l, uz = -nx / l, vx = ny * uz, vy = nz * ux - nx * uz, vz = -ny * ux, C1 = Math.cos(a) * r, S1 = Math.sin(a) * r; return [X + ux * C1 + vx * S1, vy * S1, uz * C1 + vz * S1]; };
      if (o !== pour) return [...orbit(u, 1), 0.34]; if (u > 0.45) { const f = (u - 0.45) / 0.55, p = 0.2 + f * 2.5, a = k * TAU + f * 6; return [X + Math.cos(a) * Math.sin(p) * r, Math.cos(p) * r, Math.sin(a) * Math.sin(p) * r, 0.72 * (1 - f * 0.4)]; }
      const f = u / 0.45, a = k * TAU + f * 3 - 3, n = 0.3 - 0.17 * ease(f); return [X + Math.cos(a) * n + 2.4 * (1 - f) ** 2.2, 0.65 + 0.7 * (1 - f ** 1.6), Math.sin(a) * n, 0.85]; },
    /* A graph: a bright bundle along the top, and a slope of light running down from it towards you */
    /* one bright line over the pillars, and a ring of light round their feet */
    progress: (s, u) => { if (s >= 42) { const k = (s - 48.5) / 14; return [(u - 0.5) * HALF * 2.1, LOW + heightAt(clamp((u - 0.5) * 1.05 + 0.5)) * TALL + OVER + k * 0.05, k * 0.05, 0.8]; } const k = s % 21 / 20, a = u * TAU + k * 0.8, o = s < 21 ? 0 : 1; return [Math.cos(a) * (1.98 + k * 0.16 + o * 0.1), LOW - 0.03 + Math.sin(a * 2 + k * 4) * 0.02, Math.sin(a) * (0.5 + k * 0.2 + o * 0.22), o ? 0.16 : 0.42]; },
  };
  SHAPES.moon = SHAPES.home = SHAPES.today;
  let sort = 'today', shape = '', morph = 1, openWant = 0;
  function form(name, jump = false) {
    const a = from.image.data, b = into.image.data;
    if (shape && morph > 0) for (let s = 0; s < N; s++) { let q = clamp(morph * 1.35 - s / 55 * 0.35); q = q * q * q * (q * (q * 6 - 15) + 10); const sw = Math.sin(q * Math.PI) ** 2 * 0.34; for (let i = 0; i < S; i++) { const j = (s * S + i) * 4, v = i / (S - 1); for (let c = 0; c < 4; c++) a[j + c] += (b[j + c] - a[j + c]) * q; a[j] += sw * Math.sin(v * 5 + s * 0.09); a[j + 1] += sw * Math.cos(v * 4 + s * 0.07); a[j + 2] += sw * Math.sin(v * 3.5 + s * 0.11); } }
    for (let s = 0; s < N; s++) for (let i = 0; i < S; i++) b.set(SHAPES[name](s, i / (S - 1)), (s * S + i) * 4);
    if (!shape || jump) { a.set(b); morph = 1; } else morph = 0; from.needsUpdate = into.needsUpdate = true; shape = name; openWant = ['bar', 'db', 'stack', 'fuel'].includes(name) ? 1 : 0; if (jump) U.open.value = openWant;
  }

  /* Things made of metal, rubber and water */
  const P = (color, roughness, more = {}) => new THREE.MeshPhysicalMaterial({ color, roughness, ...more }), add = (g, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
  const tex = (n, draw) => { const c = document.createElement('canvas'); c.width = c.height = n; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; return t; };
  const lathe = (p, n = 96) => new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), n), rod = (r, l, n = 48) => new THREE.CylinderGeometry(r, r, l, n).rotateZ(Math.PI / 2);
  const chrome = P('#eef1f5', 0.09, { metalness: 1, envMapIntensity: 1.25 }), satin = P('#c8ccd2', 0.32, { metalness: 1 }), rubber = P('#17181c', 0.36, { clearcoat: 0.5, clearcoatRoughness: 0.3 });
  const things = {}, thing = (name) => { const g = new THREE.Group(); g.visible = false; scene.add(g); things[name] = { g, k: 0 }; return g; };
  { const g = thing('today'), o = new THREE.Group(); g.add(o); o.position.y = -0.12; o.scale.setScalar(0.98); const r = 0.56, pts = [[0, -0.5]]; for (let i = 0; i <= 60; i++) { const a = -1.1 + i / 60 * (Math.PI / 2 + 1.1); pts.push([Math.cos(a) * r, Math.sin(a) * r]); } pts[1][1] = -0.5; add(o, lathe(pts, 128), chrome);
    add(o, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-0.27, 0.34, 0], [-0.4, 0.62, 0], [-0.36, 0.86, 0], [-0.17, 0.99, 0], [0.17, 0.99, 0], [0.36, 0.86, 0], [0.4, 0.62, 0], [0.27, 0.34, 0]].map((p) => new THREE.Vector3(...p))), 120, 0.082, 32), chrome); }
  /* Rest days: a crescent moon with two small ones in tow */
  const moon = new THREE.Group(), specks = []; { const g = thing('moon'); g.add(moon); moon.rotation.z = 0.42; const A = 220, B = 72, p = [], ix = [];
    for (let i = 0; i <= A; i++) { const t = Math.sin((i / A - 0.5) * Math.PI), a = Math.PI + t * 2.35, tip = clamp((Math.abs(t) - 0.955) / 0.045), thick = Math.hypot(0.33 * Math.max(0, 1 - Math.abs(t) ** 2.1) ** 0.8, 0.062) * Math.sqrt(1 - tip * tip) + 0.0005, R0 = 0.56 + 0.06 * t * t; for (let j = 0; j <= B; j++) { const q = j / B * TAU, rr = R0 + Math.cos(q) * thick * 0.92; p.push(Math.cos(a) * rr, Math.sin(a) * rr, Math.sin(q) * thick); if (i < A && j < B) { const k = i * (B + 1) + j; ix.push(k, k + 1, k + B + 1, k + 1, k + B + 2, k + B + 1); } } }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setIndex(ix); geo.computeVertexNormals(); { const n = geo.attributes.normal; for (let i = 0; i <= A; i++) { const a = i * (B + 1), z = a + B, v = [0, 1, 2].map((k) => n.array[a * 3 + k] + n.array[z * 3 + k]), l = Math.hypot(...v) || 1; for (const k of [a, z]) n.setXYZ(k, v[0] / l, v[1] / l, v[2] / l); } } geo.translate(0.16, 0, 0); add(moon, geo, chrome); 
    for (const [q, x, y, z] of [[0.085, 0.36, 0.2, 0.1], [0.05, 0.42, -0.02, -0.05]]) { const o = add(g, new THREE.SphereGeometry(q, 48, 32), chrome, x, y, z); specks.push([o, x, y]); } }
  /* Home days: a plain metal house, just walls, a roof and a door */
  const house = new THREE.Group(); { thing('home').add(house); house.scale.setScalar(1.25);
    /** A flat outline with its corners rounded by r, given depth and soft edges */
    const soft = (pts, r, depth, edge) => { const s = new THREE.Shape(), V = pts.map(([x, y]) => new THREE.Vector2(x, y)), n = V.length; V.forEach((p, i) => { const to = (q) => q.clone().sub(p).setLength(r).add(p), a = to(V[(i + n - 1) % n]), b = to(V[(i + 1) % n]); s[i ? 'lineTo' : 'moveTo'](a.x, a.y); s.quadraticCurveTo(p.x, p.y, b.x, b.y); }); s.closePath();
      const g = new THREE.ExtrudeGeometry(s, { depth, curveSegments: 24, bevelEnabled: true, bevelThickness: edge, bevelSize: edge, bevelSegments: 16 }); g.deleteAttribute('uv'); g.deleteAttribute('normal'); const m = mergeVertices(g, 1e-4); m.computeVertexNormals(); return m; };
    add(house, new RoundedBoxGeometry(0.82, 0.6, 0.64, 16, 0.12), satin, 0, -0.24); add(house, soft([[-0.4, 0.04], [0.4, 0.04], [0, 0.39]], 0.1, 0.6, 0.075), chrome, 0, 0.05, -0.3); add(house, soft([[-0.075, -0.145], [0.075, -0.145], [0.075, 0.145], [-0.075, 0.145]], 0.055, 0.02, 0.022), P('#14161b', 0.12, { clearcoat: 1 }), 0, -0.345, 0.295); }
  /* Cables and machines: a stack of plates between two rods, lifted by a cable */
  const lifted = new THREE.Group(), slabs = []; let picked = 4; { const g = thing('stack'), o = new THREE.Group(); g.add(o); o.name = 'turn'; o.scale.setScalar(1.12); const box = (x, y, z, q = 0.02) => new RoundedBoxGeometry(x, y, z, 6, q); add(o, box(1.02, 0.09, 0.46, 0.03), rubber, 0, -1.02); add(o, box(1.02, 0.09, 0.3, 0.03), rubber, 0, 1.02); for (const x of [-0.3, 0.3]) add(o, new THREE.CylinderGeometry(0.024, 0.024, 2, 40), chrome, x); o.add(lifted);
    for (let i = 0; i < 12; i++) { const m = new THREE.Group(); add(m, box(0.8, 0.078, 0.36, 0.016), rubber); add(m, box(0.16, 0.03, 0.012, 0.005), satin, 0, 0, 0.181); slabs.push(m); o.add(m); } 
    add(lifted, box(0.8, 0.05, 0.36, 0.016), satin, 0, 0.04); add(lifted, new THREE.TorusGeometry(0.05, 0.015, 20, 40), chrome, 0, 0.115); const line = add(lifted, new THREE.CylinderGeometry(0.009, 0.009, 1, 12).translate(0, 0.5, 0), satin, 0, 0.16); line.name = 'cable'; const pin = new THREE.Group(); pin.name = 'pin'; o.add(pin); add(pin, new THREE.CylinderGeometry(0.012, 0.012, 0.16, 20).rotateX(Math.PI / 2), chrome, 0, 0, 0.23); add(pin, new THREE.SphereGeometry(0.042, 32, 24), P('#ff7d4a', 0.25, { clearcoat: 1 }), 0, 0, 0.32);
    add(o, new THREE.TorusGeometry(0.13, 0.03, 24, 80), chrome, 0, 1.15); add(o, new THREE.CylinderGeometry(0.05, 0.05, 0.08, 40).rotateX(Math.PI / 2), satin, 0, 1.15); }
  /* Floor work: a mat, half unrolled */
  { const g = thing('mat'), o = new THREE.Group(); g.add(o); o.position.set(-0.25, -0.12, 0); const T = 0.05, turns = 4.2, line = [], n = 420, r1 = 0.13 + T * 1.06 * turns, tail = 1.35;
    for (let i = 0; i <= n; i++) { const a = i / n * turns * TAU, q = 0.13 + T * 1.06 * a / TAU, th = -Math.PI / 2 - turns * TAU + a; line.push([Math.cos(th) * q, Math.sin(th) * q]); } for (let i = 1; i <= 60; i++) line.push([i / 60 * tail, -r1 + 0.012 * Math.sin(i / 60 * 5)]);
    const p = [], ix = [], WD = 0.72, edge = []; line.forEach(([x, y], i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l * T / 2, ny = (b[0] - a[0]) / l * T / 2; edge.push([x + nx, y + ny, x - nx, y - ny]); });
    const quad = (a, b, c, d) => { const k = p.length / 3; p.push(...a, ...b, ...c, ...d); ix.push(k, k + 1, k + 2, k, k + 2, k + 3); };
    const face = (f) => { const k = p.length / 3; edge.forEach((e, i) => { p.push(...f(e)[0], ...f(e)[1]); if (i) { const j = k + i * 2; ix.push(j - 2, j - 1, j, j - 1, j + 1, j); } }); };
    face((e) => [[e[0], e[1], WD], [e[0], e[1], -WD]]); face((e) => [[e[2], e[3], -WD], [e[2], e[3], WD]]); face((e) => [[e[2], e[3], WD], [e[0], e[1], WD]]); face((e) => [[e[0], e[1], -WD], [e[2], e[3], -WD]]); { const e = edge.at(-1); quad([e[0], e[1], WD], [e[2], e[3], WD], [e[2], e[3], -WD], [e[0], e[1], -WD]); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setIndex(ix); geo.computeVertexNormals(); add(o, geo, P('#c8405a', 0.5, { side: THREE.DoubleSide, clearcoat: 0.35, clearcoatRoughness: 0.5 })); }
  const bar = new THREE.Group(); thing('bar').add(bar); bar.scale.setScalar(1.72); add(bar, rod(0.0145, 1.31), satin);
  for (const s of [-1, 1]) { add(bar, rod(0.036, 0.022, 64), chrome, s * 0.655); add(bar, rod(0.025, 0.425, 64), chrome, s * 0.875); }
  const redraw = [], faces = new Map(), letter = (g, text, px, w = 700) => { g.font = `${w} ${px}px "Unbounded Variable", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; };
  function face(kg) {
    if (faces.has(kg)) return faces.get(kg);
    const draw = (g) => { g.fillStyle = '#17181c'; g.fillRect(0, 0, 1024, 1024); const ring = (r, w, c) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(512, 512, r, 0, 7); g.stroke(); }; ring(486, 26, '#e9ecf1'); ring(230, 10, '#060608'); g.fillStyle = '#f2f4f7'; letter(g, '', 118); for (const turn of [0, Math.PI]) { const word = `${kg} KG`, w = [...word].map((c) => g.measureText(c).width + 6), all = w.reduce((a, b) => a + b, 0); let at = -all / 2; [...word].forEach((c, i) => { g.save(); g.translate(512, 512); g.rotate(turn + (at + w[i] / 2) / 350); g.translate(0, -350); g.fillText(c, 0, 0); g.restore(); at += w[i]; }); } };
    const map = tex(1024, draw), m = P('#ffffff', 0.38, { map, clearcoat: 0.5, clearcoatRoughness: 0.3 }); redraw.push(() => { draw(map.image.getContext('2d')); map.needsUpdate = true; }); faces.set(kg, m); return m;
  }
  function plate(kg) { const [, r, w] = PLATES.find((p) => p[0] === kg), h = w / 2, c = Math.min(0.008, h * 0.6), o = new THREE.Group(); add(o, lathe([[r - 0.004, -h], [r, -h + c], [r, h - c], [r - 0.004, h]], 128).rotateZ(Math.PI / 2), rubber); for (const s of [-1, 1]) { add(o, new THREE.RingGeometry(0.0255, r - 0.003, 128).rotateY(s * Math.PI / 2), face(kg), s * h); add(o, new THREE.RingGeometry(0.0255, kg >= 10 ? 0.045 : 0.034, 64).rotateY(s * Math.PI / 2), chrome, s * (h + 0.0008)); } return o; }
  const loaded = new Map(); let mark, bell = 8;
  { const g = thing('db'), hex = new THREE.Shape(); for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; hex[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 0.4, Math.sin(a) * 0.4); } hex.closePath(); const head = new THREE.ExtrudeGeometry(hex, { depth: 0.4, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.07, bevelSegments: 8 }).translate(0, 0, -0.2).rotateY(Math.PI / 2);
    mark = tex(256, () => {}); redraw.push(() => { const c = mark.image.getContext('2d'); c.clearRect(0, 0, 256, 256); c.fillStyle = '#f2f4f7'; letter(c, '', String(bell).length > 2 ? 78 : 104); c.fillText(String(bell), 128, 116); letter(c, '', 34, 600); c.fillText('KG', 128, 196); mark.needsUpdate = true; });
    const tag = P('#ffffff', 0.4, { map: mark, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }), o = new THREE.Group(); g.add(o); add(o, lathe([[0.085, -0.4], [0.1, -0.2], [0.112, 0], [0.1, 0.2], [0.085, 0.4]]).rotateZ(Math.PI / 2), chrome); for (const s of [-1, 1]) { add(o, head, rubber, s * 0.66); add(o, new THREE.PlaneGeometry(0.58, 0.58).rotateY(s * Math.PI / 2), tag, s * 0.932); add(o, rod(0.15, 0.03), chrome, s * 0.385); } }
  { const g = thing('body'), ash = P('#e2b382', 0.35, { clearcoat: 0.6 }), band = P('#d9dde3', 0.8); for (const s of [-1, 1]) { const p = new THREE.Group(); p.position.set(s * 0.72, 3, 0); add(p, new THREE.TorusGeometry(0.36, 0.06, 32, 128), ash, 0, -3.45, 0); add(p, new RoundedBoxGeometry(0.13, 3.1, 0.012, 1, 0.004), band, 0, -1.5, 0); add(p, new RoundedBoxGeometry(0.17, 0.16, 0.06, 2, 0.01), chrome, 0, -2.6, 0); g.add(p); } }
  /* Three glass balls for water, calories and protein. Each fills towards its own goal */
  const vessels = [[null, null], ['#ff8a2b', '#ffd591'], ['#ff4d6d', '#ffb4b0']].map(([a, b], i) => {
    const f = { level: { value: 0 }, slosh: { value: 0 }, t: U.t, c0: a ? { value: C(a) } : U.c0, c1: b ? { value: C(b) } : U.c1 }, g = new THREE.Group(); (things.fuel?.g ?? thing('fuel')).add(g); g.position.x = (i - 1) * GAP; g.scale.setScalar(0.66);
    const v = 'varying vec3 p,n,e;void main(){p=position;vec4 m=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;e=-m.xyz;gl_Position=projectionMatrix*m;}', wave = 'float top=mix(-.86,.8,level)+(.02+slosh*.12)*sin(p.x*4.+t*3.)+(.015+slosh*.08)*cos(p.z*5.-t*2.4);if(p.y>top||level<.01)discard;', head = 'uniform float level,t,slosh;uniform vec3 c0,c1;varying vec3 p,n,e;', ball = new THREE.SphereGeometry(0.86, 72, 54);
    add(g, ball, new THREE.ShaderMaterial({ uniforms: f, side: THREE.BackSide, vertexShader: v, fragmentShader: `${head}void main(){${wave}gl_FragColor=vec4(mix(c0,c1,.55+.4*p.z)*(.62+.2*sin(length(p.xz)*16.-t*4.)*(.15+slosh)),1.);}` })).renderOrder = 1;
    add(g, ball, new THREE.ShaderMaterial({ uniforms: f, vertexShader: v, fragmentShader: `${head}void main(){${wave}vec3 N=normalize(n),E=normalize(e);float f=1.-max(dot(N,E),0.);float edge=smoothstep(.05,0.,top-p.y);float ca=pow(.5+.5*sin(p.x*9.+sin(p.y*7.+t)*2.+t*.7),6.);vec3 c=mix(c0*.2,c0*.75,pow(f,1.6))+c1*(edge*.8+ca*.12)+vec3(1.)*pow(max(dot(N,normalize(vec3(-.5,.7,.6))),0.),60.)*1.6;gl_FragColor=vec4(c,1.);}` })).renderOrder = 2;
    add(g, new THREE.SphereGeometry(0.92, 72, 54), new THREE.ShaderMaterial({ uniforms: { c: f.c1 }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: v, fragmentShader: 'uniform vec3 c;varying vec3 p,n,e;void main(){vec3 N=normalize(n),E=normalize(e);float f=1.-max(dot(N,E),0.);float s=pow(max(dot(N,normalize(vec3(-.55,.6,.6))),0.),90.)*2.+pow(max(dot(N,normalize(vec3(.6,-.35,.7))),0.),40.)*.3;gl_FragColor=vec4(mix(c,vec3(1.),.3)*(pow(f,3.)*.9+s),1.);}' })).renderOrder = 6;
    return { g, f, want: 0 }; });
  /* Progress: a pillar for every entry, and a ball over the one you are looking at */
  const MOST = 40, knob = add(things.progress?.g ?? thing('progress'), new THREE.SphereGeometry(0.095, 48, 32), chrome), steel = P('#ffffff', 0.17, { metalness: 1, envMapIntensity: 1.2 }), plain = C('#b9c6e4'), gold = C('#ffa62b');
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 48, 1, true), steel, MOST), ends = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 48, 24), steel, MOST * 2), bars = { n: 1, r: 0.17, tall: new Float32Array(MOST).fill(0.3), tint: new Float32Array(MOST) };
  for (const m of [trunk, ends]) { m.frustumCulled = false; m.count = 1; for (let i = 0; i < m.instanceMatrix.count; i++) m.setColorAt(i, plain); things.progress.g.add(m); }
  const barX = (i) => (bars.n > 1 ? -HALF + i / (bars.n - 1) * HALF * 2 : 0), entry = (i) => (bars.n > 1 ? Math.round(i * (line.length - 1) / (bars.n - 1)) : 0);
  document.fonts?.load('700 40px "Unbounded Variable"', 'KG0123').then(() => { redraw.forEach((f) => f()); wake(); }).catch(() => {}); redraw.forEach((f) => f());

  /* The glass */
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  const V4 = (n) => Array.from({ length: n }, () => new THREE.Vector4()), G = { scene: { value: target.texture }, res: { value: new THREE.Vector2(1, 1) }, R: { value: V4(3) }, Q: { value: [0, 0, 0] }, B: { value: V4(2) }, BQ: { value: [0, 0] }, goo: { value: 6 }, tint: { value: now[2] }, hot: { value: now[4] }, t: U.t, L: { value: new THREE.Vector2(-0.6, -0.8) }, px: { value: 1 } };
  const lens = new THREE.ShaderMaterial({ uniforms: G, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 q;void main(){q=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `precision highp float;varying vec2 q;uniform sampler2D scene;uniform vec2 res,L;uniform vec4 R[3],B[2];uniform float Q[3],BQ[2],goo,t,px;uniform vec3 tint,hot;
    float h1(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    vec3 tone(vec3 c){return 1.-exp(-c*1.25);}
    vec3 get(vec2 p,float lod){return textureLod(scene,vec2(p.x,res.y-p.y)/res,lod).rgb;}
    vec3 halo(vec2 p,float l){float o=exp2(l)*.62;vec3 c=vec3(0.);for(int i=0;i<6;i++){float a=float(i)*1.0472+.4;c+=get(p+vec2(cos(a),sin(a))*o,l+px);}return c/6.;}
    float box(vec2 p,vec4 r,float k){vec2 d=abs(p-r.xy)-r.zw+k;return length(max(d,0.))+min(max(d.x,d.y),0.)-k;}
    float sm(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
    float map(vec2 p){float d=1e4;for(int i=0;i<3;i++)if(R[i].z>1.)d=sm(d,box(p,R[i],Q[i]),goo);return d;}
    vec3 soft(vec2 p,float r,float lod){vec3 c=vec3(0.);for(int i=0;i<8;i++){float a=float(i)*2.4+.6,k=sqrt((float(i)+.5)/8.);c+=tone(get(p+vec2(cos(a),sin(a))*k*r,lod));}return c/8.;}
    void main(){vec2 p=vec2(q.x,1.-q.y)*res;float d=map(p);
      vec3 raw=get(p,0.);raw+=halo(p,2.5)*.16+halo(p,4.)*.16+halo(p,5.3)*.14;vec3 c=tone(raw);
      if(d>0.)c*=1.-.5*exp(-d/20.);
      if(d<1.){vec2 e=vec2(1.,0.);vec2 n=vec2(map(p+e)-map(p-e),map(p+e.yx)-map(p-e.yx));n/=max(length(n),1e-4);float dep=max(-d,0.),bev=26.,k=clamp(dep/bev,0.,1.),sl=(1.-k)*(1.-k)/max(sqrt(1.-(1.-k)*(1.-k)),.22);
        vec2 off=-n*sl*46.;off+=vec2(sin(p.y*.021+t*.5),cos(p.x*.018-t*.4))*3.5;
        float lod=mix(0.,3.05,k)+px,rad=mix(1.,14.,k);vec3 g;if(k<.98){g.r=soft(p+off*.78,rad,lod).r;g.g=soft(p+off,rad,lod).g;g.b=soft(p+off*1.24,rad,lod).b;}else g=soft(p+off,rad,lod);
        float lum=dot(g,vec3(.3,.59,.11));g*=mix(1.,.3/max(lum,.3),k);g=mix(g*1.25,tint,.3*k+.02);{float l2=dot(g,vec3(.21,.72,.07));g*=mix(1.,min(1.,.105/max(l2,.001)),smoothstep(.25,.8,k));}
        float lit=pow(abs(dot(n,normalize(L))),2.2);float line=smoothstep(1.5,.2,abs(dep-.7));g+=line*(.05+.6*lit)+pow(1.-k,6.)*.16*lit+pow(1.-k,3.)*hot*.05;
        for(int i=0;i<2;i++)if(B[i].z>1.){float b=box(p,B[i],BQ[i]);if(b<1.){vec2 bn=vec2(box(p+e,B[i],BQ[i])-box(p-e,B[i],BQ[i]),box(p+e.yx,B[i],BQ[i])-box(p-e.yx,B[i],BQ[i]));bn/=max(length(bn),1e-4);float bd=max(-b,0.),bk=clamp(bd/13.,0.,1.);vec2 bo=(B[i].xy-p)*.22-bn*(1.-bk)*(1.-bk)*22.;vec3 s=vec3(soft(p+bo*.85,5.,1.4+px).r,soft(p+bo,5.,1.4+px).g,soft(p+bo*1.18,5.,1.4+px).b);float sl2=dot(s,vec3(.3,.59,.11));s*=mix(1.,.36/max(sl2,.36),bk);s=s*.9+vec3(.07)+tint*.1;{float l3=dot(s,vec3(.21,.72,.07));s*=mix(1.,min(1.,.125/max(l3,.001)),bk);}float bl=pow(abs(dot(bn,normalize(L))),2.);s+=smoothstep(1.5,.2,abs(bd-.7))*(.08+.6*bl)+pow(1.-bk,3.)*.09;g=mix(g,s,smoothstep(.7,-.7,b));}else g*=1.-.22*exp(-b/7.);}
        c=mix(c,g,smoothstep(.7,-.7,d));}
      c=clamp(c,0.,1.);c=mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));gl_FragColor=vec4(c+(h1(floor(p*2.))-.5)*.008,1.);}` });
  const flat = new THREE.Scene(), cam2 = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), lens); quad.frustumCulled = false; flat.add(quad);

  /** A panel or bubble that chases its element on the page like something wet */
  const blob = (stiff, drag) => ({ x: 0, y: 0, w: 0, h: 0, r: 0, v: [0, 0, 0, 0, 0], on: false, stiff, drag });
  const panels = [blob(210, 21), blob(300, 30), blob(260, 22)], bubbles = [blob(210, 24), blob(230, 26)]; let els = () => [], beat = () => {}, flow = 9, energy = 0;
  let was0 = null; const KEYS = ['x', 'y', 'w', 'h', 'r'];
  function chase(o, to, dt, snap) { if (!to) { o.on = false; return; } if (!o.on || snap) { KEYS.forEach((k) => { o[k] = to[k]; }); o.v.fill(0); o.on = true; return; } const n = 3; for (let j = 0; j < n; j++) KEYS.forEach((k, i) => { o.v[i] += ((to[k] - o[k]) * o.stiff - o.v[i] * o.drag) * dt / n; o[k] += o.v[i] * dt / n; }); }
  const radii = new WeakMap(), round = (el) => { const k = radii.get(el); if (k && k.w === W) return k.r; const r = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0; radii.set(el, { r, w: W }); return r; };
  const boxOf = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); if (r.width < 2) return null; return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width / 2, h: r.height / 2, r: Math.min(round(el), r.width / 2, r.height / 2) }; };
  function glass(dt) {
    const [sheet, nav, toast, tab, seg] = els().map(boxOf); flow += dt; const tight = still.matches;
    if (sheet) { if (flow < 0.3 && !tight) { const t = wide || !tab ? { x: sheet.x, y: sheet.y + sheet.h * 0.5, w: 46, h: 46, r: 46 } : { x: tab.x, y: tab.y - 34, w: 40, h: 34, r: 34 }; panels[0].stiff = 130; panels[0].drag = 22; chase(panels[0], t, dt); } else { if (!wide && was0 && panels[0].on) ['y', 'h'].forEach((k) => { panels[0][k] += sheet[k] - was0[k]; }); /* the panel's own opening and closing carries the glass with it */ const far = Math.abs(panels[0].h - sheet.h) + Math.abs(panels[0].y - sheet.y) + Math.abs(panels[0].w - sheet.w), go = flow < 2 && far > 0.6 && !tight; const soft = 60 + 60 * clamp((flow - 0.3) / 0.35); panels[0].stiff = soft; panels[0].drag = 2 * Math.sqrt(soft) * 0.88; chase(panels[0], sheet, dt, !go); } } else panels[0].on = false;
    was0 = sheet;
    chase(panels[1], nav, dt, true); if (toast) chase(panels[2], toast, dt, tight); else if (panels[2].on && nav) { chase(panels[2], { x: nav.x, y: nav.y, w: 30, h: 14, r: 14 }, dt); if (Math.abs(panels[2].w - 30) < 4) panels[2].on = false; }
    if (toast && !panels[2].was && nav && !tight) Object.assign(panels[2], { x: nav.x, y: nav.y, w: 30, h: 14, r: 14, on: true }); panels[2].was = !!toast;
    chase(bubbles[0], tab, dt, tight); if (seg && flow > 0.55) chase(bubbles[1], seg, dt, tight || flow < 0.62 || bubbles[1].top !== undefined && Math.abs(bubbles[1].top - seg.y) > 0.5); else bubbles[1].on = false; bubbles[1].top = seg?.y;
    for (const o of panels) if (!o.on) o.v.fill(0); /* glass that has gone must not keep the rest runny */
    const fast = Math.abs(panels[0].v[1]) + Math.abs(panels[0].v[3]) + Math.abs(panels[2].v[1]) * 2; energy = damp(energy, clamp(fast / 700), 6, dt); G.goo.value = 3 + energy * 62;
    panels.forEach((o, i) => { G.R.value[i].set(o.x, o.y, o.on ? Math.max(0, o.w) : 0, Math.max(0, o.h)); G.Q.value[i] = Math.min(o.r, o.w, o.h); });
    bubbles.forEach((o, i) => { const s = clamp(Math.abs(o.v[0]) * 0.012, 0, 16), w = o.w + s, h = Math.max(4, o.h - s * 0.32); G.B.value[i].set(o.x, o.y, o.on ? w : 0, h); G.BQ.value[i] = Math.min(o.r, h, w); });
  }

  let dotted = false, beatLen = 0.016, names = () => [], page = 'today', tool = 'bar', W = 1, H = 1, wide = false, dpr = 1, orbit = 0, spin = 0, ax = 0, ay = 0, px = 0, py = 0, held = null, time = 0, last = 0, raf = 0, slow = 0, resting = null, fit = [...FIT.today], turn = 0, raise = 0, veil = 1;
  const which = () => (page === 'train' ? tool : page === 'today' ? sort : page), wanted = () => (resting !== null && page !== 'fuel' && page !== 'progress' ? 'rest' : which());
  const P3 = new THREE.Vector3(), M4 = new THREE.Matrix4(), hue = new THREE.Color(), metal = createMetal({ renderer, scene, camera, target, sky: mirror.texture, lamps: [lampA, lampB], things, frames: { today: () => things.today.g.children[0], moon: () => moon, home: () => house, bar: () => bar, db: () => things.db.g, stack: () => things.stack.g.children[0], mat: () => things.mat.g.children[0], body: () => things.body.g, fuel: () => things.fuel.g, progress: () => things.progress.g } });
  /** Builds every page's materials and textures before the first frame, so that no page stutters the first time it opens. */
  function warm() { PLATES.forEach(([kg]) => { const o = plate(kg); bar.add(o); warmed.push(o); }); Object.values(things).forEach((o) => { o.g.visible = true; o.g.scale.setScalar(1); }); camera.position.set(0, 1, 6); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(); size0(); [...faces.values()].forEach((x) => renderer.initTexture(x.map)); renderer.setRenderTarget(target); renderer.compile(scene, camera); renderer.render(scene, camera); renderer.setRenderTarget(null); renderer.render(flat, cam2); faces.forEach((m) => renderer.initTexture(m.map)); renderer.initTexture(mark); warmed.forEach((o) => bar.remove(o)); metal.warm(); }
  const warmed = [], size0 = () => { scene.traverse((o) => { if (o.isMesh) { o.userData.cull = o.frustumCulled; o.frustumCulled = false; } }); setTimeout(() => scene.traverse((o) => { if (o.isMesh && 'cull' in o.userData) o.frustumCulled = o.userData.cull; })); };
  /** Every texture in the scene, so that none is left to upload in the middle of a movement. */
  const extra = () => { const all = new Set(); scene.traverse((o) => { for (const k of ['map', 'normalMap', 'bumpMap', 'roughnessMap']) if (o.material?.[k]) all.add(o.material[k]); }); return all; };
  function resize() { W = innerWidth; H = innerHeight; wide = W >= 900; dpr = Math.min(devicePixelRatio || 1, W * H > 1.2e6 ? 1.25 : 2); apply(); wake(); }
  function apply() { drift.scale.x = wide ? -1 : 1; drift.position.y = wide ? 0.55 : -1.75; renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); target.setSize(Math.round(W * dpr), Math.round(H * dpr)); G.res.value.set(W, H); G.px.value = Math.log2(Math.max(1, dpr)); camera.aspect = W / H; }
  function reform(jump) { const s = wanted(); if (s !== shape || jump) form(s, jump && !time); }
  function step(dt) {
    time += dt; U.t.value = time; push *= Math.exp(-2.4 * dt); run.value += dt * (0.8 + push); morph = Math.min(1, morph + dt / 1.6); U.m.value = morph; drift.material.uniforms.dim.value = damp(drift.material.uniforms.dim.value, page === 'progress' && wide ? 0.07 : page === 'fuel' || page === 'progress' ? 0.18 : 0.32, 2.4, dt); U.open.value = damp(U.open.value, openWant, 3, dt); px = damp(px, ax, 3, dt); py = damp(py, ay, 3, dt); if (!held) { orbit += spin * dt; spin *= Math.exp(-2.5 * dt); orbit = damp(orbit, 0, 0.8, dt); }
    now.forEach((c, i) => c.lerp(goal[i], 1 - Math.exp(-2.4 * dt))); lampA.color.copy(now[3]); lampB.color.copy(now[4]); const F = FIT[wanted()]; fit = fit.map((v, i) => damp(v, F[i], 2.4, dt)); turn = damp(turn, 0, 2, dt);
    metal.step(which(), dt, still.matches); things.today.g.rotation.y = 0;
    const bob = Math.sin(time * 0.9) * 0.035; things.today.g.rotation.y += time * 0.35; things.today.g.position.y = bob; bar.position.y = bob; bar.rotation.set(0, 0.6 + Math.sin(time * 0.4) * 0.1, Math.sin(time * 0.7) * 0.02); things.db.g.rotation.set(0.25, time * 0.45, 0.28); things.db.g.position.y = bob; things.body.g.children.forEach((p, i) => { p.rotation.set(Math.sin(time * 0.9 + i) * 0.03, Math.sin(time * 0.5 + i * 2) * 0.35, Math.sin(time * 0.8 + i) * 0.02); });
    house.rotation.set(0.06, -0.5 + Math.sin(time * 0.42) * 0.34, 0); house.position.y = bob - 0.04; moon.rotation.y = Math.sin(time * 0.45) * 0.5 - 0.15; moon.position.y = bob; specks.forEach(([o, x, y], i) => o.position.set(x + Math.sin(time * 0.6 + i * 2) * 0.03, y + Math.sin(time * 0.8 + i * 1.7) * 0.05, o.position.z));
    { const o = things.stack.g.children[0], up = 0.13 + 0.12 * Math.sin(time * 0.9); o.rotation.y = 0.5 + Math.sin(time * 0.4) * 0.18; slabs.forEach((m, i) => { m.position.y = damp(m.position.y, -0.93 + (11 - i) * 0.083 + (i < picked ? up : 0), 9, dt); }); lifted.position.y = slabs[0].position.y + 0.042; o.getObjectByName('pin').position.y = slabs[picked - 1].position.y; lifted.getObjectByName('cable').scale.y = Math.max(0.01, 0.86 - lifted.position.y + 0.1); }
    { const o = things.mat.g.children[0]; o.rotation.set(0, 0.62 + Math.sin(time * 0.35) * 0.16, 0); o.position.y = -0.12 + bob; }
    for (const [k, p] of loaded) { p.v = clamp(p.v + (p.gone ? -dt : dt) / 0.5); const e = ease(p.v); p.o.position.x = p.side * (p.x + (1 - e) * 0.5); p.o.rotation.x = p.turn - (1 - e) * 3; p.o.scale.setScalar(Math.max(0.001, e)); if (p.gone && !p.v) { bar.remove(p.o); loaded.delete(k); } }
    vessels.forEach((o, i) => { o.f.level.value = damp(o.f.level.value, o.want, 1.7, dt); o.f.slosh.value = o.f.slosh.value * Math.exp(-1.3 * dt); o.g.rotation.z = Math.sin(time * 5) * o.f.slosh.value * 0.07; o.g.position.y = Math.sin(time * 0.9 + i * 0.8) * 0.02; });
    const cut = resting === null || shape !== 'rest' ? 1 : morph < 0.9 ? 1 : resting; U.cut.value = damp(U.cut.value, cut, 8, dt); U.wide.value = 0.03;
    { const at = dotted ? spot / (line.length - 1) : 0.5, q = bars.r, near = bars.n > 1 ? Math.round(at * (bars.n - 1)) : 0; knob.position.x = damp(knob.position.x, dotted ? -HALF + at * HALF * 2 : 0, 9, dt); knob.position.y = damp(knob.position.y, LOW + heightAt(clamp((knob.position.x + HALF) / HALF / 2)) * TALL + OVER, 14, dt); knob.scale.setScalar(damp(knob.scale.x, things.progress.g.visible ? 1 : 0.001, 9, dt));
      for (let i = 0; i < bars.n; i++) { const h = bars.tall[i] = damp(bars.tall[i], line[entry(i)] * TALL, 7, dt), x = barX(i), up = Math.max(0.002, h - q * 2); bars.tint[i] = damp(bars.tint[i], i === near && things.progress.g.visible ? 1 : 0, 6, dt); hue.copy(plain).lerp(gold, bars.tint[i]); trunk.setMatrixAt(i, M4.makeScale(q, up, q).setPosition(x, LOW + q + up / 2, 0)); trunk.setColorAt(i, hue); for (const e of [0, 1]) { ends.setMatrixAt(i * 2 + e, M4.makeScale(q, q, q).setPosition(x, LOW + q + e * up, 0)); ends.setColorAt(i * 2 + e, hue); } }
      trunk.count = bars.n; ends.count = bars.n * 2; for (const m of [trunk, ends]) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; } metal.U.bars.value = bars.tall; metal.U.many.value = bars.n; metal.U.thick.value = q; }
    stream.rotation.y = page === 'today' ? Math.sin(time * 0.2) * 0.12 : 0; G.L.value.set(-0.55 + px * 0.6, -0.8 + py * 0.3); sky.material.uniforms.t.value = time;
  }
  let crown = 0, middle = 0.33, space = 1e4; // where the heading ends on a phone with a notch, and what that leaves for the scene
  function place(dt) {
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), sheet = panels[0], freeW = wide ? W - Math.min(560, W * 0.42) - 40 : W, freeH = wide ? H * 0.56 : Math.min(H * 0.34, crown ? space : H), d = Math.max(fit[0] / 2 / (half * camera.aspect * freeW / W * 0.96), fit[1] / 2 / (half * freeH / H)), az = orbit + px * 0.12 + Math.sin(time * 0.17) * 0.06, el = clamp(fit[2] - py * 0.06, -0.3, 0.9);
    camera.position.set(Math.sin(az) * Math.cos(el) * d, Math.sin(el) * d, Math.cos(az) * Math.cos(el) * d); camera.lookAt(0, 0, 0); raise = damp(raise, sheet.on && !wide && flow > 0.6 ? clamp((sheet.y - sheet.h) / H - (H < 740 ? 0.46 : 0.5), 0, 0.3) : raise, 7, dt); /* a smaller panel leaves more room, so the scene moves to the middle of it */
    if (crown && !wide && sheet.on && flow > 0.6) { const a = crown + 8, b = sheet.y - sheet.h - (page === 'fuel' || page === 'progress' ? 40 : 6); middle = damp(middle, (a + b) / 2 / H, 7, dt); space = damp(Math.min(space, H * 0.34), Math.max(140, b - a), 7, dt); }
    camera.setViewOffset(W, H, wide ? (W - freeW) / 2 : 0, wide ? H * 0.085 : crown ? H * (0.5 - middle) : H * (0.5 - (H < 740 ? 0.3 : 0.33)) - raise * H * 0.42, W, H);
  }
  function frame(t) {
    raf = 0; const gap = last ? (t - last) / 1000 : 0.016, dt = beatLen = beatLen + (Math.min(0.04, gap) - beatLen) * 0.3; last = t; beat(still.matches ? 9 : dt);
    if (still.matches) { morph = 1; for (let i = 0; i < 70; i++) step(0.05); time = 2; U.t.value = 2; glass(9); } else { step(dt); glass(dt); }
    place(still.matches ? 9 : dt); if (metal.busy) { camera.updateMatrixWorld(); const y = (i) => slabs[i].position.y; metal.U.slab.value.set(-0.97, Math.max(-0.97, picked < 12 ? y(picked) + 0.04 : -0.97), y(picked - 1) - 0.04, y(0) + 0.07); } metal.place(time, Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), H * dpr); renderer.setRenderTarget(target); renderer.toneMapping = THREE.NoToneMapping; renderer.render(scene, camera); renderer.setRenderTarget(null); renderer.render(flat, cam2);
    if (page === 'fuel' || page === 'progress') names().forEach((el, i) => { if (!el) return; if (page === 'fuel') P3.set((i - 1) * GAP, -0.86, 0); else if (i < 2) P3.set(i ? HALF : -HALF, LOW, 0.75); else P3.copy(knob.position); P3.project(camera); const x = (P3.x + 1) / 2 * W, y = (1 - P3.y) / 2 * H, end = wide ? W - Math.min(560, W * 0.42) - 40 : W; el.style.transform = page === 'fuel' ? `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translateX(-50%)` : i < 2 ? `translate(${clamp(x, 20, end - 20).toFixed(1)}px,${(y + 6).toFixed(1)}px) translateX(${i ? -100 : 0}%)` : `translate(${clamp(x, 48, end - 48).toFixed(1)}px,${(y - 46).toFixed(1)}px) translateX(-50%)`; });
    if (gap > 0.03 && gap < 0.3) slow++; else slow = Math.max(0, slow - 0.5); if (slow > 40 && flow > 2 && dpr > 0.75 && !still.matches) { slow = 0; dpr = Math.max(0.7, dpr * 0.8); apply(); }
    if (!still.matches && !document.hidden) raf = requestAnimationFrame(frame); else last = 0;
  }
  function wake() { if (!raf) raf = requestAnimationFrame(frame); }
  addEventListener('pointerdown', (e) => { if (e.target === canvas) { held = { x: e.clientX, t: e.timeStamp, far: 0 }; slide(e); } });
  const slide = (e) => { if (page !== 'progress' || !dotted) return; let best = 0, far = 1e9; line.forEach((_, i) => { P3.set(-HALF + i / (line.length - 1) * HALF * 2, LOW + line[i] * TALL, 0).project(camera); const d = Math.abs((P3.x + 1) / 2 * W - e.clientX); if (d < far) { far = d; best = i; } }); if (best !== spot) { spot = best; pick(best); wake(); } };
  addEventListener('pointermove', (e) => { if (e.target === canvas && (held || e.pointerType === 'mouse')) slide(e); if (e.pointerType === 'mouse') { ax = (e.clientX / W - 0.5) * 2; ay = (e.clientY / H - 0.5) * 2; } if (!held || page === 'progress') return; const d = (e.clientX - held.x) / W; orbit = clamp(orbit - d * 3, -1.4, 1.4); spin = -d * 1.6 / Math.max(0.008, (e.timeStamp - held.t) / 1000); held.far += Math.abs(e.clientX - held.x); held.x = e.clientX; held.t = e.timeStamp; });
  addEventListener('pointerup', () => { held = null; }); addEventListener('pointercancel', () => { held = null; }); document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); }); addEventListener('resize', resize); still.addEventListener('change', wake); resize(); warm(); document.fonts?.ready.then(() => setTimeout(() => { [...faces.values()].forEach((x) => renderer.initTexture(x.map)); [mark, ...extra()].forEach((x) => renderer.initTexture(x)); }, 60));
  return {
    /** Scrolling a list pushes the light along. */
    push(v) { push = clamp(push + Math.abs(v) * 0.05, 0, 9); }, settle() { flow = 0.6; wake(); },
    track(f, each) { els = f; beat = each; }, go(name) { page = name; LOOK[name].forEach((c, i) => goal[i].set(c)); if (!time) now.forEach((c, i) => c.copy(goal[i])); resting = null; reform(); flow = time ? 0 : 0.2; wake(); }, wake,
    week(d, n) { const k = d.join() + n; if (k === done.key) return; done = [...d]; done.key = k; day = n; if (['today', 'moon', 'home'].includes(shape)) form(shape, !time); wake(); }, /** The graph on Progress. The light takes the new line's shape, and f is told which point is being looked at. */
    graph(l, at, f) { pick = f; dotted = l.length > 1; const lo = Math.min(...l), hi = Math.max(...l), next = l.length > 1 ? l.map((v) => (hi > lo ? 0.22 + (v - lo) / (hi - lo) * 0.78 : 0.55)) : [0.4, 0.4], k = l.join(); spot = l.length > 1 ? at : 1; if (k !== seen) { seen = k; line = next; bars.n = dotted ? Math.min(MOST, l.length) : 1; bars.r = Math.min(0.17, HALF * 2 / Math.max(1, bars.n - 1) * 0.3); if (shape === 'progress') form('progress', !time); } wake(); },
    /** The bottom of the heading in pixels where the clock pushes it down, or 0. */
    under(y) { if (y !== crown) { crown = y; wake(); } },
    /** What stands in the rings on Today: 'today' for the gym, 'home' or 'moon'. */
    day(v) { if (v === sort) return; sort = v; if (page === 'today') reform(!time); wake(); },
    kit(kind, kg = 0) {
      tool = kind; if (kind === 'stack') picked = Math.round(clamp(kg / 10, 1, 10)); if (page === 'train') reform(); if (kind === 'db' && kg !== bell) { bell = kg; redraw.forEach((f) => f()); }
      if (kind === 'bar') { const keep = new Set(); let at = 0.669; platesFor(kg).forEach((w, i) => { const t = PLATES.find((p) => p[0] === w)[2]; for (const side of [-1, 1]) { const k = `${side}:${i}:${w}`; keep.add(k); let p = loaded.get(k); if (!p) { p = { o: plate(w), v: 0, side, turn: side * 0.25 + i * 0.35 }; bar.add(p.o); loaded.set(k, p); } p.x = at + t / 2; p.gone = false; } at += t + 0.0015; }); metal.U.load.value.set(at - 0.669, Math.max(0, ...platesFor(kg).map((w) => PLATES.find((p) => p[0] === w)[1]))); for (const [k, p] of loaded) if (!keep.has(k)) p.gone = true; } wake();
    },
    rest(f) { const was = resting; resting = f; if ((was === null) !== (f === null)) reform(); if (still.matches) wake(); }, /** How full each ball is. The light pours into the one that just went up. */
    fill(list) { let up = -1; list.forEach((f, i) => { const v = clamp(f); if (v > vessels[i].want + 0.001 && time) { vessels[i].f.slosh.value = 1; up = i; } vessels[i].want = v; }); if (up >= 0 && up !== pour && shape === 'fuel') { pour = up; form('fuel'); } wake(); }, label(f) { names = f; },
  };
}
