# Lifting Tracker

A private, offline-first strength training app. One user, one device, no accounts, no network after the app shell loads. Built as an installable PWA (TypeScript, React, Vite, Dexie on IndexedDB).

## Run

```bash
npm install
npm run dev        # development server
npm run build      # type-check and production build
npm run preview    # serve the build on http://localhost:4173
npm test           # unit tests
npm run test:cov   # unit tests with coverage of src/domain
npm run e2e        # Playwright end-to-end tests (builds and serves the app itself; includes an offline reload test)
npm run lint
```

## Install on iPhone

The app must be served over HTTPS to install (localhost does not work from a phone). Host the `dist/` folder on any static host, for example GitHub Pages or Netlify. Then:

1. Open the site in Safari.
2. Tap Share, then Add to Home Screen.
3. Open it from the Home Screen icon. Installing is what lets iOS keep your data; Safari tabs can be cleared after a period of non-use.

## What is in it

- Programs: 10 original built-in programs plus the Bodybuilding Transformation System (Beginner), with two program-prescribed alternatives per exercise, filters, favorites, ratings, notes, start on a date, progress through weeks and days, JSON import and export.
- Builder and generator: build a program week by week, or generate one from goal, experience, days, time and equipment.
- Workout logger: planned sets, previous-session values, set types, supersets, swaps (from your program's alternatives or similar exercises), rest timer, warm-up suggestions, plate calculator, records detected as you log.
- Progress: record board, weekly report, history calendar, bodyweight, photos (stored on the device), per-exercise charts, Strength Score, Muscle Tracker, Training Trends, Year in review.
- Settings: units, theme, plate inventory, increments, backup and restore (merge or replace), CSV export, erase all.
- Share images (workout, record, year in review) are drawn on the device as PNG files. Nothing is uploaded.

## Platform limits (iPhone)

- A web app cannot show a Lock Screen rest timer. The timer runs inside the app. Sound plays only while the app is open and the phone is unlocked.
- `navigator.vibrate` does not exist on iOS Safari, so rest-timer vibration does nothing on iPhone. It works on Android.
- Keeping the screen awake during a workout needs iOS 18.4 or later for Home Screen web apps. On older versions the screen may lock.
- There are no push or scheduled notifications. Reminders (backup, daily, weekly preview) are cards shown when you open the app.
- Apple Health sync is not possible from a web app. CSV and JSON export replace it.
- iOS may clear web storage for sites unused for a long time. Install to the Home Screen and export a backup regularly (Settings). The app asks the browser for persistent storage and tells you if it is refused.

## Project layout

See `DECISIONS.md` for every open choice and `PROGRESS.md` for build status.
