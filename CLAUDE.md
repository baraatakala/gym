@AGENTS.md

## Notes for Claude Code

- A request to add or change a feature means: follow "Adding a feature" and finish with every item of the
  "Definition of done" above. Say which items do not apply, and why.
- Check the current state in production with the Supabase and Vercel connectors when they are available, read-only
  (advisors, logs, `list_migrations`, deployments). Use `apply_migration` only as `docs/MIGRATIONS.md` describes,
  after the owner has approved the change.
- The browser check serves `dist/` itself. Do not leave a dev or preview server running in the background: the
  machine has little memory.
- Commit only when asked, on a branch unless told otherwise. Pushing to `main` deploys to production.
