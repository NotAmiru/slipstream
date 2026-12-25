# Setform

A private strength-training log and meal planner. A static, installable web app that works offline.

- Seven-day programme (4 gym, 3 home) with progression, rest and hold timers, swaps and backdating
- Body check-ins, history and best lifts
- Meals with verified swaps

## Privacy

Every record stays in the browser's own storage on your device. Nothing is uploaded and there is no tracking.
This repository holds code only: never commit an exported backup.

## Run it

Plain HTML, CSS and JavaScript modules: no build and no dependencies.

    node tests/serve.mjs            # local server under /setform/
    node --test tests/core.test.mjs tests/food.test.mjs
    node tests/stamp.mjs            # refresh the offline cache version after changing any app file

GitHub Pages serves the `main` branch root. See `docs/ARCHITECTURE.md` for the structure.
