# Handoff

Where the project stands, what is open, and what to do next. Update this page whenever one of those changes.
Last updated 2026-12-09.

## Where things are

| What | Where |
|---|---|
| Code | [github.com/baraatakala/gym](https://github.com/baraatakala/gym), branch `main`, public |
| App | <https://gym-two-omega-44.vercel.app>: Vercel project `gym` (team "baraatakala's projects"), deployed from `main` ([Releasing](WORKFLOW.md#releasing)) |
| Database | Supabase project `ehbwuqtkzwloffvbebco`: PostgreSQL 17, six migrations ([MIGRATIONS.md](MIGRATIONS.md)) |
| Checks | GitHub Actions `.github/workflows/ci.yml` on every push and pull request |

## State

**App.** Every screen of the original brief is built: Today, the live workout, plans and the plan editor, the
exercise library, history with the workout detail, progress, body weight and settings. History and Progress have
filters, sorting, grouping and PDF export. See the [README](../README.md#what-it-does).

**Database** (checked 2026-12-09):

- Six migrations applied; `list_migrations` matches the files, and the live schema fingerprint matches what the
  migration files build (`npm run test:db`).
- The owner account exists, is confirmed and is registered in `private.app_owner`. The owner has started using the
  app: own exercises and plans, and one workout that was started and cancelled with nothing done.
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

- `npm run check` passes: typecheck, lint, 86 unit and component tests, 72 database tests, the docs check.
- `npm run build` succeeds.
- CI passed on GitHub for the first push.
- The browser smoke check passed all 14 checks against the production deployment. Supabase was mocked inside the
  browser, so no real data was touched.

**Hosting** (checked 2026-12-09): deep links serve the app, and the security headers from `vercel.json` are sent
(Vercel adds HSTS). The bundle contains the project URL and the publishable key, and no secret key.

## Open items

### For the owner (only you can do these)

1. **Turn off sign-ups.** The auth settings report `disable_signup: false`: anyone with the public key can create an
   account. Such an account can read and change nothing (RLS), but it fills `auth.users` and makes the project send
   confirmation emails. Dashboard → Authentication → Sign In / Providers → **Allow new users to sign up**: off.
   Anonymous sign-ins are already off. Details: [SETUP_AUTH.md](SETUP_AUTH.md).
2. **Site URL.** Set it to <https://gym-two-omega-44.vercel.app>, and add that address and `http://localhost:5173` as redirect
   URLs (Dashboard → Authentication → URL Configuration). Password sign-in works without it; emails from Supabase,
   such as password recovery, use it.
3. **The test workout.** The workout you started and cancelled on 2026-12-08 is in History as cancelled, with
   nothing done. Since migration 6 you can delete it: History → open it → Delete. Nothing was deleted for you.
4. **Leaked password protection** (security advisor, WARN). Supabase offers it on the Pro plan and above only. On
   the Free plan, keep using a long, unique password from a password manager.

### Engineering

5. **Content Security Policy.** Not set yet ([SYSTEM_DESIGN.md](SYSTEM_DESIGN.md#decisions-and-trade-offs)). Add a
   `Content-Security-Policy` header in `vercel.json`, starting from
   `default-src 'self'; connect-src 'self' https://ehbwuqtkzwloffvbebco.supabase.co; img-src 'self' data: blob:;
   style-src 'self' 'unsafe-inline'; frame-ancestors 'none'`. Some components set inline styles, hence
   `'unsafe-inline'` for styles. Verify sign-in, every screen and both PDF exports in a browser on a preview
   deployment before promoting it.
6. **Supabase CLI** is not installed on the development machine, so `npm run db:new` and `npm run db:types` do not run
   there. Migrations were applied and types generated with the Supabase MCP tools, as
   [MIGRATIONS.md](MIGRATIONS.md#adding-a-migration) describes.

## Next steps (suggestions, not commitments)

- After a few months of real use, look at the advisors again: `workout_sets_performed_at_idx` may still be unused.
- An in-app password reset, if signing in from a new device becomes a chore (today it is done in the dashboard).
- Offline set entry stays out by design: the server's clock decides the time limits
  ([SYSTEM_DESIGN.md](SYSTEM_DESIGN.md#decisions-and-trade-offs)).

## Picking the project up

1. Read the [README](../README.md), then [ARCHITECTURE.md](ARCHITECTURE.md) and [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md).
2. `npm ci`, copy `.env.example` to `.env.local` with the project URL and the publishable key, `npm run dev`.
3. Follow [WORKFLOW.md](WORKFLOW.md) and the rules in [AGENTS.md](../AGENTS.md).
