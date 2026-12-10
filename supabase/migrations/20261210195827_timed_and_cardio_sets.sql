-- =============================================================================
-- 20261210195827_timed_and_cardio_sets
-- -----------------------------------------------------------------------------
-- Timed and cardio exercises. Until now every set was weight × reps.
--
--   * exercises.kind: 'strength' (weight × reps, as before), 'timed' (a hold,
--     such as a plank: time only) or 'cardio' (time, plus distance when the
--     machine shows one). Existing exercises become 'strength'. "Bodyweight"
--     applies to strength exercises only. Once an exercise has been used in a
--     workout its kind is fixed, so its old sets always match it.
--   * workout_sets.duration_seconds (1 s to 24 h) and distance_km (to the metre,
--     up to 1,000 km).
--   * A set records only its exercise's measure (trigger workout_sets_measure_guard):
--     strength sets weight and reps; timed sets a time; cardio sets a time and an
--     optional distance. A set never holds both weight/reps and time/distance.
--   * workout_sets_completed_complete now reads "a completed set has weight and
--     reps, or a time". With the trigger this keeps the strength rule exactly as
--     strict as before (a strength set cannot carry a time), and adds the same
--     rule for timed and cardio sets. tests/db/timed-cardio.test.ts proves both.
--     A check constraint cannot see the exercise, so with triggers switched off
--     (session_replication_role = replica) only the constraints apply: a set
--     still needs a measure to be completed and still cannot mix the two.
--   * Views, new columns appended: workout_set_log gains exercise_kind,
--     duration_seconds, distance_km and speed_kmh (completed sets with a
--     distance); workout_session_overview gains timed_seconds and distance_km
--     (completed sets); exercise_catalog gains kind.
--
-- Rollback: supabase/rollbacks/20261210195827_timed_and_cardio_sets.down.sql
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Exercise kind
-- -----------------------------------------------------------------------------
alter table public.exercises
  add column kind text not null default 'strength',
  add constraint exercises_kind_valid check (kind in ('strength', 'timed', 'cardio')),
  add constraint exercises_bodyweight_strength_only check (kind = 'strength' or not is_bodyweight);

comment on column public.exercises.kind is
  'strength: weight × reps; timed: a hold, time only; cardio: time and optional distance. Fixed once the exercise is used in a workout.';

create function public.guard_exercise_kind_change()
returns trigger
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
begin
  if new.kind is distinct from old.kind
     and exists (select 1 from public.workout_exercises we where we.exercise_id = old.id) then
    raise exception 'This exercise has been used in a workout, so its type can''t change; create a new exercise instead';
  end if;
  return new;
end;
$function$;

create trigger exercises_kind_guard
  before update of kind on public.exercises
  for each row execute function public.guard_exercise_kind_change();

-- -----------------------------------------------------------------------------
-- 2. Time and distance on sets
-- -----------------------------------------------------------------------------
alter table public.workout_sets
  add column duration_seconds integer,
  add column distance_km numeric(7,3),
  add constraint workout_sets_duration_range check (duration_seconds between 1 and 86400),
  add constraint workout_sets_distance_range check (distance_km > 0 and distance_km <= 1000),
  add constraint workout_sets_one_measure check (num_nonnulls(weight_kg, reps) = 0 or num_nonnulls(duration_seconds, distance_km) = 0),
  drop constraint workout_sets_completed_complete,
  add constraint workout_sets_completed_complete
    check (status <> 'completed' or (performed_at is not null and ((weight_kg is not null and reps is not null) or duration_seconds is not null)));

comment on column public.workout_sets.duration_seconds is 'Timed and cardio sets: the time, in seconds.';
comment on column public.workout_sets.distance_km is 'Cardio sets: the distance, if the machine shows one.';

-- The set must record its exercise's measure, whatever the status.
create function public.guard_workout_set_measure()
returns trigger
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_kind text;
begin
  select e.kind into v_kind
  from public.workout_exercises we
  join public.exercises e on e.id = we.exercise_id
  where we.id = new.workout_exercise_id;

  if v_kind = 'strength' and num_nonnulls(new.duration_seconds, new.distance_km) > 0 then
    raise exception 'A strength set records weight and reps, not a time or distance';
  elsif v_kind = 'timed' and num_nonnulls(new.weight_kg, new.reps, new.distance_km) > 0 then
    raise exception 'A timed set records only a time';
  elsif v_kind = 'cardio' and num_nonnulls(new.weight_kg, new.reps) > 0 then
    raise exception 'A cardio set records a time and a distance, not weight or reps';
  end if;
  return new;
end;
$function$;

create trigger workout_sets_measure_guard
  before insert or update of workout_exercise_id, weight_kg, reps, duration_seconds, distance_km on public.workout_sets
  for each row execute function public.guard_workout_set_measure();

-- Trigger functions are not RPCs (as in 20261208183211_owner_security_rls).
revoke execute on function public.guard_exercise_kind_change(), public.guard_workout_set_measure() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Read models: the same views with the new columns appended
-- -----------------------------------------------------------------------------
create or replace view public.workout_session_overview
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
  coalesce(agg.volume_kg, 0)::numeric(12,2) as volume_kg,
  coalesce(agg.timed_seconds, 0) as timed_seconds,
  coalesce(agg.distance_km, 0)::numeric(10,3) as distance_km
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
    coalesce(sum(ws.weight_kg * ws.reps) filter (where ws.status = 'completed' and not e.is_bodyweight), 0) as volume_kg,
    (coalesce(sum(ws.duration_seconds) filter (where ws.status = 'completed'), 0))::integer as timed_seconds,
    coalesce(sum(ws.distance_km) filter (where ws.status = 'completed'), 0) as distance_km
  from public.workout_exercises we
  join public.exercises e on e.id = we.exercise_id
  left join public.workout_sets ws on ws.workout_exercise_id = we.id
  where we.session_id = s.id
) agg on true
where cfg.id = true;

comment on view public.workout_session_overview is
  'Per-session summary: active time, live expiry deadline for open sessions, set/rep/volume totals, and the time and distance of timed and cardio sets. Volume excludes bodyweight exercises.';

create or replace view public.workout_set_log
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
  end as estimated_1rm_kg,
  e.kind as exercise_kind,
  ws.duration_seconds,
  ws.distance_km,
  case
    when ws.status = 'completed' and ws.duration_seconds > 0 and ws.distance_km > 0
      then round(ws.distance_km * 3600 / ws.duration_seconds, 1)
  end as speed_kmh
from public.workout_sets ws
join public.workout_exercises we on we.id = ws.workout_exercise_id
join public.workout_sessions s on s.id = we.session_id
join public.exercises e on e.id = we.exercise_id
cross join public.tracker_settings cfg
where cfg.id = true;

comment on view public.workout_set_log is
  'Flattened set history. volume_kg / estimated_1rm_kg are NULL for bodyweight, timed and cardio exercises and non-completed sets; speed_kmh only for completed sets with a time and distance.';

create or replace view public.exercise_catalog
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
  ) as last_performed_at,
  e.kind
from public.exercises e;

comment on view public.exercise_catalog is
  'Exercises plus usage counts. history_count > 0 or plan_count > 0 means the exercise can only be archived; history_count > 0 also fixes its kind.';
