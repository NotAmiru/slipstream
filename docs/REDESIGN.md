# Design direction

A studio with real equipment in it. One live 3D stage, big wide slanted type, open ruled sections. It must feel
made for this app: no card grids, no pills-with-icons decoration, no tiny uppercase eyebrows, no gradients on UI,
no glass panels, no filler copy.

- **3D means something.** Overview: a barbell that gains a plate for every day trained this week (red gym, blue home).
  Workout: the equipment for this exercise at this weight; for a barbell, the exact plates per side. Holds: a ring that drains.
  Done: the plate you earned. It never gets in the way of logging and is hidden from assistive tech, so everything it shows
  is also in text.
- **Colour.** Red = gym, blue = home, white text on both. Everything else is neutral. Amber is for warnings and past-day logging.
- **Type.** `h1/h2/.display` wide italic Anybody; `.num` for figures; `.num.wide` for a screen's one hero figure. Body is the system font.
  Use the width axis: `font-stretch` 50-150% to fit long names (never shrink below readable).
- **Layout.** Phone: the stage fills the top, content rises beneath it, the main action sits in the thumb zone.
  From 1000px: slim rail, the stage as a full-height left pane, content scrolling on the right (max 760px).
  Views with no stage use the full width in a deliberate multi-column layout.
- **Sections.** `.card` is an open section with a heavy top rule. `.panel` is a surface, used sparingly.
- **Motion.** Plates sliding on, the pin moving, the ring draining. UI motion is under 250 ms and nothing blocks a tap.

## Stage from a view

`ctx.stage.show(model, params, {kind, size})` during `render` (size 'hero' | 'half' | 'compact' | 'inset'), `ctx.stage.update(params)` later.
Not calling it hides the stage. Models and params: see `js/stage/stage.js`; `platesFor(kg)` gives plates per side.
Put `<div class="stage-space">` first in the view so content starts under the stage (it collapses on desktop).
Text over the stage goes in `.thru` so the equipment can still be spun.

## Rules every view keeps

- Change data only inside `store.update(D => ...)`; take undo snapshots there; never keep references to `store.data`.
- Opening a screen saves nothing. Save drafts on every keystroke.
- Redraw on store sources `external` and `replace` without losing focus, typed text or an open dialog. Do not redraw for timer-only saves.
- Undo refreshes the current screen even if the user left and came back.
- Imported text is text, never HTML. One `h1` per view.
- 44px targets, 16px+ inputs, visible focus, no hover-only actions, text contrast 4.5:1.
- From training.js use `openOn(D, kind, {pid,date}, now)` -> `{pid,date}` and `underWay(log, date, now)`.

## Stage models (the contract until and after `js/stage/stage.js` lands)

`week {days:[{kind,done,today} x7]}` · `barbell {kg}` · `dumbbell {kg}` · `stack {kg,step,max}` · `mat {progress 0..1}` ·
`ring {fraction 0..1, kind}` · `bar {}` · `trophy {kind}` · `scale {value, unit}` · `pan` `pot` `fryer` `tray` `kitchen` (household.js). Food is green (`--food`); `img/*.webp` are stills of the kitchen models, one per theme, used on meal rows. Equipment is plain: no lettering beyond the weight.
`platesFor(kg, {bar=20, available})` -> `{perSide:[25,...], bar, remainder}` lives in `js/plates.js`, separate from the 3D code.
`ctx.stage` accepts calls at any time and shows flat artwork if 3D is unavailable, so views never need to check.
