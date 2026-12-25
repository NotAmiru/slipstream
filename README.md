# Setform

A private strength-training log and meal planner. A static, installable web app that works offline.

- Seven-day programme (4 gym, 3 home) with progression, rest and hold timers, swaps and backdating
- Workout builder: your own workouts from the exercise library or your own exercises, on any day
- Body check-ins, history and best lifts
- Meals with verified swaps
- 3D gym equipment that shows your week and the exact plates to load, drawn with hand-written WebGL 2 and
  generated in code. Without WebGL the app shows flat artwork and works the same

## Privacy

Every record stays in the browser's own storage on your device. Nothing is uploaded and there is no tracking.
This repository holds code only: never commit an exported backup.

## Run it

Plain HTML, CSS and JavaScript modules: no build and no dependencies.

    node tests/serve.mjs            # local server under /setform/
    node --test tests/*.test.mjs
    node tests/e2e/workout.mjs      # browser tests, one file per area (needs Edge or Chrome)
    node tests/stamp.mjs            # refresh the offline cache version after changing any app file

GitHub Pages serves the `main` branch root. See `docs/ARCHITECTURE.md` for the structure.

## Credits

Type: [Anybody](https://github.com/Etcetera-Type-Co/Anybody), SIL Open Font License 1.1 (`fonts/OFL.txt`).
