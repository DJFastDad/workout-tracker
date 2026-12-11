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

## Milestone 3

- 162 exercises and 10 programs, all written for this project. Program set and rep schemes are generic wave, linear and double-progression designs, not copies of any published program.
- Seed validation lives in `src/data/validate.ts` (also used for program import) and the test `src/test/seed-content.test.ts`. `npm run build` runs that test first through `prebuild`, so a bad seed fails the build.
- Seed JSON is loaded through a dynamic import, so it is only fetched on first run or after a seed update. The main bundle stays small; the seed chunk is about 800 kB (27 kB gzipped). The chunk warning limit is raised for this reason.
- The beginner linear program leaves the first-week weight empty (`absolute` load with no value). The user picks a weight in week one and auto progression takes over, so the seed does not invent starting weights.
- Percent-based seed programs use a percent of the training max asked for at Start. Their percentages sit between 62.5 and 92.5.
- Equipment tags used for filtering: full_gym, garage_gym, dumbbell_only, at_home.
- Exercises tagged for Strength Score: back and front squat (squat), conventional and sumo deadlift (deadlift), barbell bench press (bench), standing overhead press (ohp), pull-up, chin-up, weighted pull-up and barbell row (pull).
- Bodyweight exercises (pull-ups, dips): the logger stores the added weight in `weightKg`, and records and e1RM use bodyweight plus added weight. This is wired up in Milestone 5.

## Milestone 4

- `personalRecords.repCount` is stored as 0 (not null) when a record type has no rep count, because IndexedDB cannot index null in the compound index.
- Deleting a seed program is always a soft delete, so a later seed update cannot bring it back. Deleting a user program with history is soft; an unused one is hard-deleted with its days, exercises and sets.
- Segments: Library = seed and imported programs, Mine = created or generated, Saved = favorites.
- Search matches the start of any word in the title. Chips and the filters sheet share one filter state.
- Exported programs carry definitions of custom exercises so they import on a fresh install.
- Starting a program with percent-based sets asks for every referenced lift's training max. Suggestions come from the best recorded e1RM times 0.9.

## M5: Workout logger

- **Planned sets are real rows.** Starting a workout creates every set up front with `completedAt: null`. Finishing deletes the ones never done. This keeps "kill the app and resume" trivial: nothing lives only in React state.
- **Started programs run from a private copy** (`runCopyOf`). "This and future weeks" edits change the copy, so a program shared by several runs or re-started later is never altered. Cost: a started program duplicates its rows.
- **Weight prefill order:** auto progression suggestion, then the program target (absolute or percent of training max), then last session's matching set, then 0. A set cannot be completed at 0 weight unless the exercise is bodyweight.
- **Bodyweight exercises** save added weight in `weightKg` and a bodyweight snapshot on the set. Records, e1RM and Strength Score use bodyweight plus added weight. If no bodyweight is set, added weight alone is used.
- **Records are rebuilt per exercise** from all completed sets after any complete, undo, edit or delete. It is simple and always consistent with "rebuild derived data"; at personal-use volumes it is fast.
- **Swapping after sets are done** splits the exercise: done sets stay with the old exercise, remaining planned sets move to a new card for the replacement.
- **Weight edits propagate** only to later planned sets that still hold the old weight, so a deliberate different weight is kept.
- **Schema v1 was edited** (added `workoutExerciseId` index on `loggedSets`) because nothing has shipped yet. From the first release, schema changes must be a new Dexie version.
- **Rest timer** is not wired yet; it comes with M6 (`startsRest` is already in `domain/logger`).
- Start another cycle raises each training max by `programFinish` (5 kg lower body, 2.5 kg upper body).

## M6: Tools

- **Rest timer** stores an end timestamp (not a countdown) in localStorage, so it stays correct when the page is backgrounded or reloaded. Default rest comes from the set's program rest, then Settings. In a superset it starts after the last exercise of the round (`startsRest`).
- **Alert at the end of rest:** beep (Web Audio) and vibrate, each switchable in Settings. Platform limit: iOS Safari does not support `navigator.vibrate`, and a Home Screen web app cannot play sound or notify while the screen is locked. The timer is correct when you return, but you only hear or see it with the app open.
- **Wake lock** is requested while a workout is open and re-requested when the app returns to the foreground. It needs iOS 18.4+ for Home Screen web apps; older versions silently skip it.
- **Plate calculator** uses your plate inventory (per-side counts) and shows the nearest loadable totals when the target is not exact. It is available from a barbell exercise's menu and from the Train screen.
- **Warm-ups** come from `config.warmup.steps` (40/60/80% of the first working set), rounded to loadable weights, skipping any that round to the bar or to the working weight. They are added once per exercise and never count toward volume or records.

## M7: Progress

- **Charts are hand-drawn SVG** (`components/LineChart`), no chart library, so nothing extra to ship or audit. Each chart has an `aria-label` that states the range and latest value.
- **Exercise records** are reached from the Progress tab, from exercise names in a workout, and from exercise names in a program. The "best at N reps" table counts sets of N reps or more, so a heavy 8 also fills the 5-rep row.
- **Weekly Report** is cached in `weeklyReports` and the cache is cleared whenever a set changes or a workout finishes. The read is side-effect free (safe inside live queries); the cache write happens in an effect.
- **Bodyweight** keeps one entry per date. The newest entry also becomes the profile bodyweight used by pull-up style lifts and Strength Score.
- **Photos** are shrunk to 1600 px on the long edge and re-encoded as JPEG (quality 0.85) before saving, to keep storage small. If the browser cannot decode a file, the original is stored. Compare supports 2 to 4 photos.
- **History calendar** lists finished workouts per day; tapping a day lists them and each links to the editable workout.
- Not yet in Progress (they belong to M8): Strength Score, Muscle Tracker, Training Trends.

## M8: Scores, analytics, auto progression

- **Strength Score formula is the spec's:** ratio = best e1RM / bodyweight, thresholds from `src/seed/standards.json` (approximate community numbers, marked as such in the file), sex and age factors from `config.scoring`. Overall = mean of the lift scores that have data. Needs a bodyweight; without one the screen asks for it instead of guessing.
- **Epley on a single rep gives more than the weight lifted** (100 kg x 1 = 103.3 kg), because the spec says to use Epley everywhere. The "Actual 1RM" row on an exercise page shows the real heaviest single.
- **Pull lift uses bodyweight plus added weight** for pull-ups and chin-ups, so an unweighted pull-up already scores. This is probably generous against the spec's 0.5 to 1.9 thresholds, which read more naturally as a row or a weighted pull-up. **Open question for you:** keep this, or score pull-ups on added weight only? (Confidence the current choice is too generous: about 65%.)
- **Muscle Tracker** periods: this week, last week, and 4 weeks. The 4 week view shows the weekly average so the 10 to 20 band still applies; change is against the equally long period right before. The body map is a schematic with rectangles per muscle group, not an anatomical drawing. Every region also prints its number, and the table view lists status in words.
- **Training Trends** covers 12 weeks: weekly volume, sessions per week, average RPE (only sets with an RPE) and sets per muscle for a chosen muscle.
- **Auto progression** runs when a workout starts, can be switched off per running program on the Train card, and each suggestion is explained under the exercise name. "Use last session instead" resets the planned sets in one tap and leaves no trace: later suggestions are computed only from what you actually log.
- Rules and increments are unchanged from M2 (`config.progression`); RPE-based rules use the last working set's RPE.

## M9: Builder and generator

- **The builder edits the same portable program shape** used for export and import, through pure functions (`domain/builder.ts`, 12 unit tests). Saving validates with the same schema check as import, so anything the builder saves can also be exported and re-imported.
- **Day slots are shared by every week.** Adding, removing, moving or duplicating a day changes the slot in all weeks, because the schema and the Train screen need every week to have the same number of days. Exercises can be added or removed for one week or all weeks (default: all weeks, so a new exercise never leaves an empty day in a later week, which the schema rejects).
- **Week-by-week view** edits sets, rep range, load (weight, percent of max, RPE or bodyweight) and RPE per exercise per week; each row sets all working sets of that exercise in that week. Different loads per set inside one week are edited in the Plan view's exercise editor.
- **Editing a built-in program edits a copy** ("Copy of ...") so the bundled programs stay as shipped. Your own, imported and generated programs are edited in place and keep their favorite, rating and notes. Programs you already started keep running from their own copy, so editing does not change a run in progress.
- **Drag to reorder** is not built. Reordering uses up and down buttons everywhere, which the spec lists as the accessible alternative. Dragging would be a nice addition on a touch screen. This is a deliberate gap, listed in the final report.
- **The generator** is the M2 pure generator, now with a screen: goal, experience, days (2 to 6), session minutes, equipment, weeks, and exercises to avoid. It never contacts anything; it shows any constraint it had to relax as notes before you save.

## M10: backup, settings, reminders, share images, year in review

- **Reminders are in-app cards only.** A Home Screen web app on iPhone cannot schedule notifications or run in the background, so the backup, daily and weekly-preview reminders show as cards on the Train screen when the app is opened. Backup reminder default: 14 days, snooze 3 days (config).
- **Restore has two modes.** Merge adds rows whose ids are not present and keeps your current settings. Replace everything downloads a safety backup first, clears, then writes everything in one transaction, so a bad file leaves data untouched. Derived records are rebuilt only after a merge.
- **CSV** has `weight_kg` and `weight_display` (a plain number in your unit) so it opens cleanly in a spreadsheet. Cells starting with `= + - @` get an apostrophe prefix to stop formula injection.
- **Coach marks:** at most three tips in a workout, shown one at a time, each waits for the thing it explains. Skip tips ends them for good (stored in localStorage).
- **First run** is one screen (units, sex, birth year, bodyweight), all optional.
- **Number fields** clamp to their range when you leave the field, not while typing, so typing 1985 into a year works.
- **Share images** are drawn on a canvas on the device and saved or shared as PNG. Nothing is uploaded. Layout is simple on purpose; the look is a decision you may want to change.
- **Year in review** counts finished workouts and working sets only. "Streak" means consecutive calendar weeks with at least one workout (a daily streak would be near zero for most lifters). Biggest records rank by best estimated 1RM per exercise across the year.

## M11: polish

- **Touch targets and overflow** were checked by script at 390px on 14 routes: every button, link and field is at least 44px, and no page scrolls sideways. One inline link was too small and was fixed.
- **Error boundary and not-found page** so a rendering bug or bad link never shows a blank screen. Data is not touched.
- **Not done, on purpose:** drag to reorder, push notifications, Apple Health, iCloud sync. See the README for platform limits.
- **Open question for you:** the pull-up score uses bodyweight plus added weight (see M8). Say if you want added weight only.

## Bodybuilding Transformation System (Beginner) and exercise alternatives

Source: a purchased program PDF and its guidebook that you supplied. The program is included for your private use only. It is not one of the 10 original built-in programs.

- **Structure.** 12 weeks of 5 days: Upper (Strength), Lower (Strength), Pull, Push, Legs (Hypertrophy). Foundation block is weeks 1 to 5 and Ramping is weeks 6 to 12, with an intro week at the start of each (one set per exercise at a lower RPE). Weeks 7 to 12 are identical in the PDF.
- **Rest days are not modeled.** The schema needs every week to have the same number of days with at least one exercise, so the weekly rest days (Wed, Sun) are not scheduled. The day notes say which weekday each session is meant for.
- **The PDF ends at Week 12 Lower (page 57).** Week 12 Pull, Push and Legs are missing from it. I filled them with the week 11 values, which match weeks 7 to 10. This is a guess. Check it against the original.
- **Page 3 of the PDF is mislabeled** "Lower (Strength Focus)" but is the Pull day. I used the Pull exercises.
- **Conversions.** Rest times use the midpoint of the printed range (1-2 min is 90 s, 2-3 is 150 s, 3-5 is 240 s). RPE ranges use the midpoint (7-8 is 7.5, 8-9 is 8.5). "~" RPE is treated as exact. Early sets use the "Early Set RPE" and the last set uses the "Last Set RPE". With one set only the last-set RPE applies. A "Failure" last set becomes set type failure with RPE 10. Progression is double progression on the printed rep range. The guidebook's own warm-up counts are kept as text in each exercise's notes, because the app creates warm-ups itself.
- **Exercise names.** 39 exercises were added to the library. Where a close match already existed, I reused it, so some names differ from the PDF: Bottom-Half DB Flye uses Dumbbell Fly, Bottom-Half Seated Cable Flye uses Cable Fly, Walking Lunge and DB Walking Lunge both use Dumbbell Walking Lunge, Chest-Supported Machine Row uses Machine Row, EZ-Bar Cable Curl uses Cable Curl, Machine Preacher Curl uses Machine Biceps Curl, Wide-Grip Lat Pulldown uses Lat Pulldown, Triceps Pressdown (Bar) uses Cable Triceps Pushdown. The cue the PDF gives for those variations is in the exercise notes. Seed version is now 2, so existing installs pick up the new exercises and program without touching their data.
- **Alternatives.** Every program exercise has two program-prescribed alternatives (the PDF's "substitution options"). They are an optional list of exercise ids on the program exercise (no new database version). They survive start, duplicate, export and import. The program page lists them under each exercise.
- **Swap flow.** In the workout, Options then Swap exercise now shows "From your program" first (the prescribed alternatives plus the exercise you swapped away from, so you can always go back), then "Similar exercises" (the existing same-pattern, shared-muscle ranking, with equipment you use most first), then everything else. Picking one asks today only or from this week on, as before.

### Correction: alternatives are their own exercises, and targets show in the logger

- Every exercise and alternative named in the program now exists in the library under the program's own name (for example Bottom-Half DB Flye, Walking Lunge, EZ-Bar Cable Curl). The earlier version reused near matches such as Dumbbell Fly. Exercises that already had the exact name (for example Lying Leg Curl, Leg Press) are reused. Four were added earlier under spelled-out names (Dumbbell Skull Crusher, Dumbbell Preacher Curl, Dumbbell Static Lunge, Lean-In Dumbbell Lateral Raise) and were kept.
- The corrected program has a new seed key. Seed version 3 hides the first version of this program and pauses any run of it. Logged history is kept. Start the new one from the Programs tab.
- The workout screen shows each set's target under the set row (rep range, RPE, take to failure on the last set). The target was always stored, but never shown. Logged RPE is still left blank for you to fill in.
- Week 1 and week 6 really are one set per exercise in the source, so a week 1 workout shows one set each. Weeks 3 to 5 show two sets, weeks 7 to 12 show two or three.
