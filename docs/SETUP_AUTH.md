# Sign-in setup

The tracker has exactly one user, the owner. Nobody can sign up. Setting this up takes about five minutes in the
Supabase dashboard of project `ehbwuqtkzwloffvbebco`, plus one SQL statement.

Until these steps are done, the app opens to the sign-in screen and nobody can get past it. That is safe: the
database admits no one.

## 1. Turn off sign-ups and anonymous sign-ins

Dashboard → **Authentication** → **Sign In / Providers**:

- **Allow new users to sign up**: off.
- **Allow anonymous sign-ins**: off.
- **Email** provider: on (the app signs in with email and password).

Even with sign-ups on, a new account could read nothing (RLS admits only the registered owner), but there is no
reason to let anyone create accounts.

## 2. Create the owner account

Dashboard → **Authentication** → **Users** → **Add user** → **Create new user**:

- Email: the owner's address.
- Password: a long, unique password (a password manager's).
- **Auto Confirm User**: on, so no confirmation email is needed.

## 3. Register the owner

Run in the SQL editor (or with the Supabase MCP `execute_sql` tool), using the same email:

```sql
insert into private.app_owner (user_id)
select id from auth.users where email = 'owner@example.com';

-- Check: exactly one row
select o.user_id, u.email from private.app_owner o join auth.users u on u.id = o.user_id;
```

The table accepts one row only. Keep the owner's email out of the repository: this statement is run, not committed.

## 4. URL configuration

Dashboard → **Authentication** → **URL Configuration**:

- **Site URL**: the production address of the app, <https://gym-two-omega-44.vercel.app> (or your own domain later).
- **Redirect URLs**: the same address, and `http://localhost:5173` for local development.

Password sign-in does not use redirects, but emails sent by Supabase (for example a password recovery link) point
to the Site URL, so it must not stay at `localhost:3000`.

## 5. Check

1. Open the app and sign in with the owner's email and password. Today should load; Exercises and Plans show the
   catalogue (on a fresh setup: the six seeded exercises and the Back + Biceps plan).
2. Optional: create a second user in the dashboard and sign in with it. The app must say "This account can't open
   the tracker" and show no data. Delete that user afterwards.

## Changing the owner or the password

- **New password**: Dashboard → Authentication → Users → the owner → set a new password. The app has no
  password-reset screen of its own.
- **Different owner account**: in one transaction, replace the row:

  ```sql
  begin;
  delete from private.app_owner;
  insert into private.app_owner (user_id) select id from auth.users where email = 'new-owner@example.com';
  commit;
  ```

- Deleting the owner's auth user also removes the registration (foreign key with `on delete cascade`).

## What protects the data

| Layer | Setting |
|---|---|
| Accounts | Sign-ups and anonymous sign-ins off; the owner is created by hand. |
| Database | RLS on every table; every policy requires `private.is_owner()`; `anon` has no privileges. See [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md#security-model). |
| App | Publishable key only (`.env.local` locally, the hosting project's environment variables in production). The app refuses to start with a secret key. |

Local development with the Supabase CLI uses `supabase/config.toml`, which already has sign-ups and anonymous
sign-ins off and a 10-character minimum password.
