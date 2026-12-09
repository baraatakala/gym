-- =============================================================================
-- ROLLBACK of 20261208183141_reporting_views
-- Drops the read-model views. No data is stored in views; nothing is lost.
-- The app's history, analytics, library and plan screens depend on these views.
-- =============================================================================
drop view public.workout_plan_overview;
drop view public.exercise_catalog;
drop view public.workout_set_log;
drop view public.workout_session_overview;
