// Body: dated weight and body fat check-ins, the trend, height and date of birth.
import { h, announce, btn, card, clear, confirmDialog, field, iconBtn, num, pageHead, progressPlaces, plural, segmented, sheet, toast } from '../ui.js';
import { fmt, isDate } from '../dates.js';
import { shortDate, tidy, weightChart } from '../charts.js';

const PAGE = 12;
const LIMITS = { k: [20, 400, 'Weight', 'kg'], fat: [2, 75, 'Body fat', '%'] };
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const text = v => typeof v === 'string' || typeof v === 'number' ? String(v) : '';
const has = v => text(v).trim() !== '';
let measure = 'k'; // which trend is showing

/** "82.4 kg", or whatever was stored if it is not a number. */
const show = (v, key) => { const n = num(text(v)); return `${n == null || Number.isNaN(n) ? text(v) : tidy(n)}${key === 'fat' ? '%' : '\u00a0kg'}`; };
const entries = D => Object.entries(D.body).filter(([d, e]) => isDate(d) && isObj(e)).sort((a, b) => a[0] < b[0] ? 1 : -1);
const series = (D, key) => entries(D).map(([date, e]) => ({ date, value: num(text(e[key])) })).filter(p => Number.isFinite(p.value) && p.value > 0);
const own = (o, k) => isObj(o) && Object.hasOwn(o, k) ? o[k] : undefined;

function checkDate(v, today) {
  if (!v) return 'Enter the full date.';
  if (!isDate(v) || v < '1900-01-01') return 'That date does not look right.';
  return v > today ? 'The date cannot be in the future.' : '';
}
function checkNumber(v, key) {
  const n = num(v), [min, max, name, unit] = LIMITS[key];
  if (n == null) return '';
  if (Number.isNaN(n)) return 'Use numbers only, like 72.5.';
  return n < min || n > max ? `${name} should be between ${min} and ${max}${unit === '%' ? '%' : ' kg'}.` : '';
}
const clean = v => { const n = num(v); return n == null ? '' : String(Math.round(n * 100) / 100); };

/** Date, weight and body fat boxes shared by the form and the edit sheet. */
function boxes(values, { today, oninput, stepFrom }) {
  const date = h('input', { type: 'date', name: 'date', value: values.date, max: today, min: '1900-01-01', required: true });
  const number = (key) => h('input', { type: 'text', name: key, inputmode: 'decimal', autocomplete: 'off', enterkeyhint: 'done', maxlength: '7', value: values[key] });
  const k = number('k'), fat = number('fat');
  /** Weight moves by tenths, so two big buttons beat a keyboard. The first press brings back the last weight. */
  const nudge = by => {
    const from = num(k.value), next = from == null || Number.isNaN(from) ? stepFrom() : from + by;
    if (next == null) return;
    k.value = String(Math.round(Math.min(LIMITS.k[1], Math.max(LIMITS.k[0], next)) * 100) / 100);
    k.dispatchEvent(new Event('input', { bubbles: true }));
    announce(show(k.value, 'k'));
  };
  const steps = [iconBtn('minus', 'Take off 0.1 kg', () => nudge(-.1), { class: 'step' }), iconBtn('plus', 'Add 0.1 kg', () => nudge(.1), { class: 'step' })];
  const canStep = () => { for (const b of steps) b.hidden = !stepFrom || stepFrom() == null; };
  canStep();
  const f = { k: field('Weight', k, { unit: 'kg' }), fat: field('Body fat', fat, { unit: '%' }), date: field('Date', date) };
  for (const [key, el] of Object.entries({ k, fat, date })) {
    el.addEventListener('input', () => { f[key].error(''); if (key !== 'date') { f.k.error(''); f.fat.error(''); } oninput(read()); });
  }
  const read = () => ({ date: date.value, k: k.value, fat: fat.value });
  return {
    el: h('div', { class: 'checkin-boxes' }, h('div', { class: 'checkin-weight' }, steps[0], f.k, steps[1]), f.fat, f.date), read, canStep,
    set(v) { date.value = v.date; k.value = v.k; fat.value = v.fat; for (const x of Object.values(f)) x.error(''); },
    /** Returns tidy values, or null after showing what to fix. */
    check(now) {
      const v = read();
      const bad = { k: checkNumber(v.k, 'k'), fat: checkNumber(v.fat, 'fat'), date: checkDate(v.date, now) };
      if (!has(v.k) && !has(v.fat)) bad.k = 'Enter your weight, body fat or both.';
      for (const key of Object.keys(f)) f[key].error(bad[key]);
      const wrong = ['k', 'fat', 'date'].find(key => bad[key]);
      if (wrong) { ({ k, fat, date })[wrong].focus(); return null; }
      return { date: v.date, k: clean(v.k), fat: clean(v.fat) };
    }
  };
}

/** Says exactly what will happen to a check-in that already exists. */
function mergeText(old, v) {
  const parts = [];
  for (const [key, [, , name]] of Object.entries(LIMITS)) {
    const had = has(old[key]), now = has(v[key]);
    if (now && had && show(old[key], key) !== show(v[key], key)) parts.push(`${name} changes from ${show(old[key], key)} to ${show(v[key], key)}.`);
    else if (now && !had) parts.push(`${name} of ${show(v[key], key)} is added.`);
    else if (had) parts.push(`${name} stays at ${show(old[key], key)}.`);
  }
  return parts.join(' ');
}
const merge = (old, v) => ({ ...old, k: has(v.k) ? v.k : text(old.k), fat: has(v.fat) ? v.fat : text(old.fat) });

export function render(root, params, ctx) {
  const { store } = ctx;
  let limit = PAGE, busy = false;

  /** Puts these dates back exactly as they were. */
  function undoable(message, before) {
    toast(message, { action: 'Undo', onAction: () => {
      store.update(D => { for (const [d, e] of Object.entries(before)) e === undefined ? delete D.body[d] : D.body[d] = e; });
      paint(); toast('Undone');
    } });
  }
  /** Taken inside store.update, where anything another tab saved has already been picked up. */
  const snapshot = (D, ...dates) => Object.fromEntries(dates.map(d => [d, structuredClone(own(D.body, d))]));

  // ---- Add a check-in ----
  // Old versions may have kept something else in the draft, so read only what fits and leave the rest alone.
  const draft = store.data.draft;
  const pending = { date: isDate(draft.date) ? draft.date : ctx.today(), k: text(draft.k), fat: text(draft.fat) };
  const restored = has(pending.k) || has(pending.fat);
  if (!restored) pending.date = ctx.today();
  const dropDraft = D => { delete D.draft.date; delete D.draft.k; delete D.draft.fat; };
  const form = boxes(pending, { today: ctx.today(), stepFrom: () => series(store.data, 'k')[0]?.value ?? null, oninput: v => {
    note.hidden = true; weigh(v);
    store.update(D => {
      if (has(v.k) || has(v.fat)) Object.assign(D.draft, v); else dropDraft(D);
    });
  } });
  /** The scale reads what is being typed, or else the latest figure for the trend on show. */
  let staged = false;
  function weigh(v) {
    const typed = num(v.k), last = key => series(store.data, key)[0]?.value;
    const fat = !typed && (measure === 'fat' || last('k') === undefined) && last('fat') !== undefined, value = typed || last(fat ? 'fat' : 'k');
    const params = { value: value ? value.toFixed(1) : '', unit: fat ? '%' : 'kg' };
    if (staged) ctx.stage.update(params); else ctx.stage.show('scale', params, { size: 'compact' });
    staged = true;
  }
  const note = h('div', { class: 'checkin-note', hidden: !restored },
    h('p', null, `Not saved yet${pending.date === ctx.today() ? '' : `, from ${shortDate(pending.date, 'short')}`}`),
    btn('Clear', { kind: 'plain', class: 'small', onclick: () => { store.update(dropDraft); form.set({ date: ctx.today(), k: '', fat: '' }); note.hidden = true; form.el.querySelector('input').focus(); } }));

  async function add(e) {
    e.preventDefault();
    if (busy) return;
    const v = form.check(ctx.today());
    if (!v) return;
    const old = own(store.data.body, v.date);
    if (isObj(old)) {
      busy = true;
      const yes = await confirmDialog(`${shortDate(v.date, 'short')} already has a check-in`, mergeText(old, v), { yes: 'Update it', no: 'Go back' });
      busy = false;
      if (!yes || !root.isConnected) return;
    }
    let before;
    store.update(D => { before = snapshot(D, v.date); D.body[v.date] = merge(own(D.body, v.date) ?? {}, v); dropDraft(D); });
    form.set({ date: ctx.today(), k: '', fat: '' });
    note.hidden = true;
    document.activeElement?.blur?.();
    if (!has(v[measure])) measure = has(v.k) ? 'k' : 'fat';
    paint();
    undoable(`${old ? 'Updated' : 'Saved'} ${shortDate(v.date, 'short')}`, before);
  }

  // ---- Edit and delete ----
  const editsOf = D => isObj(D.draft.edits) ? D.draft.edits : {};
  const dropEdit = (D, date) => {
    if (!isObj(D.draft.edits)) return;
    delete D.draft.edits[date];
    if (!Object.keys(D.draft.edits).length) delete D.draft.edits;
  };
  function edit(date) {
    const entry = own(store.data.body, date), kept = own(editsOf(store.data), date);
    if (!isObj(entry)) return;
    const now = { date, k: text(entry.k), fat: text(entry.fat) };
    const start = isObj(kept) ? { date: isDate(kept.date) ? kept.date : date, k: text(kept.k), fat: text(kept.fat) } : now;
    const f = boxes(start, { today: ctx.today(), oninput: v => store.update(D => {
      if (JSON.stringify(v) === JSON.stringify(now)) { dropEdit(D, date); return; }
      if (!isObj(D.draft.edits)) D.draft.edits = {};
      D.draft.edits[date] = v;
    }) });
    const save = async e => {
      e?.preventDefault();
      if (busy) return;
      const v = f.check(ctx.today());
      if (!v) return;
      const other = v.date !== date && own(store.data.body, v.date);
      if (isObj(other)) {
        busy = true;
        const yes = await confirmDialog(`${shortDate(v.date, 'short')} already has a check-in`,
          `Moving this one there combines them. ${mergeText(other, v)}`, { yes: 'Combine them', no: 'Go back' });
        busy = false;
        if (!yes) return;
      }
      let before;
      store.update(D => {
        before = snapshot(D, date, v.date);
        const from = own(D.body, date) ?? {};
        if (v.date === date) D.body[date] = { ...from, k: v.k, fat: v.fat };
        else {
          const target = own(D.body, v.date);
          D.body[v.date] = isObj(target) ? merge({ ...from, ...target }, v) : { ...from, k: v.k, fat: v.fat };
          delete D.body[date];
        }
        dropEdit(D, date);
      });
      s.close('saved');
      paint();
      focusRow(v.date);
      undoable(`Updated ${shortDate(v.date, 'short')}`, before);
    };
    const s = sheet('Edit check-in', h('form', { novalidate: true, onsubmit: save }, f.el, h('button', { type: 'submit', hidden: true })), {
      // Closing with the cross, Escape or the backdrop keeps what was typed. Cancel throws it away.
      onClose: why => {
        if (why === 'cancel') store.update(D => dropEdit(D, date));
        if (why !== 'saved') { paint(); focusRow(date); }
      },
      actions: [btn('Cancel', { onclick: () => s.close('cancel') }), btn('Save changes', { kind: 'primary', onclick: save })]
    });
  }
  async function remove(date) {
    const entry = own(store.data.body, date);
    if (!isObj(entry)) return;
    const what = ['k', 'fat'].filter(key => has(entry[key])).map(key => show(entry[key], key)).join(' and ');
    if (!await confirmDialog('Delete this check-in?', `${fmt(date, 'long')}${what ? `: ${what}` : ''}.`, { yes: 'Delete', danger: true })) return;
    let before;
    const next = entries(store.data).map(([d]) => d);
    const i = next.indexOf(date);
    store.update(D => { before = snapshot(D, date); delete D.body[date]; dropEdit(D, date); });
    paint();
    focusRow(next[i + 1] ?? next[i - 1]);
    undoable(`Deleted ${shortDate(date, 'short')}`, before);
  }
  const focusRow = date => {
    const el = (date && list.querySelector(`[data-date="${date}"] button`)) || list.querySelector('h2');
    if (el) { if (el.localName === 'h2') el.tabIndex = -1; el.focus({ preventScroll: true }); } else root.querySelector('h1').focus({ preventScroll: true });
  };

  // ---- Trend and list ----
  const trend = h('section', { class: 'body-trend', 'aria-label': 'Trend' }), which = h('div', { class: 'body-which' });
  const bw = h('div', { class: 'bw' });
  const list = h('section', { class: 'card body-list', 'aria-label': 'Check-ins' });
  const NAMES = { k: 'Weight', fat: 'Body fat' };
  function paintTrend() {
    const points = { k: series(store.data, 'k'), fat: series(store.data, 'fat') };
    const both = points.k.length && points.fat.length;
    const key = points[measure].length ? measure : points.fat.length ? 'fat' : 'k';
    const any = points[key].length > 0;
    const draw = m => clear(trend, h('h2', { class: 'sr' }, NAMES[m]), any
      ? weightChart(points[m], { unit: m === 'k' ? 'kg' : '%', label: NAMES[m], table: false, skyline: true })
      : [h('p', { class: 'body-first' }, 'Step on the scales.'), h('p', { class: 'body-lead' }, 'Your first weight starts the line. Each one after that shows which way it is going.')]);
    bw.classList.toggle('is-new', !any);
    clear(which, both > 0 && segmented('Show trend for', [{ value: 'k', label: 'kg', aria: 'Weight, kg' }, { value: 'fat', label: '%', aria: 'Body fat, %' }], key, m => { measure = m; draw(m); weigh(form.read()); }));
    draw(key); form.canStep();
  }
  function paintList(focusAt) {
    const all = entries(store.data), edits = editsOf(store.data);
    list.hidden = !all.length;
    if (!all.length) { clear(list); return; }
    clear(list,
      h('header', { class: 'cardhead' }, h('h2', null, 'Check-ins'), h('p', { class: 'meta' }, plural(all.length, 'entry', 'entries'))),
      h('ul', { class: 'rows' }, all.slice(0, limit).map(([date, e]) => h('li', { class: 'row checkin', dataset: { date } },
        h('div', { class: 'checkin-what' },
          h('p', { class: 'checkin-date' }, shortDate(date, 'short'), own(edits, date) && h('b', null, 'Unsaved changes')),
          h('p', { class: 'checkin-values num' }, has(e.k) && h('span', null, show(e.k, 'k')), has(e.fat) && h('span', { class: 'fat' }, show(e.fat, 'fat'), h('span', { class: 'sr' }, ' body fat')))),
        iconBtn('edit', `Edit ${fmt(date, 'long')}`, () => edit(date), { class: 'bare' }),
        iconBtn('trash', `Delete ${fmt(date, 'long')}`, () => remove(date), { class: 'bare' })))),
      all.length > limit && btn(`Show ${Math.min(PAGE, all.length - limit)} more`, { class: 'wide more', onclick: () => { const at = limit; limit += PAGE; paintList(at); } }));
    if (focusAt) list.querySelectorAll('.checkin')[focusAt]?.querySelector('button').focus({ preventScroll: true });
  }
  const paint = () => {
    if (root.isConnected) { paintTrend(); paintList(); weigh(form.read()); }
    // Another tab's save can replace this screen while a dialog or an undo is still open over it.
    else if (/^#\/body\b/.test(location.hash)) ctx.refresh();
  };

  // ---- Height and date of birth ----
  function profile() {
    const p = store.data.profile, box = (key, label, unit, mode) => {
      const el = h('input', { type: 'text', inputmode: mode, autocomplete: 'off', maxlength: '4', value: text(p[key]) });
      return [el, field(label, el, { unit })];
    };
    const [ft, ftF] = box('ft', 'Height, feet', 'ft', 'numeric'), [inch, inF] = box('inch', 'Height, inches', 'in', 'decimal');
    const dob = h('input', { type: 'date', autocomplete: 'bday', min: '1900-01-01', max: ctx.today(), value: isDate(p.dob) ? p.dob : '' });
    const dobF = field('Date of birth (optional)', dob), age = h('p', { class: 'meta age', 'aria-live': 'polite' });
    const checks = {
      ft: v => { const n = num(v); return n == null || (Number.isInteger(n) && n >= 1 && n <= 8) ? '' : 'Feet should be 1 to 8.'; },
      inch: v => { const n = num(v); return n == null || (n >= 0 && n < 12) ? '' : 'Inches should be 0 to 11.'; },
      dob: v => v ? checkDate(v, ctx.today()).replace('The date', 'Your date of birth') : dob.validity.badInput ? 'Enter the full date.' : ''
    };
    const showAge = () => {
      const v = dob.value, t = ctx.today();
      const years = v && !checks.dob(v) ? Number(t.slice(0, 4)) - Number(v.slice(0, 4)) - (t.slice(5) < v.slice(5) ? 1 : 0) : null;
      age.textContent = years == null ? '' : `Age ${years}`;
    };
    for (const [key, el, f] of [['ft', ft, ftF], ['inch', inch, inF], ['dob', dob, dobF]]) {
      el.addEventListener('input', () => {
        const bad = checks[key](el.value);
        if (!bad) { f.error(''); store.update(D => { D.profile[key] = el.value.trim(); }); }
        if (key === 'dob') showAge();
      });
      el.addEventListener('blur', () => {
        const bad = checks[key](el.value);
        f.error(bad && `${bad} Not saved.`);
      });
    }
    showAge();
    return card('About you', { class: 'body-about', meta: 'Saves as you type' },
      h('div', { class: 'about-boxes' },
        h('div', { class: 'height' }, ftF, inF), h('div', { class: 'dob' }, dobF, age)));
  }

  bw.append(trend,
    h('form', { class: 'body-add', novalidate: true, 'aria-label': 'New check-in', onsubmit: add },
      h('h2', null, 'New check-in'), note, form.el, btn('Save check-in', { kind: 'primary', type: 'submit', class: 'huge' })));
  const head = pageHead('Body', { actions: which });
  head.classList.add('thru');
  head.prepend(progressPlaces('body'));
  root.append(h('div', { class: 'stage-space' }), head, bw, h('div', { class: 'body-more' }, list, profile()));
  paintTrend(); paintList();
  weigh(pending);
  // Another tab or a restored backup changed the data underneath this screen.
  return store.subscribe((D, info) => { if (info?.source === 'external' || info?.source === 'replace') ctx.refresh(); });
}
