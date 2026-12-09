-- =============================================================================
-- ROLLBACK of 20261209062038_discard_workouts_with_nothing_done
-- Restores the previous rule: only a workout without any exercises can be
-- deleted. No data is changed. Workouts deleted under the newer rule (none had a
-- completed set) are not restored.
-- =============================================================================
CREATE OR REPLACE FUNCTION public.guard_workout_session_delete()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
begin
  if exists (select 1 from public.workout_exercises where session_id = old.id) then
    raise exception 'A workout with exercise history cannot be deleted; keep the record or mark it cancelled';
  end if;
  return old;
end;
$function$;
