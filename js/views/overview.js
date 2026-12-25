// Overview: today's workout, the week, eight weeks, weight, new bests and one meal idea.
import { h, icon, mark, card, slats, empty, plural } from '../ui.js';
import { art } from '../art.js';
import { weightChart } from '../charts.js';
import { mealIdea } from '../foodlogic.js';
import { WORKOUTS, KIND_LABEL } from '../programme.js';
import { fmt, weekDays, isDate } from '../dates.js';
import { getLog, pastWorkouts, pidFor, progress, weekSummary, eightWeeks, streak, monthBests, num } from '../training.js';

const link = (pid, date, today) => `#/${WORKOUTS[pid].kind}/${pid}${date === today ? '' : `?date=${date}`}`;
const svg = markup => { const t = document.createElement('template'); t.innerHTML = markup; return t.content.firstElementChild; };

export function render(root, params, ctx) {
  const D = ctx.store.data, today = ctx.today();
  root.append(
    h('header', { class: 'ov-head' },
      h('div', { class: 'brand' }, mark(36), h('span', { class: 'wordmark' }, 'Setform')),
      h('div', { class: 'ov-title' }, h('h1', { tabindex: '-1' }, 'Overview'), h('p', { class: 'meta' }, fmt(today, 'long'))),
      h('a', { class: 'btn ov-edit small', href: '#/plan' }, icon('sliders', 20), 'Edit plan')),
    todayCard(D, today), weekCard(D, today), weeksCard(D, today), weightCard(D), bestsCard(D, today), mealCard(D, today) ?? '');
  // A hold can finish, or another tab can save, while this screen is open.
  // Rest timers save too; redrawing for those would only lose the reader's place.
  const state = () => JSON.stringify({ ...ctx.store.data, timer: null });
  let drawn = state();
  return ctx.store.subscribe(() => { const now = state(); if (now !== drawn) { drawn = now; ctx.refresh(); } });
}

/** Whatever was started today, unfinished work first; otherwise the plan. */
function todaysWorkout(D, today) {
  const planned = pidFor(D, today);
  const started = WORKOUTS.map(({ id }) => ({ pid: id, log: getLog(D, today, id) })).filter(x => x.log)
    .map(x => ({ ...x, ...progress(x.log, x.pid), at: new Date(x.log.started ?? 0).getTime() || 0 }));
  const rank = x => (x.state === 'resume' ? 2 : x.state === 'review' ? 1 : 0);
  started.sort((a, b) => rank(b) - rank(a) || b.at - a.at);
  return { planned, pick: started[0] ?? { pid: planned, log: null, ...progress(null, planned) } };
}

function todayCard(D, today) {
  const { planned, pick } = todaysWorkout(D, today);
  const { pid, log, done, total, state } = pick, w = WORKOUTS[pid];
  const groups = log ? log.ex.map(e => e.rows.map(r => r?.ok === true)) : w.exercises.map(e => Array(e.sets).fill(false));
  const label = { start: 'Start workout', resume: 'Resume workout', review: 'Review workout' }[state];
  const status = { start: '', resume: `${done} of ${total} sets done`, review: 'All sets done' }[state];
  const other = planned === pid ? null : WORKOUTS[planned];
  return h('section', { class: 'today on-kind', 'data-kind': w.kind, 'aria-label': "Today's workout" },
    h('div', { class: 'today-in' },
      h('p', { class: 'today-tag' }, icon(w.kind, 22), `${KIND_LABEL[w.kind]} today`),
      h('h2', { class: 'today-title' }, w.title),
      h('div', { class: 'today-info' },
        h('p', { class: 'today-count' }, `${plural(groups.length, 'exercise')} · ${plural(total, 'set')}`),
        h('p', null, w.focus),
        other && h('p', { class: 'today-other' }, 'Planned for today: ', h('a', { href: link(planned, today, today) }, other.title))),
      h('div', { class: 'today-art' }, svg(art(state === 'review' ? 'done' : w.kind))),
      h('div', { class: 'today-prog' },
        h('div', { class: 'today-slats', role: 'img', 'aria-label': `${done} of ${total} sets done` },
          groups.map(g => h('span', { style: { '--n': g.length } }, g.map(on => h('i', { class: on ? 'on' : null }))))),
        status && h('p', { 'aria-hidden': state === 'resume' ? 'true' : null }, status))),
    h('a', { class: 'today-go', href: link(pid, today, today) }, h('span', null, label), icon(state === 'review' ? 'check' : 'right', 28)));
}

function weekCard(D, today) {
  const sum = weekSummary(D, today), run = streak(D, today);
  const logs = pastWorkouts(D).filter(x => WORKOUTS[x.pid]);
  const days = weekDays(today).map(date => {
    const got = sum.byDate[date], plan = pidFor(D, date), future = date > today;
    // A trained day opens what was actually done: the planned workout if it was, otherwise the latest.
    const mine = logs.filter(x => x.date === date);
    const shown = got ? (mine.find(x => x.pid === plan) ?? mine[0])?.pid ?? plan : plan;
    const kind = WORKOUTS[shown].kind, both = !!(got?.gym && got?.home);
    const words = `${fmt(date, 'weekday')} ${fmt(date, 'dm')}${date === today ? ', today' : ''}. ${WORKOUTS[shown].title}, ${both ? 'gym and home' : kind}. ${got ? `Trained, ${plural(got.sets, 'set')}` : future ? 'Coming up' : 'Not trained'}`;
    const inside = [
      h('span', { class: 'wd', 'aria-hidden': 'true' }, fmt(date).slice(0, 3)),
      h('span', { class: 'num', 'aria-hidden': 'true' }, String(Number(date.slice(8)))),
      h('span', { class: 'ov-day-kind' }, both ? [icon('gym', 18), icon('home', 18)] : icon(kind, 22)),
      h('span', { class: 'ov-day-tick' }, got ? icon('check', 20) : null), h('span', { class: 'sr' }, words)];
    const cls = ['ov-day', got && 'done', both && 'both', future && 'future'].filter(Boolean).join(' ');
    return h('li', null, future ? h('div', { class: cls, 'data-kind': kind }, inside)
      : h('a', { class: cls, 'data-kind': kind, href: link(shown, date, today), 'aria-current': date === today ? 'date' : null }, inside));
  });
  const stat = (value, of, label, extra) => h('div', { class: 'ov-stat' },
    h('dt', null, label), h('dd', null, h('span', { class: 'num' }, String(value)), of && h('span', { class: 'of' }, ` of ${of}`)), extra && h('dd', { class: 'ov-stat-x' }, extra));
  const bar = (n, of, kind) => h('span', { 'aria-hidden': 'true' }, slats(Math.min(n, of), of, { kind }));
  return card('This week', { class: 'ov-week' }, h('ol', { class: 'ov-wk' }, days),
    h('dl', { class: 'ov-stats' },
      stat(sum.gym, 4, 'Gym days', bar(sum.gym, 4, 'gym')), stat(sum.home, 3, 'Home days', bar(sum.home, 3, 'home')),
      stat(sum.sets, null, 'Sets done'),
      stat(run, null, 'Week streak', h('span', { class: 'hint' }, 'Weeks in a row with 3 or more training days'))));
}

/** One block is one training day, so a gym-and-home day is a single split block. */
function weeksCard(D, today) {
  const weeks = eightWeeks(D, today), any = weeks.some(w => w.days), rows = Math.max(4, ...weeks.map(w => w.days));
  const split = w => [...Array(w.gym - w.both).fill('gym'), ...Array(w.both).fill('both'), ...Array(w.home - w.both).fill('home')];
  const name = (w, i) => (i === 7 ? 'This week' : `Week of ${fmt(w.start, 'dm')}`);
  const say = (w, i) => {
    const bits = [w.gym && `${w.gym} gym`, w.home && `${w.home} home`].filter(Boolean).join(', ');
    return `${name(w, i)}: ${plural(w.days, 'training day')}${bits ? ` (${bits}${w.both ? `, ${w.both} with both` : ''})` : ''}`;
  };
  const read = h('p', { class: 'wks-read meta', 'aria-hidden': 'true' });
  const cols = weeks.map((w, i) => h('div', { class: `wks-col${i === 7 ? ' wks-now' : ''}` },
    h('div', { class: 'wks-stack' }, split(w).map(k => h('i', { class: `ov-blk ${k}` })), h('b', { class: 'num' }, w.days ? String(w.days) : '')),
    h('span', { class: 'wks-day' }, String(Number(w.start.slice(8)))),
    h('span', { class: 'wks-mon' }, i === 0 || weeks[i - 1].start.slice(5, 7) !== w.start.slice(5, 7) ? fmt(w.start, 'dm').split(' ')[1] : '')));
  const pick = i => { cols.forEach((c, j) => c.classList.toggle('sel', j === i)); read.textContent = say(weeks[i < 0 ? 7 : i], i < 0 ? 7 : i); };
  const at = e => {
    const r = plot.getBoundingClientRect();
    pick(Math.max(0, Math.min(7, Math.floor((e.clientX - r.left) / r.width * 8))));
  };
  const plot = h('div', { class: 'wks-cols', onpointermove: at, onpointerdown: at, onpointerleave: e => { if (e.pointerType === 'mouse') pick(-1); } }, cols);
  pick(-1);
  const key = (k, text) => h('li', null, h('i', { class: `ov-blk ${k}` }), text);
  return card('Training days', { class: 'ov-weeks', meta: 'Last 8 weeks, starting Monday' },
    h('div', { class: 'wks', 'aria-hidden': 'true', style: { '--rows': rows } }, h('div', { class: 'wks-line' }, h('span', null, '3')), plot),
    h('ul', { class: 'wks-key', 'aria-hidden': 'true' }, key('gym', 'Gym'), key('home', 'Home'), weeks.some(w => w.both) && key('both', 'Both in one day')),
    any ? read : h('p', { class: 'meta' }, 'Each day you train adds a block. Three in a week counts towards your streak.'),
    h('div', { class: 'sr' }, h('table', null, h('caption', null, 'Training days per week, last 8 weeks'),
      h('thead', null, h('tr', null, ['Week starting', 'Training days', 'Gym', 'Home', 'Both'].map(t => h('th', { scope: 'col' }, t)))),
      h('tbody', null, weeks.map(w => h('tr', null, h('th', { scope: 'row' }, fmt(w.start, 'dm')), [w.days, w.gym, w.home, w.both].map(n => h('td', null, String(n)))))))));
}

function weightCard(D) {
  const points = Object.entries(D.body).filter(([d]) => isDate(d)).map(([date, b]) => ({ date, value: num(b?.k) }))
    .filter(p => p.value > 0).sort((a, b) => (a.date < b.date ? -1 : 1));
  const box = { class: 'ov-weight' };
  if (!points.length) return card('Weight', box, empty('No check-ins yet', 'Add your weight in Body and the trend starts here.', h('a', { class: 'btn quiet small', href: '#/body' }, 'Add a check-in')));
  return card('Weight', box, weightChart(points, { compact: true }),
    points.length < 2 && h('p', { class: 'meta' }, 'One more check-in on another day draws your trend line.'));
}

const setText = (s, r) => (s.time ? `${r.r} s` : s.weighted ? `${r.k} kg × ${r.r}` : plural(Number(r.r), 'rep'));
function bestsCard(D, today) {
  const list = monthBests(D, today), LIMIT = 3;
  const row = b => h('a', { class: 'row', href: `#/history/${encodeURIComponent(b.name)}` },
    h('span', { class: 'grow' }, h('strong', null, b.name), h('span', { class: 'meta' }, `${fmt(b.date, 'dm')}, was ${setText(b, b.previous)}`)),
    h('span', { class: 'num ov-best' }, setText(b, b)), icon('right', 18));
  return card(`New best lifts in ${fmt(today, 'month')}`, { class: 'ov-bests' },
    list.length ? h('div', { class: 'rows' }, list.slice(0, LIMIT).map(row),
      list.length > LIMIT && h('details', null, h('summary', null, `Show ${list.length - LIMIT} more`, icon('down', 18)), h('div', { class: 'rows' }, list.slice(LIMIT).map(row))))
      : empty('None yet this month', 'Beat an earlier best on any exercise and it appears here.'));
}

function mealCard(D, today) {
  const m = mealIdea(D, today);
  if (!m) return null;
  return h('a', { class: 'card ov-meal', href: m.href },
    h('span', { class: 'ov-meal-tag' }, icon('food', 20), "Today's meal idea"),
    h('span', { class: 'ov-meal-title' }, m.title), h('span', { class: 'meta' }, m.meta),
    h('span', { class: 'ov-meal-go' }, 'See the recipe', icon('right', 20)));
}
