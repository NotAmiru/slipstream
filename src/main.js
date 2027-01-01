import { createWorld, platesFor } from './world.js';
import { db, iso, shift, weekday, monday, LIBRARY, TYPES, foods, mealOf, filmOf, swapTo, infoOf, search, SORTS, setsIn, lastOf, target, weeks, lifts, nextFoods } from './data.js';

const $ = (s, el = document) => el.querySelector(s), app = $('#app'), nav = $('#nav'), say = $('#say');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), num = (n) => Number(n).toLocaleString('en-GB', { maximumFractionDigits: 1 });
const date = (s, o = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(`${s}T12:00`).toLocaleDateString('en-GB', o);
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`, DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
let world = null;
try { world = createWorld($('#world')); } catch (e) { console.error(e); document.body.classList.add('flat'); }
const W = new Proxy({}, { get: (_, k) => (...a) => world?.[k]?.(...a) });

const PAGES = ['today', 'train', 'fuel', 'progress'], TABS = [['today', 'Today'], ['train', 'Train'], ['fuel', 'Fuel'], ['progress', 'Progress']];
let page = PAGES.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'today', open = null, chosen = null, query = '', hunt = '', portion = 1, undo = null, lift = null, seen = null, dayOpen = null, dish = null, kind = 'All', order = 0, loved = false, peek = null;
const I = (d, s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const ico = { check: 'M5 12.5l4.5 4.5L19 7', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', x: 'M6 6l12 12M18 6L6 18', back: 'M15 5l-7 7 7 7', up: 'M5 15l7-7 7 7', heart: 'M12 20.2C5.6 15.9 3.4 12.7 3.4 9.3A4.7 4.7 0 0 1 12 6.7a4.7 4.7 0 0 1 8.6 2.6c0 3.4-2.2 6.6-8.6 10.9z' };
const b = (a, label, cls = '', more = '') => `<button type="button" data-a="${a}" class="${cls}" ${more}>${label}</button>`;
const workout = (id) => db.d.workouts.find((w) => w.id === id), planned = () => workout(db.d.plan[weekday(iso())]);
const doneOn = (d) => db.d.logs.some((l) => l.d === d);
const bare = (n) => n.replace(/, each side$/, ''), unitOf = (e) => (e.time ? 's' : 'reps'), span = (e) => `${e.sets} ${e.sets === 1 ? 'set' : 'sets'} of ${e.lo} to ${e.hi}${e.time ? ' s' : ''}${/, each side$/.test(e.name) ? ' each side' : ''}`;
const mins = (w) => Math.max(5, Math.round(w.ex.reduce((s, e) => s + e.sets * ((e.time ? e.hi : 45) * (/, each side$/.test(e.name) ? 1.6 : 1) + e.rest), 0) / 300) * 5);
const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`, big = (t) => (t.length > 13 ? `<span class="long">${esc(t)}</span>` : esc(t)), length = (t) => (t < 60 ? `${t} min` : `${Math.floor(t / 60)} hr${t % 60 ? ` ${t % 60} min` : ''}`);
const swaps = (e, a, i) => { const l = infoOf(e.name).swaps; return l.length ? `<h3>Swap it for</h3><div class="wrap">${l.map((n) => b(a, esc(bare(n)), 'pick', `data-n="${esc(n)}" data-i="${i}"`)).join('')}</div>` : ''; };
const place = (w) => ({ home: 'Home', gym: 'Gym' })[w?.kind] ?? '';
/** The day Today is showing: this one, unless another was tapped in the week */
const shown = () => { const i = peek ?? weekday(iso()), d = shift(monday(iso()), i); return { i, d, w: workout(db.d.plan[i]), now: d === iso(), past: d < iso() }; };
/** What stands in the rings on Today: the gym weight, a house for a workout at home, or the moon for a day off */
const icon = () => { const { d, w, now } = shown(), D = db.d, log = D.logs.findLast((l) => l.d === d), x = now && D.live ? workout(D.live.id) ?? D.live : log ? workout(log.id) ?? log : w; return !x ? 'moon' : x.kind === 'home' ? 'home' : 'today'; };

/* Pages: a headline over the scene, and one sheet of glass whose tabs hold the rest */
const SEGS = { train: ['Exercises', 'Plan'], fuel: ['Add', 'Recipes', 'Eaten', 'Goals'], progress: ['Lifts', 'Weight', 'History'] }, seg = {};
const at = () => seg[page] ?? 0;
const cap = (title, sub, lead = '', more = '', after = '') => `<header class="cap">${lead ? `<p class="lead">${lead}</p>` : ''}<h1 tabindex="-1" id="title">${title}</h1><p class="sub" id="sub">${sub}</p>${more}</header>${after}`;
const sheet = (acts, body, tabs = true) => `<div class="sheet">${b('grow', '<i></i>', 'grip', ``)}<div class="acts">${acts}</div>${tabs ? `<div class="segs" role="group" aria-label="Sections">${SEGS[page].map((n, i) => b('seg', n, i === at() ? 'seg on' : 'seg', `data-i="${i}" aria-pressed="${i === at()}"`)).join('')}</div>` : ''}<div class="body" tabindex="-1">${body}</div></div>`;
const trio = (list) => `<dl class="trio">${list.map(([n, v, u = '']) => `<div><dt>${n}</dt><dd>${v}</dd><dd class="unit">${u}</dd></div>`).join('')}</dl>`;
const none = (t) => `<p class="none">${t}</p>`, ul = (rows, t, cls = 'rows') => (rows.length ? `<ul class="${cls}">${rows.join('')}</ul>` : none(t));
/** A link to the technique video, opened outside the app so that nothing from YouTube loads in here */
const film = (name, cls) => { const f = filmOf(name); return `<a class="${cls}" href="${esc(f.url)}" target="_blank" rel="noopener noreferrer" aria-label="${f.by ? `Watch how to do ${esc(name)} on YouTube, by ${esc(f.by)}` : `Search YouTube for ${esc(name)}`}"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.2v13.6a1 1 0 0 0 1.5.86l11-6.8a1 1 0 0 0 0-1.72l-11-6.8A1 1 0 0 0 8 5.2z"/></svg></a>`; };
const note = () => (db.d.sample ? `<div class="note"><p>These figures are made-up examples.</p>${b('clear', 'Start fresh', 'line')}</div>` : '');
/** Meals are remembered by number, because a swap changes their name */
const favKey = (f) => String(f.id ?? f.n);
const view = {
  today() {
    const D = db.d, t = iso(), { i: at, d, w, now, past } = shown(), day = D.days[d] ?? { water: 0, food: [] }, log = D.logs.findLast((l) => l.d === d), live = now && D.live, m = monday(t), n = DAYS.filter((_, i) => doneOn(shift(m, i))).length, rings = now ? ` ${n} of 7 rings lit this week.` : '';
    const about = w ? `${{ home: 'At home. ', gym: 'At the gym. ' }[w.kind] ?? ''}${w.easy ? 'A gentle day. ' : ''}${count(w.ex.length, 'exercise')}, about ${mins(w)} minutes.` : '';
    const list = (rows) => `<ul class="rows brief">${rows.map(([a, c]) => `<li><span>${esc(bare(a))}</span><small>${c}</small></li>`).join('')}</ul>`;
    return cap(live ? big(live.name) : log ? big(`${log.name} done`) : w ? big(`${w.name} day`) : 'Rest day', live ? `Under way, ${count(live.sets.flat().length, 'set')} logged.` : log ? `${count(setsIn(log), 'set')}${log.min ? ` in ${count(log.min, 'minute')}` : ''}.${rings}` : past ? (w ? 'This one was not logged.' : 'A day off.') : w ? about + rings : `Nothing planned, so put your feet up.${rings}`, date(d))
    + sheet(D.live ? b('resume', 'Carry on', 'big') : log ? (now ? b('page', 'See progress', 'big', 'data-to="progress"') : b('recall', 'See the workout', 'big', `data-i="${D.logs.indexOf(log)}"`)) : w ? (now ? b('start', 'Start workout', 'big', `data-id="${w.id}"`) : b('visit', 'See the workout', 'big', `data-id="${w.id}"`)) : now ? b('page', 'Train', 'big', 'data-to="train"') : b('peek', 'Back to today', 'big', `data-i="${weekday(t)}"`),
      `<ol class="week">${DAYS.map((x, i) => { const e = shift(m, i), ok = doneOn(e), p = workout(D.plan[i]); return `<li class="${ok ? 'ok' : ''} ${e === t ? 'now' : ''}">${b('peek', `<span>${x}</span><i>${ok ? I(ico.check, 18) : ''}</i><small>${p ? `<b>${esc(p.name)}</b>${place(p)}` : '<b>Rest</b>'}</small>${ok ? '<b class="sr">trained</b>' : ''}`, i === at ? 'date sel' : 'date', `data-i="${i}" aria-pressed="${i === at}"`)}</li>`; }).join('')}</ol>`
      + (now || (past && (day.food.length || day.water)) ? trio([['Water', day.water, `of ${D.goals.water} glasses`], ['Protein', num(day.food.reduce((s, f) => s + f.p, 0)), `of ${D.goals.protein} g`], ['Calories', num(Math.round(day.food.reduce((s, f) => s + f.k, 0))), `of ${num(D.goals.kcal)}`]]) : '')
      + (now ? '' : log ? list(log.ex.map((e) => [e.name, e.sets.map((s) => (s.k ? `${num(s.k)}×${s.r}` : s.r)).join(', ') + (infoOf(e.name).time ? ' s' : '')])) : w ? list(w.ex.map((e) => [e.name, span(e)])) : '') + note(), false);
  },
  train() {
    const D = db.d; if (D.live) return player();
    const id = chosen ??= (planned() ?? D.workouts[0])?.id, w = workout(id) ?? D.workouts[0]; chosen = w?.id; const editing = open === 'edit';
    const picks = `<div class="picks" role="group" aria-label="Workouts">${D.workouts.map((x) => b('pick', esc(x.name), x.id === w.id ? 'pick on' : 'pick', `data-id="${x.id}" aria-pressed="${x.id === w.id}"`)).join('')}${b('new', I(ico.plus, 18), 'pick', 'aria-label="New workout"')}</div>`;
    const free = LIBRARY.filter((e) => !w.ex.some((x) => x.name === e.name) && `${e.name} ${e.area}`.toLowerCase().replace(/-/g, ' ').includes(query.toLowerCase().replace(/-/g, ' ')));
    const rows = w.ex.map((e, i) => { const n = infoOf(e.name), t = target(e), on = open === e.name; return editing
      ? `<li class="edit"><b>${esc(e.name)}</b><div class="tools">${b('move', I(ico.up, 18), 'bare', `data-i="${i}" aria-label="Move ${esc(e.name)} up" ${i ? '' : 'disabled'}`)}${b('drop', I(ico.x, 18), 'bare', `data-i="${i}" aria-label="Remove ${esc(e.name)}"`)}</div><div class="four">${[['sets', 'Sets'], ['lo', e.time ? 'Secs from' : 'Reps from'], ['hi', e.time ? 'Secs to' : 'Reps to'], ['rest', 'Rest, s']].map(([k, l]) => `<label>${l}<input data-c="ex" data-i="${i}" data-k="${k}" inputmode="numeric" value="${e[k]}"></label>`).join('')}</div></li>`
      : `<li><div class="pair">${b('look', `<span><b>${esc(bare(e.name))}</b><small>${span(e)}</small></span><em>${t.k ? num(t.k) : t.r}<small>${t.k ? 'kg' : unitOf(e)}</small></em>`, on ? 'move on' : 'move', `data-n="${esc(e.name)}" aria-expanded="${on}"`)}${film(e.name, 'play')}</div>${on ? `<p class="how">${esc(n.how)} ${t.why}${filmOf(e.name).by ? ` Video by ${esc(filmOf(e.name).by)}.` : ''}</p>${swaps(e, 'swap', i)}` : ''}</li>`; });
    return cap(big(w.name), w.ex.length ? `${w.focus ? `${esc(w.focus)}. ` : ''}${count(w.ex.length, 'exercise')}, about ${mins(w)} minutes.` : 'Nothing in it yet. Add exercises below.', place(w))
    + sheet(`${w.ex.length && !editing ? b('start', 'Start', 'big', `data-id="${w.id}"`) : ''}${b('edit', editing ? 'Done' : 'Edit', editing || !w.ex.length ? 'big' : 'line')}`,
      at() === 0 ? `${picks}${editing ? `<label class="field">Workout name<input data-c="wname" value="${esc(w.name)}" maxlength="28"></label>` : ''}${w.warm && !editing ? `<p class="warm"><b>Warm-up</b> ${esc(w.warm)}</p>` : ''}${ul(rows, 'No exercises yet.', 'moves')}${editing ? `<h2>Add an exercise</h2><input data-c="find" type="search" placeholder="Name or muscle" aria-label="Search exercises" value="${esc(query)}">${ul(free.map((e) => `<li>${b('add', `<span><b>${esc(bare(e.name))}</b><small>${e.area}</small></span>${I(ico.plus, 18)}`, 'move', `data-n="${esc(e.name)}"`)}</li>`), 'Nothing matches.', 'moves lib')}<div class="acts">${query && !LIBRARY.some((e) => e.name.toLowerCase() === query.toLowerCase()) ? b('add', `Add “${esc(query)}”`, 'line', `data-n="${esc(query)}"`) : ''}${D.workouts.length > 1 ? b('del', 'Delete this workout', 'text') : ''}</div>` : ''}`
        : `<ul class="moves">${DAYS.map((x, i) => { const p = workout(D.plan[i]), on = dayOpen === i; return `<li>${b('day', `<span><b>${date(shift(monday(iso()), i), { weekday: 'long' })}</b><small>${p ? `${place(p) ? `${place(p)}, ` : ''}${count(p.ex.length, 'exercise')}` : 'No workout'}</small></span><em class="word">${p ? esc(p.name) : 'Rest'}</em>`, on ? 'move on' : 'move', `data-i="${i}" aria-expanded="${on}"`)}${on ? `<div class="wrap" role="group" aria-label="${x}">${[null, ...D.workouts.map((y) => y.id)].map((y) => b('plan', y ? esc(workout(y).name) : 'Rest', D.plan[i] === y ? 'pick on' : 'pick', `data-i="${i}" data-id="${y ?? ''}" aria-pressed="${D.plan[i] === y}"`)).join('')}</div>` : ''}</li>`; }).join('')}</ul>`);
  },
  fuel() {
    const D = db.d, day = db.day(), g = D.goals, k = day.food.reduce((s, f) => s + f.k, 0), p = day.food.reduce((s, f) => s + f.p, 0), kl = g.kcal - k, pl = Math.max(0, g.protein - p), wl = Math.max(0, g.water - day.water);
    const todo = [pl ? `${num(Math.round(pl))} g of protein` : '', wl ? `${wl} ${wl === 1 ? 'glass' : 'glasses'} of water` : ''].filter(Boolean).join(' and '), size = (n) => ({ 0.5: 'Half', 1: '1', 1.5: '1½', 2: '2' })[n];
    const isFav = (f) => D.favs.includes(favKey(f)), heart = (f, tag, cls = 'heart') => b('fav', I(ico.heart, 21), cls, `data-n="${esc(favKey(f))}" data-id="${tag}" aria-label="Favourite ${esc(f.n)}" aria-pressed="${isFav(f)}"`);
    const row = (f, tag) => `<li class="with ${f.id ? 'has' : ''}">${heart(f, tag)}${b('eat', `<span><b>${esc(f.n)}</b><small>${num(f.k * portion)} kcal, ${num(f.p * portion)} g protein</small></span><i class="plus">${I(ico.plus, 20)}</i>`, 'move', `data-n="${esc(f.n)}" data-id="${tag}" aria-label="Add ${esc(f.n)}"`)}${f.id ? b('dish', 'Recipe', 'chip', `data-n="${f.id}" aria-label="Recipe for ${esc(f.n)}"`) : ''}</li>`;
    const noFavs = none('No favourites here yet. Tap the heart next to a food to keep it here.');
    const cook = () => { const f = dish && mealOf(dish); if (f) { const full = f.links?.find((l) => l[2]), other = (f.links ?? []).filter((l) => !l[2]), out = (l, t, cls) => `<a class="${cls}" href="${esc(l[1])}" target="_blank" rel="noopener noreferrer">${t}</a>`;
        return `<div class="dish">${b('dish', `${I(ico.back, 20)} All recipes`, 'text back', 'data-n=""')}<h2>${esc(f.n)}</h2>${f.d ? `<p>${esc(f.d)}</p>` : ''}<dl class="facts">${[['kcal', f.k], ['protein', `${num(f.p)} g`], ['carbs', `${num(f.c)} g`], ['fat', `${num(f.f)} g`], ['fibre', `${num(f.b)} g`]].map(([n, v]) => `<div><dd>${v}</dd><dt>${n}</dt></div>`).join('')}</dl><p class="fine">${f.orig ? 'Figures and time are for the original recipe, before the swap. ' : ''}${f.rough ? 'A rough estimate for one plate.' : `${length(f.m)}. One serving is ${esc(f.per)}.`}</p><div class="acts">${b('cook', 'Add to today', 'big', `data-n="${f.id}"`)}${full ? out(full, 'Full recipe', 'line') : ''}${heart(f, 'dish', 'dot heart')}</div>${f.swaps.length ? `<h3>Make it with</h3><div class="wrap">${[f.first, ...f.swaps.map((s) => s.with)].map((t, i) => b('with', esc(t), i === f.i ? 'pick on' : 'pick', `data-i="${i}" aria-pressed="${i === f.i}"`)).join('')}</div>` : ''}${f.how ? `<h3>Method</h3><ol>${f.how.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}${full ? `<p class="fine">${f.brief ? 'This is a short outline. The full recipe has the amounts. ' : ''}From ${esc(full[0].replace(/ recipe$/, ''))}.</p>` : ''}${other.length ? `<p class="fine">Figures from: ${other.map((l) => out(l, esc(l[0]), 'src')).join(', ')}.</p>` : ''}</div>`; }
      const list = foods().filter((x) => x.id && (kind === 'All' || (kind === 'Favourites' ? isFav(x) : x.type === kind))).sort(SORTS[order][1] ?? (() => 0)); return `<div class="picks" role="group" aria-label="Type of meal">${['All', 'Favourites', ...TYPES].map((t) => b('kind', t === 'Basic' ? 'Basics' : t, t === kind ? 'pick on' : 'pick', `data-n="${t}" aria-pressed="${t === kind}"`)).join('')}</div>${list.length ? b('sort', `Sort: ${SORTS[order][0]}`, 'text') : noFavs}<ul class="moves">${list.map((x) => `<li class="with">${heart(x, 'recipe')}${b('dish', `<span><b>${esc(x.n)}</b><small>${x.m ? `${length(x.m)}, ` : ''}${num(x.k)} kcal, ${num(x.p)} g protein</small></span><i class="plus">${I('M9 5l7 7-7 7', 18)}</i>`, 'move', `data-n="${x.id}"`)}</li>`).join('')}</ul>`; };
    const all = [...D.mine, ...foods()].filter((f) => !loved || isFav(f)), q = hunt.trim().toLowerCase(), hits = search(all, q), best = nextFoods(kl, pl), yes = db.d.days[shift(iso(), -1)]?.food ?? [];
    const custom = `<form data-f="food" class="own"><label>Food<input name="n" maxlength="40" required autocomplete="off" value="${q && !hits.length ? esc(hunt.trim()) : ''}"></label><label>Calories<input name="k" inputmode="decimal" required></label><label>Protein, g<input name="p" inputmode="decimal"></label><button class="line">Save and add</button></form>`;
    return cap(`<span data-roll="${Math.abs(Math.round(kl))}">${num(Math.abs(Math.round(kl)))}</span> <small>kcal ${kl >= 0 ? 'left' : 'over'}</small>`, todo ? `${todo} to go.` : 'Protein and water done for today.', '', ``) + `<dl class="gauges">${[['Water', day.water, `of ${g.water}`], ['Calories', num(Math.round(k)), `of ${num(g.kcal)}`], ['Protein', num(Math.round(p)), `of ${num(g.protein)} g`]].map(([n, v, of]) => `<div class="gauge"><dt>${n}</dt><dd><b>${v}</b> ${of}</dd></div>`).join('')}</dl>`
    + sheet(`<div class="drink">${b('water', I(ico.minus), 'dot', `data-n="-1" aria-label="Take one glass off" ${day.water ? '' : 'disabled'}`)}<p><b>Water</b><span class="pips" aria-hidden="true">${Array.from({ length: Math.min(16, g.water) }, (_, i) => `<i class="${i < day.water ? 'in' : ''}"></i>`).join('')}</span></p>${b('water', I(ico.plus), 'dot full', 'data-n="1" aria-label="Add a glass"')}</div>`, [
      `<div class="hunt"><input data-c="hunt" type="search" placeholder="Search" aria-label="${loved ? 'Search your favourites' : 'Search foods'}" value="${esc(hunt)}">${b('portion', `${{ 0.5: '½', 1: '1', 1.5: '1½', 2: '2' }[portion]} portion${portion > 1 ? 's' : ''}`, 'pick', 'aria-label="Portion size, now ' + portion + '. Change it"')}${b('loved', I(ico.heart, 21), 'dot heart', `aria-label="Show only favourites" aria-pressed="${loved}"`)}</div>`
      + (loved && (!q || !hits.length) ? (!all.length ? noFavs : hits.length ? `<h2>Favourites</h2><ul class="moves">${hits.map((f) => row(f, 'fav')).join('')}</ul>` : none('None of your favourites match that.')) : q ? `${hits.length ? `<ul class="moves">${hits.map((f) => row(f, 'hit')).join('')}</ul>` : `<p class="none">Not on the list. Add it once and it stays here.</p>${custom}`}`
        : `${best.length ? `<h2>${pl ? 'High protein, fits today' : 'Light, fits today'}</h2><ul class="moves">${best.map((f) => row(f, 'best')).join('')}</ul>` : ''}${[['Your own', D.mine], ...TYPES.map((t) => [t === 'Basic' ? 'Basics' : t, all.filter((f) => f.type === t)])].map(([t, l]) => (l.length ? `<h2>${t}</h2><ul class="moves">${l.map((f) => row(f, 'all')).join('')}</ul>` : '')).join('')}<p class="fine">Figures are per serving.</p><h2>Add your own</h2>${custom}`),
      cook(),
      day.food.length ? `<ul class="rows">${day.food.map((f, i) => `<li><span>${esc(f.n)}${f.q && f.q !== 1 ? `, ${size(f.q).toLowerCase()}` : ''}<small>${f.t ? `${f.t}, ` : ''}${num(f.k)} kcal, ${num(f.p)} g protein</small></span>${b('uneat', I(ico.x, 16), 'bare', `data-i="${i}" aria-label="Remove ${esc(f.n)}"`)}</li>`).join('')}</ul>` : `${none('Nothing eaten yet today.')}${yes.length ? b('again', 'Same as yesterday', 'line') : ''}`,
      `<p class="none">The three glass balls fill up towards these.</p><div class="four three">${[['water', 'Glasses'], ['kcal', 'Calories'], ['protein', 'Protein, g']].map(([n, l]) => `<label>${l}<input data-c="goal" data-k="${n}" inputmode="numeric" value="${g[n]}"></label>`).join('')}</div>`][at()]);
  },
  progress() {
    const D = db.d, g = graphed(), n = g.pts.length, all = lifts(), first = shift(monday(iso()), -49), short = { day: 'numeric', month: 'short' };
    const line = (v) => { if (v.length < 2) return '<i></i>'; const lo = Math.min(...v), hi = Math.max(...v); return `<svg class="spark" viewBox="0 0 72 28" aria-hidden="true"><path d="M${v.map((y, i) => `${(3 + i / (v.length - 1) * 66).toFixed(1)} ${(hi > lo ? 24 - (y - lo) / (hi - lo) * 20 : 14).toFixed(1)}`).join('L')}"/></svg>`; };
    return cap('', '', g.lead, '', `<dl class="gauges" aria-hidden="true"><div class="gauge">${n > 1 ? date(g.pts[0].d, short) : ''}</div><div class="gauge">${n > 1 ? date(g.pts.at(-1).d, short) : ''}</div><div class="gauge tag"></div></dl>`)
    + sheet('', [
        () => ul(all.map((x) => `<li>${b('lift', `<span><b>${esc(bare(x.name))}</b><small>${x.pts.length > 1 ? change(x.up, x.unit) : 'First time'}</small></span>${line(x.pts.map((p) => p.v))}<em>${num(x.pts.at(-1).v)}<small>${x.unit}</small></em>`, x.name === g.name ? 'move on' : 'move', `data-n="${esc(x.name)}" aria-pressed="${x.name === g.name}"`)}</li>`), 'Finish a workout and each lift gets its own line.', 'moves lifts'),
        () => `<form data-f="weight" class="add first"><input name="k" inputmode="decimal" placeholder="Today’s weight in kg" aria-label="Today’s weight in kilograms" autocomplete="off"><button class="dot full" aria-label="Save weight">${I(ico.check)}</button></form>${ul(D.weight.map((x, i) => `<li><span>${num(x.k)} kg<small>${date(x.d, { weekday: 'short', ...short })}</small></span>${b('unweigh', I(ico.x, 16), 'bare', `data-i="${i}" aria-label="Remove ${num(x.k)} kilograms on ${date(x.d, short)}"`)}</li>`).reverse().slice(0, 20), 'Add your weight to start the line.')}`,
        () => `<div class="map" role="img" aria-label="Days trained in the last eight weeks: ${new Set(D.logs.filter((l) => l.d >= first).map((l) => l.d)).size}">${DAYS.map((x, i) => `<span>${x}</span>${Array.from({ length: 8 }, (_, k) => { const d = shift(first, k * 7 + i); return `<i class="${doneOn(d) ? 'in' : d > iso() ? 'later' : ''} ${d === iso() ? 'now' : ''}"></i>`; }).join('')}`).join('')}</div>${ul(D.logs.map((l, i) => `<li>${b('log-open', `<span><b>${esc(l.name)}</b><small>${date(l.d, { weekday: 'short', ...short })}${l.min ? `, ${l.min} min` : ''}</small></span><em>${setsIn(l)}<small>sets</small></em>`, seen === i ? 'move on' : 'move', `data-i="${i}" aria-expanded="${seen === i}"`)}${seen === i ? `<dl class="done">${l.ex.map((e) => `<div><dt>${esc(bare(e.name))}</dt><dd>${e.sets.map((s) => (s.k ? `${num(s.k)}×${s.r}` : s.r)).join(', ')}${infoOf(e.name).time ? ' s' : ''}</dd></div>`).join('')}</dl>${b('unlog-day', 'Delete this workout', 'text', `data-i="${i}"`)}` : ''}</li>`).reverse().slice(0, 20), 'Finish a workout and it lands here.', 'moves')}<h2>Your data</h2><p>Everything stays in this browser. Save a copy before you clear it or change phone. Restore also opens a backup saved from Setform.</p><div class="acts">${b('export', 'Save a copy', 'line')}<label class="line file">Restore<input type="file" accept=".json,application/json" data-c="import"></label></div>${note()}`][at()]());
  },
};
const change = (v, unit) => (v ? `${v > 0 ? 'Up' : 'Down'} ${num(Math.abs(v))} ${unit === 'reps' && Math.abs(v) === 1 ? 'rep' : unit}` : 'No change');
/** What the light is drawing on Progress: a lift, your weight, or sets a week. */
function graphed() {
  if (at() === 1) return { lead: 'Your weight', unit: 'kg', pts: db.d.weight.slice(-16).map((x) => ({ d: x.d, v: x.k })) };
  if (at() === 2) return { lead: 'Sets a week', unit: 'sets', week: true, pts: db.d.logs.length ? weeks().map((x) => ({ d: x.start, v: x.sets })) : [] };
  const all = lifts(), x = all.find((y) => y.name === lift) ?? all[0]; return x ? { lead: esc(bare(x.name)), name: x.name, unit: x.unit, pts: x.pts } : { lead: 'Your lifts', unit: 'kg', pts: [] };
}
/** Writes the headline for one point on the graph; the last point also says how far you have come. */
function spotOn(i, g = graphed()) {
  const p = g.pts[i], last = i === g.pts.length - 1, short = { day: 'numeric', month: 'short' }, h = $('#title'), tag = $('.tag'); if (!h) return;
  h.innerHTML = p ? `${num(p.v)} <small>${g.unit}</small>` : 'No line yet'; if (tag) tag.textContent = p && g.pts.length > 1 && !last && i ? date(p.d, short) : '';
  $('#sub').textContent = !p ? 'It starts with your first entry.' : g.pts.length < 2 ? 'One more entry and the light becomes a line.' : last ? (g.week ? `This week so far. Last week you did ${g.pts.at(-2).v}.` : `${change(Math.round((p.v - g.pts[0].v) * 10) / 10, g.unit)} since ${date(g.pts[0].d, short)}.`) : g.week ? `Week of ${date(p.d, short)}.` : `${date(p.d, { weekday: 'long', day: 'numeric', month: 'long' })}${g.unit === 'kg' && p.r ? `, ${p.r} reps` : ''}.`;
}

/* The workout under way */
function player() {
  const L = db.d.live, e = L.ex[L.i], got = L.sets[L.i], { kit, step, how } = infoOf(e.name), full = got.length >= e.sets, last = L.i === L.ex.length - 1, pl = kit === 'bar' ? platesFor(L.k) : [];
  return cap(big(bare(e.name)), `${target(e).why}${kit === 'bar' ? (pl.length ? ` Each side: ${pl.join(' + ')}.` : ' Empty bar.') : ''}`, `Exercise ${L.i + 1} of ${L.ex.length}`, '<p id="rest" role="timer"></p>')
  + sheet((L.hold ? b('halt', 'Stop and log', 'big') : e.time ? b('hold', full ? 'Extra set' : `Start ${L.r} seconds`, full ? 'line' : 'big') : b('log', full ? 'Extra set' : `Log set ${got.length + 1}`, full ? 'line' : 'big')) + (full && !L.hold ? b(last ? 'finish' : 'next', last ? 'Finish workout' : 'Next exercise', 'big') : '') + film(e.name, 'dot'),
    `<ol class="sets" aria-label="Sets">${Array.from({ length: Math.max(e.sets, got.length) }, (_, i) => `<li class="${got[i] ? 'ok' : i === got.length ? 'now' : ''}">${got[i] ? `${got[i].k ? `${num(got[i].k)}×` : ''}${got[i].r}` : i + 1}</li>`).join('')}</ol>${step ? dial('k', 'kg', String(L.k), Math.min(2.5, step)) : ''}${dial('r', e.time ? 'seconds' : 'reps', L.r, e.time ? 5 : 1)}
    <div class="foot">${b('prev', 'Back', 'text', L.i ? '' : 'disabled')}${got.length ? b('unlog', 'Undo set', 'text') : ''}${!full && !last ? b('next', 'Skip lift', 'text') : ''}${!(last && full) ? b('finish', 'Finish', 'text') : ''}</div>${how ? `<p class="how">${esc(how)}</p>` : ''}${got.length || L.hold ? '' : swaps(e, 'sub', L.i)}`, false);
}
const dial = (k, label, v, by) => `<div class="dial">${b('dial', I(ico.minus, 24), 'dot', `data-k="${k}" data-n="${-by}" aria-label="Less ${label}"`)}<label><input data-c="dial" data-k="${k}" inputmode="decimal" value="${v}" aria-label="${{ kg: 'Weight in kilograms', reps: 'Reps', seconds: 'Seconds' }[label]}"><span>${label}</span></label>${b('dial', I(ico.plus, 24), 'dot', `data-k="${k}" data-n="${by}" aria-label="More ${label}"`)}</div>`;

/* Drawing */
/* The panel has two heights: small, with only what matters most, and open. Open is as high as it ever goes. */
const lifting = () => page === 'train' && !!db.d.live;
let tall = lifting(), rise = +tall, speed = 0, reach = 99, drag = null, dragged = 0, touched = 0; const wideScreen = matchMedia('(min-width: 900px)');
/** Always open: on a wide screen, or when small is already about as tall as open */
const fixed = () => wideScreen.matches || reach < 30, main = () => app.querySelector('.week, .body > .picks'), wants = () => (tall || fixed() ? 1 : 0);
/** Runs before every frame: moves the panel between its heights, so the glass and the page move as one. */
function beat(dt) {
  const to = wants(); if (!drag?.on) { if (rise === to && !speed) return;
    if (dt > 1) { rise = to; speed = 0; } else { for (let i = 0; i < 3; i++) { speed += ((to - rise) * 190 - speed * 26) * dt / 3; rise += speed * dt / 3; } if (Math.abs(to - rise) < 0.001 && Math.abs(speed) < 0.01) { rise = to; speed = 0; } } }
  document.body.style.setProperty('--rise', rise.toFixed(4));
}
/** Measures how tall small and open are for what is in the panel now. */
function measure() {
  const el = $('.sheet'), body = $('.body'), css = document.body.style; if (!el) return; const last = main() ?? el.querySelector(':scope > .segs') ?? el.querySelector(':scope > .acts');
  let low = last.offsetHeight + 16; for (let x = last; x && x !== el; x = x.offsetParent) low += x.offsetTop; css.setProperty('--low', `${low}px`); css.setProperty('--full', `${body.offsetTop + body.scrollHeight}px`); css.setProperty('--rise', 1); const top = el.offsetHeight; css.setProperty('--rise', 0); reach = Math.max(1, top - el.offsetHeight); css.setProperty('--rise', rise.toFixed(4)); shut();
  const c = $('.cap'); W.under(c && c.offsetTop > 44 && !wideScreen.matches ? c.offsetTop + c.offsetHeight : 0); document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue('--sky').trim();
}
/** What is out of sight in the small panel is also out of reach for the keyboard and screen readers. */
function shut() {
  const small = !wants(), body = $('.body'), week = main(), g = $('.grip'); document.body.classList.toggle('small', small); document.body.classList.toggle('whole', fixed()); if (!body) return;
  body.inert = small && !week; body.classList.toggle('past', !week); if (week) [...body.children].forEach((x) => { x.inert = small && x !== week; }); if (small && body.scrollTop) body.scrollTop = 0;
  g.setAttribute('aria-expanded', !small); g.setAttribute('aria-label', small ? 'Make the panel bigger' : 'Make the panel smaller');
}
const grow = (v) => { tall = v; shut(); if (!world) beat(9); W.wake(); };
/* Swiping: the panel follows the finger, then settles at the nearer height or the way it was flicked */
function grab(t, x, y) { drag = fixed() || !t.closest?.('.sheet') || t.closest('input') ? null : { t, x, y, last: y, at: performance.now(), v: 0, from: rise, on: false }; }
function pull(x, y) {
  if (!drag) return false; const dx = x - drag.x, dy = y - drag.y, now = performance.now();
  if (!drag.on) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 7) return false; const body = drag.t.closest('.body');
    if (Math.abs(dx) > Math.abs(dy) || (tall ? dy < 0 || body?.scrollTop > 0 : dy > 0)) { drag = null; return false; } drag.on = true; drag.y = y; drag.from = rise;
  }
  drag.v = drag.v * 0.6 + (y - drag.last) / Math.max(1, now - drag.at) * 0.4; drag.last = y; drag.at = now; rise = Math.min(1, Math.max(0, drag.from - (y - drag.y) / reach)); speed = 0; if (!world) beat(0); W.wake(); return true;
}
function drop() {
  const d = drag; drag = null; if (!d?.on) return; dragged = performance.now(); const v = performance.now() - d.at > 90 ? 0 : d.v; speed = Math.max(-9, Math.min(9, -v * 1000 / reach)); grow(v < -0.25 ? true : v > 0.25 ? false : rise > 0.5);
}
app.addEventListener('touchstart', (e) => { touched = performance.now(); if (e.touches.length === 1) grab(e.target, e.touches[0].clientX, e.touches[0].clientY); else drop(); }, { passive: true });
app.addEventListener('touchmove', (e) => { if (pull(e.touches[0].clientX, e.touches[0].clientY) && e.cancelable) e.preventDefault(); }, { passive: false }); app.addEventListener('touchend', () => { touched = performance.now(); drop(); }); app.addEventListener('touchcancel', drop);
app.addEventListener('mousedown', (e) => { if (!e.button && performance.now() - touched > 900) grab(e.target, e.clientX, e.clientY); }); addEventListener('mousemove', (e) => { if (drag && performance.now() - touched > 900) { if (e.buttons) pull(e.clientX, e.clientY); else drop(); } }); addEventListener('mouseup', drop);
app.addEventListener('wheel', (e) => { if (!wants() && e.deltaY > 4 && e.target.closest('.sheet')) grow(true); }, { passive: true });
document.addEventListener('click', (e) => { if (e.detail && performance.now() - dragged < 350) { e.preventDefault(); e.stopPropagation(); } }, true);
addEventListener('resize', measure); document.fonts?.ready.then(measure);
function sync() {
  const D = db.d, day = db.day(), m = monday(iso()), L = D.live;
  W.day(icon()); W.week(DAYS.map((_, i) => doneOn(shift(m, i))), weekday(iso())); const eaten = (k) => day.food.reduce((s, f) => s + f[k], 0) / D.goals[k === 'k' ? 'kcal' : 'protein']; W.fill([day.water / D.goals.water, eaten('k'), eaten('p')]); if (page === 'progress') { const g = graphed(), last = Math.max(0, g.pts.length - 1); spotOn(last, g); W.graph(g.pts.length ? g.pts.map((p) => p.v) : [0], last, (i) => spotOn(i)); }
  const w = workout(chosen) ?? planned() ?? D.workouts[0], e = L ? L.ex[L.i] : w?.ex.find((x) => x.name === open) ?? w?.ex[0]; if (e) W.kit(infoOf(e.name).kit, L ? L.k : target(e).k);
}
/** Counts a headline number from what it was to what it is. */
let rolled = null, rolling = 0;
function roll() {
  const el = $('[data-roll]'); cancelAnimationFrame(rolling); if (!el) { rolled = null; return; } const to = +el.dataset.roll, from = rolled ?? to, t0 = performance.now(); if (from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) { rolled = to; return; }
  const step = (t) => { const k = Math.min(1, Math.max(0, (t - t0) / 750)), v = Math.round(from + (to - from) * (1 - (1 - k) ** 4)); rolled = v; el.textContent = num(v); if (k < 1) rolling = requestAnimationFrame(step); }; el.textContent = num(from); rolling = requestAnimationFrame(step);
}
const same = (x) => [x.dataset.a, x.dataset.c, x.dataset.i, x.dataset.k, x.dataset.n, x.dataset.id, x.name, x.getAttribute('aria-label')].join('|');
function paint(fresh = '') {
  const f = document.activeElement, key = f && app.contains(f) && f.matches('button,input') ? same(f) : null, caret = f?.selectionStart, old = $('.body')?.scrollTop ?? 0, side = $('.segs')?.scrollLeft;
  app.className = fresh; app.innerHTML = view[page](); document.body.dataset.page = page; document.body.classList.toggle('live', page === 'train' && !!db.d.live); const body = $('.body'); if (!fresh) body.scrollTop = old; if (side && $('.segs')) $('.segs').scrollLeft = side;
  const on = $('.picks .on'); if (on) { const p = on.parentElement; p.scrollLeft = on.offsetLeft - p.offsetLeft - (p.clientWidth - on.offsetWidth) / 2; } let was = body.scrollTop; body.addEventListener('scroll', () => { W.push(body.scrollTop - was); was = body.scrollTop; }, { passive: true });
  measure();
  if (key) { const el = [...app.querySelectorAll('button,input')].find((x) => same(x) === key); if (el) { el.focus({ preventScroll: true }); try { el.setSelectionRange(caret, caret); } catch { /* not a text box */ } } }
  roll(); nav.querySelectorAll('a').forEach((a) => (a.dataset.to === page ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  sync(); tick(); W.wake();
}
function go(to, push = true) {
  if (to !== page) { peek = null; seen = dayOpen = dish = null; hunt = ''; portion = 1; loved = false; } if (to !== 'train' && open === 'edit') { open = null; query = ''; }
  const moved = to !== page; page = to; if (push && moved) try { history.pushState(null, '', `#${to}`); } catch { /* a sandboxed preview */ }
  app.classList.add('leave'); grow(lifting()); W.go(to); setTimeout(() => { paint('fresh'); if (moved) $('h1').focus({ preventScroll: true }); }, moved ? 170 : 0);
}
const tell = (t, back) => { undo = back ?? null; say.innerHTML = `<span>${esc(t)}</span>${back ? b('undo', 'Undo') : ''}`; say.classList.add('on'); W.wake(); clearTimeout(tell.t); tell.t = setTimeout(() => say.classList.remove('on'), 5000); };
/** Adds a food at the chosen portion, stamped with the time. */
const eat = (f) => { const x = db.day(), one = (v) => Math.round(v * portion * 10) / 10, item = { n: f.n, k: one(f.k), p: one(f.p), q: portion, t: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) }; x.food.push(item); portion = 1; keep(); tell(`${f.n} added`, () => { x.food = x.food.filter((y) => y !== item); }); };
const keep = () => { db.save(); paint(); if (!db.kept) tell('This preview cannot save. Changes last until you close it.'); };
const aim = (L) => { L.hold = null; const t = target(L.ex[L.i]), s = L.sets[L.i].at(-1); L.k = s?.k ?? t.k; L.r = s?.r ?? t.r; };
let audio; const sound = () => { try { audio ??= new AudioContext(); audio.resume?.(); } catch { /* silent */ } }; const beep = () => { try { audio ??= new AudioContext(); const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = 740; g.gain.setValueAtTime(0.2, audio.currentTime); g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.5); o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + 0.5); } catch { /* silent */ } navigator.vibrate?.(120); };

/** Logs a set and starts the rest after it. */
function logSet(r) { const L = db.d.live, e = L.ex[L.i]; L.sets[L.i].push({ k: infoOf(e.name).step ? L.k : 0, r }); L.hold = null; L.of = e.rest; L.rest = e.rest ? Date.now() + e.rest * 1000 : null; keep(); }
function tick() {
  const L = db.d.live, el = $('#rest');
  if (el && L?.hold) { const h = L.hold, left = (h.end - Date.now()) / 1000; if (left <= 0) { beep(); logSet(h.of); return; } if (infoOf(L.ex[L.i].name).half && !h.half && left <= h.of / 2) { h.half = true; beep(); tell('Halfway. Swap sides.'); } const wait = Math.ceil(left - h.of); el.innerHTML = wait > 0 ? `<b>${wait}</b> Get ready` : `<b>${clock(Math.ceil(left))}</b>`; W.rest(Math.min(1, left / h.of)); return; }
  if (el && L?.rest) { const left = Math.ceil((L.rest - Date.now()) / 1000); if (left <= 0) { L.rest = null; db.save(); beep(); el.innerHTML = 'Go'; W.rest(null); } else { if (!el.firstChild?.dataset) el.innerHTML = `<b data-x></b>${b('skip', 'Skip rest')}`; el.firstChild.textContent = clock(left); W.rest((L.rest - Date.now()) / 1000 / L.of); } } else if (page === 'train') W.rest(null);
}
setInterval(tick, 100);

const act = {
  grow: () => grow(!tall), seg(d) { dish = null; seg[page] = +d.i; paint('swap'); grow(true); W.settle(); },
  /** Shows another day of this week on Today. */
  peek(d) { peek = +d.i === weekday(iso()) ? null : +d.i; paint(); $('.body').scrollTop = 0; },
  visit(d) { chosen = d.id; open = null; seg.train = 0; go('train'); grow(true); }, recall(d) { seg.progress = 2; go('progress'); seen = +d.i; grow(true); },
  page: (d) => go(d.to), start(d) { const w = workout(d.id); db.d.live = { id: w.id, name: w.name, ex: structuredClone(w.ex), i: 0, sets: w.ex.map(() => []), t: Date.now(), rest: null }; aim(db.d.live); db.save(); open = null; go('train'); }, resume: () => go('train'),
  pick(d) { chosen = d.id; open = open === 'edit' ? 'edit' : null; paint(); }, look(d) { open = open === d.n ? null : d.n; paint(); }, edit() { seg.train = 0; open = open === 'edit' ? null : 'edit'; query = ''; paint(); if (open) grow(true); },
  new() { const id = `w${Date.now()}`; db.d.workouts.push({ id, name: 'New workout', ex: [] }); chosen = id; open = 'edit'; seg.train = 0; query = ''; keep(); $('[data-c=wname]').select(); },
  add(d) { const n = infoOf(d.n); workout(chosen).ex.push({ name: d.n, sets: n.sets ?? 3, lo: n.lo ?? 8, hi: n.hi ?? 12, rest: n.rest ?? 90, ...(n.time && { time: true }) }); query = ''; keep(); tell(`${d.n} added`); }, drop(d) { const x = workout(chosen).ex, [g] = x.splice(+d.i, 1); keep(); tell(`${g.name} removed`, () => x.splice(+d.i, 0, g)); }, move(d) { const x = workout(chosen).ex, i = +d.i; [x[i - 1], x[i]] = [x[i], x[i - 1]]; keep(); },
  del() { const D = db.d, old = structuredClone([D.workouts, D.plan]); D.workouts = D.workouts.filter((w) => w.id !== chosen); D.plan = D.plan.map((p) => (p === chosen ? null : p)); chosen = null; open = null; keep(); tell('Workout deleted', () => { [D.workouts, D.plan] = old; }); }, plan(d) { db.d.plan[+d.i] = d.id || null; dayOpen = null; keep(); },
  dial(d) { const L = db.d.live; L[d.k] = Math.max(d.k === 'r' ? 1 : 0, Math.round((L[d.k] + +d.n) * 100) / 100); keep(); },
  log() { if (Date.now() - (act.at ?? 0) < 400) return; act.at = Date.now(); sound(); logSet(db.d.live.r); },
  hold() { const L = db.d.live; if (Date.now() - (act.at ?? 0) < 400) return; act.at = Date.now(); sound(); L.rest = null; L.hold = { of: L.r, end: Date.now() + (L.r + 3) * 1000 }; keep(); },
  halt() { const L = db.d.live, r = Math.round(L.hold.of - (L.hold.end - Date.now()) / 1000); act.at = Date.now(); if (r > 0) logSet(r); else { L.hold = null; W.rest(null); keep(); } },
  swap(d) { const l = workout(chosen).ex, old = l[+d.i]; l[+d.i] = swapTo(old, d.n); open = d.n; keep(); tell(`Now ${bare(d.n)}`, () => { l[+d.i] = old; open = old.name; }); },
  sub(d) { const L = db.d.live; L.ex[L.i] = swapTo(L.ex[L.i], d.n); aim(L); keep(); $('.body').scrollTop = 0; },
  sort() { order = (order + 1) % SORTS.length; paint(); $('.body').scrollTop = 0; }, kind(d) { kind = d.n; paint(); $('.body').scrollTop = 0; }, with(d) { db.d.swaps[dish] = +d.i; keep(); },
  unlog() { const L = db.d.live; L.sets[L.i].pop(); L.rest = L.hold = null; keep(); }, skip() { db.d.live.rest = null; keep(); }, next() { const L = db.d.live; L.i++; aim(L); keep(); }, prev() { const L = db.d.live; L.i--; aim(L); keep(); },
  finish() { const D = db.d, L = D.live, exs = L.ex.map((e, i) => ({ name: e.name, sets: L.sets[i] })).filter((e) => e.sets.length); D.live = null; if (exs.length) { D.logs.push({ d: iso(new Date(L.t)), id: L.id, name: L.name, min: Math.max(1, Math.round((Date.now() - L.t) / 60000)), ex: exs }); db.save(); go('today'); tell(`${L.name} saved. Ring lit.`); } else { keep(); tell('Workout closed. Nothing was logged.', () => { D.live = L; }); } },
  water(d) { const x = db.day(); x.water = Math.max(0, x.water + +d.n); keep(); }, eat(d) { const f = [...db.d.mine, ...foods()].find((y) => y.n === d.n); if (f) eat(f); }, uneat(d) { const x = db.day(), [g] = x.food.splice(+d.i, 1); keep(); tell(`${g.n} removed`, () => x.food.splice(+d.i, 0, g)); },
  lift(d) { lift = d.n; paint(); $('.body').scrollTop = 0; }, 'log-open'(d) { seen = seen === +d.i ? null : +d.i; paint(); }, 'unlog-day'(d) { const l = db.d.logs, [g] = l.splice(+d.i, 1); seen = null; keep(); tell(`${g.name} deleted`, () => l.splice(+d.i, 0, g)); }, unweigh(d) { const l = db.d.weight, [g] = l.splice(+d.i, 1); keep(); tell(`${num(g.k)} kg removed`, () => l.splice(+d.i, 0, g)); }, day(d) { dayOpen = dayOpen === +d.i ? null : +d.i; paint(); },
  dish(d) { dish = d.n || null; seg.fuel = 1; paint('swap'); W.settle(); $('.body').scrollTop = 0; }, cook(d) { portion = 1; dish = null; eat(mealOf(d.n)); },
  loved() { loved = !loved; paint(); $('.body').scrollTop = 0; }, fav(d) { const x = db.d.favs, i = x.indexOf(d.n); if (i < 0) x.push(d.n); else x.splice(i, 1); keep(); if (i >= 0 && (loved || kind === 'Favourites') && d.id !== 'dish') tell('Removed from favourites', () => { x.splice(i, 0, d.n); }); },
  portion() { portion = { 1: 1.5, 1.5: 2, 2: 0.5, 0.5: 1 }[portion]; paint(); }, again() { const x = db.day(), old = [...x.food]; x.food = structuredClone(db.d.days[shift(iso(), -1)].food); keep(); tell('Yesterday’s food added', () => { x.food = old; }); },
  undo() { undo?.(); undo = null; say.classList.remove('on'); keep(); }, clear() { const old = structuredClone(db.d); db.clear(); chosen = null; keep(); tell('Example data cleared', () => db.replace(old)); },
  export() { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(db.d)], { type: 'application/json' })); a.download = `slipstream-${iso()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); },
};
document.addEventListener('click', (e) => { const l = e.target.closest('#nav a'); if (l) { e.preventDefault(); if (l.dataset.to === page) { if (peek !== null) act.peek({ i: weekday(iso()) }); else grow(!tall); } else go(l.dataset.to); return; } const x = e.target.closest('[data-a]'); if (x && !x.disabled) act[x.dataset.a](x.dataset); });
document.addEventListener('submit', (e) => {
  e.preventDefault(); const f = e.target, v = Object.fromEntries(new FormData(f)), n = (s) => Number(String(s).trim().replace(',', '.')), kind = f.dataset.f, D = db.d;
  if (kind === 'food') { const k = n(v.k), p = n(v.p || 0); if (!(k >= 0 && k < 10000 && p >= 0 && p < 1000)) return tell('Enter calories and protein as numbers.'); const name = v.n.trim(); if (!name) return; D.mine = [{ n: name, k, p }, ...D.mine.filter((x) => x.n !== name)]; hunt = ''; eat(D.mine[0]); return; }
  if (kind === 'weight') { const k = n(v.k); if (!(k >= 20 && k <= 400)) return tell('Enter a weight between 20 and 400 kg.'); D.weight = D.weight.filter((x) => x.d !== iso()); D.weight.push({ d: iso(), k: Math.round(k * 10) / 10 }); tell('Weight saved'); }
  keep(); $(`[data-f="${kind}"] input`)?.focus({ preventScroll: true });
});
document.addEventListener('input', (e) => { const x = e.target, c = x.dataset.c, v = Number(x.value.replace?.(',', '.')); if (c === 'find') { query = x.value; paint(); } if (c === 'hunt') { hunt = x.value; paint(); } if (c === 'wname') { workout(chosen).name = x.value || 'Workout'; db.save(); } if (c === 'dial' && x.value.trim() && v >= 0 && v <= 999) { db.d.live[x.dataset.k] = x.dataset.k === 'r' ? Math.max(1, Math.round(v)) : v; db.save(); sync(); } });
document.addEventListener('change', async (e) => {
  const x = e.target, c = x.dataset.c, v = Math.round(Number(x.value));
  if (c === 'goal') { if (v > 0 && v < 20000) db.d.goals[x.dataset.k] = v; else tell('Enter a number above zero.'); keep(); }
  if (c === 'ex') { const o = workout(chosen).ex[+x.dataset.i], k = x.dataset.k; if (v > 0 && v <= (k === 'rest' ? 900 : k === 'sets' ? 12 : o.time ? 600 : 100)) { o[k] = v; if (o.lo > o.hi) o[k === 'lo' ? 'hi' : 'lo'] = v; } else tell('That number is out of range.'); keep(); } if (c === 'dial' || c === 'wname') keep();
  if (c === 'import') { const old = structuredClone(db.d); let ok = false; try { ok = db.replace(JSON.parse((await x.files[0].text()).replace(/^\uFEFF/, ''))); } catch { /* not a backup */ } if (ok) { chosen = null; keep(); tell('Copy restored', () => db.replace(old)); } else tell('That file is not a copy from here or Setform. Nothing changed.'); }
});
addEventListener('popstate', () => { const p = location.hash.slice(1); go(PAGES.includes(p) ? p : 'today', false); });
nav.innerHTML = TABS.map(([id, n]) => `<a href="#${id}" data-to="${id}"><span>${n}</span></a>`).join('');
W.track(() => [$('.sheet'), nav, say.classList.contains('on') ? say : null, $('#nav [aria-current]'), $('.seg.on')], beat); W.label(() => [...document.querySelectorAll('.gauge')]); W.go(page); paint('fresh');
/* Draws the other pages once, invisibly, so that none of them stutters the first time it opens. */
requestAnimationFrame(() => {
  const real = page, ghost = document.createElement('div'); ghost.className = 'ghost'; ghost.inert = true; ghost.setAttribute('aria-hidden', 'true');
  for (const p of PAGES) { if (p === real) continue; page = p; const d = document.createElement('div'); d.className = 'fresh'; d.innerHTML = view[p](); d.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id')); ghost.append(d); }
  page = real; document.body.append(ghost); setTimeout(() => ghost.remove(), 700);
});
if (db.moved) setTimeout(() => tell('Your Setform entries are here'), 1800);
if (document.querySelector('link[rel="manifest"]') && isSecureContext) navigator.serviceWorker?.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
