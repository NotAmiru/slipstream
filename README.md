# Slipstream

A personal workout app: training, food and progress, in liquid glass and flowing light. It works offline and can be installed.

- **Today:** the week at a glance, with gym, home and rest days
- **Train:** workouts with weights, reps and rest timers, a video for each exercise, and your own workouts and plan
- **Fuel:** water, calories and protein, with meals, recipes and favourites
- **Progress:** every lift, your weight and your training days

## Privacy

Every entry stays in the browser's own storage on your device. Nothing is uploaded and there is no tracking.
Never commit an exported copy of your entries.

## Build

    npm install
    npm run build                   # writes index.html and sw.js
    node build.mjs --example        # also example.local.html, filled with made-up entries

Edit `src/`, never `index.html` or `sw.js`. GitHub Pages serves the root of `main`.

## Setform

Slipstream follows on from Setform. The first time it opens in a browser that has Setform entries it copies them across, and leaves the originals as they were.
Its code is in this history: the last version is commit `04971ae`.

## Credits

[three.js](https://threejs.org) (MIT), and the typefaces [Onest](https://github.com/googlefonts/onest) and
[Unbounded](https://github.com/googlefonts/unbounded) (SIL Open Font License 1.1). Licences are in `licences/`.
