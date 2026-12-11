import { describe, expect, it } from 'vitest';
import type { PlanItem } from '@/data/types';
import { EMPTY_DRAFT, type SetDraft } from './setInput';
import { draftFromPlan, toPastWorkout, type PastExerciseDraft, type PastWorkoutDraft } from './pastWorkout';

const set = (over: Partial<SetDraft>): SetDraft => ({ ...EMPTY_DRAFT, ...over });
const exercise = (over: Partial<PastExerciseDraft>): PastExerciseDraft => ({
  key: 1,
  exerciseId: 1,
  name: 'Lat Pulldown',
  kind: 'strength',
  isBodyweight: false,
  sets: [],
  ...over,
});
const draft = (over: Partial<PastWorkoutDraft>): PastWorkoutDraft => ({
  date: '2026-12-09',
  start: '23:15',
  minutes: '45',
  title: '',
  planId: null,
  notes: '',
  exercises: [exercise({ sets: [set({ weight: '40', reps: '10' })] })],
  ...over,
});
const DUBAI = 'Asia/Dubai';

describe('toPastWorkout', () => {
  it('UI-24: reads the start on the tracker clock and adds the length: 23:15 Dubai for 45 minutes', () => {
    const r = toPastWorkout(draft({ title: ' Leg ', notes: ' From memory ' }), DUBAI);
    expect(r).toEqual({
      ok: true,
      workout: {
        title: 'Leg',
        planId: null,
        startedAt: '2026-12-09T19:15:00.000Z',
        endedAt: '2026-12-09T20:00:00.000Z',
        notes: 'From memory',
        exercises: [{ exerciseId: 1, sets: [{ weightKg: 40, reps: 10, durationSeconds: null, distanceKm: null, speedKmh: null, inclinePercent: null }] }],
      },
    });
  });

  it('leaves out blank rows and exercises with nothing filled in; a bodyweight set without added weight has 0 kg', () => {
    const r = toPastWorkout(
      draft({
        exercises: [
          exercise({ sets: [set({ weight: '40', reps: '10' }), set({})] }),
          exercise({ key: 2, exerciseId: 2, name: 'Hack Squat', sets: [set({}), set({})] }),
          exercise({ key: 3, exerciseId: 3, name: 'Pull-up', isBodyweight: true, sets: [set({ reps: '8' })] }),
          exercise({ key: 4, exerciseId: 4, name: 'Running', kind: 'cardio', sets: [set({ minutes: '4', speed: '9', incline: '6' })] }),
        ],
      }),
      DUBAI,
    );
    expect(r.ok && r.workout.exercises.map((e) => [e.exerciseId, e.sets.length])).toEqual([
      [1, 1],
      [3, 1],
      [4, 1],
    ]);
    expect(r.ok && r.workout.exercises[1]!.sets[0]).toMatchObject({ weightKg: 0, reps: 8 });
    expect(r.ok && r.workout.exercises[2]!.sets[0]).toMatchObject({ durationSeconds: 240, speedKmh: 9, inclinePercent: 6 });
  });

  it('names the row that does not read', () => {
    expect(toPastWorkout(draft({ exercises: [exercise({ sets: [set({ weight: '40', reps: '10' }), set({ weight: '42.5' })] })] }), DUBAI)).toEqual({
      ok: false,
      error: 'Lat Pulldown, set 2: Enter the reps.',
    });
    expect(toPastWorkout(draft({ exercises: [exercise({ name: 'Running', kind: 'cardio', sets: [set({ speed: '9' })] })] }), DUBAI)).toEqual({
      ok: false,
      error: 'Running: Enter the time.',
    });
  });

  it('needs a date, a start, a length in whole minutes and at least one set', () => {
    expect(toPastWorkout(draft({ date: '' }), DUBAI)).toMatchObject({ ok: false, error: 'Enter the date of the workout.' });
    expect(toPastWorkout(draft({ start: '' }), DUBAI)).toMatchObject({ ok: false, error: 'Enter the time it started.' });
    expect(toPastWorkout(draft({ minutes: '45.5' }), DUBAI)).toMatchObject({ ok: false, error: 'Enter how long it lasted, in whole minutes.' });
    expect(toPastWorkout(draft({ minutes: '0' }), DUBAI)).toMatchObject({ ok: false });
    expect(toPastWorkout(draft({ exercises: [exercise({ sets: [set({})] })] }), DUBAI)).toEqual({ ok: false, error: 'Fill in at least one set.' });
  });
});

describe('draftFromPlan', () => {
  const item = (planId: number, position: number, id: number, name: string, kind: PlanItem['exercise']['kind'], over: Partial<PlanItem> = {}): PlanItem => ({
    planId,
    position,
    plannedSets: 3,
    target: { durationSeconds: null, speedKmh: null, inclinePercent: null },
    exercise: { id, name, kind, primaryMuscle: 'Legs' },
    ...over,
  });

  it("gives a plan's exercises in order: its planned sets blank, its cardio filled with the plan's time, speed and incline", () => {
    let key = 0;
    const rows = draftFromPlan(
      [
        item(4, 2, 30, 'Leg Extension', 'strength'),
        item(5, 1, 99, 'Bench Press', 'strength'),
        item(4, 1, 27, 'Running', 'cardio', { plannedSets: 1, target: { durationSeconds: 240, speedKmh: 9, inclinePercent: 6 } }),
      ],
      { id: 4 },
      new Map([[30, { isBodyweight: false }]]),
      () => ++key,
    );
    expect(rows.map((r) => [r.key, r.name, r.sets.length])).toEqual([
      [1, 'Running', 1],
      [2, 'Leg Extension', 3],
    ]);
    expect(rows[0]!.sets[0]).toMatchObject({ minutes: '4', seconds: '0', speed: '9', incline: '6' });
    expect(rows[1]!.sets[0]).toEqual(EMPTY_DRAFT);
  });
});
