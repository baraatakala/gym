/**
 * Each exercise's progress over a set of rows of `workout_set_log`: the number it is measured in, its value in the
 * first and the latest workout, and the change between them. Like lib/analytics.ts, it only picks and compares the
 * per-set numbers the database derived; it never fills a gap with a guess.
 */
import type { SetValues } from '@/data/types';
import { exerciseHistory, personalRecords, type ExerciseRecord, type ExerciseSession, type SetRow } from './analytics';
import type { ISODate } from './dates';
import { formatClock, formatDistance, formatKg, formatNumber, formatSetValues, plural } from './format';

/**
 * Loaded strength: the best estimated 1RM, or the heaviest set when a workout has no estimate (sets over 12 reps get
 * none). Bodyweight: the most reps. Timed: the longest hold. Cardio: the distance, or the time when no distance was
 * recorded.
 */
export type TrendMeasure = 'e1rm' | 'top' | 'reps' | 'longest' | 'distance' | 'time';

export const MEASURES: Record<TrendMeasure, { label: string; value: (h: ExerciseSession) => number | null; format: (v: number) => string }> = {
  e1rm: { label: 'Best est. 1RM', value: (h) => h.bestE1rmKg, format: (v) => formatKg(v, 1) },
  top: { label: 'Heaviest set', value: (h) => h.topWeightKg, format: (v) => formatKg(v, 2) },
  reps: { label: 'Most reps', value: (h) => (h.maxReps > 0 ? h.maxReps : null), format: (v) => plural(v, 'rep') },
  longest: { label: 'Longest', value: (h) => h.longestSeconds, format: formatClock },
  distance: { label: 'Distance', value: (h) => h.distanceKm, format: formatDistance },
  time: { label: 'Time', value: (h) => h.totalSeconds, format: formatClock },
};

export interface TrendPoint {
  value: number;
  date: ISODate;
  sessionId: number;
}

export interface ExerciseTrend {
  record: ExerciseRecord;
  measure: TrendMeasure;
  /** The measure in the first and the latest workout with a value. */
  first: TrendPoint | null;
  latest: TrendPoint | null;
  /** latest − first; null with fewer than two workouts with a value (one workout is not a trend, UI-22). */
  change: number | null;
}

function measureOf(record: ExerciseRecord, history: readonly ExerciseSession[]): TrendMeasure {
  // Measured the same way at both ends of the range, or the change would compare two different numbers.
  const ends = [history[0], history.at(-1)].filter((h): h is ExerciseSession => h !== undefined);
  if (record.kind === 'timed') return 'longest';
  if (record.kind === 'cardio') return ends.every((h) => h.distanceKm !== null) ? 'distance' : 'time';
  if (record.isBodyweight) return 'reps';
  return ends.every((h) => h.bestE1rmKg !== null) ? 'e1rm' : 'top';
}

const round = (v: number) => Math.round(v * 1000) / 1000;

/** One trend per exercise with a completed set; the most trained first. */
export function exerciseTrends(rows: readonly SetRow[]): ExerciseTrend[] {
  return personalRecords(rows)
    .map((record) => {
      const history = exerciseHistory(rows, record.exerciseId);
      const measure = measureOf(record, history);
      const points = history.flatMap((h) => {
        const value = MEASURES[measure].value(h);
        return value === null ? [] : [{ value, date: h.date, sessionId: h.sessionId }];
      });
      const first = points[0] ?? null;
      const latest = points.at(-1) ?? null;
      return { record, measure, first, latest, change: first && latest && points.length > 1 ? round(latest.value - first.value) : null };
    })
    .sort((a, b) => b.record.sessions - a.record.sessions || a.record.name.localeCompare(b.record.name));
}

/** "Up 5 kg", "Down 1 rep", "No change": the change in words, with no colour needed. Null without a trend. */
export function changeText(trend: Pick<ExerciseTrend, 'measure' | 'change'>): string | null {
  const { change, measure } = trend;
  if (change === null) return null;
  if (change === 0) return 'No change';
  const size = Math.abs(change);
  const amount =
    measure === 'reps'
      ? plural(size, 'rep')
      : measure === 'longest' || measure === 'time'
        ? formatClock(size)
        : measure === 'distance'
          ? formatDistance(size)
          : formatKg(size, measure === 'e1rm' ? 1 : 2);
  return `${change > 0 ? 'Up' : 'Down'} ${amount}`;
}

/** The change as a share of the first value: "+12%", for a sense of scale; null without a trend or from zero. */
export function changePercent(trend: Pick<ExerciseTrend, 'first' | 'change'>): string | null {
  if (trend.change === null || !trend.first || trend.first.value === 0) return null;
  const pct = (trend.change / trend.first.value) * 100;
  return `${pct > 0 ? '+' : pct < 0 ? '−' : ''}${formatNumber(Math.abs(pct), 0)}%`;
}

/** "Up 5 kg (+8%)", or "No trend yet" from a single workout (UI-22). */
export function trendText(trend: Pick<ExerciseTrend, 'measure' | 'first' | 'change'>): string {
  const change = changeText(trend);
  if (!change) return 'No trend yet';
  const percent = changePercent(trend);
  return percent ? `${change} (${percent})` : change;
}

export interface ExerciseWorkout {
  sessionId: number;
  title: string;
  date: ISODate;
  startedAt: string;
  /** Its completed sets of the exercise, in order, as text: "40 kg × 10", "4.2 km in 25:30 at 10 km/h". */
  sets: string[];
}

const valuesOf = (r: SetRow): SetValues => ({
  weightKg: r.weightKg,
  reps: r.reps,
  durationSeconds: r.durationSeconds,
  distanceKm: r.distanceKm,
  // As entered: a speed the view derived from distance and time was not set on the machine.
  speedKmh: r.enteredSpeedKmh,
  inclinePercent: r.inclinePercent,
});

/** Workout by workout, newest first: what was done of one exercise. */
export function exerciseWorkouts(rows: readonly SetRow[], exerciseId: number): ExerciseWorkout[] {
  const bySession = new Map<number, SetRow[]>();
  for (const r of rows) {
    if (r.exerciseId !== exerciseId || r.status !== 'completed') continue;
    bySession.set(r.sessionId, [...(bySession.get(r.sessionId) ?? []), r]);
  }
  return [...bySession.values()]
    .map((sets) => {
      const first = sets[0]!;
      return {
        sessionId: first.sessionId,
        title: first.sessionTitle,
        date: first.sessionDate,
        startedAt: first.sessionStartedAt,
        sets: [...sets].sort((a, b) => a.setNumber - b.setNumber).map((r) => formatSetValues(valuesOf(r), r.kind, r.isBodyweight)),
      };
    })
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}
