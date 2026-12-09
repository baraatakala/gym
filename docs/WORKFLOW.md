# Workflow

How changes are made, checked, documented and released.

## Daily loop

```bash
npm ci                       # once, or after package.json changes
npm run dev                  # http://localhost:5173, against the Supabase project in .env.local
npm run test:watch           # in a second terminal while working on logic
npm run format               # format the code (Prettier); editors can do it on save
npm run check                # before every commit: typecheck, lint, formatting, all tests, docs check
```

`.env.local` points the dev server at the production project (there is no separate staging project). That is safe
for reading, but anything you record while signed in as the owner is real data, and a finished workout cannot be
deleted (only one with nothing in it). Try risky flows in the tests or the browser smoke check instead.

## Making a change

1. Branch from `main`: `git switch -c <short-topic>`.
2. Make the change in the right layer ([ARCHITECTURE.md](ARCHITECTURE.md#layers)): logic in `lib/` with a test, data
   access in `data/`, UI in `components/` or `pages/`. A new feature follows
   [AGENTS.md](../AGENTS.md#adding-a-feature) and its definition of done.
3. Check it on a phone-sized window and in dark mode. For any change to a page, run the browser smoke check
   (`npm run build && npm run test:browser`, [TESTING.md](TESTING.md#browser-check)) and look at the screenshots.
4. Update the documents the change touches (table below) and add a line to [CHANGELOG.md](../CHANGELOG.md) under
   "Unreleased".
5. `npm run check` must pass. Commit with a message that says what changed and why.
6. Push and open a pull request. CI (`.github/workflows/ci.yml`) runs the same checks plus the production build.
   Merge when it is green.

### Which document to update

| You changed | Update |
|---|---|
| Anything user-visible | `CHANGELOG.md`; `README.md` if a feature was added or removed |
| The database | `docs/MIGRATIONS.md` ledger, the live fingerprint, `src/lib/database.types.ts`; `docs/SYSTEM_DESIGN.md` if a rule changed |
| A defect found or fixed | `docs/AUDIT_LEDGER.md` (new ID, never reuse one) |
| Layers, data flow, conventions | `docs/ARCHITECTURE.md` |
| Colours, type, components, charts | `docs/DESIGN.md` |
| Tests or how to run them | `docs/TESTING.md` |
| Auth or hosting configuration | `docs/SETUP_AUTH.md`, `docs/HANDOFF.md`; `docs/WORKFLOW.md` (Releasing) |
| Lint, format or test tooling | `docs/ARCHITECTURE.md` (conventions), `docs/TESTING.md`, `AGENTS.md` if a rule changed |
| What is open, done or next | `docs/HANDOFF.md` |

`npm run docs:check` catches the mechanical part: broken links between documents, a migration without a down
script or a ledger row, a finding ID (AUD, UI, ENG) used in code but missing from the ledger, and a `docs/` file
that code refers to but that does not exist. It cannot tell whether the prose is still true. That part is on you.

## Changing the database

Follow [MIGRATIONS.md](MIGRATIONS.md#adding-a-migration). In short: migration + down script + tests, apply to
production, refresh the live fingerprint, regenerate types, update the ledger.

Never change production by hand in the dashboard. Never drop, delete or loosen anything without the owner's approval.

## Releasing

The app is hosted on Vercel (project `gym`, team "baraatakala's projects") from the GitHub repository
`baraatakala/gym`.

- **Production URL**: <https://gym-two-omega-44.vercel.app>. It is the only public address; the team, branch and
  per-deployment addresses (`*-baraatakalas-projects.vercel.app`) ask for a Vercel sign-in (Vercel's standard
  deployment protection).
- **Production**: every push to `main` builds and deploys. Vercel runs `npm run build` on Node.js 22, the major
  version CI tests on (`engines` in `package.json` is `>=22.13 <23`; without the upper bound Vercel ignores the
  project setting and builds on its newest major), and serves `dist/` (`vercel.json`).
- **Previews**: every pull request gets its own preview URL. Previews use the same Supabase project, so treat them
  like production.
- **Environment variables** (Vercel → Project → Settings → Environment Variables), for Production and Preview:
  - `VITE_SUPABASE_URL` = `https://ehbwuqtkzwloffvbebco.supabase.co`
  - `VITE_SUPABASE_PUBLISHABLE_KEY` = the publishable key (Supabase → Project Settings → API Keys). Never the secret
    key.

  They are compiled into the bundle, so a change needs a new deployment.
- **Security headers** come from `vercel.json`, including a Content Security Policy. Its `connect-src` names the
  Supabase project's address: if `VITE_SUPABASE_URL` ever changes, change it there too, or every request to
  Supabase is blocked. The browser check runs every page under this policy.

Before a release, move the "Unreleased" entries of [CHANGELOG.md](../CHANGELOG.md) under a new version and set the
same `version` in `package.json` (`npm version <x.y.z> --no-git-tag-version`): a minor version for new features, a
patch version for fixes only.

After a release:

1. Open the production URL on a phone and sign in.
2. Open Today and the running workout if there is one; open History and Progress.
3. Optionally run the browser check against it: `npm run test:browser -- https://gym-two-omega-44.vercel.app`.
4. If something is wrong, roll back in Vercel (Deployments → the previous production deployment → **Promote** /
   **Instant Rollback**), then fix forward on a branch.

Database migrations are released separately and first: a front end that needs a new column must not go live before
the migration that adds it.

## Housekeeping

- Dependencies are pinned to exact versions. Update deliberately (`npm outdated`, then one group at a time), run
  `npm run check` and the browser smoke check, and note it in the changelog.
- Regenerate the app icons after changing the mark: `node scripts/generate-icons.mjs`.
- The Supabase CLI is a dev dependency (`npx supabase`). Sign it in once per machine with `npx supabase login` before
  `npm run db:types`.
- Review the Supabase advisors now and then (Dashboard → Advisors). Accepted notices are listed in
  [AUDIT_LEDGER.md](AUDIT_LEDGER.md#accepted-advisor-notices).
