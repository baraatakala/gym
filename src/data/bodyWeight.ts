import { useMutation, useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { must } from '@/lib/errors';
import { fetchAll } from '@/lib/fetchAll';
import { keys, queryClient } from './queryClient';
import type { BodyWeightEntry } from './types';

export type Dataset = 'real' | 'demo';

async function fetchBodyWeights(dataset: Dataset): Promise<BodyWeightEntry[]> {
  const rows = await fetchAll((from, to) =>
    supabase
      .from('body_weight')
      .select('id, measured_at, weight_kg, notes, is_demo')
      .eq('is_demo', dataset === 'demo')
      .order('measured_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to),
  );
  return rows.map((r) => ({ id: r.id, measuredAt: r.measured_at, weightKg: Number(r.weight_kg), notes: r.notes, isDemo: r.is_demo }));
}

/** Readings newest first. Real and demo readings are never returned together. */
export function useBodyWeights(dataset: Dataset = 'real') {
  return useQuery({ queryKey: [...keys.bodyWeight, dataset], queryFn: () => fetchBodyWeights(dataset) });
}

const invalidate = () => queryClient.invalidateQueries({ queryKey: keys.bodyWeight });

export interface WeightInput {
  weightKg: number;
  measuredAt: string;
  notes: string;
}

export function useAddWeight() {
  return useMutation({
    mutationFn: async (input: WeightInput) => {
      must(
        await supabase.from('body_weight').insert({ weight_kg: input.weightKg, measured_at: input.measuredAt, notes: input.notes.trim() || null }),
      );
    },
    onSettled: invalidate,
  });
}

export function useUpdateWeight() {
  return useMutation({
    mutationFn: async ({ id, ...input }: WeightInput & { id: number }) => {
      must(
        await supabase
          .from('body_weight')
          .update({ weight_kg: input.weightKg, measured_at: input.measuredAt, notes: input.notes.trim() || null })
          .eq('id', id),
      );
    },
    onSettled: invalidate,
  });
}

export function useDeleteWeight() {
  return useMutation({
    mutationFn: async (id: number) => {
      must(await supabase.from('body_weight').delete().eq('id', id));
    },
    onSettled: invalidate,
  });
}
