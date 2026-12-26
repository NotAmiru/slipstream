# Setform architecture

Static PWA. Plain HTML, CSS and ES modules. No build step, no runtime dependencies, no external
fonts/CDNs/trackers. Served from the repository root by GitHub Pages at `/REPOSITORY/`, so every
URL is relative. British English in all copy.

## Files and owners

| Files | Area |
|---|---|
| `js/dates.js` `js/programme.js` `js/custom.js` `js/training.js` `js/store.js` `js/backup.js` `tests/core.test.mjs` | core |
| `index.html` `js/app.js` `js/ui.js` `js/icons.js` `css/base.css` | shell and design system |
| `js/views/workout.js` `js/timer.js` `css/workout.css` | Gym, Home, timers |
| `js/views/overview.js` `js/views/plan.js` `css/overview.css` | Overview, Edit plan, backups |
| `js/views/builder.js` `css/builder.css` | Workout builder |
| `js/views/body.js` `js/views/history.js` `js/charts.js` `css/records.css` | Body, History, charts |
| `js/meals.js` `js/foodlogic.js` `js/views/food.js` `css/food.css` `tests/food.test.mjs` | Food |
| `sw.js` `js/pwa.js` `manifest.webmanifest` `icons/*` `js/art.js` `tests/serve.mjs` `tests/e2e/*` | platform |

Edit only files you own. If another file needs a change, report it.

## Data (`D`) — the legacy v1 shape stays canonical

    D = { plan:[7 ids, Monday first], logs:{'YYYY-MM-DD_ID':Log}, body:{'YYYY-MM-DD':{k,fat}},
          profile:{ft,inch,dob}, draft:{}, stars:[mealId], sound:boolean, mealSwaps:{mealId:1-based},
          timer:null|Timer, custom?:{id:Workout}, customLast?:id, builds?:{'new'|id:draft}, ...unknown fields are preserved untouched }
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

### Workouts of the user's own

    D.custom['100'] = { id:100, title, kind:'gym'|'home', warmup, created, archived?:true, replaces?:id,
                        exercises:[{name,sets,min,max,time,rest,weighted?,step?}] }

- The seven built-in workouts (ids 0 to 6) never change. Own ids start at 100 and are never reused;
  `customLast` remembers the highest one, because a deleted workout without logs leaves no other trace.
- Logs point at exercise slots. So saving a change to a workout that has any log makes a new version with a new
  id and `replaces`, archives the old one and moves its plan days. Without logs it is changed in place.
- Deleting archives a workout with logs and removes one without. Its days go back to a built-in workout.
- `D.builds` holds unfinished work in the builder, with the content it started from. If the workout was
  changed elsewhere meanwhile, saving keeps both as separate workouts.
- A name that matches the library is the library exercise. Records follow the exercise name, wherever it is done.
- Two tabs that pick the same new id: one workout is renumbered with its logs, plan days, timer and draft.
- The plan may repeat own workouts and may have no gym or no home day. An id that cannot be found falls
  back to a built-in one. Never use `WORKOUTS[pid]` for an id from the data: use `workoutOf(D, pid)`.

## Core API (pure functions take D; dates are local 'YYYY-MM-DD' strings)

dates.js: `todayStr(now?)` `parse(s)`(local noon) `addDays(s,n)` `dayIndex(s)`(Mon=0) `weekStart(s)`
`weekDays(s)`(7 strings) `fmt(s, 'short'|'long'|'dm'|'weekday'|'month')` ("Fri 25 Dec", "Friday 25 December 2026",
"25 Dec", "Friday", "December") `isDate(s)`(strict real date)

programme.js: `WORKOUTS[id]` = `{id,title,kind:'gym'|'home',focus,warmup,exercises:[{name,sets,min,max,time,rest,swaps:[{name,min,max,time}]}]}`,
`EXERCISES[name]` = `{note,step,video|null,weighted,perSide,halfway,perDumbbell}`, `videoUrl(name)` -> `{url,search:boolean}`,
`DEFAULT_PLAN`, `KIND_LABEL`; `workoutOf(D,id)` `kindOf(D,id)` `allWorkouts(D,{archived})` `ownWorkout(D,id)` `isBuiltIn(id)`
cover built-in and own workouts; `AREAS` (muscle area -> names), `defaultsFor(name)`, `libraryName(typed)`, `infoFor(D,name)`

custom.js: `LIMITS`; `libraryEntry(name)` `typedEntry(typed,{time,weighted,each})`; `problems(w)` -> `[{field,message}]`; `nameTaken(D,title,id)`;
`estimate(w)` -> `{sets,seconds}`; `saveWorkout(D,spec,{id,base,now})` -> `{id,status}`; `deleteWorkout(D,id)` -> undo record for `restoreWorkout(D,gone)`

training.js:
- `logKey(date,pid)`; `getLog(D,date,pid)` stored log or null
- `buildLog(D,date,pid,now)` fresh unsaved Log with suggestions prefilled, all `ok:false`
- `suggest(D,name,{min,max,time,sets},date)` -> `{rows:[{k,r}], last:{date,rows}|null, up:boolean, step, text}`; uses the most recent earlier date with ticked sets for that exact name
- `planOf(D)` always 7 workouts that exist; `versions(D,pid)` a workout and the ones it replaced
- `swapExercise(D,log,i,name)` mutates log; `swapOptions(pid,i,currentName,D)` -> specs incl. the original
- `addSet(log,i)` `removeSet(log,i)` (keeps at least 1) 
- `progress(log|null,pid,D)` -> `{done,total,state:'start'|'resume'|'review'}`
- `openOn(D,kind,{pid,date},now)` -> `{pid,date}` to show (landing, midnight, bad links); `underWay(log,date,now)` today, or yesterday for up to 5 hours
- `trained(log)`; `weekSummary(D,date)` -> `{start,days,gym,home,both,sets,byDate:{date:{gym,home,sets}}}`; `eightWeeks(D,today)` -> 8 summaries, oldest first
- `streak(D,today)` weeks with >=3 distinct trained dates; the unfinished current week never breaks it
- `pidFor(D,date)`; `setDay(D,dayIdx,pid)` trades two days for a built-in already in the week, otherwise replaces that day; `landing(D,kind,today)` -> `{pid,date}` (started today > today's plan > next due)
- `better(a,b,weighted)`; `bestSet(rows,weighted)`; `bests(D)` -> `{name:{k,r,date,time,weighted}}`; `monthBests(D,today)` (only lifts beating a previous record; first-ever sessions are not "new bests")
- `exerciseHistory(D,name)` -> `[{date,pid,best,sets}]` newest first; `loggedExercises(D)` -> names; `pastWorkouts(D)` newest first -> `[{key,date,pid,title,kind,done,total,log}]`; `totals(D)` -> `{days,workouts,sets,reps,seconds,volume}`

store.js: `store.init()`; `store.data`; `store.update(fn)` (mutate, save, notify; returns saved boolean);
`store.subscribe(fn)`->unsubscribe; `store.status` = `{state:'ok'|'unavailable'|'full'|'recovered', message}`;
`store.replace(D,reason)` keeps recovery copy; `store.recovery()`; `store.restoreRecovery()`; `emptyData()`

backup.js: `exportText(D)` -> pretty JSON `{"setform":1,"data":D,"exported":ISO}`; `fileName(date)`;
`readBackup(text)` -> `{ok:true,data,summary:{workouts,sets,checkins,meals,own,from,to},warnings:[]}` or `{ok:false,error}` (accepts
wrapper, the raw old localStorage record `{rev,dirty,data}`, or bare D)

## View API

Each view exports `render(root, params, ctx)`; fill `root`, return an optional cleanup function.
`params` = path parts after the tab plus `params.query` (URLSearchParams). `ctx` = `{store, go(hash), refresh(), today()}`.
The bar has four tabs. Workout holds `gym` and `home`, Progress holds `history` and `body`: `#/workout` and `#/progress` are replaced by the screen last used there today (else the planned workout's kind, or History). Every older address still works.
`js/dropdown.js`: `dropdown(select)` draws the app's own list for a mouse; the `<select>` keeps the value and fires `change`. Touch devices keep the built-in picker.
Routes: `#/overview #/gym[/pid] #/home[/pid] (?date=YYYY-MM-DD) #/food[/mealId] #/body #/history[/encoded exercise name] #/plan
#/build (?kind=gym|home) #/build/id #/build/id/saved`.
Views update in place rather than re-rendering while a user types.
See `js/ui.js` for shared helpers and `css/base.css` for tokens and components.
