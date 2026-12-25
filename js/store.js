// Saves everything on this device. The data stays usable in memory whatever happens to storage.
import { emptyData, isObject, isPlan, isTimer } from './backup.js';

export { emptyData };

export const KEY = 'setform.v2';
export const RECOVERY_KEY = 'setform.v2.recovery';
export const CORRUPT_PREFIX = 'setform.v2.corrupt.';
export const LEGACY_KEY = 'setform.v1';
const PROBE_KEY = 'setform.probe';
const SCHEMA = 2;

const MESSAGES = {
  unavailable: 'This browser is not letting Setform save. Your changes will be lost when you close it, so download a backup from Edit plan.',
  full: 'Storage on this device is full, so your latest changes are not saved. Keep Setform open and download a backup from Edit plan.',
};

const isQuota = (e) => e?.name === 'QuotaExceededError' || e?.name === 'NS_ERROR_DOM_QUOTA_REACHED'
  || e?.code === 22 || e?.code === 1014;

function parseRecord(text) {
  try {
    const record = JSON.parse(text);
    return isObject(record) && isObject(record.data) ? record : null;
  } catch {
    return null;
  }
}

/** Fills gaps and tidies legacy types, keeping unknown fields. `damaged` names sections that had to be reset. */
function open(source) {
  const base = emptyData();
  const data = { ...base, ...source };
  const damaged = [];
  const reset = (key, good) => {
    if (good) return;
    if (source[key] !== undefined && source[key] !== null) damaged.push(key);
    data[key] = base[key];
  };
  reset('plan', isPlan(data.plan));
  for (const key of ['logs', 'body', 'profile', 'draft', 'mealSwaps']) reset(key, isObject(data[key]));
  reset('stars', Array.isArray(data.stars));
  if (typeof data.sound !== 'boolean') data.sound = base.sound;
  if (!isTimer(data.timer)) data.timer = null;

  const text = (o, field) => { if (typeof o[field] === 'number') o[field] = String(o[field]); };
  for (const log of Object.values(data.logs)) {
    if (!Array.isArray(log?.ex)) continue;
    for (const e of log.ex) {
      if (!Array.isArray(e?.rows)) continue;
      for (const row of e.rows) if (isObject(row)) { text(row, 'k'); text(row, 'r'); }
    }
  }
  for (const entry of Object.values(data.body)) if (isObject(entry)) { text(entry, 'k'); text(entry, 'fat'); }
  for (const [id, n] of Object.entries(data.mealSwaps)) if (typeof n === 'string' && /^\d+$/.test(n)) data.mealSwaps[id] = Number(n);
  return { data, damaged };
}

const newer = (a, b) => (a.rev ?? 0) > (b.rev ?? 0)
  || ((a.rev ?? 0) === (b.rev ?? 0) && String(a.savedAt ?? '') > String(b.savedAt ?? ''));

/**
 * @param storage a Storage-like object; left out, the browser's localStorage is found on init()
 * @param win event source for changes made in other tabs
 */
export function createStore(storage, win = globalThis.window) {
  let area = storage ?? null;
  let data = emptyData();
  let record = { schema: SCHEMA, rev: 0, savedAt: '' }; // everything in the saved record except data
  let seen = null; // the exact text last read or written
  let unsaved = false;
  let unkept = null; // damaged text still waiting to be copied somewhere safe
  let recoveryCopy = null;
  let status = { state: 'ok', message: '' };
  const listeners = new Set();

  const setStatus = (state, message = MESSAGES[state] ?? '') => { status = { state, message }; };
  const failed = (e) => { setStatus(isQuota(e) ? 'full' : 'unavailable'); return false; };
  const notify = (source) => {
    for (const fn of [...listeners]) {
      try { fn(data, { source }); } catch (e) { console.error(e); }
    }
  };

  function connect() {
    try {
      area ??= globalThis.localStorage;
      if (!area) throw new Error('No storage');
      const token = String(Date.now());
      area.setItem(PROBE_KEY, token);
      const same = area.getItem(PROBE_KEY) === token;
      area.removeItem(PROBE_KEY);
      if (!same) throw new Error('Storage did not keep a test value');
      return true;
    } catch (e) {
      // Some private modes report "full" even when nothing is stored.
      let used = 0;
      try { used = area?.length ?? 0; } catch { /* blocked */ }
      setStatus(isQuota(e) && used > 0 ? 'full' : 'unavailable');
      return false;
    }
  }

  const read = (key) => { try { return area?.getItem(key) ?? null; } catch { return null; } };

  /** Copies damaged text aside. Until this works the original is never overwritten. */
  function keepDamaged() {
    if (unkept === null) return;
    for (let i = 0; i < (area.length ?? 0); i += 1) {
      const key = area.key?.(i);
      if (key?.startsWith(CORRUPT_PREFIX) && area.getItem(key) === unkept) { unkept = null; return; }
    }
    let ts = Date.now();
    while (area.getItem(CORRUPT_PREFIX + ts) !== null) ts += 1;
    area.setItem(CORRUPT_PREFIX + ts, unkept);
    unkept = null;
  }

  /** Another tab saved while this one could not. This tab's data wins, so set the other aside. */
  function keepOtherTab(stored) {
    try {
      area.setItem(RECOVERY_KEY, JSON.stringify({
        savedAt: new Date().toISOString(), reason: 'Changes made in another tab', data: stored.data,
      }));
    } catch { /* no room: saving the current data matters more */ }
  }

  function save() {
    unsaved = true;
    try {
      area ??= globalThis.localStorage;
      if (!area) throw new Error('No storage');
      keepDamaged();
      const current = area.getItem(KEY);
      const stored = parseRecord(current);
      if (stored && current !== seen && newer(stored, record)) keepOtherTab(stored);
      const next = {
        ...record,
        schema: Math.max(SCHEMA, Number(record.schema) || 0),
        rev: Math.max(record.rev ?? 0, Number(stored?.rev) || 0) + 1,
        savedAt: new Date().toISOString(),
      };
      const text = JSON.stringify({ ...next, data });
      area.setItem(KEY, text);
      if (area.getItem(KEY) !== text) throw new Error('Storage did not keep the data');
      record = next;
      seen = text;
      unsaved = false;
      if (status.state === 'full' || status.state === 'unavailable') setStatus('ok');
      return true;
    } catch (e) {
      return failed(e);
    }
  }

  function adopt(text) {
    const parsed = parseRecord(text);
    if (!parsed) return null;
    const { data: raw, ...rest } = parsed;
    const opened = open(raw);
    data = opened.data;
    record = { ...rest, rev: Number(rest.rev) || 0 };
    seen = text;
    unsaved = false;
    return opened.damaged;
  }

  /** Picks up newer data saved by another tab. Unsaved changes here are never thrown away. */
  function sync() {
    const text = read(KEY);
    if (text === null || text === seen || unsaved || unkept !== null) return false;
    const other = parseRecord(text);
    if (!other || !newer(other, record)) return false;
    adopt(text);
    return true;
  }

  function load() {
    const text = read(KEY);
    if (text !== null) {
      const damaged = adopt(text);
      if (damaged && !damaged.length) return;
      unkept = text;
      if (damaged) {
        setStatus('recovered', `Part of your saved data was damaged (${damaged.join(', ')}) and has been reset. A copy of the original has been kept.`);
      } else {
        const spare = parseRecord(read(RECOVERY_KEY)) ?? parseRecord(read(LEGACY_KEY));
        if (spare) data = open(spare.data).data;
        setStatus('recovered', spare
          ? 'Your saved data could not be read, so an earlier copy was opened. The original has been kept. Restore a backup if anything is missing.'
          : 'Your saved data could not be read. The original has been kept. Restore a backup to carry on where you left off.');
      }
      const notice = status;
      if (save()) status = notice;
      return;
    }

    const legacy = read(LEGACY_KEY);
    if (legacy === null) return;
    const old = parseRecord(legacy);
    if (!old) {
      setStatus('recovered', 'Data from the earlier version could not be read. It has been left untouched. Restore a backup to bring it across.');
      return;
    }
    const opened = open(old.data);
    data = opened.data;
    if (opened.damaged.length) {
      setStatus('recovered', `Some data from the earlier version was damaged (${opened.damaged.join(', ')}). The original has been left untouched.`);
    }
    save();
  }

  function init() {
    setStatus('ok');
    connect();
    load();
    if (win?.addEventListener) {
      const check = () => { if (sync()) notify('external'); };
      win.addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) check(); });
      // iOS can freeze a page, so it may miss storage events.
      win.addEventListener('pageshow', check);
      win.addEventListener('focus', check);
    }
    return status;
  }

  function update(fn) {
    sync();
    fn(data);
    const saved = save();
    notify('update');
    return saved;
  }

  function recovery() {
    const stored = parseRecord(read(RECOVERY_KEY));
    return recoveryCopy ?? (stored && { ...stored, data: open(stored.data).data });
  }

  /** Swaps in other data after keeping a copy of the current data. Does nothing if storage is too full for the copy. */
  function replace(next, reason = '') {
    sync();
    const copy = { savedAt: new Date().toISOString(), reason, data: structuredClone(data) };
    try {
      if (!area) throw new Error('No storage');
      area.setItem(RECOVERY_KEY, JSON.stringify(copy));
      recoveryCopy = null;
    } catch (e) {
      if (isQuota(e)) {
        setStatus('full', 'There is not enough storage to keep a recovery copy, so nothing was replaced.');
        notify('status');
        return false;
      }
      recoveryCopy = copy;
    }
    data = open(structuredClone(next)).data;
    const saved = save();
    notify('replace');
    return saved;
  }

  function restoreRecovery() {
    const copy = recovery();
    return copy ? replace(copy.data, 'Before restoring the recovery copy') : false;
  }

  return {
    init,
    update,
    replace,
    recovery,
    restoreRecovery,
    /** Tries again to save, for example after space has been freed. */
    retry: () => { const saved = save(); notify('status'); return saved; },
    /** Hides the one-off "recovered" message. */
    dismissStatus: () => { if (status.state === 'recovered') { setStatus('ok'); notify('status'); } },
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    get data() { return data; },
    get status() { return status; },
  };
}

export const store = createStore();
