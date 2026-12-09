import { useMutation, useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { must } from '@/lib/errors';
import { keys, queryClient } from './queryClient';
import type { CatalogExercise } from './types';

async function fetchCatalog(): Promise<CatalogExercise[]> {
  const rows = must(await supabase.from('exercise_catalog').select('*').order('name'));
  return rows
    .filter((r) => r.id !== null && r.name !== null)
    .map((r) => ({
      id: r.id!,
      name: r.name!,
      primaryMuscle: r.primary_muscle ?? '',
      equipment: r.equipment,
      notes: r.notes,
      isActive: r.is_active ?? true,
      isBodyweight: r.is_bodyweight ?? false,
      planCount: r.plan_count ?? 0,
      historyCount: r.history_count ?? 0,
      lastPerformedAt: r.last_performed_at,
    }));
}

export function useExercises() {
  return useQuery({ queryKey: keys.exercises, queryFn: fetchCatalog });
}

const invalidateExercises = () =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: keys.exercises }),
    queryClient.invalidateQueries({ queryKey: keys.plans }),
    // Names and the bodyweight flag feed workouts, history and analytics.
    queryClient.invalidateQueries({ queryKey: ['session-exercises'] }),
    queryClient.invalidateQueries({ queryKey: keys.sessions }),
    queryClient.invalidateQueries({ queryKey: keys.setLog }),
  ]);

export interface ExerciseInput {
  id: number | null;
  name: string;
  primaryMuscle: string;
  equipment: string;
  notes: string;
  isBodyweight: boolean;
}

export function useSaveExercise() {
  return useMutation({
    mutationFn: async (input: ExerciseInput) => {
      const row = {
        name: input.name.trim(),
        primary_muscle: input.primaryMuscle.trim(),
        equipment: input.equipment.trim() || null,
        notes: input.notes.trim() || null,
        is_bodyweight: input.isBodyweight,
      };
      if (input.id === null) must(await supabase.from('exercises').insert(row));
      else must(await supabase.from('exercises').update(row).eq('id', input.id));
    },
    onSettled: invalidateExercises,
  });
}

export function useSetExerciseActive() {
  return useMutation({
    mutationFn: async ({ id, active }: { id: number; active: boolean }) => {
      must(await supabase.from('exercises').update({ is_active: active }).eq('id', id));
    },
    onSettled: invalidateExercises,
  });
}

/** Only exercises used by no plan and no workout can be deleted; the database refuses otherwise. */
export function useDeleteExercise() {
  return useMutation({
    mutationFn: async (id: number) => {
      must(await supabase.from('exercises').delete().eq('id', id));
    },
    onSettled: invalidateExercises,
  });
}
