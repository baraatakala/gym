-- =============================================================================
-- 20261209062038_discard_workouts_with_nothing_done
-- -----------------------------------------------------------------------------
-- A workout can now be deleted while no set in it is completed. Before, only a
-- workout without any exercises could be deleted. Starting a plan copies the
-- plan's exercises at once, so a plan started by mistake (or to try the app)
-- could only be cancelled, and then stayed in the history for good. Found in the
-- owner's first real session: UI-18 in docs/AUDIT_LEDGER.md.
--
-- A workout becomes history when a set is done in it: the same threshold
-- complete_workout_session uses ("at least one completed set").
--
-- Unchanged:
--   * a workout with a completed set still cannot be deleted, whatever its status;
--   * completed sets, and exercises with completed sets, still cannot be removed
--     one by one (guard_workout_child_delete).
-- Deleting a workout removes its exercises and sets through the existing
-- ON DELETE CASCADE foreign keys; guard_workout_child_delete lets a parent's
-- cascade through. CREATE OR REPLACE keeps the function's owner and grants.
-- No data is changed.
-- Rollback: supabase/rollbacks/20261209062038_discard_workouts_with_nothing_done.down.sql
-- =============================================================================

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
