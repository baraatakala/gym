-- =============================================================================
-- 20261208183141_reporting_views
-- -----------------------------------------------------------------------------
-- Read models for the UI. All views are SECURITY INVOKER, so the caller's RLS
-- policies apply exactly as on the base tables (Supabase security checklist).
-- They hold the single definition of every derived number the app shows, so
-- React never re-implements business rules:
--   * active time = wall-clock duration − pauses (open sessions measured to now)
--   * expiry deadline + reason for open sessions (private.workout_session_deadline)
--   * volume = weight × reps for COMPLETED sets of LOADED exercises only
--     (bodyweight exercises are excluded from tonnage — AUD-18)
--   * estimated 1RM (Epley) only for loaded sets of 1–12 reps; labelled "estimated"
-- Rollback: supabase/rollbacks/20261208183141_reporting_views.down.sql
-- =============================================================================

-- One row per workout session, with live timing for open sessions.
create view public.workout_session_overview
with (security_invoker = true)
as
select
  s.id,
  s.title,
  s.status,
  s.workout_plan_id,
  s.is_demo,
  s.notes,
  s.started_at,
  s.ended_at,
  s.last_activity_at,
  s.paused_at,
  s.accumulated_pause_seconds,
  (s.started_at at time zone cfg.timezone)::date as started_on,
  greatest(
    0,
    floor(extract(epoch from (coalesce(s.ended_at, now()) - s.started_at)))::integer
      - s.accumulated_pause_seconds
      - coalesce(floor(extract(epoch from (now() - s.paused_at)))::integer, 0)
  ) as active_seconds,
  dl.expires_at,
  dl.reason as expiry_reason,
  now() as server_now,
  coalesce(agg.exercise_count, 0) as exercise_count,
  coalesce(agg.completed_exercises, 0) as completed_exercises,
  coalesce(agg.skipped_exercises, 0) as skipped_exercises,
  coalesce(agg.completed_sets, 0) as completed_sets,
  coalesce(agg.skipped_sets, 0) as skipped_sets,
  coalesce(agg.remaining_sets, 0) as remaining_sets,
  coalesce(agg.total_reps, 0) as total_reps,
  coalesce(agg.volume_kg, 0)::numeric(12,2) as volume_kg
from public.workout_sessions s
cross join public.tracker_settings cfg
left join lateral (
  select d.expires_at, d.reason
  from private.workout_session_deadline(s.started_at, s.last_activity_at, s.paused_at) d
  where s.status in ('in_progress', 'paused')
) dl on true
left join lateral (
  select
    count(distinct we.id)::integer as exercise_count,
    (count(distinct we.id) filter (where we.status = 'completed'))::integer as completed_exercises,
    (count(distinct we.id) filter (where we.status = 'skipped'))::integer as skipped_exercises,
    (count(ws.id) filter (where ws.status = 'completed'))::integer as completed_sets,
    (count(ws.id) filter (where ws.status = 'skipped'))::integer as skipped_sets,
    (count(ws.id) filter (where ws.status = 'planned'))::integer as remaining_sets,
    (coalesce(sum(ws.reps) filter (where ws.status = 'completed'), 0))::integer as total_reps,
    coalesce(sum(ws.weight_kg * ws.reps) filter (where ws.status = 'completed' and not e.is_bodyweight), 0) as volume_kg
  from public.workout_exercises we
  join public.exercises e on e.id = we.exercise_id
  left join public.workout_sets ws on ws.workout_exercise_id = we.id
  where we.session_id = s.id
) agg on true
where cfg.id = true;

comment on view public.workout_session_overview is
  'Per-session summary: active time, live expiry deadline for open sessions, set/rep/volume totals. Volume excludes bodyweight exercises.';

-- One row per set with its workout and exercise context (history + analytics).
create view public.workout_set_log
with (security_invoker = true)
as
select
  ws.id as set_id,
  ws.workout_exercise_id,
  we.session_id,
  s.title as session_title,
  s.status as session_status,
  s.is_demo,
  s.workout_plan_id,
  s.started_at as session_started_at,
  (s.started_at at time zone cfg.timezone)::date as session_date,
  we.exercise_id,
  e.name as exercise_name,
  e.primary_muscle,
  e.equipment,
  e.is_bodyweight,
  we."position" as exercise_position,
  we.status as exercise_status,
  ws.set_number,
  ws.status,
  ws.weight_kg,
  ws.reps,
  ws.performed_at,
  ws.notes,
  case
    when ws.status = 'completed' and not e.is_bodyweight then (ws.weight_kg * ws.reps)::numeric(12,2)
  end as volume_kg,
  case
    when ws.status <> 'completed' or e.is_bodyweight or ws.weight_kg <= 0 or ws.reps > 12 then null
    when ws.reps = 1 then ws.weight_kg
    else round(ws.weight_kg * (1 + ws.reps / 30.0), 1)
  end as estimated_1rm_kg
from public.workout_sets ws
join public.workout_exercises we on we.id = ws.workout_exercise_id
join public.workout_sessions s on s.id = we.session_id
join public.exercises e on e.id = we.exercise_id
cross join public.tracker_settings cfg
where cfg.id = true;

comment on view public.workout_set_log is
  'Flattened set history. volume_kg / estimated_1rm_kg are NULL for bodyweight exercises and non-completed sets.';

-- Exercise library with usage, so the UI knows whether delete is allowed.
create view public.exercise_catalog
with (security_invoker = true)
as
select
  e.id,
  e.name,
  e.primary_muscle,
  e.equipment,
  e.notes,
  e.is_active,
  e.is_bodyweight,
  e.created_at,
  (select count(*) from public.workout_plan_exercises pe where pe.exercise_id = e.id)::integer as plan_count,
  (select count(*) from public.workout_exercises we where we.exercise_id = e.id)::integer as history_count,
  (
    select max(ws.performed_at)
    from public.workout_sets ws
    join public.workout_exercises we on we.id = ws.workout_exercise_id
    join public.workout_sessions s on s.id = we.session_id
    where we.exercise_id = e.id and ws.status = 'completed' and not s.is_demo
  ) as last_performed_at
from public.exercises e;

comment on view public.exercise_catalog is
  'Exercises plus usage counts. history_count > 0 or plan_count > 0 means the exercise can only be archived.';

-- Plans with their size and last use.
create view public.workout_plan_overview
with (security_invoker = true)
as
select
  p.id,
  p.name,
  p.notes,
  p.is_active,
  p.created_at,
  (select count(*) from public.workout_plan_exercises pe where pe.workout_plan_id = p.id)::integer as exercise_count,
  (select coalesce(sum(pe.planned_sets), 0) from public.workout_plan_exercises pe where pe.workout_plan_id = p.id)::integer as planned_set_count,
  (select count(*) from public.workout_sessions s where s.workout_plan_id = p.id and not s.is_demo)::integer as session_count,
  (select max(s.started_at) from public.workout_sessions s where s.workout_plan_id = p.id and not s.is_demo) as last_started_at,
  exists (select 1 from public.workout_sessions s where s.workout_plan_id = p.id) as has_history
from public.workout_plans p;

comment on view public.workout_plan_overview is
  'Plans with exercise/set counts and last real (non-demo) use. has_history (any session, demo included) means the plan can only be archived.';
