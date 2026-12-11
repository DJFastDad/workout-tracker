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

## Milestone 2
- e1RM applies the spec formula as written, so a single rep gives about 3% above the weight (Epley with r = 1). Sets above 12 reps are ignored; RIR is added to reps.
- Plate inventory `count` means plates owned per side (a pair counts as 1). `null` means unlimited, capped at 12 per side in searches.
- `roundToLoadable` ties round up. A weight below the bar returns the bar. Non-barbell lifts use `roundToIncrement`.
- Records: best weight at N reps means "at least N reps", so the table is monotonic. The first working set of an exercise sets a baseline and is not flagged as a PR; only a strictly better set than an existing record is. Drop and failure sets count as working sets.
- Progression "missed" rule counts consecutive misses at the newest top weight, so a deload resets the count.
- Strength Score uses total load for bodyweight pull-ups (bodyweight plus added weight); the logger will store the total as the set weight in a later milestone.
- Weekly report streak: consecutive weeks ending at the report's week; the current streak does not break while this week is still empty.
- Generator: percent-of-max loads only on the main lift of each day for intermediate and advanced lifters, so Start asks for few training maxes. Accessories use RPE targets. Percentages are of the training max, which is 90% of e1RM by default, so they are higher than percent-of-1RM tables (82% to 98% for strength). **(approximate)**
- Generator: small muscles (rear and side delts, forearms, calves, abs, obliques, adductors, traps) aim for half the weekly set target. When time or slots stop a muscle reaching target, a note says so; exercises and equipment are never relaxed.
- Standards table is approximate community norms, in `src/seed/standards.json`. **(approximate)**
- Every tunable number is in `src/config/index.ts`.
