/**
 * History's totals line: what a list of closed workouts adds up to, counted the way Progress counts (UI-17, UI-19),
 * with cardio counted apart from sets (UI-28).
 */
import { formatDistance, formatDuration } from './format';

const round = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;

/** The fields of a listed workout that History's totals use. */
export interface ListedWorkout {
  status: string;
  completedSets: number;
  completedCardio: number;
  totalReps: number;
  volumeKg: number;
  timedSeconds: number;
  distanceKm: number;
}

export interface ListTotals {
  /** Completed and timed-out workouts with a set or cardio done: the ones Progress counts. */
  workouts: number;
  sets: number;
  reps: number;
  volume: number;
  /** Time of the timed and cardio sets, and the distance of the cardio sets. */
  timedSeconds: number;
  distanceKm: number;
  /** Listed, but not counted in the numbers above. */
  cancelled: number;
  /** Timed out before anything was done: listed, not counted. */
  empty: number;
}

/** Totals of a list of closed workouts, counted the way Progress counts them (UI-17, UI-19). */
export function listTotals(sessions: readonly ListedWorkout[]): ListTotals {
  return sessions.reduce<ListTotals>(
    (t, s) =>
      s.status === 'cancelled'
        ? { ...t, cancelled: t.cancelled + 1 }
        : s.completedSets + s.completedCardio === 0
          ? { ...t, empty: t.empty + 1 }
          : {
              ...t,
              workouts: t.workouts + 1,
              sets: t.sets + s.completedSets,
              reps: t.reps + s.totalReps,
              volume: t.volume + s.volumeKg,
              timedSeconds: t.timedSeconds + s.timedSeconds,
              distanceKm: round(t.distanceKm + s.distanceKm, 3),
            },
    { workouts: 0, sets: 0, reps: 0, volume: 0, timedSeconds: 0, distanceKm: 0, cancelled: 0, empty: 0 },
  );
}

/** ", 1 h 5 min timed and cardio, 12.5 km": the time and distance totals, when there are any. */
export function timedNote({ timedSeconds, distanceKm }: { timedSeconds: number; distanceKm: number }): string {
  if (timedSeconds <= 0) return '';
  return `, ${formatDuration(timedSeconds)} timed and cardio${distanceKm > 0 ? `, ${formatDistance(distanceKm)}` : ''}`;
}

/** ", plus 1 cancelled and 1 with no set done (not counted)"; empty when every listed workout counts. */
export function notCountedNote({ cancelled, empty }: ListTotals): string {
  const parts = [cancelled > 0 && `${cancelled} cancelled`, empty > 0 && `${empty} with no set done`].filter(Boolean);
  return parts.length > 0 ? `, plus ${parts.join(' and ')} (not counted)` : '';
}
