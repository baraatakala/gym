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

  it('explains the timed and cardio rules', () => {
    const check = (constraint: string) =>
      errorMessage({ code: '23514', message: `new row for relation "workout_sets" violates check constraint "${constraint}"` });
    expect(check('workout_sets_completed_complete')).toBe('Enter the weight and reps (or the time) before marking the set done.');
    expect(check('workout_sets_duration_range')).toBe('The time must be between 1 second and 24 hours.');
    expect(check('workout_sets_distance_range')).toBe('Distance must be more than 0 and at most 1,000 km.');
    expect(check('workout_sets_one_measure')).toBe('A set records weight and reps, or a time with distance, speed and incline, not both.');
    expect(check('exercises_bodyweight_strength_only')).toBe('Only a strength exercise can be a bodyweight exercise.');
    // The triggers' own messages are sentences already.
    expect(errorMessage({ code: 'P0001', message: 'A timed set records only a time' })).toBe('A timed set records only a time.');
    expect(errorMessage({ code: 'P0001', message: "This exercise has been used in a workout, so its type can't change; create a new exercise instead" })).toBe(
      'This exercise is in past workouts, so its type can’t change. Create a new exercise instead.',
    );
  });

  it('UI-26: explains the speed, incline and cardio target rules', () => {
    const check = (relation: string, constraint: string) =>
      errorMessage({ code: '23514', message: `new row for relation "${relation}" violates check constraint "${constraint}"` });
    expect(check('workout_sets', 'workout_sets_speed_range')).toBe('Speed must be more than 0 and at most 100 km/h.');
    expect(check('workout_sets', 'workout_sets_incline_range')).toBe('Incline must be between 0 and 40 %.');
    expect(check('workout_plan_exercises', 'workout_plan_exercises_target_speed_range')).toBe('The planned speed must be more than 0 and at most 100 km/h.');
    expect(check('workout_exercises', 'workout_exercises_target_incline_range')).toBe('The planned incline must be between 0 and 40 %.');
    expect(check('workout_plan_exercises', 'workout_plan_exercises_target_duration_range')).toBe('The planned time must be between 1 second and 24 hours.');
    expect(errorMessage({ code: 'P0001', message: "This exercise is in a plan, so its type can't change; remove it from the plan first" })).toBe(
      'This exercise is in a plan, so its type can’t change. Remove it from the plan first.',
    );
    expect(errorMessage({ code: 'P0001', message: 'Only a cardio exercise has a target time, speed and incline' })).toBe(
      'Only a cardio exercise has a target time, speed and incline.',
    );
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
