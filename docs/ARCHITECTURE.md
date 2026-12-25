# Setform architecture

Static PWA. Plain HTML, CSS and ES modules. No build step, no runtime dependencies, no external
fonts/CDNs/trackers. Served from the repository root by GitHub Pages at `/REPOSITORY/`, so every
URL is relative. British English in all copy.

## Files and owners

| Files | Area |
|---|---|
| `js/dates.js` `js/programme.js` `js/training.js` `js/store.js` `js/backup.js` `tests/core.test.mjs` | core |
| `index.html` `js/app.js` `js/ui.js` `js/icons.js` `css/base.css` | shell and design system |
| `js/views/workout.js` `js/timer.js` `css/workout.css` | Gym, Home, timers |
| `js/views/overview.js` `js/views/plan.js` `css/overview.css` | Overview, Edit plan, backups |
| `js/views/body.js` `js/views/history.js` `js/charts.js` `css/records.css` | Body, History, charts |
| `js/meals.js` `js/foodlogic.js` `js/views/food.js` `css/food.css` `tests/food.test.mjs` | Food |
| `sw.js` `js/pwa.js` `manifest.webmanifest` `icons/*` `js/art.js` `tests/serve.mjs` `tests/e2e/*` | platform |

Edit only files you own. If another file needs a change, report it.

## Data (`D`) — the legacy v1 shape stays canonical

    D = { plan:[7 ids, Monday first], logs:{'YYYY-MM-DD_ID':Log}, body:{'YYYY-MM-DD':{k,fat}},
          profile:{ft,inch,dob}, draft:{}, stars:[mealId], sound:boolean, mealSwaps:{mealId:1-based},
          timer:null|Timer, ...unknown fields are preserved untouched }
    Log = { date, p, started, ex:[{ n, min, max, time, rows:[{k:'', r:'', ok:false, half?:true}] }] }

`k` kg string ('' for bodyweight), `r` reps or seconds string. Exercise names use the suffix
`, each side`. `half:true` = first side finished on an each-side hold. `ex[i]` is programme slot `i`.
A swap replaces `ex[i].n/min/max/time/rows`. Suggestions live in `rows` but only `ok:true` counts.
Opening a workout must NOT write a log. A log is persisted on the first edit, swap, set change or tick.

Storage: localStorage `setform.v2` = `{schema:2, rev, savedAt, data:D}`; recovery copy in
`setform.v2.recovery` = `{savedAt, reason, data}`. If the main record is unreadable the raw text is
kept under `setform.v2.corrupt.<ts>` and never deleted. If only `setform.v1` exists on this origin
(`{rev,dirty,data:D}`) migrate from it and leave it in place.

    Timer = { v:2, kind:'rest'|'hold', key:logKey, ex:index, set:index, name, side:1|2, sides:1|2,
              halfway:boolean, total:seconds, end:epochMs }

Finished logs may carry `ended` (epoch ms), used only to show how long the session took.

Timers without `v:2` are ignored and dropped on import.

## Core API (pure functions take D; dates are local 'YYYY-MM-DD' strings)

dates.js: `todayStr(now?)` `parse(s)`(local noon) `addDays(s,n)` `dayIndex(s)`(Mon=0) `weekStart(s)`
`weekDays(s)`(7 strings) `fmt(s, 'short'|'long'|'dm'|'weekday'|'month')` ("Fri 25 Dec", "Friday 25 December 2026",
"25 Dec", "Friday", "December") `isDate(s)`(strict real date)

programme.js: `WORKOUTS[id]` = `{id,title,kind:'gym'|'home',focus,warmup,exercises:[{name,sets,min,max,time,rest,swaps:[{name,min,max,time}]}]}`,
`EXERCISES[name]` = `{note,step,video|null,weighted,perSide,halfway,perDumbbell}`, `videoUrl(name)` -> `{url,search:boolean}`,
`DEFAULT_PLAN`, `KIND_LABEL`

training.js:
- `logKey(date,pid)`; `getLog(D,date,pid)` stored log or null
- `buildLog(D,date,pid,now)` fresh unsaved Log with suggestions prefilled, all `ok:false`
- `suggest(D,name,{min,max,time,sets},date)` -> `{rows:[{k,r}], last:{date,rows}|null, up:boolean, step, text}`; uses the most recent earlier date with ticked sets for that exact name
- `swapExercise(D,log,i,name)` mutates log; `swapOptions(pid,i,currentName)` -> specs incl. the original
- `addSet(log,i)` `removeSet(log,i)` (keeps at least 1) 
- `progress(log|null,pid)` -> `{done,total,state:'start'|'resume'|'review'}`
- `openOn(D,kind,{pid,date},now)` -> `{pid,date}` to show (landing, midnight, bad links); `underWay(log,date,now)` today, or yesterday for up to 5 hours
- `trained(log)`; `weekSummary(D,date)` -> `{start,days,gym,home,both,sets,byDate:{date:{gym,home,sets}}}`; `eightWeeks(D,today)` -> 8 summaries, oldest first
- `streak(D,today)` weeks with >=3 distinct trained dates; the unfinished current week never breaks it
- `pidFor(D,date)`; `setDay(D,dayIdx,pid)` swaps two days; `landing(D,kind,today)` -> `{pid,date}` (started today > today's plan > next due)
- `better(a,b,weighted)`; `bestSet(rows,weighted)`; `bests(D)` -> `{name:{k,r,date,time,weighted}}`; `monthBests(D,today)` (only lifts beating a previous record; first-ever sessions are not "new bests")
- `exerciseHistory(D,name)` -> `[{date,pid,best,sets}]` newest first; `loggedExercises(D)` -> names; `pastWorkouts(D)` newest first -> `[{key,date,pid,title,kind,done,total,log}]`; `totals(D)` -> `{days,workouts,sets,reps,seconds,volume}`

store.js: `store.init()`; `store.data`; `store.update(fn)` (mutate, save, notify; returns saved boolean);
`store.subscribe(fn)`->unsubscribe; `store.status` = `{state:'ok'|'unavailable'|'full'|'recovered', message}`;
`store.replace(D,reason)` keeps recovery copy; `store.recovery()`; `store.restoreRecovery()`; `emptyData()`

backup.js: `exportText(D)` -> pretty JSON `{"setform":1,"data":D,"exported":ISO}`; `fileName(date)`;
`readBackup(text)` -> `{ok:true,data,summary:{workouts,sets,checkins,meals,from,to},warnings:[]}` or `{ok:false,error}` (accepts
wrapper, the raw old localStorage record `{rev,dirty,data}`, or bare D)

## View API

Each view exports `render(root, params, ctx)`; fill `root`, return an optional cleanup function.
`params` = path parts after the tab plus `params.query` (URLSearchParams). `ctx` = `{store, go(hash), refresh(), today()}`.
Routes: `#/overview #/gym[/pid] #/home[/pid] (?date=YYYY-MM-DD) #/food[/mealId] #/body #/history[/encoded exercise name] #/plan`.
Views update in place rather than re-rendering while a user types.
See `js/ui.js` for shared helpers and `css/base.css` for tokens and components.
