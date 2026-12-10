import type { ExerciseKind, ExpiryReason, SessionStatus } from '@/data/types';

export type BadgeTone = 'neutral' | 'done' | 'warn' | 'danger' | 'now' | 'outline';

export const SESSION_STATUS: Record<SessionStatus, { label: string; tone: BadgeTone }> = {
  in_progress: { label: 'In progress', tone: 'now' },
  paused: { label: 'Paused', tone: 'warn' },
  completed: { label: 'Completed', tone: 'done' },
  expired: { label: 'Ended by time limit', tone: 'neutral' },
  cancelled: { label: 'Cancelled', tone: 'outline' },
};

export const sessionStatusLabel = (status: SessionStatus) => SESSION_STATUS[status].label;

/** The kinds of exercise, in the order the exercise form offers them. */
export const EXERCISE_KINDS: readonly ExerciseKind[] = ['strength', 'timed', 'cardio'];

/** A kind as read from the database; anything else counts as strength, the column's default. */
export const asExerciseKind = (value: string | null | undefined): ExerciseKind => EXERCISE_KINDS.find((k) => k === value) ?? 'strength';

/** What each kind of exercise records, as the exercise form offers them. */
export const EXERCISE_KIND: Record<ExerciseKind, { label: string; hint: string }> = {
  strength: { label: 'Strength', hint: 'Weight and reps, or reps alone for a bodyweight exercise.' },
  timed: { label: 'Timed', hint: 'A hold for time, such as a plank or a wall sit.' },
  cardio: { label: 'Cardio', hint: 'Time, speed and incline, plus the distance if the machine shows one.' },
};

/**
 * What one set is called on screen. Cardio is usually one block of time, which needs no name;
 * when it is split into several, each part is an interval.
 */
export function setName(kind: ExerciseKind, setNumber: number, setCount: number): string | null {
  if (kind !== 'cardio') return `Set ${setNumber}`;
  return setCount > 1 ? `Interval ${setNumber}` : null;
}

/** Why a workout ends (or ended) on its own, in plain words. */
export function expiryReasonText(reason: ExpiryReason, limits: { inactivityMinutes: number; maxPauseMinutes: number; maxSessionMinutes: number }) {
  switch (reason) {
    case 'inactivity':
      return `${limits.inactivityMinutes} minutes without a logged set`;
    case 'pause':
      return `paused for ${limits.maxPauseMinutes} minutes`;
    case 'max_duration':
      return `the ${formatLimit(limits.maxSessionMinutes)} limit`;
    case 'midnight':
      return 'midnight';
  }
}

const formatLimit = (minutes: number) => (minutes % 60 === 0 ? `${minutes / 60}-hour` : `${minutes}-minute`);
