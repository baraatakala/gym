-- =============================================================================
-- 20261209082029_close_sign_ups_once_owned
-- -----------------------------------------------------------------------------
-- Once the tracker has its owner, the database refuses every new Supabase Auth
-- account: sign-up, invitation, anonymous sign-in, or a user added in the
-- dashboard. AUD-21 in docs/AUDIT_LEDGER.md.
--
-- Before, only the project setting "Allow new users to sign up" kept strangers
-- out of auth.users, and it was on: anyone with the public key could create an
-- account. Such an account could read and change nothing (owner-only RLS,
-- AUD-01), but it filled auth.users, could make Supabase send emails, and would
-- be a foothold if a policy ever went wrong. The rule now lives in the
-- database, so it holds whatever that setting says.
--
-- While no owner is registered (a fresh project), accounts can still be made,
-- so the owner's own account can be created first (docs/SETUP_AUTH.md). To add
-- an account on purpose later: run the down script, add it, apply this again.
--
-- Supabase Auth inserts as supabase_auth_admin, which cannot read
-- private.app_owner. The trigger function is therefore SECURITY DEFINER (owned
-- by the owner of app_owner), with an empty search_path and no EXECUTE grant: a
-- trigger function needs none to fire, and it cannot be called directly.
-- Supabase lets postgres create and drop triggers on auth.users
-- (supautils.drop_trigger_grants). Existing accounts are not touched: signing
-- in and changing a password update auth.users, they do not insert.
-- Rollback: supabase/rollbacks/20261209082029_close_sign_ups_once_owned.down.sql
-- =============================================================================

create function private.refuse_new_accounts()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if exists (select 1 from private.app_owner) then
    raise exception 'New accounts are closed: this tracker already has its owner'
      using errcode = 'insufficient_privilege',
            hint = 'To add an account on purpose, see docs/SETUP_AUTH.md.';
  end if;
  return new;
end;
$function$;

comment on function private.refuse_new_accounts() is
  'Trigger on auth.users: once private.app_owner holds the owner, no new account can be created (AUD-21).';

revoke all on function private.refuse_new_accounts() from public, anon, authenticated, service_role;

create trigger refuse_new_accounts
before insert on auth.users
for each row execute function private.refuse_new_accounts();
