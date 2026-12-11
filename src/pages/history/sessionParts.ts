import type { LoggedSet } from '@/data/workouts';
import type { ExerciseKind, SessionSummary } from '@/data/types';
import { formatClock, formatDistance, formatDuration, formatKg, formatNumber } from '@/lib/format';

/** One exercise of a finished workout with its sets, as the page and its PDF show it. */
export interface ExerciseGroup {
  workoutExerciseId: number;
  exerciseId: number;
  name: string;
  muscle: string;
  equipment: string | null;
  isBodyweight: boolean;
  kind: ExerciseKind;
  status: string;
  sets: LoggedSet[];
}

export function groupByExercise(log: readonly LoggedSet[]): ExerciseGroup[] {
  const groups = new Map<number, ExerciseGroup>();
  for (const s of log) {
    const g = groups.get(s.workoutExerciseId) ?? {
      workoutExerciseId: s.workoutExerciseId,
      exerciseId: s.exerciseId,
      name: s.exerciseName,
      muscle: s.muscle,
      equipment: s.equipment,
      isBodyweight: s.isBodyweight,
      kind: s.kind,
      status: s.exerciseStatus,
      sets: [],
    };
    g.sets.push(s);
    groups.set(s.workoutExerciseId, g);
  }
  return [...groups.values()];
}

export const SET_STATUS_TEXT = { completed: 'Done', skipped: 'Skipped', planned: 'Not done' } as const;

const blank = (value: number | null, text: (v: number) => string | number) => (value !== null ? text(value) : '');

/**
 * The PDF table of one exercise: the columns its kind records, and the time of day each set was done unless the
 * workout was logged afterwards (UI-24), when no set has a time of its own.
 */
export function pdfTable(
  ex: ExerciseGroup,
  time: (iso: string) => string,
  showTimes: boolean,
): { head: string[]; rows: (string | number)[][]; numeric: number[] } {
  const done = (s: LoggedSet) => (s.status === 'completed' ? s : null);
  let head: string[];
  let cells: (s: LoggedSet) => (string | number)[];
  if (ex.kind === 'strength') {
    head = ['Set', 'Status', 'Weight (kg)', 'Reps', 'Volume (kg)', 'Est. 1RM (kg)'];
    cells = (s) => [
      s.setNumber,
      SET_STATUS_TEXT[s.status],
      blank(done(s)?.weightKg ?? null, (v) => formatNumber(v, 2)),
      blank(done(s)?.reps ?? null, (v) => v),
      blank(s.volumeKg, (v) => formatNumber(v, 1)),
      blank(s.e1rmKg, (v) => formatNumber(v, 1)),
    ];
  } else if (ex.kind === 'cardio') {
    head = ['Interval', 'Status', 'Time', 'Distance (km)', 'Speed (km/h)', 'Incline (%)'];
    cells = (s) => [
      s.setNumber,
      SET_STATUS_TEXT[s.status],
      blank(done(s)?.durationSeconds ?? null, formatClock),
      blank(done(s)?.distanceKm ?? null, (v) => formatNumber(v, 3)),
      blank(s.speedKmh, (v) => formatNumber(v, 1)),
      blank(done(s)?.inclinePercent ?? null, (v) => formatNumber(v, 1)),
    ];
  } else {
    head = ['Set', 'Status', 'Time'];
    cells = (s) => [s.setNumber, SET_STATUS_TEXT[s.status], blank(done(s)?.durationSeconds ?? null, formatClock)];
  }
  const at = (s: LoggedSet) => (s.performedAt ? time(s.performedAt) : '');
  return {
    head: showTimes ? [...head, 'Done at'] : head,
    rows: ex.sets.map((s) => (showTimes ? [...cells(s), at(s)] : cells(s))),
    // Every column after the set number and its status holds a number or a time.
    numeric: Array.from({ length: head.length + (showTimes ? 1 : 0) - 2 }, (_, i) => i + 2),
  };
}

export interface Fact {
  label: string;
  value: string;
  note?: string;
}

/**
 * The headline numbers, on the page and in its PDF. A block of cardio is not a set (UI-28): cardio has its time,
 * timed holds theirs. Reps and volume are left out of a workout of only timed and cardio sets.
 */
export function sessionFacts(session: SessionSummary, log: readonly LoggedSet[]): Fact[] {
  const timeOf = (kind: ExerciseKind) => log.reduce((t, s) => t + (s.status === 'completed' && s.kind === kind ? (s.durationSeconds ?? 0) : 0), 0);
  const cardioSeconds = timeOf('cardio');
  const holdSeconds = timeOf('timed');
  const facts: Fact[] = [{ label: session.loggedAfterwards ? 'Duration' : 'Active time', value: formatDuration(session.activeSeconds) }];
  if (session.completedSets > 0 || session.completedCardio === 0) {
    facts.push({ label: 'Sets done', value: formatNumber(session.completedSets, 0), note: session.skippedSets ? `${session.skippedSets} skipped` : undefined });
  }
  if (session.totalReps > 0 || session.timedSeconds === 0) {
    facts.push({ label: 'Reps', value: formatNumber(session.totalReps, 0) }, { label: 'Volume', value: formatKg(session.volumeKg, 0) });
  }
  if (cardioSeconds > 0) facts.push({ label: 'Cardio', value: formatDuration(cardioSeconds) });
  if (session.distanceKm > 0) facts.push({ label: 'Distance', value: formatDistance(session.distanceKm) });
  if (holdSeconds > 0) facts.push({ label: 'Timed holds', value: formatDuration(holdSeconds) });
  return facts;
}

/** The small print under the sets: what the derived numbers mean, for the kinds shown. */
export function footnote(exercises: readonly ExerciseGroup[]): string {
  return [
    exercises.some((e) => e.kind === 'strength') &&
      'Est. 1RM is an estimate (Epley formula) for loaded sets of 1 to 12 reps. Bodyweight exercises add no volume.',
    exercises.some((e) => e.kind === 'cardio') && 'Speed is the speed entered, or else the distance divided by the time.',
  ]
    .filter(Boolean)
    .join(' ');
}
