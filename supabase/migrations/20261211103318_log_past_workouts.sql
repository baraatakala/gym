-- =============================================================================
-- 20261211103318_log_past_workouts
-- -----------------------------------------------------------------------------
-- A workout done without the app at hand can be logged afterwards (UI-24). Until
-- now every workout started "now" (AUD-06), so the owner's leg workout of
-- 2026-12-09 needed three data corrections in production (ENG-06).
--
--   * workout_sessions.logged_afterwards marks a workout typed in after the fact.
--     Its sets carry the workout's end as their time: when each set was done is
--     not known, and the app does not show it.
--   * log_past_workout(title, plan, start, end, notes, exercises) saves one, closed
--     (completed), in a single transaction. The rules a live workout meets apply:
--     it has ended, it lasts at most max_session_minutes, it ends by midnight of
--     the day it started, it overlaps no other workout, every exercise exists, is
--     not archived and has at least one set, and each set records its exercise's
--     measure (the existing constraints and guards check the values).
--   * The guards let exactly that insert through, and then writes to that one
--     workout, while the function runs: it sets gym.past_workout for the rest of
--     its transaction only ('new' for the insert, then the new workout's id) and
--     clears it before it returns. The Data API cannot set it; every other insert
--     still starts now and in progress, and nothing else can write to a closed
--     workout.
--   * A logged workout is closed like any finished workout: only its title and
--     notes can change. It can be deleted, so a mistake in it is corrected by
--     logging it again; a workout recorded live with a done set still cannot be.
--   * workout_session_overview gains logged_afterwards (appended).
--
-- No stored row changes.
-- Rollback: supabase/rollbacks/20261211103318_log_past_workouts.down.sql
-- =============================================================================

alter table public.workout_sessions add column logged_afterwards boolean not null default false;

comment on column public.workout_sessions.logged_afterwards is
  'True for a workout logged after the fact (log_past_workout). Its sets carry the workout''s end as their time.';

-- -----------------------------------------------------------------------------
-- 1. The marker log_past_workout sets for its own transaction
-- -----------------------------------------------------------------------------
create function private.past_workout_being_logged()
returns text
language sql
stable
set search_path to 'pg_catalog', 'public'
as $function$
  select nullif(current_setting('gym.past_workout', true), '')
$function$;

revoke all on function private.past_workout_being_logged() from public;
grant execute on function private.past_workout_being_logged() to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. Guards: the insert of a logged workout, and its exercises and sets
-- -----------------------------------------------------------------------------
create or replace function public.guard_workout_session_transition()
returns trigger
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_now timestamptz := clock_timestamp();
  v_expires_at timestamptz;
  v_is_stale boolean;
  v_ended_at timestamptz;
begin
  if tg_op = 'INSERT' then
    -- A past workout typed in afterwards: only log_past_workout inserts one, closed, with
    -- the start and end it was given (UI-24).
    if private.past_workout_being_logged() = 'new' then
      if new.status is distinct from 'completed' or new.is_demo then
        raise exception 'A logged workout is saved as completed';
      end if;
      new.logged_afterwards := true;
      new.last_activity_at := new.ended_at;
      new.paused_at := null;
      new.accumulated_pause_seconds := 0;
      return new;
    end if;

    -- Every other workout starts now and in progress. Timing is server-owned.
    if new.status is distinct from 'in_progress' then
      raise exception 'A workout must start in progress (use start_workout_from_plan or start_empty_workout)';
    end if;
    if new.is_demo then
      raise exception 'Demonstration workouts cannot be created through the app';
    end if;
    new.started_at := v_now;
    new.last_activity_at := v_now;
    new.ended_at := null;
    new.paused_at := null;
    new.accumulated_pause_seconds := 0;
    new.logged_afterwards := false;
    return new;
  end if;

  -- Closed sessions are history: only the title and free-text notes may be edited.
  if old.status in ('completed', 'expired', 'cancelled') then
    if new.status is distinct from old.status then
      raise exception 'A closed workout session cannot change status';
    end if;
    if (to_jsonb(new) - array['notes', 'title']) is distinct from (to_jsonb(old) - array['notes', 'title']) then
      raise exception 'A closed workout cannot be changed; only its title and notes can be edited';
    end if;
    return new;
  end if;

  select d.expires_at into v_expires_at
  from private.workout_session_deadline(old.started_at, old.last_activity_at, old.paused_at) d;
  v_is_stale := v_now >= v_expires_at;

  -- Open session without a status change: title, notes and the activity stamp only.
  if new.status is not distinct from old.status then
    if (to_jsonb(new) - array['notes', 'title', 'last_activity_at'])
       is distinct from (to_jsonb(old) - array['notes', 'title', 'last_activity_at']) then
      raise exception 'Workout timing is managed by the database; use the pause, resume, complete or cancel functions';
    end if;
    if new.last_activity_at < old.last_activity_at then
      raise exception 'Workout activity time cannot move backwards';
    end if;
    if v_is_stale then
      raise exception 'This workout has expired; it can no longer be changed';
    end if;
    return new;
  end if;

  -- Status transitions. Callers may only supply the status; timing is computed here.
  if (to_jsonb(new) - array['status', 'notes', 'title', 'ended_at', 'paused_at', 'accumulated_pause_seconds', 'last_activity_at'])
     is distinct from (to_jsonb(old) - array['status', 'notes', 'title', 'ended_at', 'paused_at', 'accumulated_pause_seconds', 'last_activity_at']) then
    raise exception 'Only the status can change during a workout transition';
  end if;

  if old.status = 'in_progress' and new.status not in ('paused', 'completed', 'cancelled', 'expired') then
    raise exception 'Invalid workout session transition from in_progress to %', new.status;
  end if;

  if old.status = 'paused' and new.status not in ('in_progress', 'expired', 'cancelled') then
    raise exception 'Invalid workout session transition from paused to %', new.status;
  end if;

  if new.status <> 'expired' and v_is_stale then
    raise exception 'This workout has expired; it cannot be paused, resumed, completed or cancelled';
  end if;

  if new.status = 'expired' then
    if not v_is_stale then
      raise exception 'A workout cannot be marked expired before a configured expiry limit is reached';
    end if;
    -- The session ends at the moment the first limit was reached, not when the job ran.
    v_ended_at := greatest(old.started_at + interval '1 second', v_expires_at);
    new.ended_at := v_ended_at;
    new.accumulated_pause_seconds := old.accumulated_pause_seconds
      + case when old.paused_at is not null
          then greatest(0, floor(extract(epoch from (v_ended_at - old.paused_at)))::integer)
          else 0 end;
    new.paused_at := null;
    new.last_activity_at := old.last_activity_at;
  elsif new.status = 'paused' then
    new.paused_at := v_now;
    new.last_activity_at := v_now;
    new.ended_at := null;
    new.accumulated_pause_seconds := old.accumulated_pause_seconds;
  elsif new.status = 'in_progress' then
    new.accumulated_pause_seconds := old.accumulated_pause_seconds
      + greatest(0, floor(extract(epoch from (v_now - old.paused_at)))::integer);
    new.paused_at := null;
    new.last_activity_at := v_now;
    new.ended_at := null;
  elsif new.status = 'completed' then
    if not exists (select 1 from public.workout_exercises we where we.session_id = new.id) then
      raise exception 'A workout needs at least one exercise before it can be completed';
    end if;

    if exists (
      select 1 from public.workout_exercises we
      join public.workout_sets ws on ws.workout_exercise_id = we.id
      where we.session_id = new.id and ws.status = 'planned'
    ) then
      raise exception 'Complete or skip every planned set before completing the workout';
    end if;

    if exists (
      select 1 from public.workout_exercises we
      where we.session_id = new.id and we.status not in ('completed', 'skipped')
    ) then
      raise exception 'Finish or skip every exercise before completing the workout';
    end if;

    if not exists (
      select 1 from public.workout_exercises we
      join public.workout_sets ws on ws.workout_exercise_id = we.id
      where we.session_id = new.id and ws.status = 'completed'
    ) then
      raise exception 'Nothing was recorded in this workout; cancel it instead of completing it';
    end if;

    new.ended_at := v_now;
    new.last_activity_at := v_now;
    new.paused_at := null;
    new.accumulated_pause_seconds := old.accumulated_pause_seconds;
  elsif new.status = 'cancelled' then
    new.accumulated_pause_seconds := old.accumulated_pause_seconds
      + case when old.paused_at is not null
          then greatest(0, floor(extract(epoch from (v_now - old.paused_at)))::integer)
          else 0 end;
    new.ended_at := v_now;
    new.paused_at := null;
    new.last_activity_at := v_now;
  end if;

  return new;
end;
$function$;

create or replace function public.guard_workout_child_writes()
returns trigger
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_session_id bigint;
  v_session public.workout_sessions%rowtype;
begin
  if tg_table_name = 'workout_exercises' then
    v_session_id := new.session_id;
  else
    if tg_op = 'UPDATE' and new.workout_exercise_id is distinct from old.workout_exercise_id then
      raise exception 'A set cannot be moved to another workout exercise';
    end if;

    select we.session_id into v_session_id
    from public.workout_exercises we
    where we.id = new.workout_exercise_id;
  end if;

  select * into v_session
  from public.workout_sessions s
  where s.id = v_session_id
  for update;

  if not found then
    raise exception 'Workout session does not exist';
  end if;

  -- The workout log_past_workout is saving: its exercises, and sets done within it (UI-24).
  if v_session.logged_afterwards and private.past_workout_being_logged() = v_session.id::text then
    if tg_table_name = 'workout_sets' then
      if new.status is distinct from 'completed'
         or new.performed_at is null
         or new.performed_at < v_session.started_at
         or new.performed_at > v_session.ended_at then
        raise exception 'A logged set is a done set, within its workout';
      end if;
    end if;
    return new;
  end if;

  if v_session.status <> 'in_progress' then
    raise exception 'You can only change exercises or sets in an active, unpaused session';
  end if;

  if private.workout_session_is_stale(v_session.started_at, v_session.last_activity_at, v_session.paused_at) then
    raise exception 'This workout session has expired. Expire it before recording more activity';
  end if;

  if tg_table_name = 'workout_sets' then
    if new.status = 'completed' then
      if new.performed_at is null then
        new.performed_at := clock_timestamp();
      end if;
    else
      -- Planned and skipped sets were not performed.
      new.performed_at := null;
    end if;

    if new.performed_at is not null and new.performed_at < v_session.started_at then
      raise exception 'A set cannot be recorded before its workout session started';
    end if;
  end if;

  update public.workout_sessions
  set last_activity_at = clock_timestamp()
  where id = v_session_id;

  return new;
end;
$function$;

create or replace function public.guard_workout_session_delete()
returns trigger
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
begin
  -- A workout logged afterwards can be deleted: a mistake in it is corrected by logging it again.
  if old.logged_afterwards then
    return old;
  end if;
  if exists (
    select 1
    from public.workout_exercises we
    join public.workout_sets ws on ws.workout_exercise_id = we.id
    where we.session_id = old.id
      and ws.status = 'completed'
  ) then
    raise exception 'A workout with completed sets cannot be deleted; keep the record or mark it cancelled';
  end if;
  return old;
end;
$function$;

-- -----------------------------------------------------------------------------
-- 3. log_past_workout
--    p_exercises = [{"exercise_id": 1, "sets": [{"weight_kg": 40, "reps": 10}, …]},
--                   {"exercise_id": 8, "sets": [{"duration_seconds": 1500, "distance_km": 4.2,
--                                                "speed_kmh": 10, "incline_percent": 1}]}, …] in order
-- -----------------------------------------------------------------------------
create function public.log_past_workout(
  p_title text,
  p_plan_id bigint,
  p_started_at timestamptz,
  p_ended_at timestamptz,
  p_notes text,
  p_exercises jsonb
)
returns bigint
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
declare
  c public.tracker_settings%rowtype;
  v_plan_name text;
  v_clash record;
  v_item record;
  v_active boolean;
  v_session_id bigint;
  v_we_id bigint;
begin
  perform public.expire_stale_workout_sessions();

  select * into c from public.tracker_settings where id = true;
  if not found then
    raise exception 'tracker_settings has no configuration row; workout limits cannot be evaluated';
  end if;

  if p_started_at is null or p_ended_at is null then
    raise exception 'Enter when the workout started and how long it lasted';
  end if;
  if p_ended_at <= p_started_at then
    raise exception 'A workout must end after it starts';
  end if;
  if p_ended_at > clock_timestamp() then
    raise exception 'Only a workout that has already ended can be logged';
  end if;
  if p_ended_at > p_started_at + make_interval(mins => c.max_session_minutes) then
    raise exception 'A workout can last at most % minutes', c.max_session_minutes;
  end if;
  if p_ended_at > (((p_started_at at time zone c.timezone)::date + 1)::timestamp at time zone c.timezone) then
    raise exception 'A workout must end by midnight of the day it started';
  end if;

  if p_exercises is null or jsonb_typeof(p_exercises) <> 'array' or jsonb_array_length(p_exercises) = 0 then
    raise exception 'Add at least one exercise';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_exercises) e
    where jsonb_typeof(e -> 'sets') is distinct from 'array' or jsonb_array_length(e -> 'sets') = 0
  ) then
    raise exception 'Each exercise needs at least one set';
  end if;

  if p_plan_id is not null then
    select name into v_plan_name from public.workout_plans where id = p_plan_id;
    if not found then
      raise exception 'Workout plan does not exist';
    end if;
  end if;

  -- workout_sessions_no_overlap would refuse it too, but without saying which workout.
  select s.title, s.started_at into v_clash
  from public.workout_sessions s
  where tstzrange(s.started_at, coalesce(s.ended_at, 'infinity'::timestamptz), '[)')
        && tstzrange(p_started_at, p_ended_at, '[)')
  order by s.started_at
  limit 1;
  if found then
    raise exception 'This time overlaps another workout: % on %',
      v_clash.title, to_char(v_clash.started_at at time zone c.timezone, 'FMDD Mon YYYY "at" HH24:MI');
  end if;

  -- The guards let this insert, and then writes to this workout only, through.
  perform set_config('gym.past_workout', 'new', true);
  insert into public.workout_sessions (title, workout_plan_id, notes, status, started_at, ended_at)
  values (
    coalesce(nullif(btrim(p_title), ''), v_plan_name, 'Workout'),
    p_plan_id,
    nullif(btrim(p_notes), ''),
    'completed',
    p_started_at,
    p_ended_at
  )
  returning id into v_session_id;
  perform set_config('gym.past_workout', v_session_id::text, true);

  for v_item in
    select (e.value ->> 'exercise_id')::bigint as exercise_id, e.value -> 'sets' as sets, e.ordinality::integer as pos
    from jsonb_array_elements(p_exercises) with ordinality e
  loop
    select is_active into v_active from public.exercises where id = v_item.exercise_id;
    if not found then
      raise exception 'Exercise does not exist';
    end if;
    if not v_active then
      raise exception 'This exercise is archived; restore it before adding it';
    end if;

    insert into public.workout_exercises (session_id, exercise_id, "position", planned_sets, status)
    values (v_session_id, v_item.exercise_id, v_item.pos, jsonb_array_length(v_item.sets), 'pending')
    returning id into v_we_id;

    -- When each set was done is not known: every set carries the workout's end.
    insert into public.workout_sets (
      workout_exercise_id, set_number, status, performed_at,
      weight_kg, reps, duration_seconds, distance_km, speed_kmh, incline_percent
    )
    select v_we_id, s.ordinality::integer, 'completed', p_ended_at,
           (s.value ->> 'weight_kg')::numeric, (s.value ->> 'reps')::integer,
           (s.value ->> 'duration_seconds')::integer, (s.value ->> 'distance_km')::numeric,
           (s.value ->> 'speed_kmh')::numeric, (s.value ->> 'incline_percent')::numeric
    from jsonb_array_elements(v_item.sets) with ordinality s;
  end loop;

  perform set_config('gym.past_workout', '', true);
  return v_session_id;
end;
$function$;

revoke execute on function public.log_past_workout(text, bigint, timestamptz, timestamptz, text, jsonb) from public, anon;
grant execute on function public.log_past_workout(text, bigint, timestamptz, timestamptz, text, jsonb) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. Read model: the overview says which workouts were logged afterwards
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
  coalesce(agg.distance_km, 0)::numeric(10,3) as distance_km,
  coalesce(agg.completed_cardio, 0) as completed_cardio,
  coalesce(agg.skipped_cardio, 0) as skipped_cardio,
  coalesce(agg.remaining_cardio, 0) as remaining_cardio,
  s.logged_afterwards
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
    (count(ws.id) filter (where ws.status = 'completed' and e.kind <> 'cardio'))::integer as completed_sets,
    (count(ws.id) filter (where ws.status = 'skipped' and e.kind <> 'cardio'))::integer as skipped_sets,
    (count(ws.id) filter (where ws.status = 'planned' and e.kind <> 'cardio'))::integer as remaining_sets,
    (coalesce(sum(ws.reps) filter (where ws.status = 'completed'), 0))::integer as total_reps,
    coalesce(sum(ws.weight_kg * ws.reps) filter (where ws.status = 'completed' and not e.is_bodyweight), 0) as volume_kg,
    (coalesce(sum(ws.duration_seconds) filter (where ws.status = 'completed'), 0))::integer as timed_seconds,
    coalesce(sum(ws.distance_km) filter (where ws.status = 'completed'), 0) as distance_km,
    (count(ws.id) filter (where ws.status = 'completed' and e.kind = 'cardio'))::integer as completed_cardio,
    (count(ws.id) filter (where ws.status = 'skipped' and e.kind = 'cardio'))::integer as skipped_cardio,
    (count(ws.id) filter (where ws.status = 'planned' and e.kind = 'cardio'))::integer as remaining_cardio
  from public.workout_exercises we
  join public.exercises e on e.id = we.exercise_id
  left join public.workout_sets ws on ws.workout_exercise_id = we.id
  where we.session_id = s.id
) agg on true
where cfg.id = true;

comment on view public.workout_session_overview is
  'Per-session summary: active time, live expiry deadline for open sessions, rep/volume totals, and the time and distance of timed and cardio sets. completed_sets, skipped_sets and remaining_sets count strength and timed sets; cardio blocks are counted apart (completed_cardio, skipped_cardio, remaining_cardio). Volume excludes bodyweight exercises. logged_afterwards marks a workout typed in after the fact.';
