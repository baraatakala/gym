-- =============================================================================
-- ROLLBACK of 20261208182143_data_model_hardening
-- -----------------------------------------------------------------------------
-- Restores the pre-migration schema exactly (verified by tests/db/rollback.test.ts).
-- ⚠ Information stored ONLY in the new columns is lost:
--     workout_sessions.title, workout_sessions.is_demo, body_weight.is_demo,
--     exercises.is_bodyweight, tracker_settings.time_format.
--   The demonstration rows stay identifiable by their 'DEMO DATA ONLY' notes,
--   so re-applying the migration restores the demo flags; custom workout titles
--   and the time-format preference are NOT recoverable.
-- Requires the later rollbacks (lifecycle, views, security) to have run first:
-- their functions and views reference these columns.
-- =============================================================================

alter table public.workout_sessions drop constraint workout_sessions_workout_plan_id_fkey;
alter table public.workout_sessions
  add constraint workout_sessions_workout_plan_id_fkey
  foreign key (workout_plan_id) references public.workout_plans (id) on delete set null;

alter table public.body_weight drop constraint body_weight_weight_range;
alter table public.workout_sets drop constraint workout_sets_reps_max;
alter table public.workout_sets drop constraint workout_sets_weight_max;

drop trigger tracker_settings_touch_updated_at on public.tracker_settings;
drop function public.touch_updated_at();
alter table public.tracker_settings drop column time_format;

alter table public.exercises drop column is_bodyweight;
alter table public.workout_sessions drop column title;
alter table public.body_weight drop column is_demo;
alter table public.workout_sessions drop column is_demo;
