# Handoff

Where the project stands, what is open, and what to do next. Update this page whenever one of those changes.
Last updated 2026-12-11.

## Where things are

| What | Where |
|---|---|
| Code | [github.com/baraatakala/gym](https://github.com/baraatakala/gym), branch `main`, public |
| App | <https://gym-two-omega-44.vercel.app>: Vercel project `gym`, deployed from `main` ([Releasing](WORKFLOW.md#releasing)) |
| Database | Supabase project `ehbwuqtkzwloffvbebco`: PostgreSQL 17, fifteen migrations ([MIGRATIONS.md](MIGRATIONS.md)) |
| Checks | GitHub Actions `.github/workflows/ci.yml` on every push and pull request: typecheck, lint, formatting, tests, docs check, build |

## State

**App.** Every screen of the original brief is built: Today, the live workout, plans and the plan editor, the
exercise library, history with the workout detail, progress, body weight and settings. History and Progress have
filters, sorting, grouping and PDF export. See the [README](../README.md#what-it-does).

**Timed and cardio exercises** (2026-12-10). An exercise is strength (weight × reps), timed (a hold such as a
plank) or cardio (time, plus distance if the machine shows one), and every screen and PDF shows each in its own
terms. The same change answered an outside review of the owner's data: the "inconsistent" 1RM was correct and now
names its source set (UI-21), a one-workout trend says "No trend yet" (UI-22), and the library's names and muscles
were tidied with the owner's approval (UI-23). Released as 1.2.0; see [CHANGELOG.md](../CHANGELOG.md).

**Cardio by time, speed and incline** (2026-12-11, UI-26). The owner added Running to a plan and was asked for
"Sets 1", with nowhere to set the time or the treadmill. Now a plan asks cardio for its time, speed and incline
instead of sets; the workout fills them in, shows the plan under the exercise and names no "Set 1"; a cardio set
records speed and incline; the workout page, its PDF and Progress show them. Migration 13, approved by the owner,
released as 1.3.0.

**The daily flow, redesigned** (2026-12-11, UI-24 and UI-28). Released as 1.4.0, with migrations 14 and 15
approved by the owner:

- A workout done without the app is logged afterwards, from History or Today: its date, start and length, and the
  sets that were done. It is saved finished, marked "Logged afterwards", and can be deleted to log it again. This
  replaces the data corrections the owner's first workout needed (ENG-06).
- Sets and cardio are counted apart everywhere ("14 sets and the cardio left"); a workout's page and Progress show
  cardio by its time, and Progress can chart it per week or month.
- Each exercise has its own page: its trend in a sentence, chart, records, workouts and plans. Progress lists every
  exercise's latest result and change, and each row opens that page.
- Today offers the plan up next (the one done longest ago) with its exercises; Plans lists each plan's exercises.
- The workout shows the rest since the last set, and a stopwatch fills in the time of a hold or a run.

**Code health** (2026-12-09). The rules that keep the code easy to change are enforced, not only written down:

- the linter refuses an import that breaks the layers, for example a page calling Supabase directly;
- the linter stops a source file at 450 lines of code, so large screens are split by section;
- Prettier formats every source file, and `npm run check` and CI fail on unformatted code;
- [AGENTS.md](../AGENTS.md), which `CLAUDE.md` loads in every Claude Code session, has the steps for adding a
  feature and the definition of done.

The review behind this is ENG-01 to ENG-05 and UI-20 in
[AUDIT_LEDGER.md](AUDIT_LEDGER.md#engineering-review-2026-12-09).

**Database** (checked 2026-12-11, read-only):

- Fifteen migrations applied; `list_migrations` matches the files' versions and names, and all 11 sections of the
  live schema fingerprint match what the migration files build (`npm run test:db`). The types generated from
  production after migration 15 equal `src/lib/database.types.ts`.
- Migrations 8 to 10 are corrections to the owner's first real workout, made outside the repository on 2026-12-10
  and recorded afterwards (ENG-06). Data corrections now go through the repository ([MIGRATIONS.md](MIGRATIONS.md),
  rule 7). The advisors report only the notices accepted in [AUDIT_LEDGER.md](AUDIT_LEDGER.md#accepted-advisor-notices).
- Sign-ups are closed twice: the dashboard setting is off (`disable_signup: true`), and since migration 7 the
  database refuses any new account once the owner is registered (AUD-21). Checked in production on 2026-12-09: a
  sign-up through the API got `422 signup_disabled`, and an insert into `auth.users`, rolled back, was refused with
  `42501 New accounts are closed`. There is one account, the owner's.
- The owner account exists, is confirmed and is registered in `private.app_owner`. The owner uses the app: 23
  exercises (one of them cardio, Running, now in one plan), four plans and one finished workout; no workout has
  been logged afterwards yet. No real body-weight reading is recorded yet. The owner deleted the test workout of 2026-12-08 in the app, the first real
  use of migration 6.
- The demonstration workout and the three demonstration body-weight readings are kept, flagged `is_demo`, and stay
  out of real statistics.
- The every-minute expiry job and the daily job log clean-up are active (`pg_cron`).

**Security in production** (checked 2026-12-09, with the publishable key and no session, as any visitor):
every request was refused with HTTP 401 and `42501 permission denied`. That covered:

- tables `exercises`, `workout_sessions`, `workout_sets`, `workout_plans`, `body_weight` and `tracker_settings`;
- views `exercise_catalog`, `workout_session_overview`, `workout_set_log` and `workout_plan_overview`;
- functions `is_tracker_owner`, `start_empty_workout` and `expire_stale_workout_sessions`;
- a `DELETE` on `exercises`.

**The owner's first session** (2026-12-08, from the API and database logs). Every request returned 2xx and the
database logged no errors:

- sign-in and the owner check;
- creating exercises;
- saving plans;
- starting and cancelling a workout.

That session also showed that a workout started by mistake could never be removed. Migration 6 fixes that (UI-18).

**Tests** (last run 2026-12-11):

- `npm run check` passes: typecheck, lint, formatting, 170 unit and component tests, 130 database tests, the docs
  check.
- `npm run build` succeeds.
- The browser smoke check passes all 21 checks on the build, under the production Content Security Policy.
  Supabase was mocked inside the browser, so no real data was touched.

**Hosting** (checked 2026-12-09): deep links serve the app, and the headers from `vercel.json` are sent, including
the Content Security Policy (Vercel adds HSTS). The bundle contains the project URL and the publishable key, and no
secret key.

## Open items

### For the owner (only you can do these)

1. **Site URL.** Set it to <https://gym-two-omega-44.vercel.app>, and add that address and `http://localhost:5173`
   as redirect URLs (Dashboard → Authentication → URL Configuration). Password sign-in works without it; emails
   from Supabase, such as password recovery, use it. This setting cannot be read with the public key, so it was not
   checked; confirm it in the dashboard.
2. **Leaked password protection** (security advisor, WARN). Supabase offers it on the Pro plan and above only. On
   the Free plan, keep using a long, unique password from a password manager.
3. **Supabase CLI sign-in** (once per machine): `npx supabase login`, so that `npm run db:types` can read the
   schema. The CLI itself is installed with the project's dev dependencies.

### Engineering

Nothing is open in the [audit ledger](AUDIT_LEDGER.md#open-findings).

Done since the last handoff (2026-12-09): the owner recorded a first real workout, and three corrections to it
were applied in production before being recorded as migrations 8 to 10 (ENG-06). Timed and cardio exercises
(migration 11) and the tidied exercise library (migration 12) were approved by the owner and released as 1.2.0. Two
database tests no longer fail in the first 90 minutes after midnight (ENG-07). Cardio is planned and recorded by
time, speed and incline (UI-26, migration 13), released as 1.3.0; the add-exercise dialog starts afresh each time
(UI-27). The daily flow was redesigned and released as 1.4.0: logging a past workout (UI-24, migration 15), sets
and cardio counted apart (UI-28, migration 14), a page for each exercise, Up next on Today, and the rest clock and
stopwatch in the workout.

## Next steps (suggestions, not commitments)

- The owner's first workout logged afterwards is the first use of `log_past_workout` against the live project (it is
  tested with the mock and the database tests). Look at it in History and Progress afterwards.
- History's totals give timed holds and cardio as one time ("timed and cardio"), because the overview sums them
  together. Split them in the view if the owner wants cardio time there too.
- Distance per week is in Progress's table but not a chart measure; add it if runs become regular.
- After a few months of real use, look at the advisors again: `workout_sets_performed_at_idx` may still be unused.
- If Progress gets slow over long date ranges, add a per-workout, per-exercise summary view and read that instead of
  every set ([SYSTEM_DESIGN.md](SYSTEM_DESIGN.md#limits)).
- Record a body-weight reading in production once: adding, editing and deleting readings is tested with the mock
  and the database tests, but not yet against the live project.
- An in-app password reset, if signing in from a new device becomes a chore (today it is done in the dashboard).
- Offline set entry stays out by design: the server's clock decides the time limits
  ([SYSTEM_DESIGN.md](SYSTEM_DESIGN.md#decisions-and-trade-offs)).

## Picking the project up

1. Read the [README](../README.md), then [ARCHITECTURE.md](ARCHITECTURE.md) and [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md).
2. `npm ci`, copy `.env.example` to `.env.local` with the project URL and the publishable key, `npm run dev`.
3. Before changing anything, run `npm run check` and `npm run build && npm run test:browser` once, so you know the
   starting point is green.
4. Follow [WORKFLOW.md](WORKFLOW.md) and the rules in [AGENTS.md](../AGENTS.md).
