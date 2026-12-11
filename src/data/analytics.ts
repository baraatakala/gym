import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { fetchAll } from '@/lib/fetchAll';
import { toSetRow, type SetRow } from '@/lib/analytics';
import type { ISODate } from '@/lib/dates';
import { keys } from './queryClient';
import type { Dataset } from './bodyWeight';
import type { SessionStatus } from './types';

export interface SetLogFilters {
  from: ISODate | null;
  to: ISODate;
  /** Which closed workouts count. Open and cancelled workouts never do. */
  sessionStatuses: readonly Extract<SessionStatus, 'completed' | 'expired'>[];
  planId: number | 'none' | null;
  /** Real records or the demo sample; never both. */
  dataset: Dataset;
}

const COLUMNS =
  'set_id, session_id, session_title, session_status, session_date, session_started_at, workout_plan_id, exercise_id, exercise_name, primary_muscle, is_bodyweight, set_number, status, weight_kg, reps, volume_kg, estimated_1rm_kg, is_demo, exercise_kind, duration_seconds, distance_km, speed_kmh, entered_speed_kmh, incline_percent';

async function fetchSetLog(f: SetLogFilters): Promise<SetRow[]> {
  if (f.sessionStatuses.length === 0) return [];
  const rows = await fetchAll((from, to) => {
    let q = supabase
      .from('workout_set_log')
      .select(COLUMNS)
      .eq('is_demo', f.dataset === 'demo')
      .in('session_status', [...f.sessionStatuses])
      // Planned sets were never performed; only completed (and, for counting, skipped) sets matter.
      .in('status', ['completed', 'skipped'])
      .lte('session_date', f.to);
    if (f.from) q = q.gte('session_date', f.from);
    if (f.planId === 'none') q = q.is('workout_plan_id', null);
    else if (typeof f.planId === 'number') q = q.eq('workout_plan_id', f.planId);
    return q.order('set_id').range(from, to);
  });
  return rows.map(toSetRow).filter((r): r is SetRow => r !== null);
}

export function useSetLog(filters: SetLogFilters) {
  return useQuery({
    queryKey: [...keys.setLog, filters],
    queryFn: () => fetchSetLog(filters),
    placeholderData: (previous) => previous,
  });
}

/** Every completed set of one exercise in finished workouts (completed or timed out), oldest first. */
async function fetchExerciseLog(exerciseId: number, dataset: Dataset): Promise<SetRow[]> {
  const rows = await fetchAll((from, to) =>
    supabase
      .from('workout_set_log')
      .select(COLUMNS)
      .eq('exercise_id', exerciseId)
      .eq('is_demo', dataset === 'demo')
      .in('session_status', ['completed', 'expired'])
      .eq('status', 'completed')
      .order('session_started_at')
      .order('set_number')
      .range(from, to),
  );
  return rows.map(toSetRow).filter((r): r is SetRow => r !== null);
}

export function useExerciseLog(exerciseId: number, dataset: Dataset = 'real') {
  return useQuery({
    queryKey: [...keys.setLog, 'exercise', exerciseId, dataset],
    queryFn: () => fetchExerciseLog(exerciseId, dataset),
  });
}
