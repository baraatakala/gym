-- =============================================================================
-- 20261211103154_count_cardio_apart_from_sets
-- -----------------------------------------------------------------------------
-- Cardio is counted by its time, not as a set (UI-28, the rest of UI-26). A block
-- of cardio is one row in workout_sets, so a workout of a plan with 18 sets and a
-- run said "4 of 19 sets done" and "15 sets left", and History counted the run as
-- a set done.
--
--   * workout_session_overview.completed_sets, skipped_sets and remaining_sets
--     count the sets of strength and timed exercises only.
--   * completed_cardio, skipped_cardio and remaining_cardio (appended) count the
--     blocks of cardio, or their intervals, by status. A workout of only cardio
--     still has something done: completed_sets + completed_cardio > 0.
--
-- Nothing stored changes; only the view's counts.
-- Rollback: supabase/rollbacks/20261211103154_count_cardio_apart_from_sets.down.sql
-- =============================================================================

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
