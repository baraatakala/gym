import { describe, expect, it } from 'vitest';
import type { SetStatus, WorkoutExercise } from '@/data/types';
import { latestDoneAt, MAX_REST_SECONDS, restSeconds } from './workoutClock';

const sets = (...list: [SetStatus, string | null][]) =>
  ({ sets: list.map(([status, performedAt], i) => ({ id: i, setNumber: i + 1, status, performedAt })) }) as unknown as Pick<WorkoutExercise, 'sets'>;

describe('rest between sets', () => {
  it('starts from the latest done set of the whole workout', () => {
    const exercises = [
      sets(['completed', '2026-12-11T09:00:00+00:00'], ['completed', '2026-12-11T09:03:10.5+00:00']),
      sets(['completed', '2026-12-11T09:02:00Z'], ['planned', null], ['skipped', null]),
    ];
    expect(latestDoneAt(exercises)).toBe('2026-12-11T09:03:10.5+00:00');
    expect(latestDoneAt([sets(['planned', null])])).toBeNull();
  });

  it('counts on the server clock, and stops counting after half an hour', () => {
    const doneAt = '2026-12-11T09:00:00Z';
    const at = Date.parse(doneAt);
    // The browser runs 2 s behind the server.
    expect(restSeconds(doneAt, 2000, at + 88_000)).toBe(90);
    expect(restSeconds(doneAt, 0, at + MAX_REST_SECONDS * 1000)).toBe(MAX_REST_SECONDS);
    expect(restSeconds(doneAt, 0, at + MAX_REST_SECONDS * 1000 + 1000)).toBeNull();
    expect(restSeconds(null, 0, at)).toBeNull();
    // A clock a little ahead never shows negative rest.
    expect(restSeconds(doneAt, 0, at - 500)).toBe(0);
  });
});
