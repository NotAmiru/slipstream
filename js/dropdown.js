// A drop-down in the app's own style, for a mouse or trackpad. The <select> stays in charge of the value and of its label;
// this only draws the list. Phones and tablets keep their built-in picker, which suits a thumb better.
import { h, icon } from './ui.js';

const mouse = matchMedia('(hover: hover) and (pointer: fine)');
let closeOpen = null, uid = 0;

/** Gives a select the styled list. An option's data-ico adds an icon, and data-kind colours it as a plate. */
export function dropdown(select) {
  const open = (e) => { e.preventDefault(); closeOpen?.owner === select ? closeOpen() : show(select); };
  select.addEventListener('mousedown', (e) => { if (e.button === 0 && mouse.matches && !select.disabled) { select.focus({ preventScroll: true }); open(e); } });
  select.addEventListener('keydown', (e) => {
    if (mouse.matches && !e.ctrlKey && !e.metaKey && ['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key)) open(e);
  });
  return select;
}

function show(select) {
  closeOpen?.();
  const id = `menu${++uid}`, options = [...select.options];
  let at = Math.max(0, select.selectedIndex), typed = '', typedAt = 0;
  const items = options.map((o, i) => h('li', {
    role: 'option', id: `${id}-${i}`, 'aria-selected': String(i === select.selectedIndex), onclick: () => choose(i), onpointermove: () => { if (at !== i) mark(i, false); },
  }, o.dataset.ico && h('span', { class: 'menu-ico', 'data-kind': o.dataset.kind }, icon(o.dataset.ico, 18)), h('span', null, o.label), icon('check', 20)));
  const rows = [...select.children].map((c, n) => (c.localName === 'optgroup'
    ? h('ul', { role: 'group', 'aria-labelledby': `${id}-g${n}` }, h('li', { role: 'presentation', class: 'menu-group', id: `${id}-g${n}` }, c.label), [...c.children].map((o) => items[o.index]))
    : items[c.index]));
  const list = h('div', { class: 'menu', role: 'listbox', id, tabindex: '-1', popover: 'manual', 'aria-label': select.getAttribute('aria-label') }, rows);

  function mark(i, scroll = true) {
    items[at]?.classList.remove('at');
    at = i; items[i].classList.add('at');
    list.setAttribute('aria-activedescendant', items[i].id);
    if (scroll) items[i].scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }
  function choose(i) {
    close();
    if (i === select.selectedIndex) return;
    select.selectedIndex = i;
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function close(refocus = true) {
    if (closeOpen !== close) return;
    closeOpen = null;
    removeEventListener('pointerdown', outside, true); removeEventListener('resize', away); removeEventListener('scroll', scrolled, true); removeEventListener('hashchange', away);
    list.remove(); select.classList.remove('is-open');
    if (refocus && select.isConnected) select.focus({ preventScroll: true });
  }
  close.owner = select;
  const away = () => close(false);
  const outside = (e) => { if (!list.contains(e.target) && e.target !== select) away(); };
  const scrolled = (e) => { if (e.target !== list) away(); };

  list.addEventListener('keydown', (e) => {
    const step = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1, PageDown: at + 8, PageUp: at - 8 }[e.key];
    if (step !== undefined) mark(Math.max(0, Math.min(items.length - 1, step)));
    else if (e.key === 'Enter' || (e.key === ' ' && !(typed && e.timeStamp - typedAt < 700))) choose(at);
    else if (e.key === 'Escape') { e.stopPropagation(); close(); }
    else if (e.key === 'Tab') return close(); // focus is back on the select, so Tab carries on from there
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
      typed = (e.timeStamp - typedAt < 700 ? typed : '') + e.key.toLowerCase(); typedAt = e.timeStamp;
      const from = typed.length === 1 ? at + 1 : at, order = [...items.keys()].map((_, k) => (from + k) % items.length);
      const hit = order.find((i) => options[i].label.toLowerCase().startsWith(typed));
      if (hit !== undefined) mark(hit);
    } else return;
    e.preventDefault();
  });

  // Inside an open sheet, so that the list is not behind it.
  (select.closest('dialog') ?? document.body).append(list);
  list.showPopover?.();
  const box = (select.closest('[data-menu-anchor]') ?? select).getBoundingClientRect(), width = Math.min(Math.max(box.width, 250), 440), below = innerHeight - box.bottom - 16, above = box.top - 16;
  const up = below < Math.min(list.scrollHeight, 300) && above > below;
  Object.assign(list.style, {
    width: `${width}px`, left: `${Math.max(12, Math.min(box.left, innerWidth - width - 12))}px`, maxHeight: `${Math.min(up ? above : below, 460)}px`,
    [up ? 'bottom' : 'top']: `${up ? innerHeight - box.top + 8 : box.bottom + 8}px`,
  });
  closeOpen = close; select.classList.add('is-open');
  addEventListener('pointerdown', outside, true); addEventListener('resize', away); addEventListener('scroll', scrolled, true); addEventListener('hashchange', away);
  list.focus({ preventScroll: true });
  mark(at);
}
