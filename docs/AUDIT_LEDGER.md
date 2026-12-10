# Audit ledger

Every defect found, how it was fixed, and the test that proves it. Keep IDs stable: code, migrations and tests refer
to them. Add new findings at the end of the right table, with the next free ID.

Severity: **Critical**: data exposed or destroyed, or the app cannot work. **High**: wrong or lost training
records, or a limit that can be bypassed. **Medium**: inconsistent data, or a workflow that fails. **Low**: polish
or maintainability.

## Database audit (2026-12-08)

The original schema was built by hand. Each finding below is reproduced against that original schema in
`tests/db/audit-baseline.test.ts` (AUD-01 to AUD-17, asserting the faulty behaviour so the finding stays provable)
and fixed by a migration whose regression test asserts the correct behaviour.

| ID | Severity | Finding (before) | Fix | Regression test | Status |
|---|---|---|---|---|---|
| AUD-01 | Critical | RLS was enabled with no policies: a signed-in user could read nothing, so no app could work. Adding a blanket "authenticated" policy would have let any account in. | Single-owner model: `private.app_owner`, `private.is_owner()`, owner-only policies per command. `20261208183211_owner_security_rls` | `security.test.ts`: owner reads every table and view; a signed-in stranger sees no rows | Fixed |
| AUD-02 | Critical | `anon` and `authenticated` held `TRUNCATE` on every table. TRUNCATE bypasses RLS and row triggers, so anyone with the public key could wipe the data. | Revoked every `anon` privilege, and `TRUNCATE`, `TRIGGER`, `REFERENCES` from `authenticated`. `20261208183211_owner_security_rls` | `security.test.ts`: no API role holds TRUNCATE/TRIGGER/REFERENCES; anon has no access | Fixed |
| AUD-03 | High | Completing every set did not complete the exercise, so a workout could not be finished without extra client writes; the client could also set any exercise status. | Exercise status is derived from its sets by a trigger and cannot be set against them. `20261208183116_workout_lifecycle_v2` | `workout-lifecycle.test.ts`: status follows the sets; skipping and resuming; manual status refused | Fixed |
| AUD-04 | Medium | A workout with zero completed sets could be recorded as completed. | Completion needs at least one completed set; otherwise the workout is cancelled. `…lifecycle_v2` | "a workout with nothing recorded cannot be completed" | Fixed |
| AUD-05 | High | Closed workouts could be silently rewritten (timestamps, status, sets). | Closed workouts are immutable except title and notes. `…lifecycle_v2` | "a closed workout keeps its timing, status and sets" | Fixed |
| AUD-06 | Medium | A session could be inserted directly with a back-dated start, bypassing the lifecycle. | Direct inserts start now and in progress; completed or demo inserts are refused. `…lifecycle_v2` | "a directly inserted session starts now and in progress" | Fixed |
| AUD-07 | High | A stale workout could be revived by updating `last_activity_at` directly. | Timing columns change only through the lifecycle functions; stale workouts cannot be revived. `…lifecycle_v2` | "timing columns of an open workout cannot be edited directly"; "a stale workout cannot be revived" | Fixed |
| AUD-08 | Medium | Deleting a planned set in a stale workout was allowed and revived it (the delete guard ignored the limits). | The delete guard uses the same deadline rule. `…lifecycle_v2` | "nothing can be recorded or deleted in a stale workout" | Fixed |
| AUD-09 | Medium | Lowering `max_session_minutes` made older, longer workouts impossible to update (even their notes). | The duration limit is checked only when timestamps change. `…lifecycle_v2` | "lowering the maximum duration later does not lock older workouts" | Fixed |
| AUD-10 | Medium | Without the `tracker_settings` row every time limit silently stopped working. | The deadline rule raises an error when the row is missing. `…lifecycle_v2` | "a missing settings row stops the lifecycle" | Fixed |
| AUD-11 | Medium | Deleting a plan detached its workout history (`ON DELETE SET NULL`). | Plans referenced by workouts cannot be deleted (archive instead). `20261208182143_data_model_hardening` | "a plan with workout history can be archived but not deleted" | Fixed |
| AUD-12 | High | A completed set could be deleted during the workout, discarding recorded performance. | Completed sets, and exercises with completed sets, cannot be deleted. `…lifecycle_v2` | "completed sets … cannot be deleted"; "an exercise with completed sets cannot be removed" | Fixed |
| AUD-13 | Medium | Reordering a plan's exercises failed on the non-deferrable `(plan, position)` unique key. | `save_workout_plan` saves name, notes and the ordered list in one step. `…lifecycle_v2` | "save_workout_plan reorders and replaces a plan's exercises" | Fixed |
| AUD-14 | Low | Un-completing a set kept its `performed_at`. | Planned and skipped sets never carry `performed_at`. `…lifecycle_v2` | "planned and skipped sets never carry performed_at" | Fixed |
| AUD-15 | Medium | Renaming a plan renamed every past workout (no title on the session). | Workouts store a title snapshot at start. `…data_model_hardening` | "start_workout_from_plan copies the plan in order and snapshots its name" | Fixed |
| AUD-16 | Medium | Demonstration data was identified only by free-text notes, which can be edited. | `is_demo` columns, set for the existing demo rows by the migration. `…data_model_hardening` | "the migration flags existing DEMO DATA rows" | Fixed |
| AUD-17 | Medium | No plausibility limits: a 7,000 kg set or a 0.5 kg body weight was accepted. | Weight 0–1000 kg, reps 1–1000, body weight 20–400 kg, two decimals. `…data_model_hardening` | "a completed set needs weight and reps; implausible values are rejected" | Fixed |
| AUD-18 | Medium | No way to mark bodyweight exercises, so their volume would be computed as tonnage. | `exercises.is_bodyweight`; views exclude them from volume and 1RM. `…data_model_hardening`, `20261208183141_reporting_views` | "session overview … volume excludes bodyweight exercises"; "set log — volume and estimated 1RM …" | Fixed |
| AUD-19 | Low | No stored 12h/24h preference, so each device would show times differently. | `tracker_settings.time_format`, the only column the owner can update. `…data_model_hardening`, `…owner_security_rls` | `security.test.ts`: "can change only the time-format preference" | Fixed |
| AUD-20 | Low | The expiry rule was copied into four functions that could drift apart. | One rule, `private.workout_session_deadline`, used everywhere. `…lifecycle_v2` | "the single deadline rule picks the earliest limit" | Fixed |
| AUD-21 | Medium | Found 2026-12-09. Only the dashboard setting "Allow new users to sign up" kept strangers out of `auth.users`, and it was on: anyone with the public key could create an account. Such an account could read and change nothing (AUD-01), but it filled `auth.users`, could make the project send emails, and would be a foothold if a policy ever went wrong. | Once the owner is registered, the trigger `refuse_new_accounts` on `auth.users` refuses every new account, whatever the setting says. The setting is off as well. `20261209082029_close_sign_ups_once_owned` | `security.test.ts`: "AUD-21: once the owner is registered, no new account can be created", and the same insert succeeding on the schema before the fix | Fixed |

## Interface review (2026-12-08)

Found while checking every screen in Chrome at phone (390 × 844) and desktop (1366 × 900) sizes, in light and dark
mode, against mocked data ([TESTING.md](TESTING.md#browser-check)).

| ID | Severity | Finding | Fix | Status |
|---|---|---|---|---|
| UI-01 | Low | The workout header repeated the title and clock right above the large ones. | The header's title and clock appear only after the large ones scroll away. | Fixed |
| UI-02 | Low | Today showed the running workout twice: the yellow bar and the panel. | The bar is hidden on Today. | Fixed |
| UI-03 | Medium | Workout detail tables needed sideways scrolling on phones; estimated 1RM and time were cut off. | On phones the estimate and time sit under the result. | Fixed |
| UI-04 | Medium | The personal-records table squeezed exercise names to one word per line on phones. | Minimum width with sideways scrolling and a pinned exercise column. | Fixed |
| UI-05 | Low | Line-chart markers overlapped on narrow screens. | A marker on every point only when points are at least 12 px apart; otherwise the end point only. | Fixed |
| UI-06 | Low | The body-weight list showed every reading, a very long page. | The newest 20, with "Show all". | Fixed |
| UI-07 | Medium | The plan editor showed the same example note on every exercise, which looked like real data. | No placeholder; the field is labelled "Note (optional)". | Fixed |
| UI-08 | Low | Filters took a full phone screen on History and Progress. | Dates (and search) stay visible; the rest open from "More filters (n)". | Fixed |
| UI-09 | Low | The "Completed and time-limited" option was cut off. | Renamed "Completed or timed out", wider control. | Fixed |
| UI-10 | Medium | Sorting by the last column scrolled the table 4 px, cutting off the first column. | Removed the header buttons' negative margin. | Fixed |
| UI-11 | Medium | PDF: numeric headers misaligned, reps without thousands separators, record values wrapping mid-number, a page holding only a footnote. | Right-aligned numeric columns including headers, formatted numbers, fitted record columns, notes before the tables. | Fixed |
| UI-12 | Low | Opening Progress directly logged a React Router warning (no hydrate fallback). | A loader is shown while the page's code arrives. | Fixed |
| UI-13 | Medium | Today's quick weight entry accepted "1e2" and silently rounded extra decimals. | Shared validation (`lib/weightInput.ts`): plain numbers, 20–400 kg, at most two decimals. | Fixed |
| UI-14 | Medium | Clearing the date field in the body-weight form threw an error. | Incomplete dates are reported as a field error. | Fixed |
| UI-15 | Low | Column-chart labels overlapped on narrow screens. | Labels are thinned from the newest backwards until they fit. | Fixed |
| UI-16 | Low | Today showed the latest weight but no trend. | The change since the oldest reading in the last 30 days, with that reading's date. | Fixed |
| UI-17 | Medium | History's totals ("N workouts, X sets done") included cancelled workouts' sets, so History and Progress disagreed. | Totals count completed and timed-out workouts only, as on Progress; cancelled ones are listed and noted as "not counted", in the PDF too. | Fixed |
| UI-18 | Medium | Found in the owner's first real session: a plan started by mistake could never be removed. Only a workout without exercises could be deleted, and a plan start copies its exercises at once, so the test workout stayed in History as cancelled. | Migration `…discard_workouts_with_nothing_done`: a workout can be deleted while none of its sets is done. The live workout offers "Discard workout" until a set is done; a closed workout with no set done has Delete on its page. Approved by the owner on 2026-12-09. | Fixed |
| UI-19 | Low | History counted a workout that timed out before any set was done; Progress did not. | History's totals count what Progress counts (`listTotals` in `lib/analytics.ts`); such workouts are listed as "with no set done (not counted)". | Fixed |
| UI-20 | Low | Found in the engineering review (2026-12-09): signing out without a connection failed silently. The button stopped spinning and the session stayed, with no word why. | `auth/actions.ts` returns the reason, and the button shows it as a message. | Fixed |
| UI-21 | Low | Found 2026-12-10 in an outside review of the owner's data: Hamstring Curl's best estimated 1RM, 36 kg, sat next to a heaviest set of 36 kg × 15 and looked wrong. It was right: sets over 12 reps get no estimate, so it came from 27 kg × 10 (27 × (1 + 10/30) = 36). Nothing said so. | The rule is unchanged. Progress names the set each best estimate came from ("from 27 kg × 10") beside the chart, in the records table and in the PDF, and the chart's description says the estimate can come from a lighter set. Test: `analytics.test.ts` "UI-21". | Fixed |
| UI-22 | Low | Found in the same review: an exercise done once drew a "trend" of a single point. | With fewer than two workouts in the range, Progress says "No trend yet", gives the date, and still lists the results and records. Browser `timed-and-cardio`. | Fixed |
| UI-23 | Low | Found in the same review: names typed in a hurry ("hack squat", "Seated Calf Raise Machine.") and one muscle under several spellings ("quads" and "quadriceps", "tricep", "Shoulder"), so "Sets by muscle" split one group into rows. The "character-rendering issue" the review reported in a muscle label was not reproducible: the stored text was plain ASCII, and the PDFs' font covers it. | Migration `…tidy_exercise_names_and_muscles` tidied the production library (approved by the owner on 2026-12-10); workouts keep their links, so history shows the new names. The exercise form saves names in title case and muscles as one of 15 standard groups (`lib/exerciseText.ts`), and shows what it will save. Tests: `exercise-tidy.test.ts`, `exerciseText.test.ts`, browser `timed-and-cardio`. | Fixed |
| UI-24 | Medium | Found 2026-12-10: a workout done without the app at hand can only be recorded as happening now, because a workout starts at the server's time (AUD-06). The owner's leg workout needed three data corrections in production (ENG-06). | Open: a way to log a past workout (date, start time, duration) under the same rules for its sets. | Open |
| UI-25 | Low | Found while adding the exercise type choice: the options of every segmented control (Progress, body weight, settings, the exercise form) were 36 px tall, below the 44 px minimum. | The options are 44 px tall. Browser `progress` measures them: it failed with the old style ("36, 36, … px tall") and passes now. | Fixed |
| UI-26 | High | Found by the owner on 2026-12-11: adding Running to a plan asked for "Sets 1", with nowhere to set the time or the treadmill's speed and incline, and a cardio set could not record them either. Cardio had been modelled as sets of time, like a plank. | Migration `20261210220337_cardio_time_speed_and_incline` (applied 2026-12-11, approved by the owner): a plan's cardio is one set with an optional time, speed and incline (only cardio has them), copied into the workout when it starts; a cardio set records speed and incline; an exercise in a plan keeps its kind; the views give the entered (else derived) speed and count a plan's cardio by time. The plan editor and the add-exercise dialog ask cardio for time, speed and incline instead of sets; the workout fills them in from the plan and names no "Set 1". Tests: `cardio-targets.test.ts`, `setInput.test.ts`, `format.test.ts`, `AddExerciseDialog.test.tsx`, `ExerciseBlock.test.tsx`, browser `plan-cardio` and `timed-and-cardio`. | Fixed |
| UI-27 | Low | Found while fixing UI-26: the add-exercise dialog kept the exercise just added chosen, with its values, when it opened again; in a plan, "Add to plan" stayed enabled for an exercise already in it. | Each opening starts afresh. `AddExerciseDialog.test.tsx` "starts afresh…" failed before the change and passes after it. | Fixed |

## Engineering review (2026-12-09)

How safely the code can be changed: layers, file sizes, formatting, the hosting configuration and the test setup.
Asked for by the owner after the first release, so that new features do not cause problems later.

| ID | Severity | Finding | Fix | Check | Status |
|---|---|---|---|---|---|
| ENG-01 | Low | The layer rules were only written down, and already broken in three places: the sign-in page called Supabase directly, the data layer imported the message store from the UI folder, and a `lib/` module took a type from a data hook file. Nothing stopped the next one. | Sign-in and sign-out moved to `auth/actions.ts`, the message store to `lib/toast.ts`, the type to `data/types.ts`. ESLint (`no-restricted-imports`) refuses any import that breaks the layers. | `npm run lint`; a deliberate wrong import in each layer was refused | Fixed |
| ENG-02 | Low | No formatter, and the indentation had already drifted (the History and Progress filter blocks). | Prettier with the style the code already used; `npm run check` and CI fail on unformatted code. | `npm run format:check` | Fixed |
| ENG-03 | Low | The Progress page had grown to 557 lines: the screen, three sections and the PDF report in one file. | Split into `pages/progress/` (page, exercise trend, records table, PDF report, shared labels). ESLint `max-lines` stops any source file at 450 lines of code. | `npm run lint`; browser `progress`, `pdf-export` | Fixed |
| ENG-04 | Low | No Content Security Policy: defence in depth was missing, so an injected script could have run and sent data anywhere. | A strict policy in `vercel.json`: scripts, styles, fonts and images from the app only, requests only to the app and its Supabase project. No `'unsafe-inline'` was needed. | Browser `security-headers`; every browser check runs under the policy | Fixed |
| ENG-05 | Low | The browser check needed a preview server started by hand in a second terminal, so it could test a stale build, and it ignored `vercel.json` (rewrites, headers). | The check serves `dist/` itself with the rewrites and headers of `vercel.json`: `npm run build && npm run test:browser` is the whole procedure. | `npm run test:browser` | Fixed |
| ENG-06 | Medium | Found 2026-12-10: three corrections to the owner's data (moving one workout to the day and evening it was done) were applied to production with `apply_migration` from outside the repository, with guard triggers switched off for one transaction each. Production's migration history then held three versions the repository did not have. No schema changed: the fingerprint was the same. | Each correction is recorded in `supabase/migrations` with its version: a header saying what changed and why, no SQL (the statements hold the owner's training data and stay in production's history), and a down script that runs none. [MIGRATIONS.md](MIGRATIONS.md#rules) rule 7 and [AGENTS.md](../AGENTS.md) now say that data corrections go through the repository, with the owner's approval. | `rollback.test.ts` (every migration has a down script); `npm run docs:check` (every migration has a ledger row) | Fixed |
| ENG-07 | Low | Found 2026-12-11 at 00:29 Dubai time, when `npm run check` failed on two tests that had passed all day: AUD-07 and AUD-08 backdated a workout by 90 minutes. Before 01:30 Dubai time that start falls on the previous day, so the original schema's midnight rule ended the workout and the defect could not show. The check failed for 90 minutes every night, whatever the change. | The two tests use the shortest inactivity limit the original schema allows (5 minutes) and backdate by 6½ minutes. Before 00:06:30 Dubai time, when no workout can be both started that day and inactive for 6 minutes, they are skipped and say why. | `audit-baseline.test.ts` AUD-07 and AUD-08: failed at 00:29 Dubai time before the change, passed at 00:32 after it | Fixed |

## Accepted advisor notices

Supabase's advisors report these. They are expected and accepted (checked 2026-12-11, after migrations 8 to 12 and
again after migration 13: the same four notices; `workout_sessions_started_at_idx`, reported as unused on 2026-12-08,
is in use now).

| Level | Notice | Object | Why it is accepted |
|---|---|---|---|
| INFO | RLS enabled, no policy | `private.app_owner` | Deliberate. The table must not be reachable through the API; only the `SECURITY DEFINER` functions `private.is_owner()` and `private.refuse_new_accounts()` read it, and the `private` schema is not exposed. |
| INFO | Unused index | `workout_exercises_exercise_id_idx` | Covers the foreign key to `exercises` (deletes and per-exercise history). Keep it. |
| INFO | Unused index | `workout_sets_performed_at_idx` | Ordering sets by time as history grows. Revisit after a few months of real use. |
| WARN | Leaked password protection disabled | Auth | A setting, not a schema issue, and only available on Supabase's Pro plan and above. On the Free plan the owner's long, unique password covers it. See [HANDOFF.md](HANDOFF.md#open-items). |

## Open findings

- UI-24: logging a past workout. Until it exists, a workout done without the app needs a data correction
  ([MIGRATIONS.md](MIGRATIONS.md#rules), rule 7).

Configuration that only the owner can do is listed in [HANDOFF.md](HANDOFF.md#open-items).
