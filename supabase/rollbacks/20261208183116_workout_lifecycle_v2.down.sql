-- =============================================================================
-- ROLLBACK of 20261208183116_workout_lifecycle_v2
-- -----------------------------------------------------------------------------
-- Restores the ORIGINAL lifecycle functions verbatim (and with them the audit
-- defects AUD-03..AUD-14 documented in docs/AUDIT_LEDGER.md), removes the new
-- RPCs, the derived-status trigger, the private helpers and the cron clean-up job.
-- No table data is touched. Requires the owner_security_rls rollback first
-- (the `private` schema must be empty to drop it).
-- =============================================================================

do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'gym-cron-history-cleanup') then
      perform cron.unschedule('gym-cron-history-cleanup');
    end if;
  end if;
end
$cron$;

drop trigger workout_sets_sync_exercise_status on public.workout_sets;
drop function public.sync_workout_exercise_status();
drop function public.save_workout_plan(bigint, text, text, jsonb);
drop function public.add_exercise_to_workout(bigint, bigint, integer);
drop function public.start_empty_workout(text);
drop function public.complete_workout_session(bigint, boolean);

CREATE OR REPLACE FUNCTION public.complete_workout_session(p_session_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
begin
  perform public.expire_stale_workout_sessions();

  update public.workout_sessions
  set status = 'completed',
      ended_at = clock_timestamp(),
      accumulated_pause_seconds = accumulated_pause_seconds
        + case when paused_at is not null
          then greatest(0, floor(extract(epoch from (clock_timestamp() - paused_at)))::integer)
          else 0 end,
      paused_at = null
  where id = p_session_id and status = 'in_progress';

  if not found then
    raise exception 'Only an active, unpaused session can be completed';
  end if;
end;
$function$;
revoke execute on function public.complete_workout_session(bigint) from public, anon;
grant execute on function public.complete_workout_session(bigint) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.expire_stale_workout_sessions()
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_count integer;
begin
  with cfg as (
    select max_session_minutes, inactivity_timeout_minutes, max_pause_minutes, timezone
    from public.tracker_settings where id = true
  ),
  candidates as (
    select
      s.id,
      greatest(
        s.started_at + interval '1 second',
        least(
          s.started_at + make_interval(mins => c.max_session_minutes),
          s.last_activity_at + make_interval(mins => c.inactivity_timeout_minutes),
          coalesce(s.paused_at + make_interval(mins => c.max_pause_minutes), 'infinity'::timestamptz),
          (((s.started_at at time zone c.timezone)::date + 1)::timestamp at time zone c.timezone)
        )
      ) as expiry_at,
      case
        when s.paused_at is not null then
          s.accumulated_pause_seconds
          + greatest(0, floor(extract(epoch from (
              least(
                s.paused_at + make_interval(mins => c.max_pause_minutes),
                s.started_at + make_interval(mins => c.max_session_minutes),
                s.last_activity_at + make_interval(mins => c.inactivity_timeout_minutes),
                (((s.started_at at time zone c.timezone)::date + 1)::timestamp at time zone c.timezone)
              ) - s.paused_at
          )))::integer)
        else s.accumulated_pause_seconds
      end as pause_total
    from public.workout_sessions s
    cross join cfg c
    where s.status in ('in_progress', 'paused')
      and (
        clock_timestamp() >= s.started_at + make_interval(mins => c.max_session_minutes)
        or clock_timestamp() >= s.last_activity_at + make_interval(mins => c.inactivity_timeout_minutes)
        or (s.paused_at is not null and clock_timestamp() >= s.paused_at + make_interval(mins => c.max_pause_minutes))
        or (clock_timestamp() at time zone c.timezone)::date
           > (s.started_at at time zone c.timezone)::date
      )
  )
  update public.workout_sessions s
  set status = 'expired',
      ended_at = c.expiry_at,
      paused_at = null,
      accumulated_pause_seconds = c.pause_total
  from candidates c
  where s.id = c.id;

  get diagnostics v_count = row_count;
  return v_count;
end;
$function$;

CREATE OR REPLACE FUNCTION public.start_workout_from_plan(p_workout_plan_id bigint)
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_session_id bigint;
  v_plan_active boolean;
  v_plan_count integer;
begin
  perform public.expire_stale_workout_sessions();

  if exists (
    select 1 from public.workout_sessions
    where status in ('in_progress', 'paused')
  ) then
    raise exception 'Another workout is already active. Resume or finish it first';
  end if;

  select is_active into v_plan_active
  from public.workout_plans
  where id = p_workout_plan_id;

  if not found then
    raise exception 'Workout plan does not exist';
  end if;

  if not v_plan_active then
    raise exception 'This workout plan is inactive';
  end if;

  select count(*) into v_plan_count
  from public.workout_plan_exercises
  where workout_plan_id = p_workout_plan_id;

  if v_plan_count = 0 then
    raise exception 'Add at least one exercise to the plan before starting it';
  end if;

  insert into public.workout_sessions (
    workout_plan_id, status, started_at, last_activity_at
  )
  values (
    p_workout_plan_id, 'in_progress', clock_timestamp(), clock_timestamp()
  )
  returning id into v_session_id;

  insert into public.workout_exercises (
    session_id, exercise_id, position, planned_sets, status, notes
  )
  select
    v_session_id, exercise_id, position, planned_sets, 'pending', notes
  from public.workout_plan_exercises
  where workout_plan_id = p_workout_plan_id
  order by position;

  insert into public.workout_sets (workout_exercise_id, set_number, status)
  select we.id, gs.set_number, 'planned'
  from public.workout_exercises we
  cross join lateral generate_series(1, we.planned_sets) as gs(set_number)
  where we.session_id = v_session_id;

  return v_session_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_workout_session_duration()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_max_minutes integer;
begin
  if new.ended_at is not null then
    select max_session_minutes into v_max_minutes
    from public.tracker_settings where id = true;

    if v_max_minutes is not null
       and new.ended_at > new.started_at + make_interval(mins => v_max_minutes) then
      raise exception 'Workout exceeds the configured maximum duration of % minutes', v_max_minutes;
    end if;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.guard_workout_child_delete()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_session_id bigint;
  v_status text;
begin
  if tg_table_name = 'workout_exercises' then
    v_session_id := old.session_id;
  else
    select we.session_id into v_session_id
    from public.workout_exercises we
    where we.id = old.workout_exercise_id;
  end if;

  -- A missing parent means this delete is part of an allowed parent cascade.
  if v_session_id is null then
    return old;
  end if;

  select status into v_status
  from public.workout_sessions
  where id = v_session_id
  for update;

  if v_status <> 'in_progress' then
    raise exception 'Workout history cannot be edited after the session is paused or closed';
  end if;

  update public.workout_sessions
  set last_activity_at = clock_timestamp()
  where id = v_session_id;

  return old;
end;
$function$;

CREATE OR REPLACE FUNCTION public.guard_workout_child_writes()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_session_id bigint;
  v_session_status text;
  v_started_at timestamptz;
  v_last_activity_at timestamptz;
  v_max_minutes integer;
  v_idle_minutes integer;
  v_timezone text;
  v_exercise_status text;
begin
  if tg_table_name = 'workout_exercises' then
    v_session_id := new.session_id;
  else
    if tg_op = 'UPDATE' and new.workout_exercise_id is distinct from old.workout_exercise_id then
      raise exception 'A set cannot be moved to another workout exercise';
    end if;

    select we.session_id, we.status
      into v_session_id, v_exercise_status
    from public.workout_exercises we
    where we.id = new.workout_exercise_id;
  end if;

  select s.status, s.started_at, s.last_activity_at
    into v_session_status, v_started_at, v_last_activity_at
  from public.workout_sessions s
  where s.id = v_session_id
  for update;

  if not found then
    raise exception 'Workout session does not exist';
  end if;

  select max_session_minutes, inactivity_timeout_minutes, timezone
    into v_max_minutes, v_idle_minutes, v_timezone
  from public.tracker_settings where id = true;

  if v_session_status <> 'in_progress' then
    raise exception 'You can only change exercises or sets in an active, unpaused session';
  end if;

  if clock_timestamp() >= v_started_at + make_interval(mins => v_max_minutes)
     or clock_timestamp() >= v_last_activity_at + make_interval(mins => v_idle_minutes)
     or (clock_timestamp() at time zone v_timezone)::date
        > (v_started_at at time zone v_timezone)::date then
    raise exception 'This workout session has expired. Expire it before recording more activity';
  end if;

  if tg_table_name = 'workout_sets' then
    if v_exercise_status = 'skipped' then
      raise exception 'A set cannot be added to a skipped exercise';
    end if;

    if new.status = 'completed' and new.performed_at is null then
      new.performed_at := clock_timestamp();
    end if;

    if new.performed_at is not null and new.performed_at < v_started_at then
      raise exception 'A set cannot be recorded before its workout session started';
    end if;
  end if;

  update public.workout_sessions
  set last_activity_at = clock_timestamp()
  where id = v_session_id;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.guard_workout_session_transition()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_now timestamptz := clock_timestamp();
  v_max_minutes integer;
  v_idle_minutes integer;
  v_pause_minutes integer;
  v_timezone text;
  v_is_stale boolean;
  v_expiry_at timestamptz;
begin
  if tg_op <> 'UPDATE' or new.status is not distinct from old.status then
    if new.status = 'completed' and (tg_op = 'INSERT' or old.status is distinct from 'completed') then
      raise exception 'A workout must start first and include exercise records before it can be completed';
    end if;
    return new;
  end if;

  if old.status in ('completed', 'expired', 'cancelled') then
    raise exception 'A closed workout session cannot change status';
  end if;

  if old.status = 'in_progress' and new.status not in ('paused', 'completed', 'cancelled', 'expired') then
    raise exception 'Invalid workout session transition from in_progress to %', new.status;
  end if;

  if old.status = 'paused' and new.status not in ('in_progress', 'expired', 'cancelled') then
    raise exception 'Invalid workout session transition from paused to %', new.status;
  end if;

  select max_session_minutes, inactivity_timeout_minutes, max_pause_minutes, timezone
    into v_max_minutes, v_idle_minutes, v_pause_minutes, v_timezone
  from public.tracker_settings where id = true;

  v_is_stale :=
    v_now >= old.started_at + make_interval(mins => v_max_minutes)
    or v_now >= old.last_activity_at + make_interval(mins => v_idle_minutes)
    or (old.paused_at is not null and v_now >= old.paused_at + make_interval(mins => v_pause_minutes))
    or (v_now at time zone v_timezone)::date > (old.started_at at time zone v_timezone)::date;

  if new.status <> 'expired' and v_is_stale then
    raise exception 'This workout has expired; it cannot be paused, resumed, completed or cancelled';
  end if;

  if new.status = 'expired' then
    if not v_is_stale then
      raise exception 'A workout cannot be marked expired before a configured expiry limit is reached';
    end if;

    v_expiry_at := greatest(
      old.started_at + interval '1 second',
      least(
        old.started_at + make_interval(mins => v_max_minutes),
        old.last_activity_at + make_interval(mins => v_idle_minutes),
        coalesce(old.paused_at + make_interval(mins => v_pause_minutes), 'infinity'::timestamptz),
        (((old.started_at at time zone v_timezone)::date + 1)::timestamp at time zone v_timezone)
      )
    );

    new.ended_at := v_expiry_at;
    if old.paused_at is not null then
      new.accumulated_pause_seconds :=
        old.accumulated_pause_seconds
        + greatest(0, floor(extract(epoch from (v_expiry_at - old.paused_at)))::integer);
    end if;
    new.paused_at := null;
  elsif new.status = 'paused' then
    new.paused_at := v_now;
    new.last_activity_at := v_now;
  elsif new.status = 'in_progress' and old.status = 'paused' then
    new.accumulated_pause_seconds :=
      old.accumulated_pause_seconds
      + greatest(0, floor(extract(epoch from (v_now - old.paused_at)))::integer);
    new.paused_at := null;
    new.last_activity_at := v_now;
  elsif new.status = 'completed' then
    if not exists (
      select 1 from public.workout_exercises we where we.session_id = new.id
    ) then
      raise exception 'A workout needs at least one exercise before it can be completed';
    end if;

    if exists (
      select 1 from public.workout_exercises we
      where we.session_id = new.id and we.status not in ('completed', 'skipped')
    ) then
      raise exception 'Finish or skip every exercise before completing the workout';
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
      where we.session_id = new.id
        and we.status = 'completed'
        and not exists (
          select 1 from public.workout_sets ws
          where ws.workout_exercise_id = we.id and ws.status = 'completed'
        )
    ) then
      raise exception 'An exercise marked completed must contain at least one completed set';
    end if;

    if exists (
      select 1
      from public.workout_exercises we
      join public.workout_sets ws on ws.workout_exercise_id = we.id
      where we.session_id = new.id
        and we.status = 'skipped'
        and ws.status = 'completed'
    ) then
      raise exception 'An exercise with completed sets cannot be marked skipped';
    end if;

    new.ended_at := v_now;
    new.last_activity_at := v_now;
    new.paused_at := null;
  elsif new.status = 'cancelled' then
    if old.paused_at is not null then
      new.accumulated_pause_seconds :=
        old.accumulated_pause_seconds
        + greatest(0, floor(extract(epoch from (v_now - old.paused_at)))::integer);
    end if;
    new.ended_at := v_now;
    new.paused_at := null;
    new.last_activity_at := v_now;
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.guard_workout_exercise_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
begin
  if tg_op = 'INSERT' then
    if new.status = 'completed' then
      raise exception 'An exercise cannot be inserted as completed before its sets are recorded';
    end if;
    return new;
  end if;

  if new.session_id is distinct from old.session_id
     or new.exercise_id is distinct from old.exercise_id then
    raise exception 'A workout exercise cannot be reassigned; remove it and add the correct exercise instead';
  end if;

  if new.status = 'completed' and old.status is distinct from 'completed' then
    if not exists (
      select 1 from public.workout_sets ws
      where ws.workout_exercise_id = new.id and ws.status = 'completed'
    ) then
      raise exception 'A completed exercise must have at least one completed set';
    end if;

    if exists (
      select 1 from public.workout_sets ws
      where ws.workout_exercise_id = new.id and ws.status = 'planned'
    ) then
      raise exception 'Complete or skip every planned set before marking the exercise completed';
    end if;
  end if;

  if new.status = 'skipped' and old.status is distinct from 'skipped'
     and exists (
       select 1 from public.workout_sets ws
       where ws.workout_exercise_id = new.id and ws.status = 'completed'
     ) then
    raise exception 'An exercise with completed sets cannot be marked skipped';
  end if;

  return new;
end;
$function$;

drop function private.assert_no_open_workout();
drop function private.workout_exercise_derived_status(bigint, text);
drop function private.workout_session_is_stale(timestamptz, timestamptz, timestamptz);
drop function private.workout_session_deadline(timestamptz, timestamptz, timestamptz);
drop schema private;
