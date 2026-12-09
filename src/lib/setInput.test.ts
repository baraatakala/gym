import { describe, expect, it } from 'vitest';
import type { WorkoutExercise, WorkoutSet } from '@/data/types';
import { parseDecimal, stepValue, suggestSet, validateSetInput } from './setInput';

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
    performedAt: null,
  });
  const exercise = (sets: WorkoutSet[], isBodyweight = false): WorkoutExercise => ({
    id: 1,
    position: 1,
    plannedSets: sets.length,
    status: 'in_progress',
    notes: null,
    exercise: { id: 10, name: 'Lat Pulldown', primaryMuscle: 'Back', equipment: 'Cable', isBodyweight },
    sets,
  });
  const lastTime = {
    sessionId: 7,
    startedAt: '2026-12-01T05:00:00Z',
    sets: [
      { setNumber: 1, weightKg: 55, reps: 10 },
      { setNumber: 2, weightKg: 57.5, reps: 8 },
    ],
  };

  it('repeats the set just done in this exercise', () => {
    const sets = [set(1, 'completed', 60, 9), set(2, 'planned')];
    expect(suggestSet(exercise(sets), sets[1]!, lastTime)).toEqual({ weight: '60', reps: '9', source: 'previous-set' });
  });

  it('otherwise uses the same set from last time', () => {
    const sets = [set(1, 'planned'), set(2, 'planned')];
    expect(suggestSet(exercise(sets), sets[1]!, lastTime)).toEqual({ weight: '57.5', reps: '8', source: 'last-time' });
  });

  it('falls back to the last set from last time when this workout has more sets', () => {
    const sets = [set(1, 'skipped'), set(2, 'skipped'), set(3, 'planned')];
    expect(suggestSet(exercise(sets), sets[2]!, lastTime)).toEqual({ weight: '57.5', reps: '8', source: 'last-time' });
  });

  it('suggests nothing without history, except no added weight for bodyweight', () => {
    const sets = [set(1, 'planned')];
    expect(suggestSet(exercise(sets), sets[0]!, undefined)).toEqual({ weight: '', reps: '', source: null });
    expect(suggestSet(exercise(sets, true), sets[0]!, undefined)).toEqual({ weight: '0', reps: '', source: null });
  });
});
