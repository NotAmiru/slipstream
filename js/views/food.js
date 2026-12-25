// Food: a list of meals and one open meal. Phones and tablets show one at a time; from 1100px both sit side by side.
import { h, icon, btn, iconBtn, extLink, pageHead, card, clear, empty, plural, announce, toast } from '../ui.js';
import {
  TYPES, SORTS, findMeal, resolveMeal, variant, swapIndex, isSaved, toggleSaved, selectSwap, listMeals, delta, timeText, steps,
} from '../foodlogic.js';

const DEFAULTS = { type: 'all', sort: 'default', saved: false };
const SESSION = 'setform.food';
const filters = { ...DEFAULTS, ...remembered() };
let leftAt = null; // { id, y }: where the list was when a meal was opened over it

function remembered() {
  try {
    const f = JSON.parse(sessionStorage.getItem(SESSION)) ?? {};
    return {
      type: TYPES.includes(f.type) ? f.type : 'all',
      sort: SORTS.some((s) => s.value === f.sort) ? f.sort : 'default',
      saved: f.saved === true,
    };
  } catch { return {}; }
}
function remember() { try { sessionStorage.setItem(SESSION, JSON.stringify(filters)); } catch { /* lasts until the app closes */ } }

const typeLine = (m) => h('p', { class: 'meal-type' }, h('span', null, m.type), h('span', null, timeText(m)), m.veg && h('span', null, 'Vegetarian'));
const originalTag = () => h('p', { class: 'food-orig' }, 'Original recipe figures');
const FIGS = [['kcal', 'kcal', ''], ['protein', 'Protein', 'g'], ['carbs', 'Carbs', 'g'], ['fat', 'Fat', 'g'], ['fibre', 'Fibre', 'g']];
const figures = (m) => h('dl', { class: 'figs' }, FIGS.map(([k, name, unit]) =>
  h('div', { class: `fig-${k}` }, h('dt', null, name), h('dd', { class: 'num' }, String(m.n[k]), unit && h('small', null, unit)))));

export function render(root, params, { store }) {
  const wide = matchMedia('(min-width: 1100px)');
  let open = findMeal(params[0])?.id ?? null; // chosen meal
  let shown = null; // meal in the detail pane, which on wide screens falls back to the first in the list

  // ---- Controls ----
  const picker = (ico, label, options, key) => {
    const text = h('span', { class: 'fctl-text', 'aria-hidden': 'true' });
    const glyph = h('span', { class: 'fctl-ico' });
    const select = h('select', {
      'aria-label': label,
      onchange: () => {
        setFilter({ [key]: select.value });
        // Touch pickers leave focus behind, which would keep the tab bar hidden.
        if (matchMedia('(pointer: coarse)').matches) select.blur();
      },
    }, options.map((o) => h('option', { value: o.value }, o.label)));
    const el = h('label', { class: 'fctl' }, glyph, text, select);
    el.sync = (short, icoNow = ico) => {
      select.value = filters[key];
      text.textContent = short;
      clear(glyph, icon(icoNow, 18));
      el.classList.toggle('on', filters[key] !== DEFAULTS[key]);
    };
    return el;
  };
  const typeCtl = picker('stack', 'Meal type', [{ value: 'all', label: 'All types' }, ...TYPES.map((t) => ({ value: t, label: t }))], 'type');
  const sortCtl = picker('sort', 'Sort by', SORTS, 'sort');
  const savedIco = h('span', { class: 'fctl-ico' });
  const savedCtl = h('button', { type: 'button', class: 'fctl', onclick: () => setFilter({ saved: !filters.saved }) }, savedIco, h('span', { class: 'fctl-text' }, 'Saved'));
  const count = h('p', { class: 'food-count' });
  const reset = btn('Reset', { kind: 'plain', class: 'small food-reset', 'aria-label': 'Reset filters and sorting', onclick: () => { setFilter(DEFAULTS); typeCtl.querySelector('select').focus({ preventScroll: true }); } });

  const list = h('ul', { class: 'meals' });
  const none = h('div', { class: 'card food-none' });
  const listPane = h('div', { class: 'food-list' },
    h('div', { class: 'food-bar', role: 'group', 'aria-label': 'Filter and sort meals' }, typeCtl, sortCtl, savedCtl),
    h('div', { class: 'food-results' }, count, reset), list, none);
  const head = pageHead('Food');
  const detail = h('section', { class: 'food-detail', 'aria-label': 'Meal details' });
  root.append(head, listPane, detail);

  function setFilter(change) {
    Object.assign(filters, change);
    remember();
    if (open !== null && !visible().some((m) => m.id === open)) { open = null; history.replaceState(null, '', '#/food'); }
    paintList();
    paintDetail();
    announce(countText());
  }
  const visible = () => listMeals(store.data, filters);
  const countText = () => {
    const sort = SORTS.find((s) => s.value === filters.sort);
    return [plural(visible().length, 'meal'), sort.dir && sort.label].filter(Boolean).join(' · ');
  };

  // ---- List ----
  function paintList() {
    const sort = SORTS.find((s) => s.value === filters.sort);
    typeCtl.sync(filters.type === 'all' ? 'All types' : filters.type);
    sortCtl.sync(sort.short ?? 'Sort by', sort.dir ? (sort.dir > 0 ? 'up' : 'down') : 'sort');
    clear(savedIco, icon(filters.saved ? 'bookmarked' : 'bookmark', 18));
    savedCtl.classList.toggle('on', filters.saved);
    savedCtl.setAttribute('aria-pressed', filters.saved);
    count.textContent = countText();
    reset.hidden = Object.keys(DEFAULTS).every((k) => filters[k] === DEFAULTS[k]);

    const meals = visible();
    const held = list.contains(document.activeElement) ? document.activeElement.dataset.f : null;
    clear(list, meals.map(row));
    if (held) list.querySelector(`[data-f="${held}"]`)?.focus({ preventScroll: true });
    markCurrent();
    list.hidden = !meals.length;
    none.hidden = !!meals.length;
    if (!meals.length) clear(none, noMeals());
  }
  function row(m) {
    const swaps = findMeal(m.id).swaps.length;
    return h('li', { class: 'meal', dataset: { id: m.id } },
      typeLine(m),
      h('h2', null, h('a', { href: `#/food/${m.id}`, dataset: { f: `open-${m.id}` }, onclick: (e) => openFromList(e, m.id) }, m.title)),
      h('p', { class: 'meal-desc' }, m.desc),
      m.originalFigures && originalTag(),
      figures(m),
      h('p', { class: 'meal-foot' }, h('span', null, `Figures for ${m.per}`), h('span', { class: 'meal-swap' }, icon('swap', 16), m.swap ? 'Swapped' : plural(swaps, 'swap'))),
      saveButton(m, `save-${m.id}`));
  }
  function saveButton(m, key) {
    const on = isSaved(store.data, m.id);
    return iconBtn(on ? 'bookmarked' : 'bookmark', `Save ${m.title}`, () => save(m), { class: 'bare meal-save', 'aria-pressed': String(on), dataset: { f: key } });
  }
  function save(m) {
    const at = visible().findIndex((x) => x.id === m.id);
    const fromList = list.contains(document.activeElement);
    store.update((D) => toggleSaved(D, m.id));
    const on = isSaved(store.data, m.id);
    if (on || !filters.saved) return announce(on ? `${m.title} saved` : `${m.title} removed from saved`);
    // The card has just left the Saved list: keep the place and offer a way back.
    toast(`${m.title} removed from saved`, { action: 'Undo', onAction: () => store.update((D) => { if (!isSaved(D, m.id)) toggleSaved(D, m.id); }) });
    if (!fromList) return;
    const links = list.querySelectorAll('h2 a');
    (links[Math.min(at, links.length - 1)] ?? savedCtl).focus({ preventScroll: true });
  }
  function noMeals() {
    const type = filters.type === 'all' ? '' : `${filters.type.toLowerCase()} `;
    const anySaved = listMeals(store.data, { saved: true }).length > 0;
    const all = () => { setFilter({ type: 'all', saved: false }); savedCtl.focus({ preventScroll: true }); };
    if (!anySaved) return empty('No saved meals yet', 'Use the bookmark on any meal to keep it here.', btn('Show all meals', { kind: 'solid', onclick: all }));
    return empty(`No saved ${type}meals`, 'Your saved meals are under other meal types.',
      btn('Show all saved', { kind: 'solid', onclick: () => { setFilter({ type: 'all' }); savedCtl.focus({ preventScroll: true }); } }));
  }
  function markCurrent() {
    for (const li of list.children) {
      const on = wide.matches && Number(li.dataset.id) === shown;
      li.classList.toggle('current', on);
      const a = li.querySelector('h2 a');
      on ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current');
    }
  }

  // ---- Opening and closing ----
  function openFromList(e, id) {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
    e.preventDefault();
    open = id;
    if (wide.matches) history.replaceState(null, '', `#/food/${id}`);
    else {
      leftAt = { id, y: scrollY };
      history.pushState({ fromFoodList: true }, '', `#/food/${id}`);
    }
    paintDetail();
    detail.scrollTop = 0;
    if (!wide.matches) { scrollTo(0, 0); focusMeal(); } else announce(`${resolveMeal(store.data, id).title} details shown`);
  }
  function close() {
    if (history.state?.fromFoodList) return history.back(); // the shell re-renders, then returnToList runs
    leftAt ??= { id: open, y: null };
    open = null;
    history.replaceState(null, '', '#/food');
    paintDetail();
    returnToList();
  }
  function returnToList() {
    const { id, y } = leftAt;
    leftAt = null;
    const link = list.querySelector(`[data-f="open-${id}"]`);
    scrollTo(0, y ?? 0);
    if (link && y === null) link.closest('li').scrollIntoView({ block: 'center', behavior: 'instant' });
    (link ?? head.querySelector('h1')).focus({ preventScroll: true });
  }
  const focusMeal = () => detail.querySelector('h2')?.focus({ preventScroll: true });

  // ---- Detail ----
  let update = null;
  function paintDetail() {
    const id = open ?? (wide.matches ? visible()[0]?.id ?? null : null);
    root.toggleAttribute('data-open', open !== null);
    if (id !== shown) {
      shown = id;
      update = null;
      detail.replaceChildren();
      if (id !== null) update = buildDetail(findMeal(id));
      detail.scrollTop = 0;
    }
    detail.hidden = id === null;
    update?.();
    markCurrent();
    document.title = `${open === null ? 'Food' : resolveMeal(store.data, open).title} · Setform`;
  }

  function buildDetail(meal) {
    const top = h('div', { class: 'food-top' }), slab = h('div', { class: 'food-slab' });
    const saveSlot = h('span', { class: 'food-save' });
    const method = card('Method', { class: 'food-method' }), sources = card('Sources', { class: 'food-sources' });
    const methodBody = h('div'), sourceBody = h('ul', { class: 'rows' });
    method.append(methodBody);
    sources.append(sourceBody);

    const name = `swap-${meal.id}`;
    const options = Array.from({ length: meal.swaps.length + 1 }, (_, i) => {
      const v = variant(meal, i), d = delta(meal, i);
      const change = (k, unit) => d && h('span', { class: 'delta' }, d[k] === 0 ? 'same' : `${d[k] > 0 ? '+' : '−'}${Math.abs(d[k])}${unit}`);
      return h('label', { class: 'swap' },
        h('input', { type: 'radio', name, value: String(i), onchange: () => choose(i) }),
        h('span', { class: 'swap-text' },
          h('span', { class: 'swap-name' }, v.label), !i && h('span', { class: 'swap-orig' }, 'Original'),
          h('span', { class: 'swap-qty' }, v.qty)),
        v.originalFigures
          ? h('span', { class: 'swap-figs unverified' }, 'No verified figures for this swap')
          : h('span', { class: 'swap-figs' },
            h('span', null, h('b', { class: 'num' }, String(v.n.kcal)), ' kcal ', change('kcal', '')),
            h('span', null, h('b', { class: 'num' }, `${v.n.protein}g`), ' protein ', change('protein', 'g'))));
    });
    const inputs = options.map((o) => o.querySelector('input'));
    const back = btn('Use original', { kind: 'quiet', ico: 'undo', class: 'small', onclick: () => { choose(0); inputs[0].focus({ preventScroll: true }); } });
    const swapCard = h('fieldset', { class: 'card food-swaps' },
      h('legend', { class: 'sr' }, 'Swap ingredients'),
      h('header', { class: 'cardhead' }, h('h2', null, 'Swap ingredients')),
      h('div', { class: 'swap-list' }, options),
      h('div', { class: 'swap-foot' }, h('p', { class: 'hint' }, 'Your choice saves automatically.'), back));

    detail.append(
      h('div', { class: 'food-nav' }, btn('All meals', { kind: 'quiet', ico: 'left', class: 'small food-back', onclick: close }), saveSlot),
      top, h('div', { class: 'food-col' }, slab, swapCard), h('div', { class: 'food-col' }, method, sources),
      h('p', { class: 'food-note' }, 'Check ingredients and product labels every time, as products change. Figures are estimates. Setform cannot guarantee that any meal is free from allergens.'));

    function choose(i) {
      // Text above the options can change height, so hold the options still under the finger.
      const before = swapCard.getBoundingClientRect().top;
      const kept = store.update((D) => selectSwap(D, meal.id, i));
      const shift = swapCard.getBoundingClientRect().top - before;
      if (shift) (getComputedStyle(detail).overflowY === 'auto' ? detail : window).scrollBy({ top: shift, behavior: 'instant' });
      const m = resolveMeal(store.data, meal.id);
      announce(`${m.title}${kept ? ', saved' : ', not saved on this device'}. ${m.originalFigures ? 'Original recipe figures: ' : ''}${m.n.kcal} kcal, ${m.n.protein} grams protein.`);
    }

    return () => {
      const i = swapIndex(store.data, meal.id), m = variant(meal, i);
      const focusKey = saveSlot.contains(document.activeElement);
      clear(saveSlot, saveButton(m, `detail-${m.id}`));
      if (focusKey) saveSlot.querySelector('button').focus({ preventScroll: true });
      // The heading node stays, so focus on it survives a swap.
      let title = top.querySelector('h2');
      if (!title) { title = h('h2', { tabindex: '-1' }); top.append(title); }
      title.textContent = m.title;
      top.querySelector('.meal-type')?.remove();
      top.querySelector('.food-lede')?.remove();
      title.before(typeLine(m));
      title.after(h('p', { class: 'food-lede' }, m.desc));
      clear(slab, figures(m), h('p', { class: 'food-per' }, `Figures for ${m.per}`),
        m.originalFigures && h('div', { class: 'food-warn' }, icon('warn', 20),
          h('p', null, h('strong', null, 'Original recipe figures'), ` These are for ${meal.title}. They have not been recalculated for this swap.`)));
      const recipe = m.links.find((l) => l.recipe), others = m.links.filter((l) => l !== recipe);
      const list = steps(m.method);
      clear(methodBody,
        list.length > 1 ? h('ol', { class: 'steps' }, list.map((s) => h('li', null, s))) : h('p', null, list[0]),
        m.summary && recipe && h('p', { class: 'hint' }, 'This is the short version. The recipe has the full ingredients and steps.'),
        m.summary && recipe && extLink(m.swap ? 'Open the original recipe' : 'Open the full recipe', recipe.url, { class: 'btn solid' }));
      clear(sourceBody, [recipe, ...others].filter(Boolean).map((l) =>
        h('li', null, extLink(l.name, l.url, { class: 'row food-source' }))));
      inputs.forEach((r, k) => { r.checked = k === i; });
      back.disabled = i === 0;
    };
  }

  // ---- Start ----
  const hiddenByFilters = open !== null && wide.matches && !visible().some((m) => m.id === open);
  if (hiddenByFilters) { Object.assign(filters, { type: 'all', saved: false }); remember(); }
  paintList();
  paintDetail();
  // After the shell has attached the view, scrolled to the top and focused the page heading.
  queueMicrotask(() => {
    if (!root.isConnected) return;
    if (open !== null) {
      document.title = `${resolveMeal(store.data, open).title} · Setform`;
      if (document.activeElement === document.body || document.activeElement === head.querySelector('h1')) focusMeal();
      if (wide.matches) list.querySelector('.current')?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      if (hiddenByFilters) announce('Filters cleared to show this meal');
    } else if (leftAt) returnToList();
  });

  const off = store.subscribe(() => { paintList(); paintDetail(); });
  const relayout = () => { paintList(); paintDetail(); };
  wide.addEventListener('change', relayout);
  return () => { off(); wide.removeEventListener('change', relayout); };
}
