// Overview: the week as a loaded barbell, today's workout, then the week, eight weeks, weight, bests and a meal.
import { h, icon, mark, card, empty, plural } from '../ui.js';
import { weightChart } from '../charts.js';
import { mealIdea } from '../foodlogic.js';
import { KIND_LABEL, allWorkouts, kindOf, workoutOf } from '../programme.js';
import { fmt, weekDays, weekStart, isDate } from '../dates.js';
import { getLog, pastWorkouts, pidFor, planOf, progress, versions, weekSummary, eightWeeks, streak, monthBests, num } from '../training.js';

const link = (D, pid, date, today) => `#/${kindOf(D, pid)}/${pid}${date === today ? '' : `?date=${date}`}`;
const NEVER = '\u2013';

export function render(root, params, ctx) {
  const D = ctx.store.data, today = ctx.today(), week = readWeek(D, today);
  root.append(
    h('div', { class: 'stage-space' }),
    h('header', { class: 'ov-head thru' },
      h('div', { class: 'brand' }, mark(36), h('span', { class: 'wordmark' }, 'Setform')),
      h('div', { class: 'ov-when' }, h('h1', { tabindex: '-1' }, 'Overview'), h('p', null, fmt(today, 'long'))),
      h('a', { class: 'btn small quiet ov-edit', href: '#/plan' }, icon('sliders', 20), 'Edit plan')),
    todayPart(D, today),
    h('div', { class: 'ov-more' }, weekPart(D, today, week), weeksPart(D, today), weightPart(D), bestsPart(D, today), mealPart(D, today) ?? ''));
  const stop = loadBar(ctx, week, today);
  // A hold can finish, or another tab can save, while this screen is open.
  // Rest timers save too; redrawing for those would only lose the reader's place.
  const state = () => JSON.stringify({ ...ctx.store.data, timer: null });
  let drawn = state();
  const off = ctx.store.subscribe(() => { const now = state(); if (now !== drawn) { drawn = now; ctx.refresh(); } });
  return () => { stop(); off(); };
}

/* The bar: one plate for each day trained */

let last = null; // the plates this bar was last seen carrying, so only a new one slides on
function loadBar({ stage }, week, today) {
  const days = week.map(d => ({ kind: d.kind, done: !!d.got, today: d.date === today }));
  const start = weekStart(today), done = days.map(d => d.done);
  const before = last?.start === start ? last.done : null;
  const fresh = before && done.some((d, i) => d && !before[i]);
  const show = (list, immediate) => stage.show('week', { days: list }, { kind: week.find(d => d.date === today).shown.kind, size: 'hero', immediate });
  let wait;
  if (fresh) {
    show(days.map((d, i) => ({ ...d, done: d.done && before[i] })), true);
    wait = setTimeout(() => stage.update({ days }), 450);
  } else show(days, !!before);
  last = { start, done };
  return () => clearTimeout(wait);
}

/** Each day with what was planned and what was really done. */
function readWeek(D, today) {
  const sum = weekSummary(D, today), logs = pastWorkouts(D).filter(x => kindOf(D, x.pid));
  const now = pickToday(D, today).pick.pid;
  return weekDays(today).map(date => {
    const got = sum.byDate[date], plan = pidFor(D, date), mine = logs.filter(x => x.date === date);
    // A trained day opens what was done: the planned workout if it was, otherwise the latest.
    const pid = got ? (mine.find(x => x.pid === plan) ?? mine[0])?.pid ?? plan : date === today ? now : plan;
    const both = !!(got?.gym && got?.home), w = workoutOf(D, pid);
    return { date, got, pid, both, shown: w, kind: w.kind, future: date > today, titles: got && mine.length ? mine.map(x => x.title) : [w.title] };
  });
}

/* Today */

/** Whatever was started today, unfinished work first; otherwise the plan. */
function pickToday(D, today) {
  const planned = pidFor(D, today);
  const started = allWorkouts(D, { archived: true }).map(({ id }) => ({ pid: id, log: getLog(D, today, id) })).filter(x => x.log)
    .map(x => ({ ...x, ...progress(x.log, x.pid, D), at: new Date(x.log.started ?? 0).getTime() || 0 }));
  const rank = x => (x.state === 'resume' ? 2 : x.state === 'review' ? 1 : 0);
  started.sort((a, b) => rank(b) - rank(a) || b.at - a.at);
  return { planned, pick: started[0] ?? { pid: planned, log: null, ...progress(null, planned, D) } };
}

/** Breaks a title into the two most even lines, so it can be set as large as the longer one allows. */
function twoLines(title) {
  const words = title.split(' ');
  const cuts = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]);
  const size = c => Math.max(...c.map(l => l.length));
  return cuts.sort((a, b) => size(a) - size(b))[0] ?? [title];
}

function todayPart(D, today) {
  const { planned, pick: { pid, log, done, total, state } } = pickToday(D, today), w = workoutOf(D, pid);
  const groups = log ? log.ex.map(e => e.rows.map(r => r?.ok === true)) : w.exercises.map(e => Array(e.sets).fill(false));
  const label = { start: 'Start workout', resume: 'Resume workout', review: 'Review workout' }[state];
  const lines = twoLines(w.title), longest = Math.max(...lines.map(l => l.length));
  const other = versions(D, planned).includes(pid) ? null : workoutOf(D, planned);
  const facts = state === 'review' ? `Done. All ${total} sets logged` : state === 'resume' ? `${done} of ${total} sets done`
    : `${plural(groups.length, 'exercise')}, ${plural(total, 'set')}`;
  return h('section', { class: 'ov-today', 'data-kind': w.kind, 'aria-label': "Today's workout" },
    h('h2', { class: `ov-title${longest > 16 ? ' long' : ''}`, style: { '--n': longest } }, lines.map((l, i) => [i ? ' ' : '', h('span', null, l)])),
    h('p', { class: 'ov-facts' }, h('span', { class: 'kindtag' }, icon(w.kind, 20), KIND_LABEL[w.kind]), h('span', null, facts)),
    state === 'resume' && h('div', { class: 'ov-sets', 'aria-hidden': 'true' },
      groups.map(g => h('span', { style: { '--n': g.length } }, g.map(on => h('i', { class: on ? 'on' : null }))))),
    h('a', { class: 'btn huge kind ov-go', href: link(D, pid, today, today) }, label),
    other && h('p', { class: 'ov-other' }, 'Planned today: ', h('a', { href: link(D, planned, today, today) }, other.title)));
}

/* This week */

/** A plate seen face on when the day is trained, an empty ring when it is not. */
const plate = (kind, done, both) => h('span', { class: `plate${done ? ' on' : ''}${both ? ' both' : ''}`, 'data-kind': kind, 'aria-hidden': 'true' },
  both ? [icon('gym', 15), icon('home', 15)] : icon(kind, 19));

function weekPart(D, today, week) {
  const sum = weekSummary(D, today), run = streak(D, today), planned = kind => planOf(D).filter(id => kindOf(D, id) === kind).length;
  const rows = week.map(({ date, got, pid, both, kind, future, titles }) => {
    const now = date === today;
    const inside = [plate(kind, got, both),
      h('span', { class: 'day-date' }, h('b', null, h('span', { 'aria-hidden': 'true' }, fmt(date).slice(0, 3)), h('span', { class: 'sr' }, fmt(date, 'weekday'))), ' ', String(Number(date.slice(8)))),
      h('span', { class: 'day-title' }, titles.join(', '), h('span', { class: 'sr' }, both ? ', gym and home' : `, ${kind}`)),
      got ? h('span', { class: 'day-end done' }, icon('check', 20), h('span', { class: 'sr' }, 'Trained, '), plural(got.sets, 'set'))
        : h('span', { class: 'day-end' }, now ? 'Today' : future ? h('span', { class: 'sr' }, 'Coming up') : [h('span', { class: 'sr' }, 'Not trained. '), icon('plus', 18), 'Log it'])];
    const cls = `day${now ? ' now' : ''}${future ? ' future' : ''}`;
    return h('li', null, future ? h('div', { class: cls }, inside) : h('a', { class: cls, href: link(D, pid, date, today), 'aria-current': now ? 'date' : null }, inside));
  });
  const fact = (label, value, of) => h('div', null, h('dt', null, label), h('dd', null, h('b', { class: 'num' }, String(value)), of && ` of ${of}`));
  return card('This week', { class: 'ov-week' }, h('ol', { class: 'days' }, rows),
    h('dl', { class: 'ov-sums' },
      h('div', { class: 'ov-streak' }, h('dt', null, 'Week streak'), h('dd', { class: 'num wide' }, String(run)), h('dd', { class: 'meta' }, 'Weeks in a row with 3 or more training days')),
      fact('Gym days', sum.gym, planned('gym')), fact('Home days', sum.home, planned('home')), fact('Sets done', sum.sets)));
}

/* Eight weeks, each one a bar. Gym plates are tall and solid, home plates short with a white band. */

function weeksPart(D, today) {
  const weeks = eightWeeks(D, today).reverse(), any = weeks.some(w => w.days);
  const plates = w => [...Array(w.gym - w.both).fill('gym'), ...Array(w.both).fill('both'), ...Array(w.home - w.both).fill('home')];
  const split = w => [w.gym && `${w.gym} gym`, w.home && `${w.home} home`].filter(Boolean).join(', ') || 'None';
  const key = (k, text) => h('li', null, h('i', { class: `disc ${k}` }), text);
  return card('Training days', { class: 'ov-weeks', meta: 'Last 8 weeks' },
    any ? null : h('p', { class: 'wks-none' }, 'Every day you train puts a plate on that week\u2019s bar.'),
    h('table', { class: 'wks' }, h('caption', { class: 'sr' }, 'Training days in each of the last 8 weeks, newest first'),
      h('thead', { class: 'sr' }, h('tr', null, h('th', { scope: 'col' }, 'Week from Monday'), h('td', null), h('th', { scope: 'col' }, 'Days'), h('th', { scope: 'col' }, 'Gym and home days'))),
      h('tbody', null, weeks.map((w, i) => h('tr', { class: i ? null : 'now' },
        h('th', { scope: 'row' }, i ? fmt(w.start, 'dm') : 'This week'),
        h('td', { class: 'wks-bar', 'aria-hidden': 'true' }, h('div', null, plates(w).map(k => h('i', { class: `disc ${k}` })))),
        h('td', { class: 'num' }, w.days ? String(w.days) : NEVER),
        h('td', { class: 'wks-split' }, split(w), w.both ? h('span', { class: 'sr' }, `, ${w.both} with both`) : ''))))),
    h('ul', { class: 'wks-key', 'aria-hidden': 'true' }, key('gym', 'Gym'), key('home', 'Home'), weeks.some(w => w.both) && key('both', 'Both in a day'),
      h('li', null, h('i', { class: 'wks-mark' }), '3 days keeps your streak')));
}

/* Weight, bests, meal */

function weightPart(D) {
  const points = Object.entries(D.body).filter(([d]) => isDate(d)).map(([date, b]) => ({ date, value: num(b?.k) }))
    .filter(p => p.value > 0).sort((a, b) => (a.date < b.date ? -1 : 1));
  const box = { class: 'ov-weight' };
  if (!points.length) return card('Weight', box, empty('No check-ins yet', 'Your trend line starts with your first weight.', h('a', { class: 'btn quiet small', href: '#/body' }, 'Add your weight')));
  return card('Weight', box, weightChart(points, { compact: true }),
    points.length < 2 && h('p', { class: 'meta' }, 'One more check-in on another day draws your trend line.'));
}

const setText = (s, r) => (s.time ? `${r.r} s` : s.weighted ? `${r.k} kg × ${r.r}` : plural(Number(r.r), 'rep'));
function bestsPart(D, today) {
  const list = monthBests(D, today), LIMIT = 4;
  const row = b => h('a', { class: 'best', href: `#/history/${encodeURIComponent(b.name)}` },
    h('span', { class: 'best-name' }, b.name), h('span', { class: 'num' }, setText(b, b)),
    h('span', { class: 'meta' }, `${fmt(b.date, 'dm')}, was ${setText(b, b.previous)}`));
  return card(`New bests in ${fmt(today, 'month')}`, { class: 'ov-bests' },
    list.length ? h('div', { class: 'rows' }, list.slice(0, LIMIT).map(row),
      list.length > LIMIT && h('details', null, h('summary', null, `Show ${list.length - LIMIT} more`, icon('down', 18)), h('div', { class: 'rows' }, list.slice(LIMIT).map(row))))
      : empty('None yet this month', 'Beat an earlier best on any exercise and it shows here.'));
}

function mealPart(D, today) {
  const m = mealIdea(D, today);
  return m && card("Today's meal idea", { class: 'ov-meal' }, h('a', { href: m.href },
    h('span', { class: 'display' }, m.title), h('span', { class: 'meta' }, m.meta), h('span', { class: 'link' }, 'See the recipe', icon('right', 18))));
}
