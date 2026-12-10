import type { ISODate } from '@/lib/dates';

export type SessionStatus = 'in_progress' | 'paused' | 'completed' | 'expired' | 'cancelled';
export type ExerciseStatus = 'pending' | 'in_progress' | 'completed' | 'skipped';
export type SetStatus = 'planned' | 'completed' | 'skipped';
/** Which limit ends an open workout first (private.workout_session_deadline). */
export type ExpiryReason = 'pause' | 'inactivity' | 'max_duration' | 'midnight';

/** What an exercise records: weight × reps, a hold's time, or cardio time and distance (exercises.kind). */
export type ExerciseKind = 'strength' | 'timed' | 'cardio';

export const OPEN_STATUSES: readonly SessionStatus[] = ['in_progress', 'paused'];
export const isOpen = (status: SessionStatus) => status === 'in_progress' || status === 'paused';

export interface Settings {
  timeZone: string;
  timeFormat: '12h' | '24h';
  maxSessionMinutes: number;
  inactivityMinutes: number;
  maxPauseMinutes: number;
}

/** A row of workout_session_overview, narrowed, plus when it was fetched. */
export interface SessionSummary {
  id: number;
  title: string;
  status: SessionStatus;
  planId: number | null;
  isDemo: boolean;
  notes: string | null;
  startedAt: string;
  startedOn: ISODate;
  endedAt: string | null;
  lastActivityAt: string;
  pausedAt: string | null;
  pauseSeconds: number;
  /** Active time (excludes pauses) as of `serverNow`. */
  activeSeconds: number;
  expiresAt: string | null;
  expiryReason: ExpiryReason | null;
  serverNow: string;
  /** Browser clock (ms) when the row arrived; with serverNow this gives the clock offset. */
  fetchedAt: number;
  exerciseCount: number;
  completedExercises: number;
  skippedExercises: number;
  completedSets: number;
  skippedSets: number;
  remainingSets: number;
  totalReps: number;
  volumeKg: number;
  /** Time of the completed timed and cardio sets, in seconds. */
  timedSeconds: number;
  distanceKm: number;
}

/**
 * What one set records. Strength: weight and reps. Timed: a time. Cardio: a time, and if known the distance and
 * the speed and incline set on the machine.
 */
export interface SetValues {
  weightKg: number | null;
  reps: number | null;
  durationSeconds: number | null;
  distanceKm: number | null;
  speedKmh: number | null;
  inclinePercent: number | null;
}

/** What a plan asks of a cardio exercise: a time, speed and incline, each optional (all null for other exercises). */
export interface CardioTarget {
  durationSeconds: number | null;
  speedKmh: number | null;
  inclinePercent: number | null;
}

export interface WorkoutSet extends SetValues {
  id: number;
  setNumber: number;
  status: SetStatus;
  performedAt: string | null;
}

export interface WorkoutExercise {
  id: number;
  position: number;
  plannedSets: number;
  status: ExerciseStatus;
  notes: string | null;
  /** The plan's target for a cardio exercise, copied when the workout started. */
  target: CardioTarget;
  exercise: {
    id: number;
    name: string;
    primaryMuscle: string;
    equipment: string | null;
    isBodyweight: boolean;
    kind: ExerciseKind;
  };
  sets: WorkoutSet[];
}

export interface CatalogExercise {
  id: number;
  name: string;
  primaryMuscle: string;
  equipment: string | null;
  notes: string | null;
  isActive: boolean;
  isBodyweight: boolean;
  kind: ExerciseKind;
  planCount: number;
  historyCount: number;
  lastPerformedAt: string | null;
}

export interface PlanSummary {
  id: number;
  name: string;
  notes: string | null;
  isActive: boolean;
  exerciseCount: number;
  /** Sets of strength and timed exercises; cardio is counted by time instead. */
  plannedSetCount: number;
  cardioCount: number;
  plannedCardioSeconds: number;
  sessionCount: number;
  lastStartedAt: string | null;
  hasHistory: boolean;
}

export interface PlanExercise {
  exerciseId: number;
  /** Always 1 for a cardio exercise, which is planned by its target instead. */
  plannedSets: number;
  notes: string | null;
  target: CardioTarget;
}

export interface PlanDetail {
  id: number;
  name: string;
  notes: string | null;
  isActive: boolean;
  exercises: PlanExercise[];
}

export interface BodyWeightEntry {
  id: number;
  measuredAt: string;
  weightKg: number;
  notes: string | null;
  isDemo: boolean;
}

/** One completed set of an earlier workout, shown as a hint while logging the same exercise. */
export interface PreviousSet extends SetValues {
  setNumber: number;
}

/** The completed sets of the latest earlier real workout with this exercise. */
export interface PreviousPerformance {
  sessionId: number;
  startedAt: string;
  sets: PreviousSet[];
}
