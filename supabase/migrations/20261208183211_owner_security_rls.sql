-- =============================================================================
-- 20261208183211_owner_security_rls
-- -----------------------------------------------------------------------------
-- Single-owner security model (AUD-01, AUD-02):
--   * private.app_owner holds the ONE auth user allowed to use the tracker.
--     Any other signed-in user (including anonymous sign-ins, should they ever
--     be enabled) is authenticated but NOT authorised and sees nothing.
--   * private.is_owner() is the only SECURITY DEFINER function; it lives in the
--     unexposed `private` schema and checks auth.uid() itself.
--   * Every public table gets explicit owner-only RLS policies per command.
--   * anon loses every privilege; authenticated keeps only what the app needs
--     (no TRUNCATE / TRIGGER / REFERENCES — TRUNCATE bypasses RLS and triggers).
--   * workout_sessions can only be deleted while empty (guard_workout_session_delete);
--     tracker_settings only allows changing the time_format display preference.
-- After applying: register the owner (docs/SETUP_AUTH.md):
--   insert into private.app_owner (user_id)
--   select id from auth.users where email = '<owner email>';
-- Rollback: supabase/rollbacks/20261208183211_owner_security_rls.down.sql
-- =============================================================================

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 1. Owner allow-list (exactly one row)
-- -----------------------------------------------------------------------------
create table private.app_owner (
  user_id uuid not null,
  singleton boolean not null default true,
  created_at timestamptz not null default now(),
  constraint app_owner_pkey primary key (user_id),
  constraint app_owner_single_owner unique (singleton),
  constraint app_owner_singleton_check check (singleton),
  constraint app_owner_user_id_fkey foreign key (user_id) references auth.users (id) on delete cascade
);
comment on table private.app_owner is
  'The single Supabase Auth user allowed to use the tracker. Managed with SQL only (never through the API).';

alter table private.app_owner enable row level security;
revoke all on table private.app_owner from public, anon, authenticated;

create or replace function private.is_owner()
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select exists (
    select 1 from private.app_owner o
    where o.user_id = (select auth.uid())
  )
$function$;
revoke all on function private.is_owner() from public, anon;
grant execute on function private.is_owner() to authenticated, service_role;

-- Lets the app tell "signed in but not the owner" apart from "empty tracker".
create or replace function public.is_tracker_owner()
returns boolean
language sql
stable
set search_path to ''
as $function$
  select private.is_owner()
$function$;
revoke all on function public.is_tracker_owner() from public, anon;
grant execute on function public.is_tracker_owner() to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. Table privileges: least privilege for the API roles
-- -----------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke all on all tables in schema public from authenticated;

-- Row-level rules (lifecycle, immutability, delete guards) live in the triggers.
grant select, insert, update, delete on table
  public.exercises,
  public.workout_plans,
  public.workout_plan_exercises,
  public.workout_sessions,
  public.workout_exercises,
  public.workout_sets,
  public.body_weight
to authenticated;

-- Settings are read-only except for the display preference.
grant select on table public.tracker_settings to authenticated;
grant update (time_format) on table public.tracker_settings to authenticated;

-- Read models (views are security_invoker, so RLS applies underneath).
grant select on table
  public.workout_session_overview,
  public.workout_set_log,
  public.exercise_catalog,
  public.workout_plan_overview
to authenticated;

-- Future objects in public: never exposed to anon by default.
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke all on functions from anon;

-- Functions: nothing is callable by anon; trigger functions are not RPCs.
revoke execute on all functions in schema public from public, anon;
revoke execute on function
  public.enforce_workout_session_duration(),
  public.guard_workout_child_delete(),
  public.guard_workout_child_writes(),
  public.guard_workout_exercise_changes(),
  public.guard_workout_session_delete(),
  public.guard_workout_session_transition(),
  public.reject_future_tracker_timestamps(),
  public.sync_workout_exercise_status(),
  public.touch_updated_at()
from authenticated;

-- -----------------------------------------------------------------------------
-- 3. Owner-only RLS policies (one per command; (select …) is evaluated once)
-- -----------------------------------------------------------------------------
create policy owner_select on public.exercises for select to authenticated
  using ((select private.is_owner()));
create policy owner_insert on public.exercises for insert to authenticated
  with check ((select private.is_owner()));
create policy owner_update on public.exercises for update to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));
create policy owner_delete on public.exercises for delete to authenticated
  using ((select private.is_owner()));

create policy owner_select on public.workout_plans for select to authenticated
  using ((select private.is_owner()));
create policy owner_insert on public.workout_plans for insert to authenticated
  with check ((select private.is_owner()));
create policy owner_update on public.workout_plans for update to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));
create policy owner_delete on public.workout_plans for delete to authenticated
  using ((select private.is_owner()));

create policy owner_select on public.workout_plan_exercises for select to authenticated
  using ((select private.is_owner()));
create policy owner_insert on public.workout_plan_exercises for insert to authenticated
  with check ((select private.is_owner()));
create policy owner_update on public.workout_plan_exercises for update to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));
create policy owner_delete on public.workout_plan_exercises for delete to authenticated
  using ((select private.is_owner()));

create policy owner_select on public.workout_sessions for select to authenticated
  using ((select private.is_owner()));
create policy owner_insert on public.workout_sessions for insert to authenticated
  with check ((select private.is_owner()));
create policy owner_update on public.workout_sessions for update to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));
create policy owner_delete on public.workout_sessions for delete to authenticated
  using ((select private.is_owner()));

create policy owner_select on public.workout_exercises for select to authenticated
  using ((select private.is_owner()));
create policy owner_insert on public.workout_exercises for insert to authenticated
  with check ((select private.is_owner()));
create policy owner_update on public.workout_exercises for update to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));
create policy owner_delete on public.workout_exercises for delete to authenticated
  using ((select private.is_owner()));

create policy owner_select on public.workout_sets for select to authenticated
  using ((select private.is_owner()));
create policy owner_insert on public.workout_sets for insert to authenticated
  with check ((select private.is_owner()));
create policy owner_update on public.workout_sets for update to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));
create policy owner_delete on public.workout_sets for delete to authenticated
  using ((select private.is_owner()));

create policy owner_select on public.body_weight for select to authenticated
  using ((select private.is_owner()));
create policy owner_insert on public.body_weight for insert to authenticated
  with check ((select private.is_owner()));
create policy owner_update on public.body_weight for update to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));
create policy owner_delete on public.body_weight for delete to authenticated
  using ((select private.is_owner()));

create policy owner_select on public.tracker_settings for select to authenticated
  using ((select private.is_owner()));
create policy owner_update on public.tracker_settings for update to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));
