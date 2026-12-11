# Testing

Three layers, from fastest to slowest. The first two run on every commit (`npm run check`) and in CI; the browser
smoke check runs before a release.

| Layer | Tool | Where | What it proves |
|---|---|---|---|
| Unit and component | Vitest + jsdom + Testing Library | `src/**/*.test.ts(x)` | Analytics, dates and time zones, formatting, input parsing, error wording, scales, the set entry block, the sortable table. |
| Database | Vitest + PGlite (PostgreSQL 17 in WebAssembly) | `tests/db/*.test.ts` | Every migration applies; every rollback restores the previous schema; the schema matches production; RLS and grants; the whole workout lifecycle and its time limits; the reporting views; the original defects (AUD-xx). |
| Browser smoke check | Playwright (`playwright-core`) + installed Chrome | `tests/browser/` | Every screen renders at phone and desktop size, light and dark, against a mocked Supabase and under the production Content Security Policy; key interactions work; PDFs export. |

## Running

```bash
npm test                 # unit + database
npm run test:unit
npm run test:db          # about a minute: each file builds its own database
npm run test:watch       # re-run on save

# Browser smoke check: build, then check the build (no server needed)
npm run build && npm run test:browser    # writes screenshots, PDFs and report.txt to tests/browser/.output/
```

`npm run test:browser -- workout` runs only the checks whose name contains "workout". The check also runs against a
deployed copy, for example `npm run test:browser -- https://gym-two-omega-44.vercel.app`: the mock still answers
every Supabase request inside the browser, so nothing reaches the real project, and the site's own headers apply.

## Unit and component tests

Pure functions are tested directly; components only where behaviour matters:

- `lib/analytics.test.ts`: only completed sets count; skipped sets are counted separately; bodyweight sets add no
  volume and no 1RM; empty weeks are zeros, not gaps; records break ties predictably; rows with missing keys are
  dropped instead of guessed; timed and cardio sets add time and distance, no reps or volume, and get their own
  records (longest, farthest, fastest); the best estimated 1RM keeps the set it came from (UI-21).
- `lib/historyTotals.test.ts`: History's totals count exactly what Progress counts, a workout of only cardio
  included (UI-28), and say what is listed but not counted.
- `lib/workoutCounts.test.ts`: a workout's sets and its cardio are counted and named apart: "4 of 18 sets done",
  not "4 of 19" with a run in the plan (UI-28).
- `lib/exerciseTrends.test.ts`: each exercise's measure by kind, its latest value and change from the first
  workout in the range, no trend from one workout (UI-22), and an exercise's workouts with their sets.
- `lib/pastWorkout.test.ts`: a past workout's date and start read on the tracker's clock (23:15 Dubai), blank sets
  left out, what is missing named, and a plan's exercises filled in (UI-24).
- `lib/planOrder.test.ts`: the plan done longest ago is up next; archived plans and plans without exercises are not.
- `lib/workoutClock.test.ts`: the rest since the latest done set, on the server's clock, hidden after 30 minutes.
- `lib/dates.test.ts`: Asia/Dubai calendar dates around midnight, week and month starts, local date-time
  conversion.
- `lib/setInput.test.ts`, `lib/small.test.ts`: weight and reps parsing, minutes, seconds and distance for timed
  and cardio sets, a cardio set's speed and incline and a plan's cardio target (time, speed, incline: UI-26),
  suggestions by kind (the set just done, then the plan's target, then last time), body-weight validation (range,
  two decimals, not in the future), the environment check that refuses secret keys, the workout clock, chart
  scales, date ranges, what a set is called (no name for one block of cardio, "Interval 2" for several).
- `lib/exerciseText.test.ts`: exercise names saved in title case and muscles as one standard group (UI-23).
- `lib/format.test.ts`: numbers, times, sets of every kind ("80 kg × 5", "1:30", "5 km in 30:00 at 10 km/h, 2%
  incline"), a cardio target ("30 min at 10 km/h, 2% incline") and a plan's contents ("7 exercises, 18 sets and
  30 min of cardio"), and one exercise of a plan ("3 sets", or its cardio target).
- `lib/errors.test.ts`: database errors become the right sentence.
- `lib/toast.test.ts`: a repeated message shows once, at most three at a time, errors stay longer.
- `pages/workout/ExerciseBlock.test.tsx`: done, skipped, current and to-do sets are told apart by text; Done
  records the pre-filled values with one tap; invalid input is refused with a message; skip and undo; everything is
  locked while paused; a cardio set asks for minutes, seconds, speed, incline and distance, a timed set for its
  time only; one block of cardio is filled in from the plan and is not called a set (UI-26); the rest since the
  last set shows beside the current one, and not while paused; the stopwatch fills in a hold's time, and Done while
  it runs records the time so far; a strength set has no stopwatch.
- `pages/history/sessionParts.test.ts`: a workout's page shows cardio by its time and holds apart from sets
  (UI-28), and a logged workout's time as its duration, with no time per set (UI-24).
- `pages/workout/AddExerciseDialog.test.tsx`: a plan asks cardio for its time, speed and incline instead of sets
  (UI-26), strength for its sets; a workout adds cardio as one block; each opening starts afresh (UI-27).
- `components/DataTable.test.tsx`: sorting by column, `aria-sort`, empty values last.

## Database tests

`tests/db/harness.ts` builds a fresh PGlite database per test file: `supabase-bootstrap.sql` (roles, `auth.users`,
`auth.uid()`), then the migrations in order, then `supabase/seed.sql`. Tests switch roles (`anon`, `authenticated`
with a chosen user id) exactly as PostgREST would, and to `supabase_auth_admin` (`asAuthServer`) to write
`auth.users` as Supabase Auth does.

| File | Covers |
|---|---|
| `audit-baseline.test.ts` | AUD-01 to AUD-17 reproduced on the original schema. These assert the faulty behaviour on purpose. AUD-07 and AUD-08 are skipped, with the reason, from 00:00 to 00:06:30 Dubai time (ENG-07). |
| `workout-lifecycle.test.ts` | Starting (plan copy, title snapshot, one open workout, no back-dating), recording sets, derived exercise status, removing sets and exercises, discarding a workout with nothing done, finishing and skipping the rest, pause and resume, immutable history, the four time limits with deterministic clocks, plans, demo flags, the reporting views. |
| `security.test.ts` | Owner, signed-in stranger and anonymous visitor: what each can read and change; no new account once the owner is registered, while existing accounts keep working (AUD-21); no TRUNCATE; RLS on every table; `SECURITY DEFINER` only for the owner check and the account guard; pinned `search_path`; trigger functions not callable. |
| `rollback.test.ts` | Each down script restores the previous fingerprint; the full chain returns to the baseline with data in place and re-applies; the baseline rollback refuses to run on data. |
| `fingerprint.test.ts` | The migrations rebuild production's schema exactly, before and after the changes. See [MIGRATIONS.md](MIGRATIONS.md#drift-check). |
| `timed-cardio.test.ts` | Exercise kinds; a kind is fixed once used; each kind records only its own measure, in range; a completed set needs its measure (strength exactly as strict as before); finishing skips the rest; the views' time, distance and speed; the down script refuses while timed or cardio data exists. |
| `cardio-targets.test.ts` | UI-26: a cardio set's speed and incline (cardio only, in range, never with weight or reps); a plan's cardio is one set with an optional time, speed and incline, and only cardio has them; starting the plan copies them; an exercise in a plan keeps its kind; the views' entered or derived speed and the plan overview's counts; the down script refuses while any of it exists. |
| `exercise-tidy.test.ts` | The UI-23 clean-up renames only rows still as they were, and its down script restores only rows it left untouched; the seed uses the standard muscle groups. |
| `cardio-counts.test.ts` | UI-28: the overview counts the sets of strength and timed exercises, and cardio apart, done, skipped and left; a workout of only cardio still has something done and can be finished; before the migration, a run counted as a set. |
| `past-workouts.test.ts` | UI-24: `log_past_workout` saves a closed workout with the times given and its done sets, and the views count it; it refuses, saving nothing, a workout not yet ended, too long, past midnight or overlapping another, an exercise missing, archived or without a set, and a set without its measure; a direct insert still starts now and cannot mark itself logged; the marker does not outlive the call; a logged workout is closed but can be deleted. |

## Browser check

`tests/browser/smoke.mjs` drives Chrome at 390 × 844 (touch) and 1366 × 900. It answers requests for the app from
`dist/` itself, the way Vercel serves it: the rewrites and headers of `vercel.json` apply, so every page runs under
the production Content Security Policy, and a policy violation is a console error that fails the run.
`tests/browser/mock-supabase.mjs` answers every Supabase request inside the browser's network layer with twelve
weeks of generated training data, four runs (the last with a plank), one time-limited and one cancelled workout,
one demo workout, body-weight readings, plans with their exercises and a workout in progress that ends with a run,
and it logs a past workout as the database function would. Nothing reaches a real project, and no real account is
needed. The build and the check
must use the same `VITE_SUPABASE_URL` (both read `.env.local`).

Checks, each in a fresh browser context:

| Check | Asserts |
|---|---|
| `signed-out` | A protected page redirects to the sign-in screen. |
| `today` | The running workout is shown once (panel, not also the bar), its sets and its cardio counted apart (UI-28). |
| `today-up-next` | With no workout running, the plan done longest ago is up next with its exercises, the other active plans below it (no archived one), and a link to log a past workout. |
| `security-headers` | The page arrives with the Content Security Policy, and a script injected into it does not run. |
| `new-version` | When a deployment has removed the files the open tab expects, opening Progress offers "A new version is ready" with Reload instead of breaking. |
| `workout` | Done records the current set and moves on; a reload keeps the same state; pausing disables every Done button; Finish asks before skipping the remaining sets. |
| `discard` | With no set done, the live workout offers "Discard workout" and confirms before deleting; a closed workout with no set done has Delete on its page, one with a done set does not. |
| `expired-workout` | Opening a workout that ended on its own shows "This workout has ended" and offers no set entry. |
| `second-workout` | Every Start button is disabled while a workout runs. |
| `history` | Demo workouts are hidden; the totals equal the completed and timed-out workouts, add the runs' time and distance, and mention the cancelled one as not counted. |
| `workout-detail` | A strength workout, and a run: time and distance instead of reps and volume, each run as "4.75 km in 27:00"; the run counts as cardio and the plank's holds as sets (UI-28); an exercise's name opens its page. |
| `timed-and-cardio` | The open workout's run is filled in from its plan (time, speed, incline), is not called a set or counted among the sets left (UI-28), and reads back as "4.2 km in 25:30 at 10 km/h, 1.5% incline", saved with all five values; a new exercise shows its tidied name and muscle, and a timed one offers no Bodyweight; the run's page shows cardio's records and counts no sets. |
| `plan-cardio` | UI-26: adding a run to a plan asks for its time, speed and incline, not sets, and refuses an incline over 40 %; the plan counts it by time ("3 exercises, 4 sets and 30 min of cardio") and saves it as one set with its targets. |
| `progress` | The Workouts total matches the same count (demo, cancelled and open workouts excluded), and the Cardio total is the runs' time. Every option of a segmented control is at least 44 px tall (UI-25). The exercise list gives each trend in words ("Up 0.75 km (+19%)", "No trend yet") and opens the exercise's page. |
| `exercise-page` | A strength exercise's page: its trend in a sentence, chart, records, workouts (no demo one) and the plans it is in; Edit opens the form; a timed exercise done once has no trend yet; an unknown exercise says so. |
| `log-past-workout` | UI-24: from History, an empty form is refused with a message; a plan fills in its exercises; a run is added as one block; the date, start, length and sets are sent as typed; the saved workout says "Logged afterwards", shows no set times and can be deleted; a workout not yet ended is refused in place. |
| `body-weight` | The demo reading is not among real readings; long lists are cut to the newest 20. |
| `settings` | The settings page opens (screenshot only). |
| `desktop`, `dark` | Desktop layouts, chart readouts on hover, table view and sorting, dark mode. |
| `pdf-export` | History, Progress and a run's workout page export complete PDF files. |

Any page error or console error fails the run, unless a check provokes it on purpose (`expected` in `smoke.mjs`).
Look through the screenshots after a visual change: the checks catch broken behaviour, not every layout problem.

## The brief's test list

Where each required check is covered. "Pending" items need the owner account in production
([HANDOFF.md](HANDOFF.md#open-items)).

| Area | Check | Covered by |
|---|---|---|
| Authentication | Signed-out user cannot open protected screens | Browser `signed-out`; production request with the publishable key refused (see [HANDOFF.md](HANDOFF.md)) |
| | Owner can sign in and read their data | DB `security.test.ts` (owner); in production, the owner's first session (2026-12-08, API and database logs) |
| | Anyone else is denied | DB `security.test.ts` (stranger, anonymous) |
| Plans | Create, edit, reorder | DB `save_workout_plan` test; plan editor in the browser check |
| | Start a plan: right exercises and set counts | DB "start_workout_from_plan copies the plan in order" |
| Workout | Weight and reps, complete, skip a set, skip an exercise | DB "recording sets"; `ExerciseBlock.test.tsx`; browser `workout` |
| | Timed and cardio sets: time and distance | DB `timed-cardio.test.ts`; `ExerciseBlock.test.tsx`; browser `timed-and-cardio` |
| | Cardio in a plan: time, speed and incline, not sets | DB `cardio-targets.test.ts`; `AddExerciseDialog.test.tsx`; browser `plan-cardio`, `timed-and-cardio` |
| | Cardio counted by its time, not as sets | DB `cardio-counts.test.ts`; `workoutCounts.test.ts`, `sessionParts.test.ts`; browser `today`, `workout-detail`, `progress` |
| | Rest clock and stopwatch | `workoutClock.test.ts`; `ExerciseBlock.test.tsx` |
| | Log a past workout | DB `past-workouts.test.ts`; `pastWorkout.test.ts`; browser `log-past-workout` |
| | Pause and resume | DB pause test; browser `workout` |
| | Cancel; complete | DB "finishing a workout" |
| | Discard a workout started by mistake | DB "UI-18: a workout with no set done can be discarded…"; a stranger cannot delete one (`security.test.ts`) |
| | Second workout while one is open | DB "only one workout can be open"; browser `second-workout` |
| | Invalid and out-of-order operations | DB: implausible values, writes while paused, writes after the deadline, manual status, deleting completed sets |
| Timing | Inactivity, pause, maximum duration, Dubai midnight | DB "automatic expiry" (four deterministic tests) |
| | Browser refresh during a workout | Browser `workout` (reload) |
| | Reopening an expired workout | Browser `expired-workout`; DB "nothing can be recorded or deleted in a stale workout" |
| History | Completed workouts and set details are accurate | DB reporting-view tests; browser `history`, `workout-detail` |
| | Closed history cannot be silently changed | DB AUD-05 test |
| Analytics | Demo data does not contaminate real statistics | Browser `history`, `progress`, `body-weight`; queries filter `is_demo` |
| | Skipped sets excluded from completed totals | `analytics.test.ts` |
| | No fabricated results from missing values | `analytics.test.ts` (rows with missing keys dropped; empty periods are zeros) |
| Body weight | Add, edit, delete | Browser screens; **pending** a live run in production |
| | Invalid or future values rejected | `small.test.ts` (`validateWeight`); DB range constraint and no-future trigger |
| Build | Production build | `npm run build` (also in CI) |
| Hosting | Security headers, Content Security Policy, a new deployment while the app is open | Browser `security-headers`, `new-version`; every check runs under the policy |

## Writing tests

- A bug fix comes with a test that failed before the fix.
- A database change comes with tests for the new behaviour **and** for what it prevents, in `tests/db`.
- Keep component tests about behaviour a person would notice: text, roles and labels, not class names.
- Never point a test at the production project. Use PGlite or the browser mock.
