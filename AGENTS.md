# Working in this repository

Rules for anyone changing this project: people and AI agents alike. Start with [docs/HANDOFF.md](docs/HANDOFF.md)
for the current state.

## Non-negotiable

- **Secrets.** Only the Supabase publishable key may reach the front end. Never commit `.env.local`, a secret or
  `service_role` key, or anyone's email address. The repository is public.
- **Data.** Never drop tables, delete data, weaken constraints or turn off RLS to make something easier. Destructive
  database operations need the owner's explicit approval first, with the impact written down.
- **Demo data** (`is_demo`) is never shown as real results and never mixed into real statistics.
- **Production.** Say exactly what you will do before pushing to GitHub, deploying, or changing Supabase or Vercel
  settings. Never change the database schema outside a migration.
- **Honesty.** Report a test as passed only if it ran and passed. If a tool, credential or setting is missing, say
  so; never pretend an operation happened.

## How things are done here

- Business rules live in the database (triggers, functions, views). The UI reads derived numbers from the views and
  does not re-implement them. See [docs/SYSTEM_DESIGN.md](docs/SYSTEM_DESIGN.md).
- Front-end layers: `lib/` pure logic, `data/` Supabase access, `components/` shared UI, `pages/` screens. See
  [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- Database changes: migration + down script + tests + fingerprint + types + ledger. See
  [docs/MIGRATIONS.md](docs/MIGRATIONS.md).
- Keep it simple: no new dependency, abstraction or setting without a concrete need.
- Write UI text in plain, sentence-case English ([docs/DESIGN.md](docs/DESIGN.md#writing)).

## Before you finish

```bash
npm run check          # typecheck, lint, unit + database tests, docs check
npm run build
```

For visual changes also run the browser smoke check ([docs/TESTING.md](docs/TESTING.md#browser-check)).

Update the documents your change touches ([docs/WORKFLOW.md](docs/WORKFLOW.md#which-document-to-update)) and add a
changelog line. Documentation that no longer matches the code is a bug.
