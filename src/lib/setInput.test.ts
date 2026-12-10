import { describe, expect, it } from 'vitest';
import type { ExerciseKind, WorkoutExercise, WorkoutSet } from '@/data/types';
import { EMPTY_DRAFT, parseDecimal, stepValue, suggestSet, toDraft, validateSetDraft, validateSetInput, validateTimedInput } from './setInput';

/** The inputs of a strength set with this weight and these reps. */
const strength = (weight: string, reps: string) => ({ ...EMPTY_DRAFT, weight, reps });
const timed = (durationSeconds: number, distanceKm: number | null = null) => ({ weightKg: null, reps: null, durationSeconds, distanceKm });

describe('parseDecimal', () => {
  it('accepts a decimal point or comma', () => {
    expect(parseDecimal('42.5')).toBe(42.5);
    expect(parseDecimal(' 42,5 ')).toBe(42.5);
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('abc')).toBeNaN();
    expect(parseDecimal('.')).toBeNaN();
    expect(parseDecimal('-5')).toBeNaN();
    expect(parseDecimal('1e3')).toBeNaN();
  });
});

describe('validateSetInput', () => {
  it('accepts a normal set, including zero added weight', () => {
    expect(validateSetInput('80', '5')).toEqual({ ok: true, weightKg: 80, reps: 5 });
    expect(validateSetInput('42,5', '10')).toEqual({ ok: true, weightKg: 42.5, reps: 10 });
    expect(validateSetInput('0', '12')).toEqual({ ok: true, weightKg: 0, reps: 12 });
  });

  it.each([
    ['', '5', 'Enter the weight (0 for none).'],
    ['ten', '5', 'Weight must be a number, like 42.5.'],
    ['1000.5', '5', 'Weight must be 1,000 kg or less.'],
    ['42.555', '5', 'Use at most two decimals for the weight.'],
    ['80', '', 'Enter the reps.'],
    ['80', '5.5', 'Reps must be a whole number.'],
    ['80', '0', 'Reps must be at least 1.'],
    ['80', '1001', 'Reps must be 1,000 or fewer.'],
  ])('rejects weight %j and reps %j', (weight, reps, error) => {
    expect(validateSetInput(weight, reps)).toEqual({ ok: false, error });
  });
});

describe('validateTimedInput', () => {
  it('adds minutes and seconds; either may be blank and seconds may pass 59', () => {
    expect(validateTimedInput('1', '30', null)).toEqual({ ok: true, values: timed(90) });
    expect(validateTimedInput('', '45', null)).toEqual({ ok: true, values: timed(45) });
    expect(validateTimedInput('30', '', null)).toEqual({ ok: true, values: timed(1800) });
    expect(validateTimedInput('0', '90', null)).toEqual({ ok: true, values: timed(90) });
  });

  it('takes an optional distance for cardio, to the metre; blank or zero means none', () => {
    expect(validateTimedInput('30', '0', '5')).toEqual({ ok: true, values: timed(1800, 5) });
    expect(validateTimedInput('30', '0', '5,25')).toEqual({ ok: true, values: timed(1800, 5.25) });
    expect(validateTimedInput('30', '0', '')).toEqual({ ok: true, values: timed(1800) });
    expect(validateTimedInput('30', '0', '0')).toEqual({ ok: true, values: timed(1800) });
  });

  it.each([
    ['', '', null, 'Enter the time.'],
    ['0', '0', null, 'Enter the time.'],
    ['1.5', '0', null, 'Minutes must be a whole number.'],
    ['1', 'ten', null, 'Seconds must be a whole number.'],
    ['1440', '1', null, 'The time must be 24 hours or less.'],
    ['30', '0', 'far', 'Distance must be a number, like 5.2.'],
    ['30', '0', '1000.5', 'Distance must be 1,000 km or less.'],
    ['30', '0', '5.1234', 'Use at most three decimals for the distance.'],
  ])('rejects %j min, %j s, distance %j', (minutes, seconds, distance, error) => {
    expect(validateTimedInput(minutes, seconds, distance)).toEqual({ ok: false, error });
  });
});

describe('validateSetDraft', () => {
  const draft = { weight: '60', reps: '10', minutes: '2', seconds: '5', distance: '1.5' };

  it('reads only the inputs of the exercise kind, and clears the others', () => {
    expect(validateSetDraft('strength', draft)).toEqual({ ok: true, values: { weightKg: 60, reps: 10, durationSeconds: null, distanceKm: null } });
    expect(validateSetDraft('timed', draft)).toEqual({ ok: true, values: timed(125) });
    expect(validateSetDraft('cardio', draft)).toEqual({ ok: true, values: timed(125, 1.5) });
    expect(validateSetDraft('strength', { ...draft, reps: '' })).toEqual({ ok: false, error: 'Enter the reps.' });
  });

  it('round-trips a saved set through the inputs', () => {
    expect(toDraft(timed(3725, 12.345))).toEqual({ weight: '', reps: '', minutes: '62', seconds: '5', distance: '12.345' });
    expect(validateSetDraft('cardio', toDraft(timed(3725, 12.345)))).toEqual({ ok: true, values: timed(3725, 12.345) });
    expect(toDraft({ weightKg: 42.5, reps: 8, durationSeconds: null, distanceKm: null })).toEqual(strength('42.5', '8'));
  });
});

describe('stepValue', () => {
  it('steps up and down, never below the minimum', () => {
    expect(stepValue('80', 2.5, 0)).toBe('82.5');
    expect(stepValue('80', -2.5, 0)).toBe('77.5');
    expect(stepValue('1', -2.5, 0)).toBe('0');
    expect(stepValue('', 2.5, 0)).toBe('2.5');
    expect(stepValue('7', 1, 1)).toBe('8');
    expect(stepValue('abc', 1, 1)).toBe('2');
    expect(stepValue('0.1', 0.2, 0)).toBe('0.3');
  });
});

describe('suggestSet', () => {
  const set = (setNumber: number, status: WorkoutSet['status'], weightKg: number | null = null, reps: number | null = null): WorkoutSet => ({
    id: setNumber,
    setNumber,
    status,
    weightKg,
    reps,
    durationSeconds: null,
    distanceKm: null,
    performedAt: null,
  });
  const exercise = (sets: WorkoutSet[], isBodyweight = false, kind: ExerciseKind = 'strength'): WorkoutExercise => ({
    id: 1,
    position: 1,
    plannedSets: sets.length,
    status: 'in_progress',
    notes: null,
    exercise: { id: 10, name: 'Lat Pulldown', primaryMuscle: 'Back', equipment: 'Cable', isBodyweight, kind },
    sets,
  });
  const lastTime = {
    sessionId: 7,
    startedAt: '2026-12-01T05:00:00Z',
    sets: [
      { setNumber: 1, weightKg: 55, reps: 10, durationSeconds: null, distanceKm: null },
      { setNumber: 2, weightKg: 57.5, reps: 8, durationSeconds: null, distanceKm: null },
    ],
  };

  it('repeats the set just done in this exercise', () => {
    const sets = [set(1, 'completed', 60, 9), set(2, 'planned')];
    expect(suggestSet(exercise(sets), sets[1]!, lastTime)).toEqual({ ...strength('60', '9'), source: 'previous-set' });
  });

  it('otherwise uses the same set from last time', () => {
    const sets = [set(1, 'planned'), set(2, 'planned')];
    expect(suggestSet(exercise(sets), sets[1]!, lastTime)).toEqual({ ...strength('57.5', '8'), source: 'last-time' });
  });

  it('falls back to the last set from last time when this workout has more sets', () => {
    const sets = [set(1, 'skipped'), set(2, 'skipped'), set(3, 'planned')];
    expect(suggestSet(exercise(sets), sets[2]!, lastTime)).toEqual({ ...strength('57.5', '8'), source: 'last-time' });
  });

  it('suggests nothing without history, except no added weight for bodyweight', () => {
    const sets = [set(1, 'planned')];
    expect(suggestSet(exercise(sets), sets[0]!, undefined)).toEqual({ ...strength('', ''), source: null });
    expect(suggestSet(exercise(sets, true), sets[0]!, undefined)).toEqual({ ...strength('0', ''), source: null });
  });

  it('suggests a time and distance for cardio, from this workout or last time', () => {
    const lastRun = { sessionId: 8, startedAt: '2026-12-02T05:00:00Z', sets: [{ setNumber: 1, ...timed(1500, 4) }] };
    const first = { ...set(1, 'planned') };
    expect(suggestSet(exercise([first], false, 'cardio'), first, lastRun)).toEqual({
      ...EMPTY_DRAFT,
      minutes: '25',
      seconds: '0',
      distance: '4',
      source: 'last-time',
    });

    const done = { ...set(1, 'completed'), ...timed(95) };
    const next = set(2, 'planned');
    expect(suggestSet(exercise([done, next], false, 'timed'), next, undefined)).toEqual({
      ...EMPTY_DRAFT,
      minutes: '1',
      seconds: '35',
      source: 'previous-set',
    });
    // Strength sets from last time are not a suggestion for a timed set.
    expect(suggestSet(exercise([first], false, 'timed'), first, lastTime)).toEqual({ ...EMPTY_DRAFT, source: null });
  });
});
