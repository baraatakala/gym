-- =============================================================================
-- ROLLBACK of 20261210195827_timed_and_cardio_sets
-- Restores the previous schema exactly: the three views without the new columns
-- (recreated, with their previous grants), the old completed-set rule, and no
-- kind, time or distance columns.
-- It REFUSES to run while a timed or cardio exercise, or a set with a time or
-- distance, exists: dropping the columns would destroy those records. Delete them
-- first (after an export), or keep this migration and correct forward.
-- =============================================================================
do $$
begin
  if exists (select 1 from public.exercises where kind <> 'strength')
     or exists (select 1 from public.workout_sets where duration_seconds is not null or distance_km is not null) then
    raise exception 'Rollback refused: timed or cardio exercises or sets still exist, and this rollback would destroy them';
  end if;
end;
$$;

-- Views first: they read the columns dropped below. CREATE OR REPLACE cannot
-- remove columns, so they are recreated as 20261208183141_reporting_views made them.
drop view public.workout_session_overview;
drop view public.workout_set_log;
drop view public.exercise_catalog;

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

-- The grants 20261208183211_owner_security_rls gave the views: read-only for authenticated.
revoke all on table public.workout_session_overview, public.workout_set_log, public.exercise_catalog from authenticated;
grant select on table public.workout_session_overview, public.workout_set_log, public.exercise_catalog to authenticated;

-- Triggers and their functions.
drop trigger workout_sets_measure_guard on public.workout_sets;
drop function public.guard_workout_set_measure();
drop trigger exercises_kind_guard on public.exercises;
drop function public.guard_exercise_kind_change();

-- The previous completed-set rule, then the new columns.
alter table public.workout_sets
  drop constraint workout_sets_completed_complete,
  add constraint workout_sets_completed_complete
    check (status <> 'completed' or (weight_kg is not null and reps is not null and performed_at is not null)),
  drop constraint workout_sets_one_measure,
  drop constraint workout_sets_distance_range,
  drop constraint workout_sets_duration_range,
  drop column distance_km,
  drop column duration_seconds;

alter table public.exercises
  drop constraint exercises_bodyweight_strength_only,
  drop constraint exercises_kind_valid,
  drop column kind;
