# Migrations

The database schema is defined only by `supabase/migrations`. Every migration has a tested undo script in
`supabase/rollbacks`, and a schema fingerprint proves that the files rebuild exactly what runs in production.

## Rules

1. **Never change the schema in the dashboard or the SQL editor.** Write a migration. A change made by hand is drift,
   and the drift check will fail.
2. **Never edit a migration that has been applied.** Add a new one.
3. **Every migration gets a down script** with the same file name and `.down.sql`:
   `supabase/rollbacks/<version>_<name>.down.sql`. The rollback tests fail without it.
4. **The file's version must equal the version recorded in production** (`supabase_migrations.schema_migrations`).
5. **No destructive step without approval.** Dropping a table or column, deleting rows, weakening a constraint or
   turning off RLS needs the owner's explicit approval first, with the impact written down.
6. Down scripts are stored in the repository. The `rollback` column of `supabase_migrations.schema_migrations` is not
   used.
7. **Corrections to production data are migrations too.** Write the file and its down script here first, get the
   owner's approval, then apply it. When the statements would publish the owner's training data (this repository is
   public), the file records what changed and why in a comment and runs no SQL, as migrations 8 to 10 do (ENG-06).

## Ledger

All fifteen migrations are applied to production (project `ehbwuqtkzwloffvbebco`). Checked against
`list_migrations` on 2026-12-11.

| # | Version | Name | What it does | Down script | Production |
|---|---|---|---|---|---|
| 1 | `20261208150721` | `baseline_existing_schema` | The schema as it was built by hand before version control: 8 tables, lifecycle functions, guard triggers, the every-minute expiry job. | Destructive. Throw-away databases only, and it refuses to run while data exists. | Registered, not executed (see [History](#history)) |
| 2 | `20261208182143` | `data_model_hardening` | `is_demo` flags, a title snapshot on workouts, `is_bodyweight`, the `time_format` setting, plausibility limits on weights and reps, plans with history can't be deleted. AUD-11, AUD-15 to AUD-19. | Restores the previous schema. Lost: custom workout titles and the time-format choice. Demo flags come back on re-apply (the demo rows keep their 'DEMO DATA ONLY' notes). | Applied 2026-12-08 |
| 3 | `20261208183116` | `workout_lifecycle_v2` | One deadline rule, derived exercise status, immutable closed workouts, server-owned timing, delete guards, new RPCs (`start_empty_workout`, `add_exercise_to_workout`, `save_workout_plan`, `complete_workout_session(…, p_skip_remaining)`), cron log clean-up. AUD-03 to AUD-10, AUD-12 to AUD-14, AUD-20. | Restores the original functions verbatim, with their defects; removes the new RPCs, helpers, derived-status trigger and clean-up job. No table data is touched. | Applied 2026-12-08 |
| 4 | `20261208183141` | `reporting_views` | Read models: `workout_session_overview`, `workout_set_log`, `exercise_catalog`, `workout_plan_overview`. All `security_invoker`. | Drops the four views. Nothing stored is lost, but the app's screens need them. | Applied 2026-12-08 |
| 5 | `20261208183211` | `owner_security_rls` | `private.app_owner`, `private.is_owner()`, `is_tracker_owner()`, owner-only RLS policies, revoked `anon` privileges and `TRUNCATE`. AUD-01, AUD-02. | Restores the previous privileges exactly: RLS on with no policies (the app reads nothing) and Supabase's default grants, including `TRUNCATE`. Removes the owner registration. **This re-opens AUD-02**, so use it only to undo a failed deployment. | Applied 2026-12-08 |
| 6 | `20261209062038` | `discard_workouts_with_nothing_done` | A workout can be deleted while none of its sets is completed (before: only while it had no exercises), so a plan started by mistake can be discarded. Workouts with a done set stay protected. UI-18. | Restores the previous rule. No data is changed; workouts deleted in the meantime are not restored. | Applied 2026-12-09 |
| 7 | `20261209082029` | `close_sign_ups_once_owned` | Once the owner is registered, the trigger `refuse_new_accounts` on `auth.users` refuses every new account: sign-up, invitation, anonymous, or added in the dashboard. A project without an owner still accepts its first account. AUD-21. | Removes the trigger and its function. No data is changed; new accounts are possible again as far as the dashboard's sign-up setting allows. | Applied 2026-12-09 |
| 8 | `20261210102418` | `correct_leg_workout_29_date_and_duration` | Data correction made outside the repository (ENG-06): moved one workout, logged after the fact, and its sets to the day it was done. In the repository a comment only. | Runs no SQL; the correction is not undone by script. | Applied 2026-12-10 |
| 9 | `20261210104833` | `adjust_leg_workout_set_times_29` | Data correction (ENG-06): spread the same workout's set times over its 45 minutes. A comment only. | Runs no SQL. | Applied 2026-12-10 |
| 10 | `20261210105511` | `correct_leg_workout_to_late_evening` | Data correction (ENG-06): moved the same workout 12 hours later, to the evening it was done. A comment only. | Runs no SQL. | Applied 2026-12-10 |
| 11 | `20261210195827` | `timed_and_cardio_sets` | `exercises.kind` (strength, timed or cardio; fixed once the exercise is used), `workout_sets.duration_seconds` and `distance_km`, the trigger `workout_sets_measure_guard` (a set records only its exercise's measure), and time, distance and speed in the views. | Refuses while any timed or cardio exercise, or any set with a time or distance, exists; otherwise restores the previous schema exactly. | Applied 2026-12-10 |
| 12 | `20261210200256` | `tidy_exercise_names_and_muscles` | Data only (UI-23): capitalised exercise names, no final full stops, standard muscle groups, one detail kept as a note. Approved by the owner. | Restores the old names and muscles of the rows still as the migration left them. | Applied 2026-12-10 |
| 13 | `20261210220337` | `cardio_time_speed_and_incline` | UI-26: `workout_sets.speed_kmh` and `incline_percent` (cardio only); `target_duration_seconds`, `target_speed_kmh` and `target_incline_percent` on plan and workout exercises (cardio only, by the trigger `guard_cardio_targets`); a plan's cardio is one set; `start_workout_from_plan` copies the targets; an exercise in a plan keeps its kind; `workout_set_log` gives the entered (else derived) speed, the incline and the speed as entered; `workout_plan_overview` counts cardio by time. | Refuses while any set has a speed or incline, or any plan or workout exercise a target; otherwise restores the previous schema exactly. | Applied 2026-12-11 |
| 14 | `20261211103154` | `count_cardio_apart_from_sets` | UI-28: `workout_session_overview` counts the sets of strength and timed exercises only, and blocks of cardio apart (`completed_cardio`, `skipped_cardio`, `remaining_cardio`, appended). Nothing stored changes. | Recreates the previous view exactly, with its comment and grants. No data is touched. | Applied 2026-12-11 |
| 15 | `20261211103318` | `log_past_workouts` | UI-24: `workout_sessions.logged_afterwards`; `log_past_workout(title, plan, start, end, notes, exercises)` saves a finished workout in one transaction under a live workout's rules; while it runs, the guards let exactly that insert, and writes to that one workout, through (a marker for its own transaction, which the Data API cannot set); a logged workout can be deleted; the overview gains `logged_afterwards`. No stored row changes. | Refuses while any workout logged afterwards exists (their set times would then read as real); otherwise restores the previous guards, view and table exactly. | Applied 2026-12-11 |

Each finding is explained in [AUDIT_LEDGER.md](AUDIT_LEDGER.md).

## History

- **Before 2026-12-08** the schema was created by hand in the SQL editor. There was no migration history.
- **2026-12-08, 18:21–18:32 UTC.** Migrations 2–5 were applied with the Supabase MCP `apply_migration` tool, which
  records the version as the time it runs. The local files carry exactly those versions.
- **2026-12-08, after that: baseline repair.** `20261208150721_baseline_existing_schema.sql` was reconstructed from
  `pg_catalog` (function bodies verbatim). It was **registered without being executed**, because production already
  had every object in it:

  ```sql
  insert into supabase_migrations.schema_migrations (version, name, statements, created_by)
  values ('20261208150721', 'baseline_existing_schema',
          array['-- MIGRATION REPAIR: registered, NOT executed. …'], '…');
  ```

  Its version is earlier than the others, so it sorts first. With the Supabase CLI the same step is
  `supabase migration repair --status applied 20261208150721`.
- `supabase/schema/baseline-fingerprint.json` was captured from production before migration 2 and proves the
  baseline file rebuilds the original schema exactly.
- **2026-12-10, morning: three data corrections outside the repository.** The owner's leg workout, logged after
  the fact, was moved to the day and evening it was done with three `apply_migration` calls that switched the guard
  triggers off for one transaction each. Production's history then had three versions the repository lacked.
  They are recorded as migrations 8 to 10, comment only (ENG-06), and rule 7 above now covers such corrections.
- **2026-12-10, evening.** Migrations 11 and 12 were applied with `apply_migration` after the owner approved them;
  the files were renamed to the versions it recorded.
- **2026-12-11, 02:03 Dubai time.** Migration 13 (UI-26) was applied the same way after the owner approved it. No
  plan or workout held cardio yet, so no row changed. The file was written as `20261210210441_…` and renamed to the
  recorded `20261210220337_…`; the live fingerprint was refreshed, and the types generated from production were
  identical to the edited `database.types.ts`.
- **2026-12-11, 14:31 and 14:33 Dubai time.** Migrations 14 (UI-28) and 15 (UI-24) were applied the same way after
  the owner approved them. Production held one real workout and no cardio set, so no count the owner had seen
  changed, and no stored row changed. The files were written as `20261211093000_…` and `20261211100000_…` and
  renamed to the recorded `20261211103154_…` and `20261211103318_…`. The live fingerprint was refreshed (only its
  columns, functions and views changed), and the types generated from production match `database.types.ts`.

## Adding a migration

1. Create the file: `npm run db:new -- <short_name>` (the Supabase CLI is a dev dependency), or by hand as
   `supabase/migrations/<YYYYMMDDHHMMSS>_<short_name>.sql` (UTC time).
2. Start with a header comment: what changes, why, which finding or feature it serves, and the down script's path.
3. Write the down script in `supabase/rollbacks/`. It must restore the previous schema exactly; the rollback tests
   compare fingerprints.
4. Add tests in `tests/db/`: the behaviour you want, and the behaviour you are preventing.
5. Run `npm run test:db`. Expect the **live** fingerprint comparison to fail now; it is the reminder that production
   has not caught up yet. Everything else must pass.
6. Apply to production with the MCP `apply_migration` tool (or `supabase db push`). If the tool records a different
   version than your file name, rename the file and its down script to match **before** committing.
7. Refresh the live fingerprint ([Drift check](#drift-check)) and regenerate types: `npm run db:types` (after
   `npx supabase login` once per machine), or the MCP `generate_typescript_types` tool.
8. Update the ledger above, [CHANGELOG.md](../CHANGELOG.md), and any document the change affects. Run `npm run check`.

## Rolling back

Down scripts run newest first. Each one restores the schema of the migration before it, and the tests prove it
(`tests/db/rollback.test.ts`):

- every migration has a down script;
- each down script restores the previous fingerprint exactly;
- the whole chain returns to the baseline fingerprint **with data in place**, and the migrations re-apply afterwards
  (redo);
- the baseline's down script refuses to run while the tracker holds data.

To roll back production:

1. Write down why, and what data the down script will drop (see the ledger). Get approval.
2. Export the data first (Dashboard → Database → Backups, or `pg_dump`).
3. Run the down script in one transaction (SQL editor or MCP `execute_sql`).
4. Remove the version from history so the CLI agrees:
   `delete from supabase_migrations.schema_migrations where version = '<version>';`
   (or `supabase migration repair --status reverted <version>`).
5. Delete or fix the migration file in the repository, refresh the live fingerprint, update the ledger and the
   changelog.

Prefer a new forward migration that corrects the problem. A rollback is for a deployment that failed outright.

## Drift check

`supabase/schema/fingerprint.sql` produces one JSON document describing every object the app owns in the `public` and
`private` schemas: tables, columns, constraints, indexes, policies, grants, functions, views and triggers, including
the app's triggers on tables elsewhere (`auth.users`). Function bodies and view definitions are whitespace-normalised
and hashed.

- `baseline-fingerprint.json`: production before migration 2.
- `live-fingerprint.json`: production after the latest migration. It names its `migration_version`.

`tests/db/fingerprint.test.ts` rebuilds the database from the migration files in PGlite and compares both. A
mismatch means a migration file was edited after it was applied, or production was changed without a migration.

To refresh `live-fingerprint.json` after a production migration:

1. Run the contents of `supabase/schema/fingerprint.sql` with the MCP `execute_sql` tool (or in the SQL editor).
2. Save the result as `supabase/schema/live-fingerprint.json`, keeping the `description`, `project_ref`,
   `captured_at` and `migration_version` fields up to date.
3. Run `npm run test:db`. The live comparison must pass.

## Local databases

- `supabase/seed.sql` loads the real catalogue (6 exercises, the Back + Biceps plan) for `supabase db reset` and the
  tests. It seeds no workouts and no demo data.
- `tests/db/supabase-bootstrap.sql` creates the parts of a Supabase database that PGlite lacks (`auth` schema, roles
  including Supabase Auth's `supabase_auth_admin`, `auth.uid()`), so the migrations run unchanged in tests.
- pg_cron is not available in PGlite. The migrations create the cron jobs only where the extension exists.
