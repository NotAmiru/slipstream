// Food: a printed menu and one open meal. Phones and tablets show one at a time; from 1000px both sit side by side.
import { h, icon, btn, iconBtn, extLink, pageHead, card, clear, empty, plural, announce, toast } from '../ui.js';
import { dropdown } from '../dropdown.js';
import { MEALS } from '../meals.js';
import {
  TYPES, SORTS, findMeal, resolveMeal, variant, swapIndex, isSaved, toggleSaved, selectSwap, listMeals, delta, timeText, steps, kitFor,
} from '../foodlogic.js';

const DEFAULTS = { type: 'all', sort: 'default', saved: false, query: '' };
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
      query: typeof f.query === 'string' ? f.query.slice(0, 60) : '',
    };
  } catch { return {}; }
}
function remember() { try { sessionStorage.setItem(SESSION, JSON.stringify(filters)); } catch { /* lasts until the app closes */ } }

const typeLine = (m) => h('p', { class: 'meal-type' }, h('span', null, m.type), h('span', null, timeText(m)), m.veg && h('span', null, 'Vegetarian'));
const originalTag = () => h('p', { class: 'food-orig' }, 'Original recipe figures');
const FIGS = [['kcal', 'kcal', ''], ['protein', 'protein', 'g'], ['carbs', 'carbs', 'g'], ['fat', 'fat', 'g'], ['fibre', 'fibre', 'g']];
const figures = () => h('dl', { class: 'figs' }, FIGS.map(([k, name]) => h('div', { class: `fig-${k}` }, h('dt', null, name), h('dd', { class: 'num' }))));
function setFigures(dl, n) {
  FIGS.forEach(([k, , unit], i) => {
    clear(dl.children[i].lastChild, String(n[k]), unit && h('small', null, unit));
    // The area of each plate on the meal page follows its grams.
    dl.children[i].style.setProperty('--d', Math.sqrt(n[k]).toFixed(2));
  });
  return dl;
}

// ---- Setting names ----
// Names are set like wood type: the typeface's width axis stretches or narrows each line to fill the measure.
const STOPS = [50, 62, 75, 87, 100, 112, 125, 137, 150];
let widths = null; // word -> its width in em at each stop
function measureWords() {
  const words = new Set(['n', 'n n']);
  for (const m of MEALS) for (const x of [m, ...m.swaps]) x.title.split(' ').forEach((w) => words.add(w));
  const cells = [...words].map((w) => [w, STOPS.map((s) => h('span', { style: { 'font-stretch': `${s}%` } }, w))]);
  const probe = h('div', { class: 'food-probe display', 'aria-hidden': 'true' }, cells.map(([, spans]) => spans));
  document.body.append(probe);
  widths = new Map(cells.map(([w, spans]) => [w, spans.map((s) => s.getBoundingClientRect().width / 100)]));
  probe.remove();
  const [one, two] = [widths.get('n'), widths.get('n n')];
  widths.set(' ', two.map((w, i) => w - 2 * one[i]));
}
const lineWidths = (words) => STOPS.map((_, i) => words.reduce((sum, w) => sum + widths.get(w)[i], widths.get(' ')[i] * (words.length - 1)) + 0.06);
/** The stretch at which a line is `em` wide: 0 if it is too long even at 50, Infinity if too short at 150. */
function stretchFor(w, em) {
  if (em >= w.at(-1)) return Infinity;
  const i = w.findLastIndex((x) => x <= em);
  return i < 0 ? 0 : STOPS[i] + ((STOPS[i + 1] - STOPS[i]) * (em - w[i])) / (w[i + 1] - w[i]);
}
function widthAt(w, stretch) {
  const i = Math.min(STOPS.findLastIndex((s) => s <= stretch), STOPS.length - 2);
  return w[i] + ((w[i + 1] - w[i]) * (stretch - STOPS[i])) / (STOPS[i + 1] - STOPS[i]);
}
function* splits(words) {
  for (let bits = 0; bits < 1 << (words.length - 1); bits++) {
    const lines = [[words[0]]];
    for (let i = 1; i < words.length; i++) (bits >> (i - 1)) & 1 ? lines.push([words[i]]) : lines.at(-1).push(words[i]);
    yield lines;
  }
}
/** Lines as { text, size, stretch }. `poster` gives every line its own size and width; otherwise the lines match. */
function setName(title, width, size, poster) {
  const [low, high] = poster ? [66, 150] : [72, 128];
  let best = null;
  for (const split of splits(title.split(' '))) {
    let cost = split.length * (poster ? 1 : 1.6), common = high;
    const lines = split.map((words) => {
      const w = lineWidths(words), line = { text: words.join(' '), size, stretch: stretchFor(w, width / size) };
      if (words.at(-1) === '&') cost += 3;
      if (line.stretch > high) {
        line.stretch = high;
        if (poster) {
          line.size = Math.min(size * 1.7, width / w.at(-1));
          cost += (line.size / size - 1) + 3 * (1 - (w.at(-1) * line.size) / width);
        }
      } else if (line.stretch < low) {
        line.stretch = low;
        line.size = width / widthAt(w, low);
        cost += 1 + 10 * (1 - line.size / size);
      } else cost += Math.max(0, 100 - line.stretch) / (poster ? 90 : 60);
      common = Math.min(common, line.stretch);
      return line;
    });
    if (!poster) for (const line of lines) line.stretch = common;
    if (!best || cost < best.cost) best = { cost, lines };
  }
  return best.lines;
}
function fitName(el, { poster = false } = {}) {
  const title = el.dataset.name, width = el.clientWidth;
  if (!width) return;
  if (!widths) measureWords();
  const size = poster ? Math.min(width * 0.155, 104) : parseFloat(getComputedStyle(el).fontSize);
  const lines = setName(title, width, size, poster);
  clear(el, lines.flatMap(({ text, size: s, stretch }, i) => [i > 0 && ' ', h('span', { class: 'fit', style: { 'font-size': `${s.toFixed(1)}px`, 'font-stretch': `${stretch.toFixed(1)}%` } }, text)]));
}

export function render(root, params, { store, stage }) {
  const wide = matchMedia('(min-width: 1000px)');
  let open = findMeal(params[0])?.id ?? null; // chosen meal
  let shown = null; // meal in the detail pane, which on wide screens falls back to the first in the list

  // ---- Controls ----
  const picker = (ico, label, options, key) => {
    const text = h('span', { class: 'fctl-text', 'aria-hidden': 'true' });
    const glyph = h('span', { class: 'fctl-ico' });
    const select = dropdown(h('select', {
      'aria-label': label,
      onchange: () => {
        setFilter({ [key]: select.value });
        // Touch pickers leave focus behind, which would keep the tab bar hidden.
        if (matchMedia('(pointer: coarse)').matches) select.blur();
      },
    }, options.map((o) => h('option', { value: o.value }, o.label))));
    const el = h('label', { class: 'fctl', 'data-menu-anchor': true }, glyph, text, select);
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
  const search = h('input', {
    type: 'search', class: 'food-search', 'aria-label': 'Search meals', placeholder: 'Search meals', maxlength: '60',
    autocomplete: 'off', autocapitalize: 'none', enterkeyhint: 'search',
    oninput: () => setFilter({ query: search.value }),
    onkeydown: (e) => { if (e.key === 'Enter') search.blur(); },
  });
  const count = h('p', { class: 'food-count' });
  const reset = btn('Reset', { kind: 'plain', class: 'small food-reset', 'aria-label': 'Reset filters and sorting', onclick: () => { setFilter(DEFAULTS); typeCtl.querySelector('select').focus({ preventScroll: true }); } });

  const list = h('ul', { class: 'meals' });
  const none = h('div', { class: 'food-none' });
  const listPane = h('div', { class: 'food-list' }, h('div', { class: 'food-find' }, icon('search', 20), search),
    h('div', { class: 'food-bar', role: 'group', 'aria-label': 'Filter and sort meals' }, typeCtl, sortCtl, savedCtl),
    h('div', { class: 'food-results' }, count, reset), list, none);
  const head = pageHead('Food');
  head.classList.add('thru');
  const detail = h('section', { class: 'food-detail', 'aria-label': 'Meal details' });
  root.dataset.kind = 'food';
  root.append(h('div', { class: 'stage-space' }), head, listPane, detail);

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
    if (search.value !== filters.query) search.value = filters.query;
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
    fitList();
    if (held) list.querySelector(`[data-f="${held}"]`)?.focus({ preventScroll: true });
    markCurrent();
    list.hidden = !meals.length;
    none.hidden = !!meals.length;
    if (!meals.length) clear(none, noMeals());
  }
  function fitList() { for (const a of list.querySelectorAll('h2 a')) fitName(a); }
  function row(m) {
    const swaps = findMeal(m.id).swaps.length;
    return h('li', { class: 'meal', dataset: { id: m.id } },
      h('h2', null, h('a', { href: `#/food/${m.id}`, dataset: { f: `open-${m.id}`, name: m.title }, onclick: (e) => openFromList(e, m.id) }, m.title)),
      h('div', { class: 'meal-mid' }, h('div', null, typeLine(m), h('p', { class: 'meal-desc' }, m.desc)), h('span', { class: 'meal-kit', 'data-kit': kitFor(m.id), 'aria-hidden': 'true' })),
      m.originalFigures && originalTag(),
      setFigures(figures(), m.n),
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
    if (filters.query.trim()) {
      return empty('No meals found', 'Try a shorter word, or search every meal.', btn('Clear search and filters', { kind: 'solid',
        onclick: () => { setFilter({ type: 'all', saved: false, query: '' }); search.focus({ preventScroll: true }); } }));
    }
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
    scrollTo(0, 0);
    if (!wide.matches) focusMeal(); else announce(`${resolveMeal(store.data, id).title} details shown`);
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
  const fitTitle = () => { const el = detail.querySelector('.food-name'); if (el) fitName(el, { poster: true }); };
  const focusMeal = () => detail.querySelector('h2')?.focus({ preventScroll: true });

  // ---- Detail ----
  let update = null, staged = null;
  function paintDetail() {
    const id = open ?? (wide.matches ? visible()[0]?.id ?? null : null);
    root.toggleAttribute('data-open', open !== null);
    if (id !== shown) {
      shown = id;
      update = null;
      detail.replaceChildren();
      if (id !== null) update = buildDetail(findMeal(id));
    }
    detail.hidden = id === null;
    const kit = kitFor(id);
    if (kit !== staged) stage.show(kit, {}, { size: 'inset', kind: 'food', immediate: staged !== null && !wide.matches });
    staged = kit;
    update?.();
    markCurrent();
    document.title = `${open === null ? 'Food' : resolveMeal(store.data, open).title} · Setform`;
  }

  function buildDetail(meal) {
    const top = h('div', { class: 'food-top' }), dl = figures(), notes = h('div', { class: 'food-notes' }), slab = h('div', { class: 'food-slab' }, dl, notes);
    const title = h('h2', { tabindex: '-1', class: 'food-name' }), about = h('div', { class: 'food-about' });
    top.append(title, about);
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
      top, slab,
      h('div', { class: 'food-body' }, h('div', { class: 'food-col' }, swapCard), h('div', { class: 'food-col' }, method, sources)),
      h('p', { class: 'food-note' }, 'Check ingredients and product labels every time, as products change. Figures are estimates. Setform cannot guarantee that any meal is free from allergens.'));

    function choose(i) {
      // Text above the options can change height, so hold the options still under the finger.
      const before = swapCard.getBoundingClientRect().top;
      const kept = store.update((D) => selectSwap(D, meal.id, i));
      const shift = swapCard.getBoundingClientRect().top - before;
      if (shift) scrollBy({ top: shift, behavior: 'instant' });
      const m = resolveMeal(store.data, meal.id);
      announce(`${m.title}${kept ? ', saved' : ', not saved on this device'}. ${m.originalFigures ? 'Original recipe figures: ' : ''}${m.n.kcal} kcal, ${m.n.protein} grams protein.`);
    }

    return () => {
      const i = swapIndex(store.data, meal.id), m = variant(meal, i);
      const focusKey = saveSlot.contains(document.activeElement);
      clear(saveSlot, saveButton(m, `detail-${m.id}`));
      if (focusKey) saveSlot.querySelector('button').focus({ preventScroll: true });
      // The heading node stays, so focus on it survives a swap.
      title.dataset.name = m.title;
      title.textContent = m.title;
      fitTitle();
      clear(about, typeLine(m), h('p', { class: 'food-lede' }, m.desc));
      setFigures(dl, m.n);
      clear(notes, h('p', { class: 'food-per' }, `Figures for ${m.per}`),
        m.originalFigures && h('div', { class: 'food-warn' }, icon('warn', 22),
          h('p', null, h('strong', null, 'Original recipe figures'), ` These are for ${meal.title}. They have not been recalculated for this swap.`)));
      const recipe = m.links.find((l) => l.recipe), others = m.links.filter((l) => l !== recipe);
      const list = steps(m.method);
      clear(methodBody,
        list.length > 1 ? h('ol', { class: 'steps' }, list.map((s) => h('li', null, s))) : h('p', null, list[0]),
        m.summary && recipe && h('p', { class: 'hint' }, 'This is the short version. The recipe has the full ingredients and steps.'),
        m.summary && recipe && extLink(m.swap && meal.links.some((l) => l.url === recipe.url) ? 'Open the original recipe' : 'Open the full recipe', recipe.url, { class: 'btn kind' }));
      clear(sourceBody, [recipe, ...others].filter(Boolean).map((l) =>
        h('li', null, extLink(l.name, l.url, { class: 'row food-source' }))));
      inputs.forEach((r, k) => { r.checked = k === i; });
      back.disabled = i === 0;
    };
  }

  // ---- Start ----
  const hiddenByFilters = open !== null && wide.matches && !visible().some((m) => m.id === open);
  if (hiddenByFilters) { Object.assign(filters, { type: 'all', saved: false, query: '' }); remember(); }
  paintList();
  paintDetail();
  // After the shell has attached the view, scrolled to the top and focused the page heading.
  queueMicrotask(() => {
    if (!root.isConnected) return;
    fitList(); fitTitle();
    if (open !== null) {
      document.title = `${resolveMeal(store.data, open).title} · Setform`;
      if (document.activeElement === document.body || document.activeElement === head.querySelector('h1')) focusMeal();
      const row = wide.matches && list.querySelector('.current'); // only the menu moves, not the page
      if (row) list.scrollTop += row.getBoundingClientRect().top - list.getBoundingClientRect().top - Math.max(0, (list.clientHeight - row.offsetHeight) / 2);
      if (hiddenByFilters) announce('Filters cleared to show this meal');
    } else if (leftAt) returnToList();
  });

  // Other screens save too, for example when a timer ends. Redraw only for changes that show here.
  const seen = () => JSON.stringify([store.data.stars, store.data.mealSwaps]);
  const redraw = () => { drawn = seen(); paintList(); paintDetail(); };
  let drawn = seen();
  const off = store.subscribe(() => { if (seen() !== drawn) redraw(); });
  wide.addEventListener('change', redraw);
  // Set the names again when the column changes width or the typeface arrives.
  const sized = new ResizeObserver(() => { fitList(); fitTitle(); });
  sized.observe(listPane); sized.observe(detail);
  const fontsIn = () => { widths = null; fitList(); fitTitle(); };
  document.fonts.addEventListener('loadingdone', fontsIn);
  return () => {
    off(); sized.disconnect();
    wide.removeEventListener('change', redraw);
    document.fonts.removeEventListener('loadingdone', fontsIn);
  };
}
