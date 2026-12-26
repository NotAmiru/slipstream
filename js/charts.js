// Time-line charts drawn at the size they are shown, so text stays crisp at any width.
// Styles live in css/records.css.
import { h, empty } from './ui.js';
import { addDays, fmt, isDate, todayStr, weekStart } from './dates.js';

const NS = 'http://www.w3.org/2000/svg';
const dayNo = d => Math.round(Date.parse(`${d}T00:00:00Z`) / 86400000);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const yearIfOld = d => d.slice(0, 4) === todayStr().slice(0, 4) ? '' : ` ${d.slice(0, 4)}`;

/** "25 Dec", with the year when it is not this year. style as in fmt(). */
export const shortDate = (d, style = 'dm') => isDate(d) ? fmt(d, style) + yearIfOld(d) : String(d ?? '');
export const tidy = (n, dp = 2) => Number(n).toLocaleString('en-GB', { maximumFractionDigits: dp });
const signed = n => n > 0 ? `+${tidy(n)}` : `−${tidy(-n)}`;
/** "82.4 kg" but "18%". */
const withUnit = (text, unit) => unit ? `${text}${unit === '%' ? '' : '\u00a0'}${unit}` : text;

/**
 * Sizes one line of display type to the width of its parent, whatever the words and the typeface.
 * share is how much of the width to use. longest(true) can swap in the widest text before measuring, and longest(false) puts it back.
 */
export function fit(el, { min = 44, max = 160, share = .97, longest } = {}) {
  let was = '';
  el.classList.add('fit');
  const go = force => {
    const box = el.parentElement, pad = box && getComputedStyle(box);
    const room = box && box.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight), key = `${room}/${innerWidth}`;
    if (!room || (key === was && !force)) return;
    was = key;
    longest?.(true);
    el.style.fontSize = '100px';
    const size = Math.floor(room * (typeof share === 'function' ? share() : share) / el.offsetWidth * 100), most = typeof max === 'function' ? max() : max;
    el.style.fontSize = `${Math.max(min, Math.min(most, size))}px`;
    longest?.(false);
  };
  const watch = new ResizeObserver(() => go());
  queueMicrotask(() => el.parentElement && watch.observe(el.parentElement));
  // The display face may still be on its way, and it is much wider than the one standing in for it.
  document.fonts?.load('italic 850 100px Anybody').then(() => go(true), () => {});
  return el;
}

function svg(tag, props, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props)) el.setAttribute(k, v);
  el.append(...kids);
  return el;
}

/** Round numbers around the values. It need not start at zero: a line shows change, not size. */
function yScale(values, count, whole) {
  let lo = Math.min(...values), hi = Math.max(...values);
  const floor = lo >= 0 ? 0 : -Infinity, least = Math.max((hi + lo) * .01, whole ? 4 : 1);
  if (hi - lo < least) { const mid = (hi + lo) / 2; lo = mid - least / 2; hi = mid + least / 2; }
  const raw = (hi - lo) / count, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw - 1e-9 && !(whole && s % 1));
  const from = Math.max(Math.floor(lo / step + 1e-9), Math.ceil(floor / step)), to = Math.max(from + 1, Math.ceil(hi / step - 1e-9));
  const ticks = Array.from({ length: to - from + 1 }, (_, i) => Number(((from + i) * step).toFixed(6)));
  return { ticks, lo: ticks[0], hi: ticks.at(-1) };
}

/** Dates to label: days, Mondays or month starts, whichever fits. */
function xTicks(from, to, room) {
  const span = dayNo(to) - dayNo(from);
  if (!span) return [{ date: from, text: shortDate(from) }];
  for (const step of [1, 2, 7, 14]) {
    if (span / step + 1 > room) continue;
    const out = [];
    let d = step < 7 || weekStart(from) === from ? from : addDays(weekStart(from), 7);
    for (; d <= to; d = addDays(d, step)) out.push({ date: d, text: fmt(d, 'dm') });
    if (out.length > 1) return out;
  }
  const month = d => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1;
  for (const step of [1, 2, 3, 6, 12, 24, 60, 120]) {
    const out = [];
    for (let m = month(from); m <= month(to); m += 1) {
      const y = Math.floor(m / 12), date = `${y}-${String(m % 12 + 1).padStart(2, '0')}-01`;
      if (m % step === 0 && date >= from) out.push({ date, text: m % 12 ? MONTHS[m % 12] : String(y) });
    }
    if (out.length && out.length <= room) return out;
  }
  return [{ date: from, text: shortDate(from) }];
}

/**
 * One line through dated values, under the latest value and the change since the first.
 * Drag, tap or use the arrow keys on the plot to read any point.
 *
 * points   [{ date:'YYYY-MM-DD', value:number, text?:string }]. `text` replaces "value unit" when a point is read.
 * options  label    what is plotted, for assistive technology
 *          unit     'kg', '%', 'reps', 'sec'
 *          compact  shorter plot and smaller figure
 *          skyline  the figure fills the width and the line is the top edge of a solid field, with the high and low points labelled
 *          kind     'gym' | 'home' colours the line; otherwise it is ink
 *          table    false leaves out the screen-reader table when the page already lists every value
 *          lead     words before the change, such as 'Latest session'
 *          noun     'check-in' or 'session', used in summaries
 */
export function trendChart(points, { label = 'Trend', unit = '', compact = false, skyline = false, kind, table = true, noun = 'session', lead = '', emptyTitle = 'Nothing to chart yet', emptyText = '' } = {}) {
  const pts = (points || []).filter(p => p && isDate(p.date) && p.value != null && p.value !== '' && Number.isFinite(Number(p.value)))
    .map(p => ({ ...p, value: Number(p.value) })).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  if (!pts.length) return h('figure', { class: 'chart is-empty', 'aria-label': `${label}: nothing logged yet` }, empty(emptyTitle, emptyText));

  const n = pts.length, first = pts[0], last = pts.at(-1);
  const say = p => p.text || withUnit(tidy(p.value), unit);
  const change = Number((last.value - first.value).toFixed(2));
  const changeText = n === 1 ? `First ${noun}, ${shortDate(first.date)}`
    : change ? `${withUnit(signed(change), unit)} since ${shortDate(first.date)}` : `${lead ? 'same' : 'Same'} as ${shortDate(first.date)}`;
  const lowest = pts.reduce((a, b) => b.value < a.value ? b : a), highest = pts.reduce((a, b) => b.value > a.value ? b : a);
  const summary = n === 1 ? `${label}: ${say(first)} on ${fmt(first.date, 'long')}.`
    : `${label}, ${n} ${noun}s from ${fmt(first.date, 'long')} to ${fmt(last.date, 'long')}. Latest ${say(last)}. ${changeText}. Lowest ${say(lowest)}, highest ${say(highest)}.`;

  const value = h('span', { class: skyline ? 'num wide' : 'num' }), unitEl = h('span', { class: `chart-unit${unit === '%' ? ' tight' : ''}` }), note = h('p', { class: 'chart-note' });
  const plot = h('div', { class: 'chart-plot', ...(n > 1
    ? { role: 'slider', tabindex: '0', 'aria-label': `${label} by date`, 'aria-valuemin': '1', 'aria-valuemax': String(n) } : { 'aria-hidden': 'true' }) });
  const figure = h('p', { class: 'chart-value' }, value, unitEl);
  const fig = h('figure', { class: `chart${compact ? ' compact' : ''}${skyline ? ' skyline' : ''}${n === 1 ? ' single' : ''}`, 'data-kind': kind, 'aria-label': summary },
    h('div', { class: 'chart-read' }, figure, note), plot,
    table && h('div', { class: 'sr' }, h('table', null, h('caption', null, n > 100 ? `${label}, latest 100` : label),
      h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Date'), h('th', { scope: 'col' }, label))),
      h('tbody', null, pts.slice(-100).reverse().map(p => h('tr', null, h('th', { scope: 'row' }, fmt(p.date, 'long')), h('td', null, say(p))))))));

  let at = n - 1, reading = false, xy = null, cursor, dot;
  function read() {
    const p = pts[at];
    value.textContent = p.text || tidy(p.value);
    unitEl.textContent = p.text ? '' : unit;
    note.textContent = reading ? shortDate(p.date, 'short') : [n > 1 && lead, changeText].filter(Boolean).join(', ');
    fig.classList.toggle('reading', reading);
    if (n > 1) {
      plot.setAttribute('aria-valuenow', String(at + 1));
      plot.setAttribute('aria-valuetext', `${say(p)}, ${fmt(p.date, 'long')}`);
    }
    if (!xy) return;
    cursor.setAttribute('transform', `translate(${xy[at].x} 0)`);
    dot.setAttribute('cx', xy[at].x); dot.setAttribute('cy', xy[at].y);
  }
  const stop = () => { if (reading) { reading = false; at = n - 1; read(); } };

  /** The line is the edge of a solid field that runs off both sides. Its high and low points are named instead of an axis. */
  function drawSkyline(W, H) {
    const top = 40, bottom = 72, edge = 20, d0 = dayNo(first.date), span = dayNo(last.date) - d0, range = highest.value - lowest.value;
    // A change under a kilo or a percent should not look like a cliff.
    const tall = (H - top - bottom) * Math.min(1, range / 1 || 0), rest = (H - top - bottom - tall) / 2;
    xy = pts.map(p => ({
      x: Number((span ? edge + (dayNo(p.date) - d0) / span * (W - edge * 2) : W - edge).toFixed(1)),
      y: Number((top + rest + (range ? (highest.value - p.value) / range * tall : 0)).toFixed(1))
    }));
    const line = `M0 ${xy[0].y}L${xy.map(p => `${p.x} ${p.y}`).join('L')}L${W} ${xy.at(-1).y}`;
    const el = svg('svg', { width: W, height: H, 'aria-hidden': 'true', focusable: 'false' });
    el.append(svg('path', { class: 'chart-field', d: `${line}V${H}H0Z` }), svg('path', { class: 'chart-line', d: line }));
    const e = xy.at(-1);
    el.append(svg('path', { class: 'chart-end', d: `M${e.x - 11} ${e.y + 15}l11 -30h11l-11 30z` }));
    cursor = svg('line', { class: 'chart-cursor', y1: 0, y2: H });
    dot = svg('circle', { class: 'chart-dot', r: 8 });
    el.append(cursor, dot);
    const tag = (cls, words, x, y) => {
      const t = h('span', { class: `chart-tag ${cls}`, 'aria-hidden': 'true' }, words), wide = words.length * 7.6 + 8;
      t.style.left = `${Math.min(Math.max(x - wide / 2, edge - 4), Math.max(edge - 4, W - wide - edge / 2))}px`; t.style.top = `${y}px`;
      return t;
    };
    const at = p => xy[pts.indexOf(p)], when = p => `${say(p)}, ${shortDate(p.date)}`;
    const tags = [];
    if (range && highest !== last) tags.push(tag('high', when(highest), at(highest).x, at(highest).y - 31));
    if (range && lowest !== last) tags.push(tag('low', when(lowest), at(lowest).x, at(lowest).y + 11));
    let to = -Infinity;
    if (span) for (const t of xTicks(first.date, last.date, Math.max(2, Math.floor(W / 74)))) {
      const x = edge + (dayNo(t.date) - d0) / span * (W - edge * 2), wide = t.text.length * 7.6 + 8;
      if (x - wide / 2 < to + 8 || x - wide / 2 < edge - 4 || x + wide / 2 > W - 6) continue;
      to = x + wide / 2;
      tags.push(tag('date', t.text, x, H - 27));
    }
    plot.replaceChildren(el, ...tags);
    read();
  }

  function draw() {
    const W = plot.clientWidth, H = plot.clientHeight;
    if (!W || !H) return;
    if (skyline) { drawSkyline(W, H); return; }
    const scale = yScale(pts.map(p => p.value), H < 150 ? 2 : 4, unit === 'reps' || unit === 'sec'), labels = scale.ticks.map(t => tidy(t));
    const left = Math.max(...labels.map(t => t.length)) * 7 + 14, right = 12, top = 12, bottom = 26;
    const d0 = dayNo(first.date), span = dayNo(last.date) - d0;
    const px = d => span ? left + (dayNo(d) - d0) / span * (W - left - right) : (left + W - right) / 2;
    const py = v => H - bottom - (v - scale.lo) / (scale.hi - scale.lo) * (H - top - bottom);
    xy = pts.map(p => ({ x: Number(px(p.date).toFixed(1)), y: Number(py(p.value).toFixed(1)) }));
    const el = svg('svg', { width: W, height: H, 'aria-hidden': 'true', focusable: 'false' });
    scale.ticks.forEach((t, i) => {
      const y = Math.round(py(t)) + .5;
      const text = svg('text', { class: 'chart-tick', x: left - 12, y: y + 4, 'text-anchor': 'end' }, labels[i]);
      el.append(svg('line', { class: 'chart-grid', x1: left - 4, x2: W, y1: y, y2: y }), text);
    });
    let edge = -Infinity;
    for (const t of xTicks(first.date, last.date, Math.max(2, Math.floor((W - left) / 62)))) {
      const x = px(t.date), wide = t.text.length * 7;
      const start = Math.min(Math.max(x - wide / 2, left - 4), W - wide);
      if (start < edge + 10) continue;
      edge = start + wide;
      el.append(svg('text', { class: 'chart-tick', x: start + wide / 2, y: H - 5, 'text-anchor': 'middle' }, t.text));
    }
    if (n > 1) el.append(svg('path', { class: 'chart-line', d: `M${xy.map(p => `${p.x} ${p.y}`).join('L')}` }));
    if ((W - left) / n > 24) for (const p of xy.slice(0, -1)) el.append(svg('circle', { class: 'chart-pt', cx: p.x, cy: p.y, r: 4 }));
    // The latest value wears Setform's slanted bar.
    const e = xy.at(-1);
    el.append(svg('path', { class: 'chart-end', d: `M${e.x - 7} ${e.y + 10}l7 -20h7l-7 20z` }));
    cursor = svg('line', { class: 'chart-cursor', y1: 2, y2: H - bottom });
    dot = svg('circle', { class: 'chart-dot', r: 6 });
    el.append(cursor, dot);
    plot.replaceChildren(el);
    read();
  }

  if (n > 1) {
    const nearest = e => {
      if (!xy) return;
      const x = e.clientX - plot.getBoundingClientRect().left;
      let best = 0;
      xy.forEach((p, i) => { if (Math.abs(p.x - x) <= Math.abs(xy[best].x - x)) best = i; });
      if (reading && best === at) return;
      at = best; reading = true; read();
    };
    plot.addEventListener('pointerdown', nearest);
    plot.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.buttons) nearest(e); });
    // After a tap the reading stays until focus moves on, so it can be read once the finger lifts.
    plot.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') stop(); });
    plot.addEventListener('blur', stop);
    plot.addEventListener('keydown', e => {
      const page = Math.max(2, Math.round(n / 10));
      if (e.key === 'Escape') { stop(); return; }
      const to = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, PageDown: at - page, PageUp: at + page, Home: 0, End: n - 1 }[e.key];
      if (to == null) return;
      e.preventDefault();
      at = Math.min(n - 1, Math.max(0, to)); reading = true; read();
    });
  }
  read();
  if (skyline) {
    const widest = pts.map(p => tidy(p.value)).reduce((a, b) => b.length > a.length ? b : a);
    fit(figure, { min: 72, max: () => innerWidth < 700 ? 190 : innerHeight < 500 ? 104 : Math.min(250, innerHeight * (innerWidth < 1000 ? .3 : .2)), share: () => innerWidth < 700 || innerWidth >= 1000 || innerHeight < 500 ? .98 : 1.35, longest: on => { value.textContent = on ? widest : tidy(pts[at].value); } });
  }
  new ResizeObserver(draw).observe(plot);
  return fig;
}

/** Body weight, or another check-in value, over time. */
export const weightChart = (points, { unit = 'kg', label = 'Weight', ...rest } = {}) =>
  trendChart(points, { unit, label, noun: 'check-in', emptyTitle: `No ${label.toLowerCase()} yet`, emptyText: 'The trend starts with your first check-in.', ...rest });
