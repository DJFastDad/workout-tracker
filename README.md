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
npm run e2e        # Playwright flow (builds and serves the app itself)
npm run lint
```

## Install on iPhone

The app must be served over HTTPS to install (localhost does not work from a phone). Host the `dist/` folder on any static host, for example GitHub Pages or Netlify. Then:

1. Open the site in Safari.
2. Tap Share, then Add to Home Screen.
3. Open it from the Home Screen icon. Installing is what lets iOS keep your data; Safari tabs can be cleared after a period of non-use.

## Platform limits (iPhone)

- A web app cannot show a Lock Screen rest timer countdown. The timer runs in the app, with sound and vibration where Safari allows it.
- Notifications are only possible for an installed Home Screen app that you have allowed to notify, and cannot be scheduled reliably while the app is closed. In-app reminders always work.
- Apple Health sync is not possible from a web app. CSV and JSON export replace it.
- iOS may clear web storage for sites unused for a long time. Export a backup regularly (Settings).

## Project layout

See `DECISIONS.md` for every open choice and `PROGRESS.md` for build status.
