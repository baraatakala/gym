# System design

The whole system on one page: what runs where, the data model, the workout lifecycle and its timing rules, the
security model, how numbers are computed, and the decisions behind them. Front-end code structure is in
[ARCHITECTURE.md](ARCHITECTURE.md).

## Context

- **One user.** The owner trains alone and is the only person who may read or write the data.
- **Two devices.** A phone in the gym (fast, one-handed set entry) and a desktop or laptop for review and reports.
- **One time zone.** Dates, "today", the week and the midnight cut-off follow the tracker's time zone,
  `Asia/Dubai`, stored in `tracker_settings`. They do not follow the browser's time zone.

## Components

```
 Phone / desktop browser
 ┌──────────────────────────────────────┐
 │ React SPA (static files on Vercel)   │
 │  - publishable key only              │
 │  - TanStack Query cache              │
 └───────┬──────────────────┬───────────┘
         │ HTTPS            │ HTTPS (JWT of the signed-in user)
         ▼                  ▼
 ┌───────────────┐  ┌──────────────────────────────────────────────┐
 │ Supabase Auth │  │ PostgREST /rest/v1: tables, views, RPCs       │
 │ email+password│  └───────────────────────┬──────────────────────┘
 │ sign-up off   │                          ▼
 └───────────────┘  ┌──────────────────────────────────────────────┐
                    │ PostgreSQL                                     │
                    │  public:  tables, SECURITY INVOKER views,      │
                    │           lifecycle functions, guard triggers  │
                    │  private: owner allow-list, shared rules       │
                    │  pg_cron: expire stale workouts every minute   │
                    └──────────────────────────────────────────────┘
```

There is no application server. Every rule that protects data is in the database, so it holds for any client,
including a modified one.

## Data model

| Table | Holds | Notes |
|---|---|---|
| `exercises` | The exercise library | `kind`: strength (weight × reps), timed (a hold, time only) or cardio (time, with an optional speed, incline and distance); fixed once the exercise is in a workout or a plan. `is_bodyweight` (strength only: no volume, no 1RM), `is_active` (archived when false). |
| `workout_plans` | Plans | `is_active` for archiving. Cannot be deleted once a workout references it. |
| `workout_plan_exercises` | Ordered exercises in a plan | `position`, `planned_sets` 1–20. A cardio exercise is planned by time, not sets (UI-26): always one set, with an optional `target_duration_seconds` (1 s to 24 h), `target_speed_kmh` (above 0, up to 100) and `target_incline_percent` (0–40); only cardio has targets. Saved atomically by `save_workout_plan`. |
| `workout_sessions` | Workouts | `status`, server-owned timestamps, `title` snapshot (renaming a plan never rewrites history), `is_demo`, `expiry_reason`, `logged_afterwards` (typed in after the fact by `log_past_workout`; its sets carry the workout's end as their time). |
| `workout_exercises` | Exercises inside a workout | `status` is derived from its sets by a trigger. A cardio exercise started from a plan keeps the plan's targets (`target_*`), which fill in its first set. |
| `workout_sets` | Sets | `status` planned / completed / skipped. A completed set records its exercise's measure: weight 0–1000 kg (2 decimals) and reps 1–1000, or a time of 1 s to 24 h (`duration_seconds`) and, for cardio, an optional distance up to 1,000 km (`distance_km`), speed above 0 and up to 100 km/h (`speed_kmh`, one decimal) and incline of 0–40 % (`incline_percent`, one decimal). Never both. |
| `body_weight` | Readings | 20–400 kg, two decimals, never in the future, `is_demo`. |
| `tracker_settings` | One row | Time zone, time limits (180 / 60 / 30 minutes), `time_format` (12h / 24h). |
| `private.app_owner` | One row | The only auth user allowed in. Not reachable through the API. |

Read models (views, `security_invoker`, so RLS applies exactly as on the tables):

| View | One row per | Used by |
|---|---|---|
| `workout_session_overview` | workout | Today, History, workout header: active time, deadline and reason, set counts (sets of strength and timed exercises; blocks of cardio counted apart, UI-28), reps, volume, time and distance of timed and cardio sets, `logged_afterwards`, `server_now`. |
| `workout_set_log` | set | Progress, workout detail: date in the tracker's time zone, exercise kind, volume, estimated 1RM, speed (`speed_kmh`, entered or derived; `entered_speed_kmh`, as typed), incline, demo flag. |
| `exercise_catalog` | exercise | Exercise library: kind, plan and history usage, last performed. |
| `workout_plan_overview` | plan | Plans: exercise count, sets of the exercises other than cardio, `cardio_count` and `planned_cardio_seconds`, workouts started, `has_history`. |

The schema itself is defined only by the files in `supabase/migrations` ([MIGRATIONS.md](MIGRATIONS.md)).

## Workout lifecycle

```
                start_workout_from_plan / start_empty_workout
                            │  (refused while another workout is open)
                            ▼
      pause_workout_session ┌─────────────┐
     ┌──────────────────────│ in_progress │◄───────────────┐
     ▼                      └──────┬──────┘                │ resume_workout_session
┌─────────┐                        │                       │
│ paused  │────────────────────────┼───────────────────────┘
└────┬────┘                        │
     │            ┌────────────────┼──────────────────┬────────────────────┐
     │            ▼                ▼                  ▼                    ▼
     │      ┌───────────┐   ┌───────────┐      ┌──────────┐   (no set done)
     └─────►│  expired  │   │ completed │      │ cancelled│    row deleted
   deadline └───────────┘   └───────────┘      └──────────┘
   passed
```

- **Start.** Only through `start_workout_from_plan(plan_id)` or `start_empty_workout(title)`, and only when no
  workout is open. The start time is the server's `now()`: a workout started in the app cannot be back-dated (one
  done without the app is logged afterwards, below). A plan start creates the workout's exercises and their planned
  sets.
- **Record.** The app updates `workout_sets` directly (status, and weight and reps or time and distance). Triggers
  accept the write only while the workout is `in_progress` and not past its deadline, and only with the measure the
  exercise's kind records (`workout_sets_measure_guard`); they stamp `performed_at` on completion, clear it otherwise,
  and derive the exercise's status. Exercises are added with `add_exercise_to_workout`.
- **Remove.** Planned sets, and exercises with no completed set, can be deleted during the workout. Completed sets
  cannot be deleted. The app only offers removing the last planned set, so set numbers stay contiguous.
- **Pause and resume.** While paused, every write to the workout's sets and exercises is rejected.
- **Finish.** `complete_workout_session(id, p_skip_remaining)` needs at least one completed set. If planned sets
  remain, the call must say `p_skip_remaining => true`, and they are saved as skipped.
- **Cancel or discard.** `cancel_workout_session(id)` keeps the workout as `cancelled`. While no set is done, the app
  deletes the workout instead ("Discard"), with its exercises and sets: nothing happened yet, so it is not history.
  The delete guard allows deleting a workout, open or closed, only while none of its sets is completed, or when it
  was logged afterwards.
- **Closed is closed.** After `completed`, `cancelled` or `expired`, only the title and notes can change. A closed
  workout with no set done, or one logged afterwards, can still be deleted from its page.
- **Log afterwards** (UI-24). `log_past_workout(title, plan, start, end, notes, exercises)` saves a workout done
  without the app as `completed`, in one transaction, under a live workout's rules: it has ended, lasts at most the
  maximum duration, ends by midnight of the day it started, overlaps no other workout, and every exercise exists,
  is not archived and has at least one set, each recording its exercise's measure. While it runs, the guards let
  exactly that insert, and then writes to that one workout, through: a marker for its own transaction, cleared
  before it returns, which the Data API cannot set. Its sets carry the workout's end as their time, and
  `logged_afterwards` says so; the app shows no time for them. It is closed like any finished workout and can be
  deleted, so a mistake in it is corrected by logging it again.

## Timing rules

The database stamps every time the app relies on (start, activity, pauses, end, each set's `performed_at`); the
app never sends one, except the start and end of a workout logged afterwards, which `log_past_workout` checks
against the limits below. A set's time can only fall between the workout's start and now.

An open workout ends on its own at the **earliest** of:

| Reason | Deadline | Default |
|---|---|---|
| `pause` | paused at + maximum pause | 30 min |
| `inactivity` | last recorded activity + inactivity limit | 60 min |
| `max_duration` | start + maximum duration | 180 min |
| `midnight` | the next midnight in the tracker's time zone | 00:00 Asia/Dubai |

One function, `private.workout_session_deadline`, defines this rule; the overview view, the write guards and the
expiry job all call it. `expire_stale_workout_sessions()` closes overdue workouts with status `expired` and the
reason. pg_cron runs it every minute, and the app runs it before loading the open workout. A write that arrives
after the deadline is rejected even if the job has not run yet.

Active time is wall-clock time minus pauses. The app shows a live clock by applying the offset between `server_now`
(from the overview view) and the browser's clock, so a wrong device clock does not change the numbers.

## Security model

- **Authentication.** Supabase Auth with email and password. Sign-ups and anonymous sign-ins are disabled. The
  owner account is created in the dashboard ([SETUP_AUTH.md](SETUP_AUTH.md)).
- **One account.** Once the owner is registered, the trigger `refuse_new_accounts` on `auth.users` refuses every new
  account (sign-up, invitation, dashboard), so the rule holds even if the sign-up setting is turned back on
  (AUD-21). A project without an owner accepts accounts, so a fresh setup can create its owner first.
- **Authorisation.** `private.app_owner` holds exactly one user id. `private.is_owner()` (`SECURITY DEFINER`, in a
  schema the API does not expose) compares it with `auth.uid()`. Every public table has one RLS policy per command
  for `authenticated`, each requiring `is_owner()`. The only other `SECURITY DEFINER` function is the account guard,
  `private.refuse_new_accounts()`, which no API role can call.
- **Everyone else.** A signed-in stranger sees no rows and can change nothing. `anon` has no privileges.
  `authenticated` has no `TRUNCATE`, `TRIGGER` or `REFERENCES` (TRUNCATE would bypass RLS and row triggers).
- **Narrow writes.** `tracker_settings` accepts only a `time_format` change. A workout can be deleted only
  while none of its sets is done.
- **UI gate.** `is_tracker_owner()` lets the app tell "signed in, but not the owner" apart from a network error. It
  is a convenience; RLS enforces access.
- **Front end.** Only the publishable key is shipped. `src/lib/env.ts` refuses `sb_secret_` keys and legacy
  `service_role` JWTs. The host sends `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy: strict-origin-when-cross-origin` and a `Permissions-Policy` that turns off camera,
  microphone, location, payment and USB.

## How the numbers are computed

| Number | Rule |
|---|---|
| Sets done | Sets with status `completed` of strength and timed exercises. Skipped sets are counted separately; planned sets never count. A block of cardio is not a set: it counts by its time (UI-28). |
| Volume | weight × reps of completed sets of loaded strength exercises. Bodyweight, timed and cardio exercises add no volume. |
| Estimated 1RM | Epley, `weight × (1 + reps / 30)`, for completed loaded sets of 1–12 reps with weight above 0; a 1-rep set is its own weight. Sets of more reps get none, so the best estimate can come from a lighter set than the heaviest; Progress names the set it came from (UI-21). |
| Time and distance | The sum of `duration_seconds` and of `distance_km` over completed timed and cardio sets ("Timed and cardio" in History). Progress and a workout's page show it by kind: "Cardio" and "Timed holds". |
| Speed | The speed entered on a completed cardio set; else distance ÷ time, in km/h to one decimal, for completed sets with a distance. "Last time" fills in only a speed that was entered. |
| Planned sets | Sets of the plan's exercises other than cardio; cardio counts by its planned time ("6 exercises, 18 sets and 30 min of cardio"). |
| Trend | An exercise's measure per workout: the best estimated 1RM (else the heaviest set), the most reps for bodyweight, the longest hold, a run's distance (else its time). With one workout there is no trend yet (UI-22). Progress lists each exercise's latest value and its change since its first workout in the range; the exercise's page charts every workout. |
| Workouts counted | Completed and expired ("ended by a time limit") by default; "Completed only" is a filter. Cancelled and open workouts never count. |
| Personal records | On an exercise's page, over all its completed and timed-out workouts. |
| Dates | The session's start in the tracker's time zone. |

These rules live in the views and in `src/lib/analytics.ts`, which only sums what the views return. Demo and real
data are separate datasets that are never combined. The demo switch is stored per device.

## Decisions and trade-offs

| Decision | Why | Consequence |
|---|---|---|
| Rules in the database, not the client | One owner, no server, a public repo; any client must be safe. | Triggers and functions are tested with a real Postgres (PGlite). |
| Read models as views | The screen, the PDF and the tests share one definition of every number. | The UI does arithmetic only on view rows. |
| `planned_sets` is not changed when a set is added | It is the plan's target; added sets are extra work. | "Sets left" uses remaining planned sets, not `planned_sets`. |
| Only the last planned set can be removed | Keeps set numbers 1…n without gaps. | Removing a middle set means skipping it. |
| Pre-filled values are saved only when you tap Done | No phantom data from untouched suggestions. | A skipped set stores no weight or reps. |
| A workout with no set done is discarded, not cancelled | Nothing happened yet (a plan started by mistake, a test); the same threshold as finishing. | Cancelling keeps a workout as `cancelled` only once a set is done. |
| Expired workouts count by default | Running out of time is common; the sets were real. | The filter "Completed only" excludes them. |
| Demo body weight is read-only in the UI | Sample data must stay sample data. | Edit and delete are offered for real readings only. |
| Bodyweight exercises store added load only | "Weight" on a back extension means the plate you hold. | No volume, no 1RM; records use reps. |
| An exercise has one kind, fixed once used | Old sets must always match their exercise: a run never gains reps, a curl never a distance. | To start logging an exercise another way, create a new exercise. |
| Timed and cardio sets are rows like strength sets | The lifecycle, deadlines, skipping and "last time" work unchanged; only the measure differs. | Strength and timed numbers are reported side by side, never added together. |
| Cardio is planned by time, speed and incline, not sets (UI-26) | A run on a treadmill is one block: its time and the machine's settings are what a plan prescribes. | A plan's cardio is one set, named on screen only when split into intervals; its targets fill in the workout, and the set records what was done. |
| Cardio is counted by its time, not as a set (UI-28) | A block of cardio is a row in `workout_sets`, but "4 of 19 sets done" for 18 sets and a run misleads. | The overview counts sets and cardio apart; the screens name both. |
| A past workout is logged, not back-dated (UI-24) | A live workout's times are the server's, which keeps the time limits honest; a workout done without the app still needs a record. | One function saves it whole and closed, under the same rules. Its sets have no time of their own; it is corrected by deleting it and logging it again, not by editing. |
| The stopwatch and the rest clock are not stored | They help fill in a set; the set's values are the record. | A reload stops the stopwatch; the rest clock is derived from the last done set's time. |
| Names and muscles are tidied when saved | One spelling per muscle keeps "Sets by muscle" in one row per group (UI-23). | The form shows what it will save; a muscle outside the 15 groups is kept as typed, tidied. |
| Down scripts live in `supabase/rollbacks/` | They are reviewed, versioned and tested like migrations. | The `rollback` column of `supabase_migrations.schema_migrations` stays unused. |
| Built-in PDF font (Helvetica) | No font download; small reports. | PDFs cover Western European text; other scripts print as "?". |
| A strict Content Security Policy | Scripts, styles, fonts and images only from the app itself; requests only to the app and its Supabase project. An injected script cannot run or send data elsewhere. | The policy lives in `vercel.json` and names the Supabase address; the browser check runs every page under it (ENG-04). |
| One main bundle | React, Supabase, router and Query are needed on every screen. | Progress, an exercise's page and the PDF libraries load on demand. |
| No offline mode | The database is the source of truth for timing; offline sets could not be validated. | Set entry needs a connection. |

## Limits

- Expected data: a few workouts a week for years, so tens of thousands of sets. Lists and analytics read pages of
  1,000 rows (PostgREST's `max_rows`) and compute in the browser. Progress over a long range reads every set in
  it: about 20 requests one after another at 20,000 sets. If that becomes slow, the next step is a per-workout,
  per-exercise summary view, so the browser reads one row where it now reads each set.
- One open workout at a time, by design.
- One owner. Supporting more people would need a `user_id` on every table and per-user policies.
