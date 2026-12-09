-- =============================================================================
-- ROLLBACK of 20261208150721_baseline_existing_schema
-- -----------------------------------------------------------------------------
-- ⚠ DESTRUCTIVE. Removes every tracker table, function, trigger and the expiry
-- cron job. It exists so throw-away environments (local, CI, preview branches)
-- can be reset to an empty database. It is NEVER part of a production rollback:
-- the baseline was never executed there (it was only registered).
--
-- Safety: refuses to run while the tracker holds any exercise, plan, workout or
-- body-weight row. Export and empty the tables deliberately first.
-- Run all later rollbacks (newest → oldest) before this one.
-- =============================================================================

do $guard$
begin
  if exists (select 1 from public.exercises)
     or exists (select 1 from public.workout_plans)
     or exists (select 1 from public.workout_sessions)
     or exists (select 1 from public.body_weight) then
    raise exception 'Refusing to roll back the baseline: the tracker still contains data';
  end if;
end
$guard$;

do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'gym-expire-stale-workouts') then
      perform cron.unschedule('gym-expire-stale-workouts');
    end if;
  end if;
end
$cron$;

-- Dropping the tables also drops their triggers, constraints and indexes.
drop table public.workout_sets;
drop table public.workout_exercises;
drop table public.workout_sessions;
drop table public.workout_plan_exercises;
drop table public.workout_plans;
drop table public.body_weight;
drop table public.tracker_settings;
drop table public.exercises;

drop function public.expire_stale_workout_sessions();
drop function public.start_workout_from_plan(bigint);
drop function public.pause_workout_session(bigint);
drop function public.resume_workout_session(bigint);
drop function public.complete_workout_session(bigint);
drop function public.cancel_workout_session(bigint);
drop function public.enforce_workout_session_duration();
drop function public.guard_workout_child_delete();
drop function public.guard_workout_child_writes();
drop function public.guard_workout_exercise_changes();
drop function public.guard_workout_session_delete();
drop function public.guard_workout_session_transition();
drop function public.reject_future_tracker_timestamps();
