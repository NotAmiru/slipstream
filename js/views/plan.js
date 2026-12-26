// Edit plan: week editor, progression tips, timer sound, backups, installing and privacy.
import { dropdown } from '../dropdown.js';
import { h, icon, btn, card, clear, sheet, toast, field, announce, plural } from '../ui.js';
import { allWorkouts, isBuiltIn, workoutOf } from '../programme.js';
import { hasDraft, workoutFacts } from './builder.js';
import { fmt, weekDays, dayIndex } from '../dates.js';
import { planOf, setDay, totals } from '../training.js';
import { MAX_SIZE, exportText, fileName, readBackup, summarise } from '../backup.js';
import { isStandalone, isIOS } from '../pwa.js';

const TIPS = [
  ['Work inside the range.', 'For 3 × 6–8, choose a weight you can lift for 6 to 8 reps.'],
  ['Every set at the top? Go heavier.', 'Setform then suggests the next step up. Until that happens, repeat the same weight.'],
  ['Keep 1–3 reps in reserve.', 'Most sets should end before your form does.'],
  ['Sets can use different weights.', 'Each one is remembered separately for next time.'],
  ['Sharp pain means stop.', 'Swap the exercise for one that feels fine.']
];
const steps = (...items) => h('ol', { class: 'plan-steps' }, items.map(i => h('li', null, i)));

export function render(root, params, ctx) {
  const { store } = ctx;
  const week = weekEditor(ctx), mine = ownCard(ctx), sound = soundCard(store), backup = backupCard(ctx, () => sync()), privacy = privacyCard(store);
  // The planned week as a full bar: changing a day changes its plate.
  const load = () => ({ days: planOf(store.data).map(id => ({ kind: workoutOf(store.data, id).kind, done: true })) });
  ctx.stage.show('week', load(), { size: 'half' });
  let bar = JSON.stringify(load());
  const sync = () => { const now = JSON.stringify(load()); if (now !== bar) { bar = now; ctx.stage.update(load()); } week.sync(); mine.sync(); sound.sync(); backup.sync(); privacy.sync(); };
  root.append(
    h('div', { class: 'stage-space' }),
    h('header', { class: 'plan-head thru' },
      h('a', { class: 'btn small quiet plan-back', href: '#/overview' }, icon('left', 20), 'Overview'),
      h('h1', { tabindex: '-1' }, 'Edit plan')),
    h('div', { class: 'plan-cols' },
      h('div', { class: 'plan-col' }, week.el, mine.el,
        card('How to progress', {}, h('ul', { class: 'plan-tips' }, TIPS.map(([a, b]) => h('li', null, h('strong', null, a), ' ', b)))), sound.el),
      h('div', { class: 'plan-col' }, backup.el, moveCard(), isStandalone() ? '' : installCard(), privacy.el)));
  if (params[0] === 'backup') requestAnimationFrame(() => backup.el.scrollIntoView());
  return store.subscribe(sync);
}

/* Week */

function weekEditor({ store, today }) {
  const names = weekDays(today()).map(d => fmt(d, 'weekday')), now = dayIndex(today());
  const groups = () => ['Gym', 'Home'].flatMap(label => [false, true].map(own => {
    const list = allWorkouts(store.data).filter(w => w.kind === label.toLowerCase() && !!w.own === own);
    return list.length ? h('optgroup', { label: own ? `${label}, your own` : label }, list.map(w => h('option', { value: w.id, dataset: { ico: w.kind, kind: w.kind } }, w.title))) : [];
  }));
  // The select covers its whole row, so a tap anywhere on a day opens the list.
  const rows = names.map((name, i) => {
    const tag = h('span', { class: 'plate on', 'aria-hidden': 'true' });
    const select = dropdown(h('select', { 'aria-label': `${name} workout`, onchange: () => change(i, Number(select.value)) }, groups()));
    const el = h('li', { class: 'pw-row' }, select, tag, h('span', { class: 'pw-day', 'aria-hidden': 'true' }, i === now ? `${name}, today` : name), icon('down', 20));
    return { el, tag, select };
  });
  const choices = () => allWorkouts(store.data).filter(w => w.own).map(w => w.id + w.kind + w.title).join('|');
  let listed = choices();
  const sync = () => rows.forEach((r, i, { length }) => {
    const w = workoutOf(store.data, planOf(store.data)[i]);
    if (listed !== choices()) { clear(r.select, groups()); if (i === length - 1) listed = choices(); }
    r.select.value = String(w.id);
    r.select.classList.toggle('long', w.title.length > 15);
    if (r.el.dataset.kind !== w.kind) { r.el.dataset.kind = w.kind; r.tag.dataset.kind = w.kind; clear(r.tag, icon(w.kind, 19)); }
  });
  const flash = (...ids) => ids.filter(i => i >= 0).forEach(i => { const { el } = rows[i]; el.classList.remove('pw-moved'); void el.offsetWidth; el.classList.add('pw-moved'); });
  function change(day, pid) {
    let before, from;
    const saved = store.update(D => { before = planOf(D); from = isBuiltIn(pid) ? before.indexOf(pid) : -1; setDay(D, day, pid); });
    if (before[day] === pid) return sync();
    sync(); flash(day, from);
    if (!saved) return toast(store.status.message, { kind: 'error', ms: 10000 });
    const title = id => workoutOf(store.data, id)?.title;
    toast(from >= 0 ? `${names[day]} is now ${title(pid)}. ${names[from]} is ${title(before[day])}.` : `${names[day]} is now ${title(pid)}, instead of ${title(before[day])}.`, {
      action: 'Undo', onAction: () => {
        store.update(D => { D.plan = before; });
        sync(); flash(day, from); rows[day].select.focus({ preventScroll: true }); announce('Week put back as it was');
      }
    });
  }
  sync();
  return { sync, el: card('Your week', {}, h('p', { class: 'hint pw-hint' }, 'Tap a day and pick its workout. If another day has it, the two trade places. Past workouts stay as they are.'), h('ol', { class: 'pw' }, rows.map(r => r.el))) };
}

/* The user's own workouts */

function ownCard({ store, today }) {
  const body = h('div'), days = weekDays(today()).map(d => fmt(d, 'weekday').slice(0, 3));
  const sync = () => {
    const D = store.data, plan = planOf(D), list = allWorkouts(D).filter(w => w.own), draft = hasDraft(D, 'new');
    clear(body, list.length > 0 && h('ul', { class: 'own-list' }, list.map(w => {
      const on = days.filter((_, i) => plan[i] === w.id).join(', ');
      return h('li', { class: 'own-row', 'data-kind': w.kind }, h('span', { class: 'plate on', 'aria-hidden': 'true' }, icon(w.kind, 19)),
        h('span', { class: 'bd-w' }, h('b', null, w.title), h('small', null, `${hasDraft(D, w.id) ? 'Unsaved changes. ' : ''}${workoutFacts(w)}${on ? `. ${on}` : ''}`)),
        h('a', { class: 'btn quiet small', href: `#/build/${w.id}`, 'aria-label': `Edit ${w.title}` }, 'Edit'));
    })), !list.length && h('p', { class: 'hint' }, 'Choose your own exercises, sets and rests, or change a copy of a workout above.'),
    h('div', { class: 'own-go' }, h('a', { class: `btn ${draft ? 'solid' : 'quiet'}`, href: '#/build' }, icon(draft ? 'edit' : 'plus', 20), draft ? 'Carry on building' : 'Build a workout')));
  };
  sync();
  return { sync, el: card('Your workouts', { class: 'plan-own' }, body) };
}

/* Sound */

function soundCard(store) {
  const box = h('input', {
    type: 'checkbox', class: 'switch', id: 'plan-sound', role: 'switch', 'aria-describedby': 'plan-sound-h',
    onchange: () => { if (!store.update(D => { D.sound = box.checked; })) toast(store.status.message, { kind: 'error', ms: 10000 }); }
  });
  const slot = h('div');
  import('../timer.js').then(t => { if (t.testSound) slot.append(btn('Play test sound', { ico: 'sound', class: 'small', onclick: () => t.testSound() })); }).catch(() => {});
  const sync = () => { box.checked = store.data.sound !== false; };
  sync();
  return { sync, el: card('Timer sound', {},
    h('div', { class: 'row' }, h('label', { class: 'grow', for: 'plan-sound' }, 'Sound when a timer ends'), box), slot,
    h('p', { class: 'hint', id: 'plan-sound-h' }, 'On iPhone, web apps cannot play a sound while the phone is locked or another app is open. The timer keeps the right time and catches up when you come back. Silent mode may also mute it.')) };
}

/* Backups */

const year = d => `${fmt(d, 'dm')} ${d.slice(0, 4)}`.replaceAll(' ', '\u00a0');
const when = iso => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? 'earlier' : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };

function backupCard({ store, today }, sync) {
  // The pressed button may have gone, so focus moves to this card's heading.
  const changed = () => { sync(); const t = el.querySelector('h2'); t.tabIndex = -1; t.focus({ preventScroll: true }); };
  const error = h('p', { class: 'field-error bk-error', role: 'alert' });
  const previous = h('div', { class: 'bk-prev' });
  const fail = msg => { error.textContent = msg; };
  const file = h('input', { type: 'file', accept: '.json,.txt,application/json,text/plain', hidden: true, 'aria-label': 'Backup file', onchange: async () => {
    const f = file.files[0];
    if (!f) return;
    fail('');
    if (f.size > MAX_SIZE) { file.value = ''; return fail('This file is larger than 25 MB, so it is unlikely to be a Setform backup. Nothing has changed.'); }
    let text;
    try { text = await f.text(); } catch { return fail('This file could not be opened. Nothing has changed. Try choosing it again.'); } finally { file.value = ''; }
    const res = readBackup(text);
    if (res.ok) preview(res, 'Check this backup', 'Backup'); else fail(`${res.error} Nothing on this device has changed.`);
  } });

  async function download() {
    const name = fileName(today()), text = exportText(store.data);
    if (isIOS() && isStandalone() && navigator.canShare) {
      const f = new File([text], name, { type: 'application/json' });
      if (navigator.canShare({ files: [f] })) {
        try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; }
      }
    }
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = h('a', { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    toast('Backup file ready. Keep it somewhere safe.');
  }
  async function copy() {
    const text = exportText(store.data);
    try { await navigator.clipboard.writeText(text); toast('Backup copied. Paste it into Notes or a message to yourself.'); } catch {
      const area = h('textarea', { class: 'bk-text', readonly: true, rows: 9, 'aria-label': 'Backup text', value: text, onfocus: () => area.select() });
      sheet('Copy your backup', [h('p', { class: 'hint' }, 'Copying was blocked. Select all of this text and copy it yourself.'), area]);
    }
  }
  function paste() {
    const area = h('textarea', { class: 'bk-text', rows: 8, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', autofocus: true });
    const f = field('Backup text', area, { hint: 'Paste all of it, from the first { to the last }.' });
    area.addEventListener('input', () => f.error(''));
    const s = sheet('Paste a backup', f, { actions: [btn('Cancel', { onclick: () => s.close() }), btn('Check backup', { kind: 'primary', onclick: () => {
      const res = readBackup(area.value);
      if (!res.ok) { f.error(`${res.error} Nothing on this device has changed.`); area.focus(); return; }
      s.close(); fail(''); preview(res, 'Check this backup', 'Backup');
    } })] });
  }
  function preview({ data, summary: b, warnings = [] }, title, column) {
    const a = summarise(store.data), blank = !a.workouts && !a.checkins && !a.meals && !a.own;
    const line = (label, key) => h('tr', null, h('th', { scope: 'row' }, label), h('td', null, String(a[key])), h('td', null, String(b[key])));
    const range = x => (x.from ? (x.from === x.to ? year(x.from) : `${year(x.from)} to ${year(x.to)}`) : 'None');
    const less = b.workouts < a.workouts || b.checkins < a.checkins || b.own < a.own;
    const s = sheet(title, [
      h('table', { class: 'bk-cmp' }, h('caption', { class: 'sr' }, `What is on this device compared with the ${column.toLowerCase()}`),
        h('thead', null, h('tr', null, h('td', null), h('th', { scope: 'col' }, 'This device'), h('th', { scope: 'col' }, column))),
        h('tbody', null, line('Workouts', 'workouts'), line('Sets', 'sets'), line('Check-ins', 'checkins'), line('Saved meals', 'meals'), a.own + b.own > 0 && line('Your own workouts', 'own'),
          h('tr', { class: 'bk-dates' }, h('th', { scope: 'row' }, 'Dates'), h('td', null, range(a)), h('td', null, range(b))))),
      less ? h('p', { class: 'bk-note' }, icon('warn', 20), h('span', null, `This ${column.toLowerCase()} has fewer records than this device.`)) : [],
      warnings.length ? h('details', { class: 'bk-warn' }, h('summary', null, icon('info', 20), `${plural(warnings.length, 'note')} about this backup`, icon('down', 18)), h('ul', null, warnings.map(w => h('li', null, w)))) : [],
      h('p', { class: 'hint' }, blank ? 'This device has no records yet, so nothing will be lost.' : 'This replaces everything on this device, including your week. The records here now are kept as a previous copy, so you can go back.')
    ], { actions: [btn('Cancel', { onclick: () => s.close() }), btn(blank ? 'Restore' : 'Replace records', { kind: 'primary', onclick: () => { s.close(); apply(data); } })] });
  }
  function apply(data) {
    const before = store.data, saved = store.replace(data, 'Before restoring a backup');
    changed();
    if (store.data === before) return fail(store.status.message || 'The backup could not be restored. Nothing has changed.');
    if (!saved) return fail(`The backup is open but not saved. ${store.status.message}`);
    fail('');
    toast(`Restored ${plural(summarise(store.data).workouts, 'workout')}. Your earlier records are kept.`, {
      action: 'Undo', onAction: () => {
        const ok = store.restoreRecovery();
        changed();
        if (ok) toast('Your earlier records are back.'); else fail(store.status.message || 'The previous copy could not be restored.');
      }
    });
  }
  const show = () => {
    const r = store.recovery();
    clear(previous, r && [h('h3', null, 'Previous copy'),
      h('p', { class: 'hint' }, `Kept ${when(r.savedAt)}, with ${plural(totals(r.data).workouts, 'workout')} and ${plural(Object.keys(r.data.body).length, 'check-in')}.`),
      btn('Restore the previous copy', { ico: 'undo', class: 'wide', onclick: () => preview({ data: r.data, summary: summarise(r.data) }, 'Restore previous copy', 'Previous copy') })]);
  };
  show();
  const el = card('Back up and restore', { id: 'backup' },
    h('h3', null, 'Back up'), h('p', { class: 'hint' }, 'Save a copy of your workouts, check-ins, saved meals and settings.'),
    h('div', { class: 'bk-pair' }, btn('Download file', { kind: 'solid', ico: 'download', onclick: download }), btn('Copy as text', { ico: 'copy', onclick: copy })),
    h('h3', null, 'Restore'), h('p', { class: 'hint' }, 'You see what is in the backup before anything changes.'),
    h('div', { class: 'bk-pair' }, btn('Upload file', { ico: 'upload', onclick: () => file.click() }), btn('Paste text', { ico: 'edit', onclick: paste })),
    file, error, previous);
  return { sync: show, el };
}

/* Moving, installing, privacy */

const moveCard = () => card('Move from the old Setform', {},
  steps('In the old app, open Overview, then Edit plan, then Back up. Copy the text or save the file.',
    'Open this app from its Home Screen icon.', 'Come back to this page and choose Upload file or Paste text.'),
  h('p', { class: 'hint' }, 'Safari and the Home Screen app can keep separate records, so restore inside the app you will train with. The old app keeps its own copy.'));

const installCard = () => card('Install on iPhone', {},
  steps('Open this page in Safari and tap Share. If you cannot see it, tap the three dots first.', 'Tap Add to Home Screen. You may need to scroll down.', 'Turn on Open as Web App.', 'Tap Add.'),
  h('p', { class: 'hint' }, 'It then opens full screen and works offline.'));

function privacyCard(store) {
  const status = h('div', { class: 'plan-store' });
  const sync = () => {
    const { state, message } = store.status, bad = state === 'full' || state === 'unavailable';
    clear(status, icon(bad ? 'warn' : 'check', 20), h('p', null, state === 'ok' ? 'Saving on this device is working.' : message),
      bad && btn('Try again', { class: 'small', onclick: () => { if (store.retry()) toast('Saved on this device.'); else toast(store.status.message, { kind: 'error' }); } }),
      state === 'recovered' && btn('Got it', { class: 'small', onclick: () => store.dismissStatus() }));
    status.classList.toggle('bad', bad);
  };
  sync();
  return { sync, el: card('Your data', {}, status,
    h('p', null, 'Your records stay on this device. There is no account, no tracking and no cloud sync, so they do not appear on your other devices.'),
    h('p', null, h('strong', null, 'Removing the app or clearing website data deletes them.'), ' Back up now and then, and before changing phone.')) };
}
