# Working in this repository

Rules for anyone changing this project: people and AI agents alike. Start with [docs/HANDOFF.md](docs/HANDOFF.md)
for the current state. `CLAUDE.md` loads this file, so Claude Code reads it at the start of every session.

## Non-negotiable

- **Secrets.** Only the Supabase publishable key may reach the front end. Never commit `.env.local`, a secret or
  `service_role` key, or anyone's email address. The repository is public.
- **Data.** Never drop tables, delete data, weaken constraints or turn off RLS to make something easier. Destructive
  database operations need the owner's explicit approval first, with the impact written down.
- **Demo data** (`is_demo`) is never shown as real results and never mixed into real statistics.
- **Production.** Say exactly what you will do before pushing to GitHub, deploying, or changing Supabase or Vercel
  settings. Never change the database schema outside a migration, and correct production data only through a
  migration in this repository, with the owner's approval ([MIGRATIONS.md](docs/MIGRATIONS.md#rules), rule 7).
- **Honesty.** Report a test as passed only if it ran and passed. If a tool, credential or setting is missing, say
  so; never pretend an operation happened.

## How things are done here

- Business rules live in the database (triggers, functions, views). The UI reads derived numbers from the views and
  does not re-implement them. See [docs/SYSTEM_DESIGN.md](docs/SYSTEM_DESIGN.md).
- Front-end layers, enforced by the linter ([docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#layers)):
  - `lib/`: plain functions, no React, no data access;
  - `data/`: Supabase reads and writes as TanStack Query hooks;
  - `auth/`: session and the owner gate;
  - `components/`: shared UI;
  - `pages/`: screens.

  Only `data/` and `auth/` import the Supabase client. Import across folders with `@/`.
- Database changes: migration + down script + tests + fingerprint + types + ledger. See
  [docs/MIGRATIONS.md](docs/MIGRATIONS.md).
- Keep it simple: no new dependency, abstraction or setting without a concrete need. Reuse what exists: `fetchAll`
  for lists, the query `keys`, `toast`, `errorMessage`, the `ui/` primitives, `ChartFrame` + `DataTable`, `lib/pdf`.
- Small files: the linter stops a source file at 450 lines of code. Split by section, as `pages/workout/` and
  `pages/progress/` do. Prettier formats the code (`npm run format`); do not format by hand.
- Write UI text in plain, sentence-case English ([docs/DESIGN.md](docs/DESIGN.md#writing)).

## Adding a feature

Work from the bottom layer up, one step at a time, and keep the app working after each step.

1. **Rule or data first.** If the feature needs a new column, rule or derived number, write a migration with its
   down script and database tests ([docs/MIGRATIONS.md](docs/MIGRATIONS.md#adding-a-migration)). Ask the owner
   before applying it to production. Numbers the UI shows come from a view, not from client arithmetic.
2. **Types.** Regenerate `src/lib/database.types.ts` (`npm run db:types`, or the Supabase MCP tool). Add the app type
   to `data/types.ts` (camelCase, plain numbers).
3. **Data hook** in `data/`: map rows once, page long lists with `fetchAll`, add the query key to `keys` in
   `data/queryClient.ts`, and make every mutation invalidate each key whose data it changes.
4. **Logic** in `lib/` as plain functions with unit tests beside them (`*.test.ts`).
5. **UI**: a page in `pages/` (or a folder for a large one) built from `components/` and `ui/` primitives. Add the
   route in `src/router.tsx` and, if it belongs in the navigation, `NAV` in `components/AppShell.tsx`. A screen
   that needs a large library loads on demand, like Progress.
6. **Errors**: database refusals become sentences in `lib/errors.ts` (constraint name → rule).
7. **Docs and tests**: see the definition of done.

## Definition of done

Every change, however small, comes with all of these:

- [ ] Loading, empty and error states; nothing fails silently (a failed write shows a message).
- [ ] Works at phone size (390 px) and on desktop, in light and dark mode; touch targets at least 44 px.
- [ ] Accessible: real buttons and links, labelled fields, text (not colour alone) for state.
- [ ] Demo data stays out of real numbers, and is labelled wherever it appears.
- [ ] Reports agree with the screen: if a screen with a PDF export changes, the PDF changes too.
- [ ] Tests: a bug fix has a test that failed before; new logic has unit tests; a database change has tests for
  what it allows and what it prevents; a new screen or flow gets a browser check.
- [ ] Docs: the documents the change touches ([docs/WORKFLOW.md](docs/WORKFLOW.md#which-document-to-update)), a
  line in `CHANGELOG.md` under "Unreleased", and a row in `docs/AUDIT_LEDGER.md` for a defect found or fixed.
  Documentation that no longer matches the code is a bug.

## Before you finish

```bash
npm run check                               # typecheck, lint, formatting, unit + database tests, docs check
npm run build && npm run test:browser       # production build, then the browser check on it (needs Chrome)
```

The browser check is required for any change to what a page shows or does. Then report what ran and what passed,
and anything you could not run.
