import { formatDistance, formatDuration, formatKg, formatNumber, plural } from '@/lib/format';
import type { BreakdownBy, PeriodPoint, Summary } from '@/lib/analytics';

/** Which closed workouts count: completed only, or also those a time limit ended. */
export type Counted = 'closed' | 'completed';
export type Metric = 'volume' | 'sets' | 'workouts' | 'cardio';

export const METRICS: Record<Metric, { label: string; value: (p: PeriodPoint) => number; format: (v: number) => string; unit: string }> = {
  volume: { label: 'Volume', value: (p) => p.volumeKg, format: (v) => formatKg(v, 0), unit: 'kg' },
  sets: { label: 'Sets done', value: (p) => p.sets, format: (v) => plural(v, 'set'), unit: 'sets' },
  workouts: { label: 'Workouts', value: (p) => p.workouts, format: (v) => plural(v, 'workout'), unit: 'workouts' },
  // In whole minutes, so the axis reads as minutes.
  cardio: { label: 'Cardio', value: (p) => Math.round(p.cardioSeconds / 60), format: (v) => formatDuration(v * 60), unit: 'min' },
};

export const BREAKDOWN_LABEL: Record<BreakdownBy, string> = { muscle: 'muscle', exercise: 'exercise', plan: 'plan' };

/** Shown where a record does not exist yet. */
export const DASH = '–';

export interface Tile {
  label: string;
  value: string;
  note?: string;
}

/**
 * The totals at the top of Progress and its PDF. Cardio is counted by its time, not as sets (UI-28); holds by theirs.
 * Tiles for cardio, distance and holds appear only when there are some.
 */
export function progressTiles(s: Summary): Tile[] {
  const holdSeconds = s.timedSeconds - s.cardioSeconds;
  return [
    { label: 'Workouts', value: formatNumber(s.workouts, 0) },
    { label: 'Sets done', value: formatNumber(s.completedSets, 0), note: s.skippedSets ? `${formatNumber(s.skippedSets, 0)} skipped` : undefined },
    { label: 'Reps', value: formatNumber(s.reps, 0) },
    { label: 'Volume', value: formatKg(s.volumeKg, 0) },
    ...(s.cardioSeconds > 0 ? [{ label: 'Cardio', value: formatDuration(s.cardioSeconds) }] : []),
    ...(s.distanceKm > 0 ? [{ label: 'Distance', value: formatDistance(s.distanceKm) }] : []),
    ...(holdSeconds > 0 ? [{ label: 'Timed holds', value: formatDuration(holdSeconds) }] : []),
    { label: 'Training days', value: formatNumber(s.trainingDays, 0) },
    { label: 'Exercises', value: formatNumber(s.exercises, 0) },
  ];
}
