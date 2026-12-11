# Architecture

How the front end is built and the conventions that keep it simple. The database side (data model, lifecycle,
security) is in [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md).

## Stack

| Concern | Choice |
|---|---|
| UI | React 19, TypeScript 6 (strict), Vite 8 |
| Styling | Tailwind CSS 4 with design tokens as CSS variables (`src/styles.css`, [DESIGN.md](DESIGN.md)) |
| Routing | React Router 7 (`createBrowserRouter`, data router) |
| Server state | TanStack Query 5 |
| Backend client | `@supabase/supabase-js` 2 with generated types (`src/lib/database.types.ts`) |
| Charts | Hand-written SVG components in `src/components/charts` |
| PDF | jsPDF + jspdf-autotable, loaded only when an export starts |
| Icons and font | lucide-react, Archivo variable (self-hosted through `@fontsource-variable`) |

## Layers

```
pages/        screens: compose components, own page state (filters, dialogs); a large screen gets a folder
  │
components/   shared UI: shell, charts, tables, filters, ui/ primitives; may call data hooks
hooks/        small React hooks: clocks, today's date, width, local storage
auth/         the Supabase session, sign-in and sign-out, the owner gate
  │
data/         Supabase reads and writes as TanStack Query hooks; maps rows to app types
  │
lib/          plain functions: analytics, dates, formatting, validation, scales, PDF, errors, messages
```

Rules, enforced by ESLint (`eslint.config.js`), so a wrong import fails `npm run lint`:

- `lib/` has no React and no data access. It may import types, not values, from `@/data/types`. `lib/supabase.ts` (the client),
  `lib/pdf.ts` (which draws a document) and `lib/toast.ts` (the message store) are its only side-effecting modules.
  Everything else is unit-tested directly.
- Only `data/` and `auth/` import the Supabase client. Pages and components call hooks such as `useSessions()`,
  `useUpdateSet()` or `usePlans()`.
- `data/` never imports UI (`components/`, `auth/`, `hooks/`). It reports failed writes through `lib/toast.ts`.
- Only the router imports screens from `pages/`.
- App types (`data/types.ts`) use camelCase and plain numbers. Rows are mapped once, in `data/`, so a schema rename
  touches one file.
- A page file exports components only (the React Refresh lint rule enforces this). Helpers live in `lib/`, or in a
  `.ts` file beside the page when only that page uses them (`pages/progress/progressReport.ts`).

Conventions:

- Import across folders with the `@/` alias (`@/data/workouts`), within a folder relatively (`./ExerciseBlock`).
- Prettier formats every source file (`npm run format`; `npm run check` fails on unformatted code). Markdown is
  wrapped by hand at 120 columns.
- A source file stops at 450 lines of code (lint rule `max-lines`). Split a large screen by section, as
  `pages/workout/` (live workout, exercise block, set editor, timers), `pages/progress/` (page, exercise list, PDF),
  `pages/exercises/` (library, an exercise's page, its chart and what it shows for each kind, the form, the menu)
  and `pages/history/` (list, a workout's page and its parts, logging a past workout) do.

## Data flow

**Reads** come from the database's views (`workout_session_overview`, `workout_set_log`, `exercise_catalog`,
`workout_plan_overview`) and tables. The views already contain every derived number (active time, deadline, volume,
estimated 1RM), so the UI never re-implements a business rule. `lib/fetchAll.ts` pages through results 1,000 rows at a
time.

**Writes** are either lifecycle RPCs (start, pause, resume, finish, cancel, add an exercise, save a plan, log a past
workout) or plain
table writes that database triggers validate (recording a set, renaming, notes, body weight, discarding a workout
with no set done). If the database refuses,
the error is mapped to a sentence by `lib/errors.ts`, keyed on constraint names and the messages the guards raise.
Failed mutations show a toast unless the form shows the error next to the field (`meta: { inlineError: true }`).

**Cache.** All query keys are defined in `data/queryClient.ts` (`keys`). A mutation invalidates every key whose data
it can change. Defaults: data is fresh for 30 seconds, one retry, never a retry for authorisation errors.

## Authentication flow

```
main.tsx ── env problem? ──► ConfigErrorScreen (missing values, or a secret key)
   │
AuthProvider (Supabase session)
   │
router ── /login ──► LoginPage
   │
RequireOwner ── no session ──► redirect to /login
   │           ── not the owner (rpc is_tracker_owner) ──► "This account can’t open the tracker" + sign out
   ▼
AppShell (navigation, running-workout bar) ──► pages
```

## The live workout

`pages/workout/WorkoutPage.tsx` renders one of three things for `/workout/:id`: the live workout, a closed-workout
notice (expired or cancelled), or a redirect to the history detail (completed).

- **Clock.** `useNow()` ticks once a second. `lib/workoutClock.ts` turns the view's `active_seconds`, `expires_at` and
  `server_now` into live values using the server-to-browser clock offset.
- **Expiry.** `ExpiryWatcher` refetches the workout when its deadline passes, so the page switches to the ended state
  without a reload.
- **Sets.** `ExerciseBlock` shows done, skipped, current and to-do sets, each in its own style and with text, not
  colour alone. The current set is pre-filled from the previous set, a cardio exercise's plan target, or the last
  workout (`lib/setInput.ts` parses and validates). `SetInputs` asks for what the exercise's kind records: weight
  and reps, a time, or for cardio a time, speed, incline and distance. One block of cardio has no set label;
  several are intervals (`setName` in `lib/labels.ts`). Nothing is saved until Done is tapped.
- **Plans.** The plan editor and `AddExerciseDialog` ask strength and timed exercises for a number of sets, and
  cardio for its time, speed and incline (`CardioTargetInputs`); a plan's cardio is saved as one set with those
  targets (UI-26).
- **Locking.** While paused, every input and action in the blocks is disabled; the database would refuse the write
  anyway.
- **Counts.** A workout's sets and its cardio are counted apart (`lib/workoutCounts.ts`, UI-28): "14 sets and the
  cardio left", "4 of 18 sets done, cardio to do".
- **Timers.** The current set shows the rest since the last done set, on the server's clock, for up to 30 minutes
  (`restSeconds` in `lib/workoutClock.ts`). A timed or cardio set has a stopwatch that fills in its minutes and
  seconds (`pages/workout/SetTimers.tsx`). Neither is stored: a reload stops the stopwatch, and nothing is saved
  until Done.

## Analytics and reports

`data/analytics.ts` loads `workout_set_log` and `workout_session_overview` for the chosen dataset (real or demo,
never both), and one exercise's sets for its page. `lib/analytics.ts` holds pure functions: period buckets (weeks start on Monday, in the tracker's time
zone), totals, breakdowns by muscle, exercise or plan, per-exercise history and records (weight and reps for
strength, time, distance and speed for timed and cardio). `lib/exerciseTrends.ts` gives each exercise's latest
result and its change over the range, for Progress's exercise list and its PDF, and an exercise's workouts for its
page. `pages/exercises/exerciseView.ts` decides, by the kind of exercise, the chart, the columns and the records an
exercise's page shows. `lib/range.ts` resolves date range presets and custom ranges.

Charts (`components/charts`) are SVG: `ColumnChart` (periods), `LineChart` (time series), `BarList` (ranked
breakdowns). Every chart sits in a `ChartFrame` with a "Show table" switch that renders the same data in a
`DataTable`. Scales come from `lib/scale.ts`, shared with the PDF so the axes match.

`lib/pdf.ts` builds a report (title, filters line, facts, bar chart, tables, notes, page numbers). jsPDF is imported
dynamically, so it is downloaded only when someone exports. Each screen fills the report with the numbers it shows:
History in `pages/history/HistoryPage.tsx`, a workout in `pages/history/SessionDetailPage.tsx` (its facts and tables
come from `sessionParts.ts`, which the screen uses too), Progress in `pages/progress/progressReport.ts`.

## Routing

`src/router.tsx` defines the tree. Progress (`pages/progress/`) and an exercise's page
(`pages/exercises/ExercisePage.tsx`) hold most of the chart code, so they are lazy-loaded; the other screens are in
the main bundle because they are small and used every session. Route errors render `RouteErrorScreen`, which offers a
reload when a deployment replaced the chunk the browser asked for (the browser check `new-version` proves it).

## Time and formatting

- `lib/dates.ts`: calendar dates (`ISODate`) in the tracker's time zone, converting local date-times to instants,
  week starts.
- `lib/format.ts`: `createFormatters({ timeZone, hour12 })` returns date and time formatters for the chosen clock;
  numbers and kilograms use `en-US` grouping (`1,234.5`). `formatSetValues` writes a set of any kind ("80 kg × 5",
  "1:30", "5 km in 30:00 at 10 km/h, 2% incline"); `formatCardioTarget`, `planContents` and `planItemDetail`
  write a plan's cardio, its contents and each of its exercises ("3 sets", or a cardio target).
- `lib/exerciseText.ts`: exercise names and muscle groups as they are saved (UI-23).
- `lib/labels.ts`: words for statuses and exercise kinds, the list of kinds, and what a set is called.

## Testing hooks

Pure modules have unit tests next to them (`*.test.ts`). Components are tested with Testing Library where behaviour
matters (`ExerciseBlock`, `AddExerciseDialog`, `DataTable`). Database behaviour is tested in `tests/db` against PGlite. See
[TESTING.md](TESTING.md).

## Adding a screen

The full sequence for any feature, from migration to documentation, is in
[AGENTS.md](../AGENTS.md#adding-a-feature). For a screen in short:

1. Add the data hook in `data/` (and its key in `data/queryClient.ts`).
2. Put any calculation in `lib/` with a unit test.
3. Create the page in `pages/`, add the route in `router.tsx` and, if it belongs in the navigation, in `NAV` in
   `components/AppShell.tsx`. Load it on demand (`lazy`) if it pulls in a large library.
4. Add a browser check for it, look at it on a phone-sized screen and in dark mode, then update
   [CHANGELOG.md](../CHANGELOG.md).
