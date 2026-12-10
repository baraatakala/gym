-- =============================================================================
-- ROLLBACK of 20261210220337_cardio_time_speed_and_incline
-- Restores the previous schema exactly: the two views as they were (recreated,
-- with their previous grants), the previous functions and measure trigger, and
-- no speed, incline or target columns.
-- It REFUSES to run while a set has a speed or incline, or a plan or workout
-- exercise has a target: dropping the columns would destroy those records.
-- Clear them first (after an export), or keep this migration and correct forward.
-- =============================================================================
do $$
begin
  if exists (select 1 from public.workout_sets where speed_kmh is not null or incline_percent is not null)
     or exists (select 1 from public.workout_plan_exercises
                where num_nonnulls(target_duration_seconds, target_speed_kmh, target_incline_percent) > 0)
     or exists (select 1 from public.workout_exercises
                where num_nonnulls(target_duration_seconds, target_speed_kmh, target_incline_percent) > 0) then
    raise exception 'Rollback refused: sets with a speed or incline, or cardio targets, still exist, and this rollback would destroy them';
  end if;
end;
$$;

-- Views first: they read the columns dropped below. CREATE OR REPLACE cannot
-- remove columns, so they are recreated further down.
drop view public.workout_set_log;
drop view public.workout_plan_overview;

-- Targets: triggers, function, columns.
drop trigger workout_exercises_cardio_targets_guard on public.workout_exercises;
drop trigger workout_plan_exercises_cardio_targets_guard on public.workout_plan_exercises;
drop function public.guard_cardio_targets();

alter table public.workout_exercises
  drop constraint workout_exercises_target_incline_range,
  drop constraint workout_exercises_target_speed_range,
  drop constraint workout_exercises_target_duration_range,
  drop column target_incline_percent,
  drop column target_speed_kmh,
  drop column target_duration_seconds;

alter table public.workout_plan_exercises
  drop constraint workout_plan_exercises_target_incline_range,
  drop constraint workout_plan_exercises_target_speed_range,
  drop constraint workout_plan_exercises_target_duration_range,
  drop column target_incline_percent,
  drop column target_speed_kmh,
  drop column target_duration_seconds;

-- The measure guard as 20261210195827_timed_and_cardio_sets made it.
create or replace trigger workout_sets_measure_guard
  before insert or update of workout_exercise_id, weight_kg, reps, duration_seconds, distance_km on public.workout_sets
  for each row execute function public.guard_workout_set_measure();

create or replace function public.guard_workout_set_measure()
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

alter table public.workout_sets
  drop constraint workout_sets_one_measure,
  add constraint workout_sets_one_measure check (num_nonnulls(weight_kg, reps) = 0 or num_nonnulls(duration_seconds, distance_km) = 0),
  drop constraint workout_sets_incline_range,
  drop constraint workout_sets_speed_range,
  drop column incline_percent,
  drop column speed_kmh;

-- The kind guard as 20261210195827_timed_and_cardio_sets made it.
create or replace function public.guard_exercise_kind_change()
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

-- save_workout_plan and start_workout_from_plan as 20261208183116_workout_lifecycle_v2 made them.
create or replace function public.save_workout_plan(
  p_plan_id bigint,
  p_name text,
  p_notes text,
  p_exercises jsonb
)
returns bigint
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_plan_id bigint;
begin
  if p_name is null or btrim(p_name) = '' then
    raise exception 'A plan needs a name';
  end if;
  if p_exercises is null or jsonb_typeof(p_exercises) <> 'array' or jsonb_array_length(p_exercises) = 0 then
    raise exception 'A plan needs at least one exercise';
  end if;
  if (select count(distinct e ->> 'exercise_id') from jsonb_array_elements(p_exercises) e)
     <> jsonb_array_length(p_exercises) then
    raise exception 'An exercise can appear only once in a plan';
  end if;

  if p_plan_id is null then
    insert into public.workout_plans (name, notes)
    values (btrim(p_name), nullif(btrim(p_notes), ''))
    returning id into v_plan_id;
  else
    update public.workout_plans
    set name = btrim(p_name), notes = nullif(btrim(p_notes), '')
    where id = p_plan_id
    returning id into v_plan_id;

    if v_plan_id is null then
      raise exception 'Workout plan does not exist';
    end if;
  end if;

  delete from public.workout_plan_exercises where workout_plan_id = v_plan_id;

  insert into public.workout_plan_exercises (workout_plan_id, exercise_id, "position", planned_sets, notes)
  select v_plan_id,
         (t.item ->> 'exercise_id')::bigint,
         t.ord::integer,
         coalesce((t.item ->> 'planned_sets')::integer, 3),
         nullif(btrim(t.item ->> 'notes'), '')
  from jsonb_array_elements(p_exercises) with ordinality as t(item, ord);

  return v_plan_id;
end;
$function$;

create or replace function public.start_workout_from_plan(p_workout_plan_id bigint)
returns bigint
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_session_id bigint;
  v_plan public.workout_plans%rowtype;
begin
  perform public.expire_stale_workout_sessions();
  perform private.assert_no_open_workout();

  select * into v_plan from public.workout_plans where id = p_workout_plan_id;
  if not found then
    raise exception 'Workout plan does not exist';
  end if;
  if not v_plan.is_active then
    raise exception 'This workout plan is archived; restore it before starting';
  end if;
  if not exists (select 1 from public.workout_plan_exercises where workout_plan_id = p_workout_plan_id) then
    raise exception 'Add at least one exercise to the plan before starting it';
  end if;

  -- status, started_at and last_activity_at are set by the state-guard trigger.
  insert into public.workout_sessions (workout_plan_id, title)
  values (p_workout_plan_id, v_plan.name)
  returning id into v_session_id;

  insert into public.workout_exercises (session_id, exercise_id, "position", planned_sets, status, notes)
  select v_session_id, pe.exercise_id, (row_number() over (order by pe."position"))::integer,
         pe.planned_sets, 'pending', pe.notes
  from public.workout_plan_exercises pe
  where pe.workout_plan_id = p_workout_plan_id;

  insert into public.workout_sets (workout_exercise_id, set_number, status)
  select we.id, gs.set_number, 'planned'
  from public.workout_exercises we
  cross join lateral generate_series(1, we.planned_sets) as gs(set_number)
  where we.session_id = v_session_id;

  return v_session_id;
end;
$function$;

-- workout_set_log as 20261210195827_timed_and_cardio_sets made it.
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

-- workout_plan_overview as 20261208183141_reporting_views made it.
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

-- The grants 20261208183211_owner_security_rls gave the views: read-only for authenticated.
revoke all on table public.workout_set_log, public.workout_plan_overview from authenticated;
grant select on table public.workout_set_log, public.workout_plan_overview to authenticated;
