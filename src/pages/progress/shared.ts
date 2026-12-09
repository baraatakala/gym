import { formatKg, plural } from '@/lib/format';
import type { BreakdownBy, PeriodPoint } from '@/lib/analytics';

/** Which closed workouts count: completed only, or also those a time limit ended. */
export type Counted = 'closed' | 'completed';
export type Metric = 'volume' | 'sets' | 'workouts';

export const METRICS: Record<Metric, { label: string; value: (p: PeriodPoint) => number; format: (v: number) => string; unit: string }> = {
  volume: { label: 'Volume', value: (p) => p.volumeKg, format: (v) => formatKg(v, 0), unit: 'kg' },
  sets: { label: 'Sets done', value: (p) => p.sets, format: (v) => plural(v, 'set'), unit: 'sets' },
  workouts: { label: 'Workouts', value: (p) => p.workouts, format: (v) => plural(v, 'workout'), unit: 'workouts' },
};

export const BREAKDOWN_LABEL: Record<BreakdownBy, string> = { muscle: 'muscle', exercise: 'exercise', plan: 'plan' };

/** Shown where a record does not exist yet. */
export const DASH = '–';
