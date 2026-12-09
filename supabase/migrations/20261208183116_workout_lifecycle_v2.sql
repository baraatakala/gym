-- =============================================================================
-- 20261208183116_workout_lifecycle_v2
-- -----------------------------------------------------------------------------
-- Workout lifecycle fixes from the 2026-12-08 audit (docs/AUDIT_LEDGER.md):
--   AUD-03  exercise status is DERIVED from its sets (enforced, not trusted)
--   AUD-04  a workout needs at least one completed set to be "completed"
--   AUD-05  closed workouts are immutable (only title / notes may be edited)
--   AUD-06  sessions always start "now", in progress (no back-dating)
--   AUD-07  timing columns can only change through the lifecycle functions
--   AUD-08  the delete guard honours the expiry limits
--   AUD-09  duration limit only checked when timestamps change
--   AUD-10  missing tracker_settings row raises instead of disabling limits
--   AUD-12  completed sets / exercises with completed sets cannot be deleted
--   AUD-13  plans are saved atomically (save_workout_plan) — reordering works
--   AUD-14  planned / skipped sets carry no performed_at
--   AUD-20  one expiry rule (private.workout_session_deadline) replaces 4 copies
-- New RPCs for the UI: start_empty_workout, add_exercise_to_workout,
-- save_workout_plan, complete_workout_session(…, p_skip_remaining).
-- Skipping / resuming an exercise is a plain update of its sets' status.
-- Rollback: supabase/rollbacks/20261208183116_workout_lifecycle_v2.down.sql
-- =============================================================================

create schema if not exists private;
comment on schema private is 'Internal helpers. Not exposed through the Data API.';
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 1. Shared rules (AUD-10, AUD-20, AUD-03)
-- -----------------------------------------------------------------------------
-- The moment an open session expires and which limit causes it:
-- pause (30 min) · inactivity (60 min) · max_duration (180 min) · midnight (Asia/Dubai).
create or replace function private.workout_session_deadline(
  p_started_at timestamptz,
  p_last_activity_at timestamptz,
  p_paused_at timestamptz,
  out expires_at timestamptz,
  out reason text
)
language plpgsql
stable
set search_path to 'pg_catalog', 'public'
as $function$
declare
  c public.tracker_settings%rowtype;
begin
  select * into c from public.tracker_settings where id = true;
  if not found then
    raise exception 'tracker_settings has no configuration row; workout limits cannot be evaluated';
  end if;

  select d.at, d.why
    into expires_at, reason
  from (values
    (p_paused_at + make_interval(mins => c.max_pause_minutes), 'pause', 1),
    (p_last_activity_at + make_interval(mins => c.inactivity_timeout_minutes), 'inactivity', 2),
    (p_started_at + make_interval(mins => c.max_session_minutes), 'max_duration', 3),
    ((((p_started_at at time zone c.timezone)::date + 1)::timestamp at time zone c.timezone), 'midnight', 4)
  ) as d(at, why, priority)
  where d.at is not null
  order by d.at, d.priority
  limit 1;
end;
$function$;

create or replace function private.workout_session_is_stale(
  p_started_at timestamptz,
  p_last_activity_at timestamptz,
  p_paused_at timestamptz
)
returns boolean
language sql
stable
set search_path to 'pg_catalog', 'public'
as $function$
  select clock_timestamp() >= (private.workout_session_deadline(p_started_at, p_last_activity_at, p_paused_at)).expires_at
$function$;

-- all planned → pending · some done/skipped, some planned → in_progress
-- none planned, ≥1 completed → completed · none planned, 0 completed → skipped
create or replace function private.workout_exercise_derived_status(
  p_workout_exercise_id bigint,
  p_current text
)
returns text
language sql
stable
set search_path to 'pg_catalog', 'public'
as $function$
  select case
    when count(*) = 0 then p_current
    when count(*) filter (where ws.status = 'planned') = 0
         and count(*) filter (where ws.status = 'completed') > 0 then 'completed'
    when count(*) filter (where ws.status = 'planned') = 0 then 'skipped'
    when count(*) filter (where ws.status <> 'planned') > 0 then 'in_progress'
    else 'pending'
  end
  from public.workout_sets ws
  where ws.workout_exercise_id = p_workout_exercise_id
$function$;

create or replace function private.assert_no_open_workout()
returns void
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
begin
  if exists (select 1 from public.workout_sessions where status in ('in_progress', 'paused')) then
    raise exception 'Another workout is already active. Resume or finish it first';
  end if;
end;
$function$;

revoke all on function private.workout_session_deadline(timestamptz, timestamptz, timestamptz) from public;
revoke all on function private.workout_session_is_stale(timestamptz, timestamptz, timestamptz) from public;
revoke all on function private.workout_exercise_derived_status(bigint, text) from public;
revoke all on function private.assert_no_open_workout() from public;
grant execute on function private.workout_session_deadline(timestamptz, timestamptz, timestamptz) to authenticated, service_role;
grant execute on function private.workout_session_is_stale(timestamptz, timestamptz, timestamptz) to authenticated, service_role;
grant execute on function private.workout_exercise_derived_status(bigint, text) to authenticated, service_role;
grant execute on function private.assert_no_open_workout() to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. Expiry job: the state guard computes ended_at and the final pause total.
-- -----------------------------------------------------------------------------
create or replace function public.expire_stale_workout_sessions()
returns integer
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_count integer;
begin
  update public.workout_sessions s
  set status = 'expired'
  where s.status in ('in_progress', 'paused')
    and private.workout_session_is_stale(s.started_at, s.last_activity_at, s.paused_at);

  get diagnostics v_count = row_count;
  return v_count;
end;
$function$;

-- -----------------------------------------------------------------------------
-- 3. Session state guard (AUD-04, AUD-05, AUD-06, AUD-07)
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
  -- INSERT: every workout starts now and in progress. Timing is server-owned.
  if tg_op = 'INSERT' then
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

-- -----------------------------------------------------------------------------
-- 4. Duration limit only when the timestamps actually change (AUD-09)
-- -----------------------------------------------------------------------------
create or replace function public.enforce_workout_session_duration()
returns trigger
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_max_minutes integer;
begin
  if new.ended_at is not null
     and (tg_op = 'INSERT'
          or new.ended_at is distinct from old.ended_at
          or new.started_at is distinct from old.started_at) then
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

-- -----------------------------------------------------------------------------
-- 5. Workout exercises: no reassignment; status must agree with the sets (AUD-03)
-- -----------------------------------------------------------------------------
create or replace function public.guard_workout_exercise_changes()
returns trigger
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
begin
  if tg_op = 'INSERT' then
    if new.status is distinct from 'pending' then
      raise exception 'A workout exercise starts as pending; its status then follows its sets';
    end if;
    return new;
  end if;

  if new.session_id is distinct from old.session_id
     or new.exercise_id is distinct from old.exercise_id then
    raise exception 'A workout exercise cannot be reassigned; remove it and add the correct exercise instead';
  end if;

  if new.status is distinct from old.status
     and new.status is distinct from private.workout_exercise_derived_status(new.id, old.status) then
    raise exception 'An exercise''s status follows its sets; complete or skip the sets instead';
  end if;

  return new;
end;
$function$;

-- After every set change the exercise status is recomputed from its sets.
create or replace function public.sync_workout_exercise_status()
returns trigger
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_we_id bigint;
  v_current text;
  v_target text;
begin
  if tg_op = 'DELETE' then
    v_we_id := old.workout_exercise_id;
  else
    v_we_id := new.workout_exercise_id;
  end if;

  select status into v_current from public.workout_exercises where id = v_we_id;
  if not found then
    return null;  -- the exercise itself is being removed
  end if;

  v_target := private.workout_exercise_derived_status(v_we_id, v_current);
  if v_target is distinct from v_current then
    update public.workout_exercises set status = v_target where id = v_we_id;
  end if;

  return null;
end;
$function$;

create trigger workout_sets_sync_exercise_status
  after insert or delete or update of status on public.workout_sets
  for each row execute function public.sync_workout_exercise_status();

-- -----------------------------------------------------------------------------
-- 6. Exercise / set writes (AUD-14 + shared expiry rule)
--    Writing to a skipped exercise's sets is allowed: changing a skipped set
--    back to planned is how an exercise is resumed (its status follows).
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- 7. Deletes during a workout (AUD-08, AUD-12)
-- -----------------------------------------------------------------------------
create or replace function public.guard_workout_child_delete()
returns trigger
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_session_id bigint;
  v_session public.workout_sessions%rowtype;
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

  select * into v_session
  from public.workout_sessions
  where id = v_session_id
  for update;

  if not found then
    return old;
  end if;

  if v_session.status <> 'in_progress' then
    raise exception 'Workout history cannot be edited after the session is paused or closed';
  end if;

  if private.workout_session_is_stale(v_session.started_at, v_session.last_activity_at, v_session.paused_at) then
    raise exception 'This workout session has expired. Expire it before recording more activity';
  end if;

  if tg_table_name = 'workout_exercises' then
    if exists (
      select 1 from public.workout_sets ws
      where ws.workout_exercise_id = old.id and ws.status = 'completed'
    ) then
      raise exception 'An exercise with completed sets cannot be removed; skip its remaining sets instead';
    end if;
  else
    if old.status = 'completed' then
      raise exception 'A completed set cannot be deleted; mark it as not done first';
    end if;
    if not exists (
      select 1 from public.workout_sets ws
      where ws.workout_exercise_id = old.workout_exercise_id and ws.id <> old.id
    ) then
      raise exception 'An exercise needs at least one set; skip or remove the exercise instead';
    end if;
  end if;

  update public.workout_sessions
  set last_activity_at = clock_timestamp()
  where id = v_session_id;

  return old;
end;
$function$;

-- -----------------------------------------------------------------------------
-- 8. Starting workouts (AUD-06, AUD-15)
-- -----------------------------------------------------------------------------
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

create or replace function public.start_empty_workout(p_title text default null)
returns bigint
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_session_id bigint;
begin
  perform public.expire_stale_workout_sessions();
  perform private.assert_no_open_workout();

  insert into public.workout_sessions (title)
  values (coalesce(nullif(btrim(p_title), ''), 'Quick workout'))
  returning id into v_session_id;

  return v_session_id;
end;
$function$;

-- -----------------------------------------------------------------------------
-- 9. During a workout
-- -----------------------------------------------------------------------------
create or replace function public.add_exercise_to_workout(
  p_session_id bigint,
  p_exercise_id bigint,
  p_planned_sets integer default 3
)
returns bigint
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_workout_exercise_id bigint;
  v_active boolean;
begin
  perform public.expire_stale_workout_sessions();

  select is_active into v_active from public.exercises where id = p_exercise_id;
  if not found then
    raise exception 'Exercise does not exist';
  end if;
  if not v_active then
    raise exception 'This exercise is archived; restore it before adding it';
  end if;
  if p_planned_sets is null or p_planned_sets < 1 or p_planned_sets > 20 then
    raise exception 'Planned sets must be between 1 and 20';
  end if;

  -- The child-write guard validates that the session exists and is active.
  insert into public.workout_exercises (session_id, exercise_id, "position", planned_sets, status)
  values (
    p_session_id,
    p_exercise_id,
    (select coalesce(max("position"), 0) + 1 from public.workout_exercises where session_id = p_session_id),
    p_planned_sets,
    'pending'
  )
  returning id into v_workout_exercise_id;

  insert into public.workout_sets (workout_exercise_id, set_number, status)
  select v_workout_exercise_id, gs.set_number, 'planned'
  from generate_series(1, p_planned_sets) as gs(set_number);

  return v_workout_exercise_id;
end;
$function$;

-- complete_workout_session gains an option to skip whatever is still planned.
drop function public.complete_workout_session(bigint);
create function public.complete_workout_session(p_session_id bigint, p_skip_remaining boolean default false)
returns void
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
begin
  perform public.expire_stale_workout_sessions();

  if p_skip_remaining then
    update public.workout_sets ws
    set status = 'skipped'
    from public.workout_exercises we
    where ws.workout_exercise_id = we.id
      and we.session_id = p_session_id
      and ws.status = 'planned';
  end if;

  update public.workout_sessions
  set status = 'completed'
  where id = p_session_id and status = 'in_progress';

  if not found then
    raise exception 'Only an active, unpaused session can be completed';
  end if;
end;
$function$;

-- -----------------------------------------------------------------------------
-- 10. Plans are saved atomically: name, notes and the ordered exercise list (AUD-13)
--     p_exercises = [{"exercise_id": 1, "planned_sets": 3, "notes": null}, …] in order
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

-- -----------------------------------------------------------------------------
-- 11. Privileges: RPCs for signed-in users only; trigger functions not callable.
-- -----------------------------------------------------------------------------
revoke execute on function public.complete_workout_session(bigint, boolean) from public, anon;
revoke execute on function public.start_empty_workout(text) from public, anon;
revoke execute on function public.add_exercise_to_workout(bigint, bigint, integer) from public, anon;
revoke execute on function public.save_workout_plan(bigint, text, text, jsonb) from public, anon;
revoke execute on function public.sync_workout_exercise_status() from public, anon;
grant execute on function public.complete_workout_session(bigint, boolean) to authenticated, service_role;
grant execute on function public.start_empty_workout(text) to authenticated, service_role;
grant execute on function public.add_exercise_to_workout(bigint, bigint, integer) to authenticated, service_role;
grant execute on function public.save_workout_plan(bigint, text, text, jsonb) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 12. Housekeeping: keep pg_cron's run log from growing forever (1,440 rows/day).
-- -----------------------------------------------------------------------------
-- (Nested ifs: the cron.job reference must not be planned where pg_cron is absent.)
do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if not exists (select 1 from cron.job where jobname = 'gym-cron-history-cleanup') then
      perform cron.schedule(
        'gym-cron-history-cleanup',
        '17 3 * * *',
        $job$delete from cron.job_run_details where end_time < now() - interval '14 days'$job$
      );
    end if;
  end if;
end
$cron$;
