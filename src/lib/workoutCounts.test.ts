import { describe, expect, it } from 'vitest';
import type { ExerciseKind, SetStatus, WorkoutExercise } from '@/data/types';
import { anythingDone, countWorkout, doneText, leftText, progressText, type WorkoutCounts } from './workoutCounts';

const exercise = (kind: ExerciseKind, ...statuses: SetStatus[]) =>
  ({
    exercise: { id: 1, name: kind, primaryMuscle: 'Legs', equipment: null, isBodyweight: false, kind },
    sets: statuses.map((status, i) => ({ id: i, setNumber: i + 1, status })),
  }) as unknown as Pick<WorkoutExercise, 'exercise' | 'sets'>;

const counts = (over: Partial<WorkoutCounts>): WorkoutCounts => ({
  completedSets: 0,
  skippedSets: 0,
  remainingSets: 0,
  completedCardio: 0,
  skippedCardio: 0,
  remainingCardio: 0,
  ...over,
});

describe('countWorkout', () => {
  it('UI-28: counts the sets of strength and timed exercises, and a block of cardio apart', () => {
    const c = countWorkout([
      exercise('cardio', 'planned'),
      exercise('strength', 'completed', 'completed', 'planned'),
      exercise('timed', 'skipped', 'completed'),
    ]);
    expect(c).toEqual({ completedSets: 3, skippedSets: 1, remainingSets: 1, completedCardio: 0, skippedCardio: 0, remainingCardio: 1 });
  });
});

describe('progressText', () => {
  it('UI-28: "4 of 18 sets done", not "4 of 19" with a run in the plan', () => {
    expect(progressText(counts({ completedSets: 4, remainingSets: 14, remainingCardio: 1 }))).toBe('4 of 18 sets done, cardio to do');
    expect(progressText(counts({ completedSets: 18, completedCardio: 1 }))).toBe('18 of 18 sets done, cardio done');
    expect(progressText(counts({ completedSets: 2, skippedCardio: 1 }))).toBe('2 of 2 sets done, cardio skipped');
    expect(progressText(counts({ completedSets: 1, remainingSets: 2 }))).toBe('1 of 3 sets done');
  });

  it('a workout of only cardio says nothing about sets; intervals are counted', () => {
    expect(progressText(counts({ remainingCardio: 1 }))).toBe('cardio to do');
    expect(progressText(counts({ completedCardio: 1, remainingCardio: 2 }))).toBe('1 of 3 cardio done');
  });

  it('an empty workout has 0 of 0 sets', () => {
    expect(progressText(counts({}))).toBe('0 of 0 sets done');
  });
});

describe('leftText and doneText', () => {
  it('name the sets and the cardio apart', () => {
    expect(leftText(counts({ remainingSets: 15, remainingCardio: 1 }))).toBe('15 sets and the cardio');
    expect(leftText(counts({ remainingCardio: 1 }))).toBe('the cardio');
    expect(leftText(counts({ remainingSets: 1 }))).toBe('1 set');
    expect(leftText(counts({ completedSets: 3 }))).toBeNull();
    expect(doneText(counts({ completedSets: 4, completedCardio: 1 }))).toBe('4 sets and the cardio');
    expect(doneText(counts({ completedCardio: 1 }))).toBe('the cardio');
    expect(doneText(counts({}))).toBe('0 sets');
  });

  it('a workout of only cardio has something done', () => {
    expect(anythingDone(counts({ completedCardio: 1 }))).toBe(true);
    expect(anythingDone(counts({ skippedSets: 2 }))).toBe(false);
  });
});
