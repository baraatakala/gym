/**
 * Weight/reps entry during a workout: parsing, stepping and pre-filled values.
 * The database enforces the real limits (weight 0–1000 kg, reps 1–1000); these
 * checks only catch typos before a request is made.
 */
import type { WorkoutExercise, WorkoutSet } from '@/data/types';
import type { PreviousPerformance } from '@/data/workouts';

/** Input text for a number: no grouping, at most two decimals. */
export const toInputText = (value: number) => String(Math.round(value * 100) / 100);

/** Parses "42.5" or "42,5"; null for blank text, NaN for anything else that is not a number. */
export function parseDecimal(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (t === '') return null;
  if (!/^\d*\.?\d*$/.test(t) || t === '.') return Number.NaN;
  return Number(t);
}

export type SetInputResult = { ok: true; weightKg: number; reps: number } | { ok: false; error: string };

export function validateSetInput(weightText: string, repsText: string): SetInputResult {
  const weight = parseDecimal(weightText);
  const reps = parseDecimal(repsText);
  if (weight === null) return { ok: false, error: 'Enter the weight (0 for none).' };
  if (Number.isNaN(weight)) return { ok: false, error: 'Weight must be a number, like 42.5.' };
  if (weight > 1000) return { ok: false, error: 'Weight must be 1,000 kg or less.' };
  if (/\.\d{3,}$/.test(weightText.trim().replace(',', '.'))) return { ok: false, error: 'Use at most two decimals for the weight.' };
  if (reps === null) return { ok: false, error: 'Enter the reps.' };
  if (Number.isNaN(reps) || !Number.isInteger(reps)) return { ok: false, error: 'Reps must be a whole number.' };
  if (reps < 1) return { ok: false, error: 'Reps must be at least 1.' };
  if (reps > 1000) return { ok: false, error: 'Reps must be 1,000 or fewer.' };
  return { ok: true, weightKg: Math.round(weight * 100) / 100, reps };
}

/** Adds `delta` to the number in `text`, never below `min`. Blank text starts from `min`. */
export function stepValue(text: string, delta: number, min: number): string {
  const current = parseDecimal(text);
  const base = current === null || Number.isNaN(current) ? min : current;
  return toInputText(Math.max(min, Math.round((base + delta) * 100) / 100));
}

export type SuggestionSource = 'previous-set' | 'last-time' | null;

export interface Suggestion {
  weight: string;
  reps: string;
  source: SuggestionSource;
}

/**
 * What to pre-fill for a set that is about to be done, so most sets need one tap:
 * the set just finished in this exercise, otherwise the same set last time,
 * otherwise nothing. Pre-filled values are shown in the inputs and are only
 * saved when the set is marked done.
 */
export function suggestSet(exercise: WorkoutExercise, set: WorkoutSet, last: PreviousPerformance | undefined): Suggestion {
  const earlier = exercise.sets
    .filter((s) => s.status === 'completed' && s.setNumber < set.setNumber && s.weightKg !== null && s.reps !== null)
    .at(-1);
  if (earlier) return { weight: toInputText(earlier.weightKg!), reps: String(earlier.reps), source: 'previous-set' };

  const previous = last?.sets.find((s) => s.setNumber === set.setNumber) ?? last?.sets.at(-1);
  if (previous) return { weight: toInputText(previous.weightKg), reps: String(previous.reps), source: 'last-time' };

  return { weight: exercise.exercise.isBodyweight ? '0' : '', reps: '', source: null };
}
