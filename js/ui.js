// Shared DOM helpers and components. No framework.
import { icon } from './icons.js';
export { icon, mark } from './icons.js';

/** h('button', {class:'btn', onclick:fn, 'aria-label':'x', disabled:true, dataset:{a:1}, style:{'--n':2}}, child, 'text', [more]) */
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k === 'value') el.value = v;
    else if (k === 'checked' || k === 'selected' || k === 'disabled' || k === 'hidden') el[k] = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids);
  return el;
}
function add(el, kids) {
  for (const c of kids.flat(Infinity)) if (c != null && c !== false && c !== '') el.append(c.nodeType ? c : String(c));
}
export const clear = (el, ...kids) => { el.replaceChildren(); add(el, kids); return el; };
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** Button. kind: 'primary'|'solid'|'quiet'|'danger'|'plain'. ico is an icon name. */
export function btn(label, { kind = 'quiet', ico, onclick, ...rest } = {}) {
  const { class: cls = '', type = 'button', ...p } = rest;
  return h('button', { type, class: `btn ${kind} ${cls}`, onclick, ...p }, ico && icon(ico, 20), h('span', null, label));
}
export function iconBtn(ico, label, onclick, props = {}) {
  const { class: cls = '', ...p } = props;
  return h('button', { type: 'button', class: `iconbtn ${cls}`, 'aria-label': label, title: label, onclick, ...p }, icon(ico));
}
export const extLink = (label, url, { ico = 'external', class: cls = 'link' } = {}) =>
  h('a', { class: cls, href: url, target: '_blank', rel: 'noopener noreferrer' }, label, icon(ico, 16), h('span', { class: 'sr' }, ' (opens in a new tab)'));

/** Page heading. The h1 receives focus after navigation. */
export function pageHead(title, { meta, actions } = {}) {
  return h('header', { class: 'pagehead' },
    h('div', null, h('h1', { tabindex: '-1' }, title), meta && h('p', { class: 'meta' }, meta)),
    actions && h('div', { class: 'pagehead-actions' }, actions));
}
/** Links between two screens that share a tab. here: the one on show; small: icons only on a phone. */
export const places = (label, options, here, { small = false } = {}) => h('nav', { class: `places${small ? ' small' : ''}`, 'aria-label': label },
  options.map(([id, name]) => h('a', { href: `#/${id}`, 'data-place': id, 'aria-current': id === here ? 'page' : null }, small && icon(id, 20), h('span', null, name))));
export const progressPlaces = here => places('Progress', [['history', 'History'], ['body', 'Body']], here);
/** Card with an h2. */
export function card(title, { meta, class: cls = '', actions, id } = {}, ...kids) {
  return h('section', { class: `card ${cls}`, id, 'aria-label': title || null },
    title && h('header', { class: 'cardhead' }, h('h2', null, title), meta && h('p', { class: 'meta' }, meta), actions),
    kids);
}
/** Setform's signature: one slanted bar per unit (e.g. per set). `on` may be a count or an array of booleans. */
export function slats(on, total, { label, size = 'md', kind } = {}) {
  const flags = Array.isArray(on) ? on : Array.from({ length: total }, (_, i) => i < on);
  return h('span', { class: `slats ${size}`, role: 'img', 'aria-label': label || `${flags.filter(Boolean).length} of ${flags.length}`, 'data-kind': kind },
    flags.map(f => h('i', { class: f ? 'on' : null })));
}
export function kindTag(kind, text) {
  return h('span', { class: 'kindtag', 'data-kind': kind }, icon(kind, 18), text || (kind === 'gym' ? 'Gym' : 'Home'));
}
export function empty(title, text, ...actions) {
  return h('div', { class: 'empty' }, slats(0, 3, { label: ' ', size: 'lg' }), h('p', { class: 'empty-title' }, title), text && h('p', null, text), actions);
}
/** Segmented control: radio semantics. options = [{value,label,ico}] */
export function segmented(label, options, value, onchange, { class: cls = '' } = {}) {
  const wrap = h('div', { class: `seg ${cls}`, role: 'radiogroup', 'aria-label': label });
  const set = (v, focus) => {
    for (const b of wrap.children) {
      const sel = b.dataset.v === String(v);
      b.setAttribute('aria-checked', sel); b.tabIndex = sel ? 0 : -1;
      if (sel && focus) b.focus();
    }
  };
  options.forEach((o, i) => wrap.append(h('button', {
    type: 'button', role: 'radio', dataset: { v: o.value }, 'aria-label': o.aria,
    onclick: () => { set(o.value); onchange(o.value); },
    onkeydown: e => {
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      const n = options[(i + d + options.length) % options.length].value;
      set(n, true); onchange(n);
    }
  }, o.ico && icon(o.ico, 18), h('span', null, o.label))));
  set(value);
  wrap.setValue = set;
  return wrap;
}
/** Labelled field. control is an input/select you built; unit is optional trailing text. Returns wrapper with .error(msg). */
let uid = 0;
export function field(label, control, { hint, unit } = {}) {
  const id = control.id || `f${++uid}`; control.id = id;
  const err = h('p', { class: 'field-error', id: `${id}-e`, role: 'alert' });
  const el = h('div', { class: 'field' }, h('label', { for: id }, label),
    h('div', { class: 'control' }, control, unit && h('span', { class: 'unit', 'aria-hidden': 'true' }, unit)),
    hint && h('p', { class: 'hint', id: `${id}-h` }, hint), err);
  if (hint) control.setAttribute('aria-describedby', `${id}-h`);
  el.error = msg => {
    err.textContent = msg || '';
    control.toggleAttribute('aria-invalid', !!msg);
    if (msg) control.setAttribute('aria-invalid', 'true');
    control.setAttribute('aria-describedby', [hint && `${id}-h`, msg && `${id}-e`].filter(Boolean).join(' '));
  };
  return el;
}

let liveT;
export function announce(text) {
  const l = document.getElementById('live');
  l.textContent = ''; clearTimeout(liveT);
  liveT = setTimeout(() => { l.textContent = text; }, 60);
}
/** toast('Workout cleared', {action:'Undo', onAction, kind:'ok'|'error', ms}) -> dismiss(). One at a time. */
export function toast(text, { action, onAction, kind = 'ok', ms } = {}) {
  const host = document.getElementById('toasts');
  const el = h('div', { class: `toast ${kind}` }, h('p', null, text),
    action && h('button', { type: 'button', class: 'toast-act', onclick: () => { off(); onAction?.(); } }, action),
    iconBtn('close', 'Dismiss', () => off()));
  const life = ms || (action ? 10000 : 4000);
  let t = setTimeout(() => off(), life);
  const hold = () => clearTimeout(t), go = () => { hold(); t = setTimeout(() => off(), life); };
  el.addEventListener('pointerenter', hold); el.addEventListener('pointerleave', go);
  el.addEventListener('focusin', hold); el.addEventListener('focusout', go);
  // Leaves room to scroll the last lines of the page clear of the toast.
  const room = () => document.documentElement.style.setProperty('--toast-h', `${host.firstChild ? host.offsetHeight + 12 : 0}px`);
  function off() { clearTimeout(t); el.remove(); room(); }
  host.replaceChildren(el); room();
  announce(action ? `${text}. ${action} available.` : text);
  return off;
}
/**
 * Bottom sheet on phones, centred dialog on desktop. Returns {close, el, body}.
 * Escape, the close button and the backdrop all dismiss it. Focus returns to the opener.
 */
export function sheet(title, content, { actions, onClose, class: cls = '' } = {}) {
  const opener = document.activeElement;
  const id = `sheet${++uid}`;
  const body = h('div', { class: 'sheet-body' }, content);
  const dlg = h('dialog', { class: `sheet ${cls}`, 'aria-labelledby': id },
    h('div', { class: 'sheet-in' },
      h('header', { class: 'sheet-head' }, h('h2', { id, tabindex: '-1' }, title), iconBtn('close', 'Close', () => close())),
      body, actions && h('footer', { class: 'sheet-foot' }, actions)));
  let done = false;
  function close(result) {
    if (done) return; done = true;
    dlg.close(); dlg.remove();
    if (!document.querySelector('dialog[open]')) document.documentElement.classList.remove('locked');
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    onClose?.(result);
  }
  dlg.addEventListener('cancel', e => { e.preventDefault(); close(); });
  dlg.addEventListener('pointerdown', e => { if (e.target === dlg) close(); });
  document.body.append(dlg);
  dlg.showModal();
  document.documentElement.classList.add('locked');
  dlg.querySelector('[autofocus]') ? dlg.querySelector('[autofocus]').focus() : dlg.querySelector('h2').focus({ preventScroll: true });
  return { close, el: dlg, body };
}
/** Promise<boolean>. Use for destructive or replacing actions. */
export function confirmDialog(title, text, { yes = 'Confirm', no = 'Cancel', danger = false } = {}) {
  return new Promise(res => {
    const s = sheet(title, h('p', null, text), {
      class: 'confirm', onClose: r => res(r === true),
      actions: [btn(no, { onclick: () => s.close(false) }), btn(yes, { kind: danger ? 'danger' : 'primary', onclick: () => s.close(true) })]
    });
  });
}
/** Parses what someone types on a decimal keypad ("72,5" works). null when blank, NaN when invalid. */
export function num(v) {
  const s = String(v ?? '').trim().replace(',', '.');
  if (!s) return null;
  return /^\d+(\.\d*)?$|^\.\d+$/.test(s) ? Number(s) : NaN;
}
