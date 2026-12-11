import { useMutation } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { must } from '@/lib/errors';
import { invalidateWorkoutData } from './queryClient';
import type { PastWorkout, SetValues } from './types';

/** A set as log_past_workout takes it: only the values it records. */
function setPayload(v: SetValues): Record<string, number> {
  const out: Record<string, number> = {};
  const put = (key: string, value: number | null) => {
    if (value !== null) out[key] = value;
  };
  put('weight_kg', v.weightKg);
  put('reps', v.reps);
  put('duration_seconds', v.durationSeconds);
  put('distance_km', v.distanceKm);
  put('speed_kmh', v.speedKmh);
  put('incline_percent', v.inclinePercent);
  return out;
}

/**
 * Saves a finished workout in one transaction (log_past_workout): closed, marked as logged afterwards, its sets
 * done. The database checks it ended, its length, midnight, overlaps and each set's values. Returns its id.
 */
export function useLogPastWorkout() {
  return useMutation({
    mutationFn: async (input: PastWorkout): Promise<number> =>
      must(
        await supabase.rpc('log_past_workout', {
          p_title: input.title,
          // The function takes NULL for a workout without a plan; the generated types do not model nullable arguments.
          p_plan_id: input.planId as number,
          p_started_at: input.startedAt,
          p_ended_at: input.endedAt,
          p_notes: input.notes,
          p_exercises: input.exercises.map((e) => ({ exercise_id: e.exerciseId, sets: e.sets.map(setPayload) })),
        }),
      ),
    // The form shows a refusal next to the Save button.
    meta: { inlineError: true },
    onSettled: () => invalidateWorkoutData(),
  });
}
