import { describe, expect, it } from 'vitest';
import { AppError, errorMessage, must, toAppError } from './errors';

describe('toAppError', () => {
  it('maps a constraint name to the rule it enforces', () => {
    const error = toAppError({ code: '23505', message: 'duplicate key value violates unique constraint "workout_plans_name_ci_uq"' });
    expect(error.message).toBe('A plan with this name already exists.');
    expect(error.code).toBe('23505');
  });

  it('finds constraint names in the details too', () => {
    const error = toAppError({
      code: '23503',
      message: 'update or delete on table violates foreign key constraint',
      details: 'workout_exercises_exercise_id_fkey',
    });
    expect(error.message).toBe('This exercise has workout history, so it can’t be deleted. Archive it instead.');
  });

  it('classifies sign-in, permission and network problems', () => {
    expect(toAppError({ message: 'Invalid login credentials', status: 400 })).toMatchObject({ kind: 'auth', message: 'The email or password is incorrect.' });
    expect(toAppError({ code: '42501', message: 'new row violates row-level security policy for table "exercises"' }).kind).toBe('forbidden');
    expect(toAppError(new TypeError('Failed to fetch')).kind).toBe('network');
  });

  it('marks expired-workout errors so the app can refresh the workout', () => {
    const error = toAppError({ code: 'P0001', message: 'This workout has expired; it can no longer be changed' });
    expect(error).toMatchObject({ kind: 'expired', message: 'This workout has ended, so it can no longer be changed.' });
  });

  it('passes other database messages through as a sentence', () => {
    expect(errorMessage({ message: 'a workout needs at least one completed set' })).toBe('A workout needs at least one completed set.');
    expect(errorMessage({})).toBe('Something went wrong. Try again.');
    expect(errorMessage('plain text')).toBe('Plain text.');
  });

  it('returns an AppError unchanged', () => {
    const original = new AppError('Already friendly.', { kind: 'auth' });
    expect(toAppError(original)).toBe(original);
  });
});

describe('must', () => {
  it('returns the data of a successful response', () => {
    expect(must({ data: [1, 2], error: null })).toEqual([1, 2]);
  });

  it('throws an AppError for a failed one', () => {
    expect(() => must({ data: null, error: { message: 'Invalid login credentials' } })).toThrow(AppError);
  });
});
