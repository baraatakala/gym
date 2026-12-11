# Gym Tracker

A personal workout tracker for one person. Plan a session, log every set live on your phone, then look back at
history and progress with filters, breakdowns and PDF reports. Body weight is tracked alongside.

React 19 + TypeScript + Vite on the front end; Supabase (Postgres, Auth, PostgREST) on the back end. The database
enforces the workout rules (timing, which writes are allowed, immutable history), and the app reads its numbers from
database views, so the screen and the reports always agree.

## What it does

| Screen | What you can do |
|---|---|
| **Today** | See the running workout, its sets and cardio counted apart; start the plan up next (the one done longest ago, its exercises listed), another plan or an empty workout; log a past workout; recent workouts, this week's totals (cardio by its time), log today's weight. |
| **Workout** (live) | One-tap set logging with values pre-filled from your last set (for cardio, from the plan): weight and reps, minutes and seconds for a hold, or for cardio the time, speed, incline and an optional distance; skip sets or exercises, add sets or exercises, pause and resume, finish or cancel (or discard it before any set is done). A live clock and the time the workout will end on its own. A stopwatch fills in the time of a hold or a run, and the rest since your last set shows beside the next one. |
| **Plans** | Each plan with its exercises and their sets or cardio target. Create, edit, reorder exercises, set planned sets (1–20), or for cardio its time, speed and incline; add a note to an exercise; archive, delete plans that have no history, start a workout. |
| **Exercises** | The exercise library: search, filter by muscle, add, edit, archive. Each exercise is strength (weight × reps; bodyweight if you like), timed (a hold such as a plank) or cardio (time, speed and incline, plus distance if the machine shows one). Names and muscle groups are saved tidied. Each exercise has its own page: how often and how much it was done, its trend in a sentence and a chart, its records, every workout with it and the plans it is in. |
| **History** | Every closed workout. Filter by dates, status, plan and text; sort; group by month or week; open a workout for set-by-set detail; rename it, add notes; export a PDF. Log a workout done without the app: its date, start and length, and the sets that were done. |
| **Progress** | Analytics over real records only: totals (cardio by its time, and its distance), volume, sets, workouts or cardio per week or month, every exercise's latest result and change in the range (best estimated 1RM, the most reps, the longest hold, a run's distance), each opening the exercise's page; breakdown by muscle, exercise or plan. Every chart has a table view; the whole report exports as a PDF. |
| **Body weight** | Add, edit and delete readings; a trend chart and change over any date range. |
| **Settings** | Choose a 12- or 24-hour clock, see the workout time limits, show or hide demo data, sign out. |

Demonstration records (marked `is_demo` in the database) are hidden by default, are never mixed into real
statistics, and are labelled wherever they appear.

## Quick start

Requirements: Node.js 22 (22.13 or later; `package.json` pins the major version), npm, and a Supabase project with
the migrations in `supabase/migrations` applied (the production project already has them). Google Chrome for the
browser check.

```bash
npm ci
cp .env.example .env.local   # then fill in the project URL and the publishable key
npm run dev                  # http://localhost:5173
```

Only the registered owner can sign in. There is no sign-up: once the owner is registered, the database refuses any
new account. Creating and registering that account is described in [docs/SETUP_AUTH.md](docs/SETUP_AUTH.md).

Use the **publishable** key only. The app refuses to start if it is given a secret or `service_role` key.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Start the development server. |
| `npm run build` | Typecheck, then build the production bundle into `dist/`. |
| `npm run preview` | Serve the production build locally. |
| `npm run typecheck` | TypeScript, all projects. |
| `npm run lint` | ESLint: React Hooks and React Compiler rules, the layer rules (which folder may import which) and a file-size limit. |
| `npm run format` | Format the code with Prettier. `npm run format:check` only reports. |
| `npm test` | All tests: unit tests (jsdom) and database tests (PGlite, a real PostgreSQL in WebAssembly). |
| `npm run test:unit` | Unit and component tests only. |
| `npm run test:db` | Database tests only: migrations, rollbacks, security, workout lifecycle, schema drift. |
| `npm run test:browser` | Browser smoke check of the build in `dist/` (run `npm run build` first; needs Chrome). |
| `npm run docs:check` | Check that the docs and the code still agree (links, migration ledger, audit IDs). |
| `npm run check` | typecheck + lint + formatting + all tests + docs check. Run before every commit. |
| `npm run db:new -- <name>` | Create a new migration file (Supabase CLI, installed as a dev dependency). |
| `npm run db:types` | Regenerate `src/lib/database.types.ts` from the production schema (run `npx supabase login` once first). |

## Project layout

```
src/
  auth/         session, owner check, sign-in gate
  components/   shared UI: app shell, charts, tables, filters, ui/ primitives
  data/         Supabase queries and mutations (TanStack Query hooks), row → app type mapping
  hooks/        small React hooks (clock, width, local storage)
  lib/          pure logic: analytics, dates, formatting, validation, PDF, scales
  pages/        one file per screen; larger screens get a folder (pages/workout/, pages/progress/)
supabase/
  migrations/   forward migrations, applied in order
  rollbacks/    one hand-written undo script per migration
  schema/       schema fingerprints used to detect drift
  seed.sql      catalogue for local and test databases
tests/db/       database tests (PGlite)
tests/browser/  browser smoke check and the Supabase mock
scripts/        icon generator, docs check
.github/        CI workflow
docs/           architecture, system design, workflow, migrations, audit, testing, design, handoff
```

## Documentation

| Document | Read it when |
|---|---|
| [docs/HANDOFF.md](docs/HANDOFF.md) | You are picking the project up: current state, open items, next steps. |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | You change front-end code: layers, data flow, conventions. |
| [docs/SYSTEM_DESIGN.md](docs/SYSTEM_DESIGN.md) | You need the whole picture: data model, workout lifecycle, timing, security, decisions. |
| [docs/WORKFLOW.md](docs/WORKFLOW.md) | You are about to make a change, a database change, or a release. |
| [docs/MIGRATIONS.md](docs/MIGRATIONS.md) | You touch the database: ledger, adding a migration, rolling back, drift check. |
| [docs/AUDIT_LEDGER.md](docs/AUDIT_LEDGER.md) | You want to know what was wrong, how it was fixed and which test proves it. |
| [docs/SETUP_AUTH.md](docs/SETUP_AUTH.md) | You set up sign-in: owner account, sign-up off, redirect URLs. |
| [docs/TESTING.md](docs/TESTING.md) | You write or run tests, or check the app in a browser. |
| [docs/DESIGN.md](docs/DESIGN.md) | You change the look: tokens, type, set states, chart rules, contrast. |
| [CHANGELOG.md](CHANGELOG.md) | You want to know what changed and when. |
| [AGENTS.md](AGENTS.md) | You are an AI agent (or a person) working in this repository: the rules, how to add a feature, the definition of done. `CLAUDE.md` loads it for Claude Code. |

## Deployment

Live at <https://gym-two-omega-44.vercel.app> (sign-in required).

The app is a static single-page app. `vercel.json` configures Vercel: `npm run build`, output `dist/`, every route
falls back to `index.html` while missing files under `/assets/` still return 404, hashed assets are cached for a year,
and security headers are set, including a strict Content Security Policy. The two `VITE_SUPABASE_*` variables must
be set in the hosting project. See [docs/WORKFLOW.md](docs/WORKFLOW.md#releasing).

## Security in one paragraph

Row Level Security is on for every table, and each policy admits exactly one user: the owner registered in
`private.app_owner`. Anyone else who signs in sees no rows; anonymous visitors have no privileges at all. The
front end holds only the publishable key. Workout rules live in database triggers and functions, so a modified
client cannot rewrite closed history or bypass the time limits. Details:
[docs/SYSTEM_DESIGN.md](docs/SYSTEM_DESIGN.md#security-model).
