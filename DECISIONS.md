# Decisions

Choices where the specification was open. Approximate datasets are marked **(approximate)**.

## Milestone 1
- Platform: PWA, because the user has an iPhone and wants no store account. Native was not requested.
- Styling: plain CSS with variables (the spec allows Tailwind or CSS modules; plain CSS has no build step to maintain).
- Routing: `react-router-dom` with `HashRouter`, so the app works on any static host and from the Home Screen without server rewrites.
- State: Zustand holds only settings and storage status. Everything else is read from Dexie with `useLiveQuery`.
- Seed format: programs use one portable tree (`ProgramTree`) for seed files and for JSON export/import. Exercises are referenced by `seedKey`, falling back to name.
- Seed versioning: `settings.seedVersion` is compared with `config.seedVersion`; only missing `seedKey`s are added, and renamed or edited user rows are never overwritten.
- Settings is one Dexie row with id `settings`.
- `exercises.json` currently holds 10 core lifts needed by the shell tests; Milestone 3 expands it to at least 150.
- Tests use `fake-indexeddb` and a fresh database per test.
- The installed Playwright version is pinned to the version that matches the pre-installed Chromium in this environment.
