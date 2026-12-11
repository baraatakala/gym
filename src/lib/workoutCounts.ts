import type { SessionSummary, WorkoutExercise } from '@/data/types';
import { formatNumber, plural } from './format';

/**
 * How far a workout has got. Sets are the sets of strength and timed exercises; a block of cardio is not a set and
 * is counted apart (UI-28), as workout_session_overview counts them.
 */
export type WorkoutCounts = Pick<SessionSummary, 'completedSets' | 'skippedSets' | 'remainingSets' | 'completedCardio' | 'skippedCardio' | 'remainingCardio'>;

/** The counts of the rows on screen, so a set marked done a moment ago already counts. */
export function countWorkout(exercises: readonly Pick<WorkoutExercise, 'exercise' | 'sets'>[]): WorkoutCounts {
  const c: WorkoutCounts = { completedSets: 0, skippedSets: 0, remainingSets: 0, completedCardio: 0, skippedCardio: 0, remainingCardio: 0 };
  for (const e of exercises) {
    const cardio = e.exercise.kind === 'cardio';
    for (const s of e.sets) {
      if (s.status === 'completed') c[cardio ? 'completedCardio' : 'completedSets']++;
      else if (s.status === 'skipped') c[cardio ? 'skippedCardio' : 'skippedSets']++;
      else c[cardio ? 'remainingCardio' : 'remainingSets']++;
    }
  }
  return c;
}

const setTotal = (c: WorkoutCounts) => c.completedSets + c.skippedSets + c.remainingSets;
const cardioTotal = (c: WorkoutCounts) => c.completedCardio + c.skippedCardio + c.remainingCardio;

/** "4 of 18 sets done, cardio to do". A workout of only cardio says nothing about sets. */
export function progressText(c: WorkoutCounts): string {
  const sets = setTotal(c);
  const cardio = cardioTotal(c);
  const parts: string[] = [];
  if (sets > 0 || cardio === 0) parts.push(`${formatNumber(c.completedSets, 0)} of ${plural(sets, 'set')} done`);
  if (cardio === 1) parts.push(c.completedCardio ? 'cardio done' : c.skippedCardio ? 'cardio skipped' : 'cardio to do');
  else if (cardio > 1) parts.push(`${formatNumber(c.completedCardio, 0)} of ${formatNumber(cardio, 0)} cardio done`);
  return parts.join(', ');
}

/** "15 sets and the cardio", "the cardio", or null when nothing is left to do. */
export function leftText(c: WorkoutCounts): string | null {
  const parts: string[] = [];
  if (c.remainingSets > 0) parts.push(plural(c.remainingSets, 'set'));
  if (c.remainingCardio > 0) parts.push('the cardio');
  return parts.length ? parts.join(' and ') : null;
}

/** "4 sets and the cardio", "the cardio", or "0 sets" when nothing is done. */
export function doneText(c: WorkoutCounts): string {
  const parts: string[] = [];
  if (c.completedSets > 0 || c.completedCardio === 0) parts.push(plural(c.completedSets, 'set'));
  if (c.completedCardio > 0) parts.push('the cardio');
  return parts.join(' and ');
}

/** Whether anything at all was done: a workout of only cardio counts. */
export const anythingDone = (c: Pick<WorkoutCounts, 'completedSets' | 'completedCardio'>) => c.completedSets + c.completedCardio > 0;
