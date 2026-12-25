// Calendar dates as 'YYYY-MM-DD' strings. Arithmetic uses UTC so clock changes cannot shift a day;
// only todayStr() and parse() touch the device's time zone.

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December'];
const DAY_MS = 86400000;

const pad = (n, w = 2) => String(n).padStart(w, '0');
const parts = (s) => s.split('-').map(Number);
const utc = (s) => Date.parse(`${s}T00:00:00Z`);
const fromUtc = (ms) => new Date(ms).toISOString().slice(0, 10);

/** True only for a real calendar date written as YYYY-MM-DD. */
export function isDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const ms = utc(s);
  return !Number.isNaN(ms) && fromUtc(ms) === s;
}

/** Today on this device. Accepts a Date or epoch milliseconds. */
export function todayStr(now = new Date()) {
  const d = new Date(now);
  return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local noon on the given date. */
export function parse(s) {
  const [y, m, d] = parts(s);
  return new Date(y, m - 1, d, 12);
}

export const addDays = (s, n) => fromUtc(utc(s) + n * DAY_MS);
/** Monday = 0 … Sunday = 6. */
export const dayIndex = (s) => (new Date(utc(s)).getUTCDay() + 6) % 7;
export const weekStart = (s) => addDays(s, -dayIndex(s));
export function weekDays(s) {
  const start = weekStart(s);
  return DAYS.map((_, i) => addDays(start, i));
}

export function fmt(s, style = 'short') {
  if (!isDate(s)) return String(s ?? '');
  const [y, m, d] = parts(s);
  const day = DAYS[dayIndex(s)];
  const month = MONTHS[m - 1];
  switch (style) {
    case 'long': return `${day} ${d} ${month} ${y}`;
    case 'dm': return `${d} ${month.slice(0, 3)}`;
    case 'weekday': return day;
    case 'month': return month;
    default: return `${day.slice(0, 3)} ${d} ${month.slice(0, 3)}`;
  }
}
