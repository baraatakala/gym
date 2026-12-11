import { useMutation, useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { must } from '@/lib/errors';
import { fetchAll } from '@/lib/fetchAll';
import { asExerciseKind } from '@/lib/labels';
import { keys, queryClient } from './queryClient';
import type { PlanDetail, PlanExercise, PlanItem, PlanSummary } from './types';

async function fetchPlans(): Promise<PlanSummary[]> {
  const rows = must(await supabase.from('workout_plan_overview').select('*').order('name'));
  return rows
    .filter((r) => r.id !== null && r.name !== null)
    .map((r) => ({
      id: r.id!,
      name: r.name!,
      notes: r.notes,
      isActive: r.is_active ?? true,
      exerciseCount: r.exercise_count ?? 0,
      plannedSetCount: r.planned_set_count ?? 0,
      cardioCount: r.cardio_count ?? 0,
      plannedCardioSeconds: r.planned_cardio_seconds ?? 0,
      sessionCount: r.session_count ?? 0,
      lastStartedAt: r.last_started_at,
      hasHistory: r.has_history ?? true,
    }));
}

export function usePlans() {
  return useQuery({ queryKey: keys.plans, queryFn: fetchPlans });
}

/** Every plan's exercises with their names, in order: what a plan holds, and which plans hold an exercise. */
async function fetchPlanItems(): Promise<PlanItem[]> {
  const rows = await fetchAll((from, to) =>
    supabase
      .from('workout_plan_exercises')
      .select(
        'workout_plan_id, position, planned_sets, target_duration_seconds, target_speed_kmh, target_incline_percent, exercise:exercises(id, name, kind, primary_muscle)',
      )
      .order('workout_plan_id')
      .order('position')
      .range(from, to),
  );
  return rows.map((r) => ({
    planId: r.workout_plan_id,
    position: r.position,
    plannedSets: r.planned_sets,
    target: { durationSeconds: r.target_duration_seconds, speedKmh: r.target_speed_kmh, inclinePercent: r.target_incline_percent },
    exercise: { id: r.exercise.id, name: r.exercise.name, kind: asExerciseKind(r.exercise.kind), primaryMuscle: r.exercise.primary_muscle },
  }));
}

export function usePlanItems() {
  return useQuery({ queryKey: keys.planItems, queryFn: fetchPlanItems });
}

async function fetchPlan(id: number): Promise<PlanDetail | null> {
  const row = must(
    await supabase
      .from('workout_plans')
      .select(
        'id, name, notes, is_active, items:workout_plan_exercises(exercise_id, planned_sets, notes, position, target_duration_seconds, target_speed_kmh, target_incline_percent)',
      )
      .eq('id', id)
      .maybeSingle(),
  );
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    notes: row.notes,
    isActive: row.is_active,
    exercises: [...row.items]
      .sort((a, b) => a.position - b.position)
      .map((i) => ({
        exerciseId: i.exercise_id,
        plannedSets: i.planned_sets,
        notes: i.notes,
        target: { durationSeconds: i.target_duration_seconds, speedKmh: i.target_speed_kmh, inclinePercent: i.target_incline_percent },
      })),
  };
}

export function usePlan(id: number | null) {
  return useQuery({
    queryKey: keys.plan(id ?? 0),
    queryFn: () => fetchPlan(id!),
    enabled: id !== null,
  });
}

const invalidatePlans = (id?: number | null) =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: keys.plans }),
    queryClient.invalidateQueries({ queryKey: keys.exercises }),
    id ? queryClient.invalidateQueries({ queryKey: keys.plan(id) }) : null,
  ]);

export interface SavePlanInput {
  id: number | null;
  name: string;
  notes: string;
  exercises: PlanExercise[];
}

/** Creates or replaces a plan in one transaction (save_workout_plan). Returns its id. */
export function useSavePlan() {
  return useMutation({
    mutationFn: async (input: SavePlanInput): Promise<number> =>
      must(
        await supabase.rpc('save_workout_plan', {
          // The function takes NULL for a new plan; the generated types do not model nullable arguments.
          p_plan_id: input.id as number,
          p_name: input.name,
          p_notes: input.notes,
          p_exercises: input.exercises.map((e) => ({
            exercise_id: e.exerciseId,
            planned_sets: e.plannedSets,
            notes: e.notes ?? '',
            target_duration_seconds: e.target.durationSeconds,
            target_speed_kmh: e.target.speedKmh,
            target_incline_percent: e.target.inclinePercent,
          })),
        }),
      ),
    onSettled: (_data, _error, input) => invalidatePlans(input.id),
  });
}

export function useSetPlanActive() {
  return useMutation({
    mutationFn: async ({ id, active }: { id: number; active: boolean }) => {
      must(await supabase.from('workout_plans').update({ is_active: active }).eq('id', id));
    },
    onSettled: (_d, _e, { id }) => invalidatePlans(id),
  });
}

/** Only plans that were never used can be deleted; the database refuses otherwise. */
export function useDeletePlan() {
  return useMutation({
    mutationFn: async (id: number) => {
      must(await supabase.from('workout_plans').delete().eq('id', id));
    },
    onSettled: () => invalidatePlans(),
  });
}
