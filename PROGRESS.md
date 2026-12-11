# Progress

Resume here in a fresh session. Re-read the matching spec section at the start of each milestone.

- [x] 1. Skeleton, config, Dexie schema, repositories, seed loader, theme, tab shell, service worker
  - [x] Unit tests (4) pass; lint clean; build clean
  - [x] Offline reload verified by Playwright (`e2e/shell.spec.ts`)
- [x] 2. Pure domain logic with tests: 102 unit tests pass, `src/domain` coverage 97.5% statements, 89.8% branches
  - e1RM, volume, units, plates, roundToLoadable, percent loads, warm-ups, progression (4 rules), PR records, muscle sets, weekly report and streak, Strength Score, generator (720-combination table test)
- [x] 3. Seed content and schema validation: 162 exercises, 10 programs, standards; 117 unit tests pass; e2e shows 10 programs
- [x] 4. Programs: library, filters, detail, start with training maxes, import/export
  - 145 unit tests, 2 e2e flows pass (filter chips, search, start with training maxes, export, import, bad file, favorites)
  - Edit, New and Generate buttons arrive with milestone 9
- [x] 5. Workout logger: log, swap with scope, supersets, finish, resume, program advance, next cycle
  - 180 unit tests, 4 e2e pass (log + reload + finish, quick workout + swap + discard)
- [x] 6. Tools: rest timer, wake lock, plate calculator, warm-ups (5 e2e, 183 unit)
- [x] 7. Progress: PR board, weekly report, history calendar, bodyweight, photos, exercise records and charts
- [x] 8. Scores and analytics: Strength Score (4 views), Muscle Tracker (heatmap, radar, table), Training Trends, auto progression wired in
- [x] 9. Builder (plan view, week-by-week table, phases, duplicate week and day, reorder, progression rules) and generator screen
- [x] 10. Backup, CSV, settings, reminders, share images, year in review (16 e2e, 235 unit)
- [x] 11. Polish, README, final end-to-end online and offline (16 e2e incl. offline reload, 239 unit, domain branch coverage 91.4%)
