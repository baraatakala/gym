/**
 * Set entry during a workout, and a plan's cardio target: parsing, stepping and pre-filled values.
 * Strength sets take weight and reps; timed and cardio sets take a time (minutes
 * and seconds); cardio sets also take an optional distance, speed and incline. The
 * database enforces the real limits (weight 0–1000 kg, reps 1–1000, time 1 s–24 h,
 * distance up to 1,000 km, speed up to 100 km/h, incline 0–40 %); these checks only
 * catch typos before a request is made.
 */
import type { CardioTarget, ExerciseKind, PreviousPerformance, SetValues, WorkoutExercise, WorkoutSet } from '@/data/types';

/** Input text for a number: no grouping, at most `decimals` decimals. */
export const toInputText = (value: number, decimals = 2) => String(Math.round(value * 10 ** decimals) / 10 ** decimals);

/** Parses "42.5" or "42,5"; null for blank text, NaN for anything else that is not a number. */
export function parseDecimal(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (t === '') return null;
  if (!/^\d*\.?\d*$/.test(t) || t === '.') return Number.NaN;
  return Number(t);
}

const tooManyDecimals = (text: string, max: number) => new RegExp(`\\.\\d{${max + 1},}$`).test(text.trim().replace(',', '.'));

export type StrengthInputResult = { ok: true; weightKg: number; reps: number } | { ok: false; error: string };

export function validateSetInput(weightText: string, repsText: string): StrengthInputResult {
  const weight = parseDecimal(weightText);
  const reps = parseDecimal(repsText);
  if (weight === null) return { ok: false, error: 'Enter the weight (0 for none).' };
  if (Number.isNaN(weight)) return { ok: false, error: 'Weight must be a number, like 42.5.' };
  if (weight > 1000) return { ok: false, error: 'Weight must be 1,000 kg or less.' };
  if (tooManyDecimals(weightText, 2)) return { ok: false, error: 'Use at most two decimals for the weight.' };
  if (reps === null) return { ok: false, error: 'Enter the reps.' };
  if (Number.isNaN(reps) || !Number.isInteger(reps)) return { ok: false, error: 'Reps must be a whole number.' };
  if (reps < 1) return { ok: false, error: 'Reps must be at least 1.' };
  if (reps > 1000) return { ok: false, error: 'Reps must be 1,000 or fewer.' };
  return { ok: true, weightKg: Math.round(weight * 100) / 100, reps };
}

/** The text in a set's inputs: weight and reps, or minutes and seconds, plus distance, speed and incline for cardio. */
export interface SetDraft {
  weight: string;
  reps: string;
  minutes: string;
  seconds: string;
  distance: string;
  speed: string;
  incline: string;
}

export const EMPTY_DRAFT: SetDraft = { weight: '', reps: '', minutes: '', seconds: '', distance: '', speed: '', incline: '' };

/** The inputs filled with a set's values: to edit a done set, or as a suggestion. */
export function toDraft(values: SetValues): SetDraft {
  const time = values.durationSeconds;
  return {
    weight: values.weightKg !== null ? toInputText(values.weightKg) : '',
    reps: values.reps !== null ? String(values.reps) : '',
    minutes: time !== null ? String(Math.floor(time / 60)) : '',
    seconds: time !== null ? String(time % 60) : '',
    distance: values.distanceKm !== null ? toInputText(values.distanceKm, 3) : '',
    speed: values.speedKmh !== null ? toInputText(values.speedKmh, 1) : '',
    incline: values.inclinePercent !== null ? toInputText(values.inclinePercent, 1) : '',
  };
}

export type SetInputResult = { ok: true; values: SetValues } | { ok: false; error: string };

/**
 * A timed or cardio set: minutes and seconds (either may be blank, and seconds
 * may run past 59: 90 s is 1:30), plus a distance for cardio. A blank or zero
 * distance means none was shown.
 */
export function validateTimedInput(minutesText: string, secondsText: string, distanceText: string | null): SetInputResult {
  const minutes = parseDecimal(minutesText) ?? 0;
  const seconds = parseDecimal(secondsText) ?? 0;
  if (Number.isNaN(minutes) || !Number.isInteger(minutes)) return { ok: false, error: 'Minutes must be a whole number.' };
  if (Number.isNaN(seconds) || !Number.isInteger(seconds)) return { ok: false, error: 'Seconds must be a whole number.' };
  const total = minutes * 60 + seconds;
  if (total < 1) return { ok: false, error: 'Enter the time.' };
  if (total > 86_400) return { ok: false, error: 'The time must be 24 hours or less.' };

  let distanceKm: number | null = null;
  const distance = distanceText === null ? null : parseDecimal(distanceText);
  if (distance !== null) {
    if (Number.isNaN(distance)) return { ok: false, error: 'Distance must be a number, like 5.2.' };
    if (distance > 1000) return { ok: false, error: 'Distance must be 1,000 km or less.' };
    if (tooManyDecimals(distanceText!, 3)) return { ok: false, error: 'Use at most three decimals for the distance.' };
    distanceKm = distance > 0 ? Math.round(distance * 1000) / 1000 : null;
  }
  return { ok: true, values: { weightKg: null, reps: null, durationSeconds: total, distanceKm, speedKmh: null, inclinePercent: null } };
}

export type SettingsResult = { ok: true; speedKmh: number | null; inclinePercent: number | null } | { ok: false; error: string };

/**
 * The speed and incline set on a cardio machine, both optional. A blank or zero
 * speed means none was set; an incline of 0 is a flat run and is kept.
 */
export function validateCardioSettings(speedText: string, inclineText: string): SettingsResult {
  const speed = parseDecimal(speedText);
  const incline = parseDecimal(inclineText);
  if (Number.isNaN(speed)) return { ok: false, error: 'Speed must be a number, like 10.5.' };
  if (speed !== null && speed > 100) return { ok: false, error: 'Speed must be 100 km/h or less.' };
  if (tooManyDecimals(speedText, 1)) return { ok: false, error: 'Use at most one decimal for the speed.' };
  if (Number.isNaN(incline)) return { ok: false, error: 'Incline must be a number from 0 to 40, like 2.5.' };
  if (incline !== null && incline > 40) return { ok: false, error: 'Incline must be 40 % or less.' };
  if (tooManyDecimals(inclineText, 1)) return { ok: false, error: 'Use at most one decimal for the incline.' };
  return { ok: true, speedKmh: speed ? speed : null, inclinePercent: incline };
}

/** Checks the inputs the exercise's kind uses and returns the values to save. */
export function validateSetDraft(kind: ExerciseKind, draft: SetDraft): SetInputResult {
  if (kind === 'timed') return validateTimedInput(draft.minutes, draft.seconds, null);
  if (kind === 'cardio') {
    const time = validateTimedInput(draft.minutes, draft.seconds, draft.distance);
    if (!time.ok) return time;
    const settings = validateCardioSettings(draft.speed, draft.incline);
    if (!settings.ok) return settings;
    return { ok: true, values: { ...time.values, speedKmh: settings.speedKmh, inclinePercent: settings.inclinePercent } };
  }
  const result = validateSetInput(draft.weight, draft.reps);
  return result.ok
    ? { ok: true, values: { weightKg: result.weightKg, reps: result.reps, durationSeconds: null, distanceKm: null, speedKmh: null, inclinePercent: null } }
    : result;
}

/** The text in a plan's cardio inputs: whole minutes, speed and incline, each optional. */
export interface TargetDraft {
  minutes: string;
  speed: string;
  incline: string;
}

export const NO_TARGET: CardioTarget = { durationSeconds: null, speedKmh: null, inclinePercent: null };

export const hasTarget = (t: CardioTarget) => t.durationSeconds !== null || t.speedKmh !== null || t.inclinePercent !== null;

export const toTargetDraft = (t: CardioTarget): TargetDraft => ({
  minutes: t.durationSeconds !== null ? String(Math.round(t.durationSeconds / 60)) : '',
  speed: t.speedKmh !== null ? toInputText(t.speedKmh, 1) : '',
  incline: t.inclinePercent !== null ? toInputText(t.inclinePercent, 1) : '',
});

export type TargetResult = { ok: true; target: CardioTarget } | { ok: false; error: string };

/** A plan's cardio target. Blank inputs (or 0 minutes) plan nothing for that measure. */
export function validateCardioTarget(draft: TargetDraft): TargetResult {
  const minutes = parseDecimal(draft.minutes);
  if (Number.isNaN(minutes) || (minutes !== null && !Number.isInteger(minutes))) return { ok: false, error: 'Minutes must be a whole number.' };
  if (minutes !== null && minutes > 1440) return { ok: false, error: 'The time must be 24 hours or less.' };
  const settings = validateCardioSettings(draft.speed, draft.incline);
  if (!settings.ok) return settings;
  return { ok: true, target: { durationSeconds: minutes ? minutes * 60 : null, speedKmh: settings.speedKmh, inclinePercent: settings.inclinePercent } };
}

/** Adds `delta` to the number in `text`, never below `min`. Blank text starts from `min`. */
export function stepValue(text: string, delta: number, min: number): string {
  const current = parseDecimal(text);
  const base = current === null || Number.isNaN(current) ? min : current;
  return toInputText(Math.max(min, Math.round((base + delta) * 100) / 100));
}

export type SuggestionSource = 'previous-set' | 'plan' | 'last-time' | null;

export interface Suggestion extends SetDraft {
  source: SuggestionSource;
}

/**
 * What to pre-fill for a set that is about to be done, so most sets need one tap:
 * the set just finished in this exercise, otherwise the plan's cardio target,
 * otherwise the same set last time, otherwise nothing. Pre-filled values are shown
 * in the inputs and are only saved when the set is marked done.
 */
export function suggestSet(exercise: WorkoutExercise, set: WorkoutSet, last: PreviousPerformance | undefined): Suggestion {
  const { kind, isBodyweight } = exercise.exercise;
  const recorded = (s: SetValues) => (kind === 'strength' ? s.weightKg !== null && s.reps !== null : s.durationSeconds !== null);

  const earlier = exercise.sets.filter((s) => s.status === 'completed' && s.setNumber < set.setNumber && recorded(s)).at(-1);
  if (earlier) return { ...toDraft(earlier), source: 'previous-set' };

  if (kind === 'cardio' && hasTarget(exercise.target)) {
    return { ...toDraft({ weightKg: null, reps: null, distanceKm: null, ...exercise.target }), source: 'plan' };
  }

  const lastSets = last?.sets.filter(recorded) ?? [];
  const previous = lastSets.find((s) => s.setNumber === set.setNumber) ?? lastSets.at(-1);
  if (previous) return { ...toDraft(previous), source: 'last-time' };

  return { ...EMPTY_DRAFT, weight: kind === 'strength' && isBodyweight ? '0' : '', source: null };
}
