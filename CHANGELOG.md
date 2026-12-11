# Changelog

All notable changes. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow
[Semantic Versioning](https://semver.org/). Dates are in Asia/Dubai time.

## [Unreleased]

## [1.4.0] - 2026-12-11

A redesign of the daily flow: log a workout done without the app, a page for each exercise, timers in the
workout, and cardio counted by its time everywhere (UI-24 and UI-28 in
[docs/AUDIT_LEDGER.md](docs/AUDIT_LEDGER.md#interface-review-2026-12-08)).

### Added

- Log a past workout (UI-24), from History or Today: the date, the time it started and how long it lasted, a plan
  to fill in its exercises (or exercises added one by one), and the sets that were done. It is saved as a finished
  workout, marked "Logged afterwards", and counts toward progress on its day. Its sets have no time of their own;
  to correct one, delete the workout and log it again. Migration `20261211103318_log_past_workouts`, applied to
  production on 2026-12-11 with the owner's approval.
- A page for each exercise, opened from Exercises, Progress or a workout: how often and how much it was done, its
  trend in a sentence, its chart and records, every workout with it, and the plans it is in. Edit, archive and
  delete are there too.
- A stopwatch on timed and cardio sets: "Start timer", then "Stop timer" fills in the time. Done while it runs
  records the time so far.
- The rest since your last set shows beside the current set, for up to 30 minutes.
- Today shows the plan up next (the one done longest ago) with its exercises, and the other plans to start
  instead, with a link to log a past workout.
- Plans lists each plan's exercises with their sets or cardio target.
- Progress: a Cardio total and a Cardio measure per week or month, Cardio and Distance columns in the period
  table, and a list of every exercise with its latest result and change in the range, each opening the
  exercise's page. The PDF report has the same list.

### Changed

- Progress no longer has the exercise picker and the records table: they are on each exercise's page.
- A workout's page links each exercise to its page, and shows its cardio and timed holds apart from its sets.
- The plan editor offers "Add note" instead of an empty note field under every exercise.

### Fixed

- A block of cardio was counted as a set in the counts for a whole workout: "4 of 19 sets done" for a plan of 18
  sets and a run (UI-28). Sets and cardio are now counted apart everywhere: "14 sets and the cardio left", "4 of
  18 sets done, cardio to do". Migration `20261211103154_count_cardio_apart_from_sets`, applied to production on
  2026-12-11 with the owner's approval.

## [1.3.0] - 2026-12-11

Cardio is planned and recorded by time, speed and incline, not sets (UI-26 in
[docs/AUDIT_LEDGER.md](docs/AUDIT_LEDGER.md#interface-review-2026-12-08)).

### Added

- A plan asks a cardio exercise for its time, speed and incline instead of a number of sets. The workout fills
  them in for you to confirm or change, and shows the plan under the exercise ("Plan: 30 min at 10 km/h, 2%
  incline"). Plans and Today count cardio by its time ("7 exercises, 18 sets and 30 min of cardio").
- A cardio set records the speed and incline set on the machine, as well as its time and optional distance. The
  workout page, the workout's page and its PDF show them; Progress counts an entered speed as the run's speed.
  Migration `20261210220337_cardio_time_speed_and_incline`, applied to production on 2026-12-11 with the owner's
  approval.

### Changed

- One block of cardio is no longer called a set: it has no "Set 1" label, and splitting it gives "Interval 1",
  "Interval 2". Progress names no sets for cardio ("Longest" instead of "Longest set").
- An exercise in a plan keeps its type; remove it from the plan first. The exercise form says so.

### Fixed

- The add-exercise dialog kept the exercise just added chosen when it opened again (UI-27).

## [1.2.0] - 2026-12-11

Timed and cardio exercises, and the answers to an outside review of the owner's data (UI-21 to UI-23 in
[docs/AUDIT_LEDGER.md](docs/AUDIT_LEDGER.md#interface-review-2026-12-08)).

### Added

- Timed and cardio exercises. An exercise is now strength (weight × reps, as before), timed (a hold such as a
  plank: time only) or cardio (time, plus the distance if the machine shows one). Their sets take minutes and
  seconds, and a distance for cardio. The workout page, History, Today, Progress and the PDFs show their time,
  distance and speed; they add no reps or volume. Migration `20261210195827_timed_and_cardio_sets`, applied to
  production on 2026-12-10.
- The exercise form saves names in title case and the muscle as one of 15 standard groups, and shows what it will
  save (UI-23).

### Changed

- Progress names the set a best estimated 1RM came from ("from 27 kg × 10"). The rule is unchanged: sets over 12
  reps get no estimate, so the best one can come from a lighter set than the heaviest (UI-21).
- Progress says "No trend yet" for an exercise with one workout in the range, instead of drawing one point (UI-22).
- The exercise library in production was tidied: capitalised names, no final full stops, standard muscle groups
  (UI-23, migration `20261210200256_tidy_exercise_names_and_muscles`, approved by the owner, applied 2026-12-10).
- A cardio exercise added to a workout starts with one set. The workout page's "Time" column is now "Done at".
- Segmented controls have 44 px options (UI-25).

### Fixed

- Three corrections to the owner's data, applied to production outside the repository on 2026-12-10, are recorded
  as migrations `20261210102418`, `20261210104833` and `20261210105511` (comment only, ENG-06). Logging a past workout
  without such corrections is open as UI-24.
- `npm run check` no longer fails between midnight and 01:30 Dubai time: two database tests depended on the clock
  (ENG-07).

### Security

- The database refuses any new account once the owner is registered, whatever the dashboard's sign-up setting says
  (AUD-21, migration `20261209082029_close_sign_ups_once_owned`, applied to production on 2026-12-09). A project
  without an owner still accepts its first account, so a fresh setup works as before.

## [1.1.0] - 2026-12-09

Maintenance release after an engineering review (ENG-01 to ENG-05 in
[docs/AUDIT_LEDGER.md](docs/AUDIT_LEDGER.md#engineering-review-2026-12-09)). Nothing changes in how the app looks or
works, apart from UI-20.

### Added

- A strict Content Security Policy for the hosted app (ENG-04).
- `robots.txt`: search engines are asked not to crawl this private app.
- `AGENTS.md`: the steps for adding a feature and a definition of done for every change. `CLAUDE.md` loads it, with
  notes for Claude Code.
- Prettier: `npm run format`, and a formatting check in `npm run check` and CI (ENG-02).
- Browser checks `security-headers` and `new-version` (a deployment while the app is open).

### Changed

- The linter enforces the layers and stops a source file at 450 lines (ENG-01, ENG-03). The Progress page is split
  into `pages/progress/`; sign-in and sign-out live in `auth/actions.ts`, messages in `lib/toast.ts`.
- The browser check serves the build itself with `vercel.json`'s rewrites and headers; no preview server (ENG-05).
- Production builds use Node.js 22, the version CI tests on (`engines`: `>=22.13 <23`).
- The Supabase CLI is a dev dependency, pinned to 3.5.0.

### Fixed

- Signing out without a connection now says why it did not work, instead of doing nothing (UI-20).

## [1.0.0] - 2026-12-09

First version of the app, built on the existing Supabase database after an audit of that database.

### Added

- **Today**: the running workout with its clock and end time, start from a plan or empty, recent workouts, this
  week's totals, body weight with the 30-day change and a quick log.
- **Live workout**, mobile first: one-tap set logging with values pre-filled from the last set or the last workout,
  skip and undo sets, skip exercises, add sets and exercises, pause and resume, finish (optionally skipping what is
  left), cancel, or discard it while no set is done, rename, notes. The workout ends on its own at its time limit,
  and the page shows when.
- **Plans**: create, edit, reorder, set planned sets, archive, delete when unused, start.
- **Exercise library**: search, filter by muscle, add, edit, archive, delete when unused, bodyweight flag.
- **History**: filters (dates, status, plan, text), sorting, grouping by month or week, totals that count what
  Progress counts, workout detail with every set, estimated 1RM and time, rename and notes, PDF export.
- **Progress**: totals, volume, sets or workouts per week or month, per-exercise trend, breakdown by muscle,
  exercise or plan, personal records, a table view for every chart, PDF export. Real records only; demo records can
  be previewed separately.
- **Body weight**: add, edit and delete readings, trend chart, change over a date range.
- **Settings**: 12- or 24-hour clock, the workout limits, demo data visibility, sign out.
- Sign-in for a single owner; installable icons and web manifest.
- Database migrations under version control, each with a tested down script, and schema fingerprints for drift
  detection ([docs/MIGRATIONS.md](docs/MIGRATIONS.md)).
- Tests: unit and component tests, database tests on PGlite, a browser smoke check; CI on GitHub Actions.
- Documentation in `docs/`.

### Fixed (database, see [docs/AUDIT_LEDGER.md](docs/AUDIT_LEDGER.md))

- AUD-01, AUD-02: no access model (RLS without policies) and `TRUNCATE` open to the public key. Replaced by an
  owner-only model.
- AUD-03 to AUD-10, AUD-12 to AUD-14, AUD-20: workout lifecycle defects (exercise status, empty "completed"
  workouts, rewritable history, back-dating, reviving stale workouts, time-limit edge cases, deleting recorded sets,
  plan reordering, one deadline rule).
- AUD-11, AUD-15 to AUD-19: data model gaps (plan deletion detaching history, titles, demo flag, plausibility
  limits, bodyweight exercises, time format).

### Changed

- A workout with no set done can be deleted, with its exercises and sets (migration
  `20261209062038_discard_workouts_with_nothing_done`, UI-18). Before, only a workout without exercises could be,
  so a plan started by mistake stayed in History for good. Workouts with a done set are protected as before.
- The demonstration workout and body-weight readings are flagged with `is_demo` and kept out of real statistics. No
  data was deleted.
