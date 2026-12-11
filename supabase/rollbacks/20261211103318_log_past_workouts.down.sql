-- =============================================================================
-- ROLLBACK of 20261211103318_log_past_workouts
-- Restores the previous schema exactly: no log_past_workout, the guards as
-- 20261208183116_workout_lifecycle_v2 and 20261209062038_discard_workouts_with_nothing_done
-- left them, workout_session_overview as 20261211103154_count_cardio_apart_from_sets
-- left it (recreated, with its previous comment and grants), and no
-- logged_afterwards column.
-- It REFUSES to run while a workout logged afterwards exists: without the marker
-- its sets' times (the workout's end) would read as the times they were done.
-- Delete those workouts first (after an export), or keep this migration and
-- correct forward.
-- =============================================================================
do $$
begin
  if exists (select 1 from public.workout_sessions where logged_afterwards) then
    raise exception 'Rollback refused: workouts logged afterwards exist, and this rollback would remove the only record that their set times are not real';
  end if;
end;
$$;

-- The view reads the column dropped below; CREATE OR REPLACE cannot remove a column.
drop view public.workout_session_overview;

drop function public.log_past_workout(text, bigint, timestamptz, timestamptz, text, jsonb);

-- The guards as they were (CREATE OR REPLACE keeps their owners and grants).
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

create or replace function public.guard_workout_session_delete()
returns trigger
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
begin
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


drop function private.past_workout_being_logged();

alter table public.workout_sessions drop column logged_afterwards;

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
  coalesce(agg.volume_kg, 0)::numeric(12,2) as volume_kg,
  coalesce(agg.timed_seconds, 0) as timed_seconds,
  coalesce(agg.distance_km, 0)::numeric(10,3) as distance_km,
  coalesce(agg.completed_cardio, 0) as completed_cardio,
  coalesce(agg.skipped_cardio, 0) as skipped_cardio,
  coalesce(agg.remaining_cardio, 0) as remaining_cardio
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
  'Per-session summary: active time, live expiry deadline for open sessions, rep/volume totals, and the time and distance of timed and cardio sets. completed_sets, skipped_sets and remaining_sets count strength and timed sets; cardio blocks are counted apart (completed_cardio, skipped_cardio, remaining_cardio). Volume excludes bodyweight exercises.';

-- The grants 20261208183211_owner_security_rls gave the view: read-only for authenticated.
revoke all on table public.workout_session_overview from authenticated;
grant select on table public.workout_session_overview to authenticated;
