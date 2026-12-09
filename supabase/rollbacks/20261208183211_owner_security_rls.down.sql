-- =============================================================================
-- ROLLBACK of 20261208183211_owner_security_rls
-- -----------------------------------------------------------------------------
-- Restores the pre-migration privilege model EXACTLY (verified by
-- tests/db/rollback.test.ts): RLS stays enabled but with NO policies, so the
-- browser app can no longer read anything, and Supabase's default grants return.
-- ⚠ Removes the owner registration (private.app_owner). Re-register after re-applying.
-- Run order: rollbacks are applied newest → oldest.
-- =============================================================================

drop policy owner_select on public.exercises;
drop policy owner_insert on public.exercises;
drop policy owner_update on public.exercises;
drop policy owner_delete on public.exercises;
drop policy owner_select on public.workout_plans;
drop policy owner_insert on public.workout_plans;
drop policy owner_update on public.workout_plans;
drop policy owner_delete on public.workout_plans;
drop policy owner_select on public.workout_plan_exercises;
drop policy owner_insert on public.workout_plan_exercises;
drop policy owner_update on public.workout_plan_exercises;
drop policy owner_delete on public.workout_plan_exercises;
drop policy owner_select on public.workout_sessions;
drop policy owner_insert on public.workout_sessions;
drop policy owner_update on public.workout_sessions;
drop policy owner_delete on public.workout_sessions;
drop policy owner_select on public.workout_exercises;
drop policy owner_insert on public.workout_exercises;
drop policy owner_update on public.workout_exercises;
drop policy owner_delete on public.workout_exercises;
drop policy owner_select on public.workout_sets;
drop policy owner_insert on public.workout_sets;
drop policy owner_update on public.workout_sets;
drop policy owner_delete on public.workout_sets;
drop policy owner_select on public.body_weight;
drop policy owner_insert on public.body_weight;
drop policy owner_update on public.body_weight;
drop policy owner_delete on public.body_weight;
drop policy owner_select on public.tracker_settings;
drop policy owner_update on public.tracker_settings;

-- Supabase default grants (as they were before the migration).
revoke update (time_format) on table public.tracker_settings from authenticated;
grant all on all tables in schema public to anon, authenticated;
grant all on all sequences in schema public to anon;
alter default privileges in schema public grant all on tables to anon;
alter default privileges in schema public grant all on sequences to anon;
alter default privileges in schema public grant all on functions to anon;

-- Trigger functions were executable by everyone (Postgres default).
grant execute on function
  public.enforce_workout_session_duration(),
  public.guard_workout_child_delete(),
  public.guard_workout_child_writes(),
  public.guard_workout_exercise_changes(),
  public.guard_workout_session_delete(),
  public.guard_workout_session_transition(),
  public.reject_future_tracker_timestamps()
to public, anon, authenticated;
grant execute on function
  public.sync_workout_exercise_status(),
  public.touch_updated_at()
to authenticated;

drop function public.is_tracker_owner();
drop function private.is_owner();
drop table private.app_owner;
