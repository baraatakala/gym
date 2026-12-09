# Handoff

Where the project stands, what is open, and what to do next. Update this page whenever one of those changes.
Last updated 2026-12-09.

## Where things are

| What | Where |
|---|---|
| Code | [github.com/baraatakala/gym](https://github.com/baraatakala/gym), branch `main`, public |
| App | <https://gym-two-omega-44.vercel.app>: Vercel project `gym`, deployed from `main` ([Releasing](WORKFLOW.md#releasing)) |
| Database | Supabase project `ehbwuqtkzwloffvbebco`: PostgreSQL 17, seven migrations ([MIGRATIONS.md](MIGRATIONS.md)) |
| Checks | GitHub Actions `.github/workflows/ci.yml` on every push and pull request: typecheck, lint, formatting, tests, docs check, build |

## State

**App.** Every screen of the original brief is built: Today, the live workout, plans and the plan editor, the
exercise library, history with the workout detail, progress, body weight and settings. History and Progress have
filters, sorting, grouping and PDF export. See the [README](../README.md#what-it-does).

**Code health** (2026-12-09). The rules that keep the code easy to change are enforced, not only written down:

- the linter refuses an import that breaks the layers, for example a page calling Supabase directly;
- the linter stops a source file at 450 lines of code, so large screens are split by section;
- Prettier formats every source file, and `npm run check` and CI fail on unformatted code;
- [AGENTS.md](../AGENTS.md), which `CLAUDE.md` loads in every Claude Code session, has the steps for adding a
  feature and the definition of done.

The review behind this is ENG-01 to ENG-05 and UI-20 in
[AUDIT_LEDGER.md](AUDIT_LEDGER.md#engineering-review-2026-12-09).

**Database** (checked 2026-12-09):

- Seven migrations applied; `list_migrations` matches the files, and the live schema fingerprint matches what the
  migration files build (`npm run test:db`).
- Sign-ups are closed twice: the dashboard setting is off (`disable_signup: true`), and since migration 7 the
  database refuses any new account once the owner is registered (AUD-21). Checked in production on 2026-12-09: a
  sign-up through the API got `422 signup_disabled`, and an insert into `auth.users`, rolled back, was refused with
  `42501 New accounts are closed`. There is one account, the owner's.
- The owner account exists, is confirmed and is registered in `private.app_owner`. The owner uses the app: own
  exercises and plans. The owner deleted the test workout of 2026-12-08 in the app, the first real use of
  migration 6. No real workout or body-weight reading is recorded yet.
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

**Tests** (last run 2026-12-09):

- `npm run check` passes: typecheck, lint, formatting, 89 unit and component tests, 77 database tests, the docs
  check.
- `npm run build` succeeds, and CI passes on GitHub.
- The browser smoke check passes all 16 checks on the build, under the production Content Security Policy.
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

Nothing open. The Content Security Policy is set and tested (ENG-04).

Done since the last handoff: the test workout was deleted (by the owner), the Supabase CLI was added as a dev
dependency (by the owner, pinned to 3.5.0), the Content Security Policy went live, and sign-ups were closed: the
dashboard setting is off, and migration 7 makes the database refuse new accounts (AUD-21).

## Next steps (suggestions, not commitments)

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
