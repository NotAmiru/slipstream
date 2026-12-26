// Original equipment artwork as inline SVG strings, drawn from a few solids in one oblique projection.
// Colours: --art-1 main, --art-2 shaded sides, --art-3 light details, currentColor for line work.
// No ids are used, so the same piece can appear more than once on a page.

const n = (v) => Math.round(v * 100) / 100;
const TILT = 0.3; // width of a circle seen from the side, relative to its height

const PALETTE = {
  gym: ['#f26b21', '#a83c0a', '#ffd9c2'],
  home: ['#12958a', '#0a5f58', '#c4ece7'],
  done: ['#f26b21', '#a83c0a', '#ffd9c2'],
  things: ['#8b8c92', '#4a4b50', '#d9d9dc'],
  empty: ['currentColor', 'currentColor', 'currentColor'],
};

function svg(kind, body) {
  const [a, b, c] = PALETTE[kind];
  const style = kind === 'empty' ? '' : ` style="--a1:var(--art-1,${a});--a2:var(--art-2,${b});--a3:var(--art-3,${c})"`;
  return `<svg class="art art-${kind}" viewBox="0 0 320 220" preserveAspectRatio="xMidYMid meet" fill="none" aria-hidden="true" focusable="false"${style}>${body}</svg>`;
}

/** Outline of a cylinder lying along x, from its visible face at x0 back to x1. */
const barrel = (x0, x1, r) => {
  const a = `A${n(r * TILT)} ${r} 0 0 1`;
  return `M${x0} ${-r}H${x1}${a} ${x1} ${r}H${x0}${a} ${x0} ${-r}Z`;
};
const face = (x, r, attrs) => `<ellipse cx="${x}" rx="${n(r * TILT)}" ry="${r}" ${attrs}/>`;

const solid = (x0, x1, r) =>
  `<path d="${barrel(x0, x1, r)}" fill="var(--a2)" stroke="var(--a1)" stroke-width="1.5" stroke-linejoin="round"/>${face(x0, r, 'fill="var(--a1)"')}`;

const plate = (x0, x1, r) => solid(x0, x1, r)
  + face(x0, n(r * 0.8), 'stroke="var(--a2)" stroke-width="2"');

function knurl(from, to, r) {
  let d = '';
  const lean = 6;
  for (let x = from; x <= to - lean; x += 5) d += `M${n(x)} ${r}L${n(x + lean)} ${-r}M${n(x + lean)} ${r}L${n(x)} ${-r}`;
  return `<path d="${d}" stroke="var(--a2)" stroke-width="1.3" stroke-opacity=".7"/>`;
}

function gym() {
  const weight = [
    solid(100, 110, 13), plate(80, 98, 46), plate(54, 77, 62), solid(46, 54, 15),
    `<path d="${barrel(-58, 47, 9.5)}" fill="var(--a3)"/>`, knurl(-34, 36, 8.6),
    solid(-54, -44, 15), plate(-77, -54, 62), plate(-98, -80, 46), solid(-110, -98, 13),
  ].join('');
  return svg('gym', `<g transform="translate(160 110) rotate(-24)">${weight}</g>`);
}

function empty() {
  const s = 'stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"';
  const line = (x0, x1, r) => {
    const a = `A${n(r * TILT)} ${r} 0 0 1`;
    return `<path d="M${x0} ${-r}H${x1}${a} ${x1} ${r}H${x0}" ${s}/>${face(x0, r, s)}`;
  };
  return svg('empty', `<g transform="translate(160 110) rotate(-24)" opacity=".38">${line(56, 76, 56)}`
    + `<path d="M-41 -9H52M-41 9H52" ${s} stroke-dasharray="1 8"/>${line(-76, -56, 56)}</g>`);
}

function home() {
  // A mat unrolling across the floor, under one continuous wall line that rises into a roof.
  const r = 30, cx = 92, cy = 146, dx = 74, dy = -42;
  const spiral = () => {
    let d = '';
    for (let i = 0; i <= 90; i++) {
      const t = i / 90, a = Math.PI / 2 - t * Math.PI * 2 * 2.6, q = (r - 3) * (1 - t * 0.86);
      d += `${i ? 'L' : 'M'}${n(cx + Math.cos(a) * q)} ${n(cy + Math.sin(a) * q)}`;
    }
    return d;
  };
  const off = Math.atan2(dy, dx) + Math.PI / 2; // where the roll's silhouette touches its end circles
  const p = (s, ox, oy) => `${n(cx + ox + s * Math.cos(off) * r)} ${n(cy + oy + s * Math.sin(off) * r)}`;
  const y = cy + r;
  return svg('home',
    `<path d="M20 116H62V66L124 24L186 66V116H300" stroke="currentColor" stroke-opacity=".28" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`
    + `<path d="M${cx} ${y}H222L${222 + dx} ${y + dy}H${cx + dx}Z" fill="var(--a1)"/>`
    + `<path d="M${cx} ${y}H222L${222 + dx} ${y + dy}V${y + dy + 6}L222 ${y + 6}H${cx}Z" fill="var(--a2)"/>`
    + `<path d="M206 ${y}L${206 + dx} ${y + dy}" stroke="var(--a3)" stroke-width="3"/>`
    + `<path d="M${p(-1, 0, 0)}L${p(-1, dx, dy)}A${r} ${r} 0 0 1 ${p(1, dx, dy)}L${p(1, 0, 0)}Z" fill="var(--a2)"/>`
    + `<circle cx="${cx}" cy="${cy}" r="${r}" fill="var(--a1)"/>`
    + `<path d="${spiral()}" stroke="var(--a3)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`);
}

function done() {
  // A weight plate, face on, with the tick in place of the bore.
  return svg('done',
    `<circle cx="168" cy="115" r="86" fill="var(--a2)"/><circle cx="158" cy="108" r="86" fill="var(--a1)"/>`
    + `<circle cx="158" cy="108" r="70" stroke="var(--a2)" stroke-width="2.5"/>`
    + `<circle cx="158" cy="108" r="46" fill="var(--a3)"/>`
    + `<path d="M137 109L152 124L181 93" stroke="var(--a2)" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>`);
}

/** A bathroom scale seen from the front and above. */
const scale = () => svg('things', '<path d="M84 58H236L272 170H48Z" fill="var(--a1)" stroke="var(--a1)" stroke-width="16" stroke-linejoin="round"/>'
  + '<path d="M42 178H278" stroke="var(--a2)" stroke-width="12" stroke-linecap="round"/><rect x="118" y="62" width="84" height="30" rx="6" fill="var(--a2)"/>'
  + '<path d="M104 112L92 156M216 112L228 156" stroke="var(--a3)" stroke-width="30" stroke-linecap="round"/>');
/** A lidded pot. */
const kitchen = () => svg('things', '<path d="M60 116H40M260 116H280" stroke="var(--a2)" stroke-width="16" stroke-linecap="round"/><path d="M62 96H258L246 184Q244 196 232 196H88Q76 196 74 184Z" fill="var(--a1)"/>'
  + '<path d="M58 88Q70 54 160 50Q250 54 262 88Z" fill="var(--a3)"/><path d="M54 92H266" stroke="var(--a2)" stroke-width="8" stroke-linecap="round"/><rect x="142" y="28" width="36" height="16" rx="8" fill="var(--a2)"/>');

const PIECES = { gym, home, empty, done, scale, kitchen };

/** kind: 'gym' | 'home' | 'empty' | 'done' | 'scale' | 'kitchen'. Scales to its container and never touches the viewBox edge. */
export function art(kind) {
  return (PIECES[kind] ?? empty)();
}
