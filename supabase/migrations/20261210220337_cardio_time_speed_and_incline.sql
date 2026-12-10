-- =============================================================================
-- 20261210220337_cardio_time_speed_and_incline
-- -----------------------------------------------------------------------------
-- Cardio is planned and recorded by time and machine settings, not by sets
-- (UI-26: adding a treadmill run to a plan asked for a number of sets, and
-- offered no time, speed or incline).
--
--   * workout_sets.speed_kmh (0.1 to 100 km/h) and incline_percent (0 to 40 %):
--     the treadmill's settings, optional, for cardio sets only. The measure guard
--     refuses them on strength and timed sets, and workout_sets_one_measure now
--     keeps all four cardio measures apart from weight and reps.
--   * A cardio exercise in a plan has a target time, speed and incline
--     (workout_plan_exercises.target_*, all optional) and one planned set:
--     save_workout_plan reads the targets from each item and stores one set for
--     a cardio exercise, whatever the item says. start_workout_from_plan copies
--     the targets to the workout (workout_exercises.target_*), and the app fills
--     the set in with them. Only cardio exercises carry targets (trigger
--     cardio_targets_guard on both tables).
--   * An exercise's type is also fixed while it is in a plan, because the plan's
--     targets and set count depend on it (exercises_kind_guard).
--   * Views: workout_set_log.speed_kmh is the speed entered, or else distance
--     divided by time; incline_percent and entered_speed_kmh (the speed as typed,
--     never derived, so a suggestion never invents one) are appended. workout_plan_overview
--     counts the sets of strength and timed exercises only (planned_set_count),
--     and appends cardio_count and planned_cardio_seconds.
--
-- Rollback: supabase/rollbacks/20261210220337_cardio_time_speed_and_incline.down.sql
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Speed and incline on sets
-- -----------------------------------------------------------------------------
alter table public.workout_sets
  add column speed_kmh numeric(4,1),
  add column incline_percent numeric(3,1),
  add constraint workout_sets_speed_range check (speed_kmh > 0 and speed_kmh <= 100),
  add constraint workout_sets_incline_range check (incline_percent >= 0 and incline_percent <= 40),
  drop constraint workout_sets_one_measure,
  add constraint workout_sets_one_measure
    check (num_nonnulls(weight_kg, reps) = 0 or num_nonnulls(duration_seconds, distance_km, speed_kmh, incline_percent) = 0);

comment on column public.workout_sets.speed_kmh is 'Cardio sets: the speed set on the machine, if recorded.';
comment on column public.workout_sets.incline_percent is 'Cardio sets: the incline set on the machine, if recorded.';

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

  if v_kind = 'strength' and num_nonnulls(new.duration_seconds, new.distance_km, new.speed_kmh, new.incline_percent) > 0 then
    raise exception 'A strength set records weight and reps, not a time or distance';
  elsif v_kind = 'timed' and num_nonnulls(new.weight_kg, new.reps, new.distance_km, new.speed_kmh, new.incline_percent) > 0 then
    raise exception 'A timed set records only a time';
  elsif v_kind = 'cardio' and num_nonnulls(new.weight_kg, new.reps) > 0 then
    raise exception 'A cardio set records a time and a distance, not weight or reps';
  end if;
  return new;
end;
$function$;

create or replace trigger workout_sets_measure_guard
  before insert or update of workout_exercise_id, weight_kg, reps, duration_seconds, distance_km, speed_kmh, incline_percent
  on public.workout_sets
  for each row execute function public.guard_workout_set_measure();

-- -----------------------------------------------------------------------------
-- 2. Targets for cardio in plans and workouts
-- -----------------------------------------------------------------------------
alter table public.workout_plan_exercises
  add column target_duration_seconds integer,
  add column target_speed_kmh numeric(4,1),
  add column target_incline_percent numeric(3,1),
  add constraint workout_plan_exercises_target_duration_range check (target_duration_seconds between 1 and 86400),
  add constraint workout_plan_exercises_target_speed_range check (target_speed_kmh > 0 and target_speed_kmh <= 100),
  add constraint workout_plan_exercises_target_incline_range check (target_incline_percent >= 0 and target_incline_percent <= 40);

alter table public.workout_exercises
  add column target_duration_seconds integer,
  add column target_speed_kmh numeric(4,1),
  add column target_incline_percent numeric(3,1),
  add constraint workout_exercises_target_duration_range check (target_duration_seconds between 1 and 86400),
  add constraint workout_exercises_target_speed_range check (target_speed_kmh > 0 and target_speed_kmh <= 100),
  add constraint workout_exercises_target_incline_range check (target_incline_percent >= 0 and target_incline_percent <= 40);

comment on column public.workout_plan_exercises.target_duration_seconds is 'Cardio: the time to do, in seconds, if planned.';
comment on column public.workout_exercises.target_duration_seconds is 'Cardio: the plan''s time, copied when the workout started.';

create function public.guard_cardio_targets()
returns trigger
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
begin
  if num_nonnulls(new.target_duration_seconds, new.target_speed_kmh, new.target_incline_percent) > 0
     and not exists (select 1 from public.exercises e where e.id = new.exercise_id and e.kind = 'cardio') then
    raise exception 'Only a cardio exercise has a target time, speed and incline';
  end if;
  return new;
end;
$function$;

create trigger workout_plan_exercises_cardio_targets_guard
  before insert or update of exercise_id, target_duration_seconds, target_speed_kmh, target_incline_percent
  on public.workout_plan_exercises
  for each row execute function public.guard_cardio_targets();

create trigger workout_exercises_cardio_targets_guard
  before insert or update of exercise_id, target_duration_seconds, target_speed_kmh, target_incline_percent
  on public.workout_exercises
  for each row execute function public.guard_cardio_targets();

-- Trigger functions are not RPCs (as in 20261208183211_owner_security_rls).
revoke execute on function public.guard_cardio_targets() from public, anon, authenticated;

-- An exercise in a plan keeps its type too: the plan's targets and set count depend on it.
create or replace function public.guard_exercise_kind_change()
returns trigger
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
begin
  if new.kind is distinct from old.kind then
    if exists (select 1 from public.workout_exercises we where we.exercise_id = old.id) then
      raise exception 'This exercise has been used in a workout, so its type can''t change; create a new exercise instead';
    end if;
    if exists (select 1 from public.workout_plan_exercises pe where pe.exercise_id = old.id) then
      raise exception 'This exercise is in a plan, so its type can''t change; remove it from the plan first';
    end if;
  end if;
  return new;
end;
$function$;

-- -----------------------------------------------------------------------------
-- 3. Saving a plan and starting it carry the targets
-- -----------------------------------------------------------------------------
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

  -- A cardio exercise is one planned set, done for its target time.
  insert into public.workout_plan_exercises (
    workout_plan_id, exercise_id, "position", planned_sets, notes,
    target_duration_seconds, target_speed_kmh, target_incline_percent
  )
  select v_plan_id,
         x.exercise_id,
         t.ord::integer,
         case when e.kind = 'cardio' then 1 else coalesce((t.item ->> 'planned_sets')::integer, 3) end,
         nullif(btrim(t.item ->> 'notes'), ''),
         (t.item ->> 'target_duration_seconds')::integer,
         (t.item ->> 'target_speed_kmh')::numeric,
         (t.item ->> 'target_incline_percent')::numeric
  from jsonb_array_elements(p_exercises) with ordinality as t(item, ord)
  cross join lateral (select (t.item ->> 'exercise_id')::bigint as exercise_id) x
  left join public.exercises e on e.id = x.exercise_id;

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

  insert into public.workout_exercises (
    session_id, exercise_id, "position", planned_sets, status, notes,
    target_duration_seconds, target_speed_kmh, target_incline_percent
  )
  select v_session_id, pe.exercise_id, (row_number() over (order by pe."position"))::integer,
         pe.planned_sets, 'pending', pe.notes,
         pe.target_duration_seconds, pe.target_speed_kmh, pe.target_incline_percent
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

-- -----------------------------------------------------------------------------
-- 4. Read models
-- -----------------------------------------------------------------------------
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
  (case
    when ws.status <> 'completed' then null
    when ws.speed_kmh is not null then ws.speed_kmh
    when ws.duration_seconds > 0 and ws.distance_km > 0 then round(ws.distance_km * 3600 / ws.duration_seconds, 1)
  end)::numeric as speed_kmh,
  ws.incline_percent,
  ws.speed_kmh as entered_speed_kmh
from public.workout_sets ws
join public.workout_exercises we on we.id = ws.workout_exercise_id
join public.workout_sessions s on s.id = we.session_id
join public.exercises e on e.id = we.exercise_id
cross join public.tracker_settings cfg
where cfg.id = true;

comment on view public.workout_set_log is
  'Flattened set history. volume_kg / estimated_1rm_kg are NULL for bodyweight, timed and cardio exercises and non-completed sets; speed_kmh (completed sets only) is the speed entered, or else distance / time; entered_speed_kmh is the speed as entered, for suggesting the next set.';

create or replace view public.workout_plan_overview
with (security_invoker = true)
as
select
  p.id,
  p.name,
  p.notes,
  p.is_active,
  p.created_at,
  (select count(*) from public.workout_plan_exercises pe where pe.workout_plan_id = p.id)::integer as exercise_count,
  (
    select coalesce(sum(pe.planned_sets), 0)
    from public.workout_plan_exercises pe
    join public.exercises e on e.id = pe.exercise_id
    where pe.workout_plan_id = p.id and e.kind <> 'cardio'
  )::integer as planned_set_count,
  (select count(*) from public.workout_sessions s where s.workout_plan_id = p.id and not s.is_demo)::integer as session_count,
  (select max(s.started_at) from public.workout_sessions s where s.workout_plan_id = p.id and not s.is_demo) as last_started_at,
  exists (select 1 from public.workout_sessions s where s.workout_plan_id = p.id) as has_history,
  (
    select count(*)
    from public.workout_plan_exercises pe
    join public.exercises e on e.id = pe.exercise_id
    where pe.workout_plan_id = p.id and e.kind = 'cardio'
  )::integer as cardio_count,
  (
    select coalesce(sum(pe.target_duration_seconds), 0)
    from public.workout_plan_exercises pe
    where pe.workout_plan_id = p.id
  )::integer as planned_cardio_seconds
from public.workout_plans p;

comment on view public.workout_plan_overview is
  'Plans with exercise counts, the sets of strength and timed exercises, the number and planned time of cardio exercises, and last real (non-demo) use. has_history (any session, demo included) means the plan can only be archived.';
