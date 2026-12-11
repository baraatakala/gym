import type { ExerciseKind, PastWorkout, PlanItem, PlanSummary, SetValues } from '@/data/types';
import { zonedLocalToInstant, type ISODate } from './dates';
import { setName } from './labels';
import { EMPTY_DRAFT, parseDecimal, toDraft, validateSetDraft, type SetDraft } from './setInput';

/** One exercise of a workout being logged afterwards (UI-24), with a row of inputs per set. */
export interface PastExerciseDraft {
  /** Identifies the row while the list changes. */
  key: number;
  exerciseId: number;
  name: string;
  kind: ExerciseKind;
  isBodyweight: boolean;
  sets: SetDraft[];
}

export interface PastWorkoutDraft {
  date: ISODate;
  /** 'HH:MM', on the tracker's clock. */
  start: string;
  /** How long it lasted, in minutes. */
  minutes: string;
  title: string;
  planId: number | null;
  notes: string;
  exercises: PastExerciseDraft[];
}

const isBlank = (d: SetDraft) => Object.values(d).every((v) => v.trim() === '');
const MAX_SETS = 20;

/** The rows a plan's exercise starts with: its planned sets, or one block of cardio with the plan's time, speed and incline. */
export function planRows(item: Pick<PlanItem, 'plannedSets' | 'target'>, kind: ExerciseKind): SetDraft[] {
  if (kind !== 'cardio') return Array.from({ length: Math.min(item.plannedSets, MAX_SETS) }, () => ({ ...EMPTY_DRAFT }));
  const t = item.target;
  const values: SetValues = {
    weightKg: null,
    reps: null,
    durationSeconds: t.durationSeconds,
    distanceKm: null,
    speedKmh: t.speedKmh,
    inclinePercent: t.inclinePercent,
  };
  return [t.durationSeconds === null && t.speedKmh === null && t.inclinePercent === null ? { ...EMPTY_DRAFT } : toDraft(values)];
}

/** A plan's exercises as rows to fill in, in the plan's order. */
export function draftFromPlan(
  items: readonly PlanItem[],
  plan: Pick<PlanSummary, 'id'>,
  exercises: ReadonlyMap<number, { isBodyweight: boolean }>,
  nextKey: () => number,
): PastExerciseDraft[] {
  return items
    .filter((i) => i.planId === plan.id)
    .sort((a, b) => a.position - b.position)
    .map((i) => ({
      key: nextKey(),
      exerciseId: i.exercise.id,
      name: i.exercise.name,
      kind: i.exercise.kind,
      isBodyweight: exercises.get(i.exercise.id)?.isBodyweight ?? false,
      sets: planRows(i, i.exercise.kind),
    }));
}

export type PastWorkoutResult = { ok: true; workout: PastWorkout } | { ok: false; error: string };

/**
 * The form as log_past_workout takes it. A set row left blank was not done, so it is left out, and so is an exercise
 * with no set filled in; a bodyweight set with no added weight has 0 kg. The first row that does not read is named.
 * The rules about time (it has ended, its length, midnight, overlaps) are the database's: it gives the reason.
 */
export function toPastWorkout(d: PastWorkoutDraft, timeZone: string): PastWorkoutResult {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return { ok: false, error: 'Enter the date of the workout.' };
  if (!/^\d{2}:\d{2}$/.test(d.start)) return { ok: false, error: 'Enter the time it started.' };
  const minutes = parseDecimal(d.minutes);
  if (minutes === null || Number.isNaN(minutes) || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
    return { ok: false, error: 'Enter how long it lasted, in whole minutes.' };
  }

  const exercises: PastWorkout['exercises'] = [];
  for (const e of d.exercises) {
    const sets: SetValues[] = [];
    const filled = e.sets.filter((s) => !isBlank(s));
    for (const [i, row] of e.sets.entries()) {
      if (isBlank(row)) continue;
      const draft = e.isBodyweight && e.kind === 'strength' && row.weight.trim() === '' ? { ...row, weight: '0' } : row;
      const result = validateSetDraft(e.kind, draft);
      if (!result.ok) {
        const name = setName(e.kind, i + 1, e.sets.length);
        return { ok: false, error: `${e.name}${name ? `, ${name.toLowerCase()}` : ''}: ${result.error}` };
      }
      sets.push(result.values);
    }
    if (filled.length > MAX_SETS) return { ok: false, error: `${e.name}: at most ${MAX_SETS} sets.` };
    if (sets.length > 0) exercises.push({ exerciseId: e.exerciseId, sets });
  }
  if (exercises.length === 0) return { ok: false, error: 'Fill in at least one set.' };

  const startedAt = zonedLocalToInstant(`${d.date}T${d.start}`, timeZone);
  return {
    ok: true,
    workout: {
      title: d.title.trim(),
      planId: d.planId,
      startedAt: startedAt.toISOString(),
      endedAt: new Date(startedAt.getTime() + minutes * 60_000).toISOString(),
      notes: d.notes.trim(),
      exercises,
    },
  };
}
