import { describe, expect, it } from 'vitest';
import type { LoggedSet } from '@/data/workouts';
import type { SessionSummary } from '@/data/types';
import { groupByExercise, pdfTable, sessionFacts, type ExerciseGroup } from './sessionParts';

const set = (over: Partial<LoggedSet>): LoggedSet => ({
  setId: 1,
  workoutExerciseId: 1,
  exerciseId: 1,
  exerciseName: 'Bench Press',
  muscle: 'Chest',
  equipment: 'Barbell',
  isBodyweight: false,
  kind: 'strength',
  position: 1,
  exerciseStatus: 'completed',
  setNumber: 1,
  status: 'completed',
  weightKg: 60,
  reps: 8,
  durationSeconds: null,
  distanceKm: null,
  performedAt: '2026-12-10T15:20:00Z',
  volumeKg: 480,
  e1rmKg: 76,
  speedKmh: null,
  inclinePercent: null,
  ...over,
});

const run = (over: Partial<LoggedSet> = {}) =>
  set({
    setId: 9,
    workoutExerciseId: 2,
    exerciseId: 2,
    exerciseName: 'Running',
    kind: 'cardio',
    weightKg: null,
    reps: null,
    volumeKg: null,
    e1rmKg: null,
    durationSeconds: 1800,
    distanceKm: 5,
    speedKmh: 10,
    inclinePercent: 1,
    ...over,
  });

const summary = (over: Partial<SessionSummary>) =>
  ({
    activeSeconds: 3600,
    completedSets: 1,
    skippedSets: 0,
    completedCardio: 0,
    totalReps: 8,
    volumeKg: 480,
    timedSeconds: 0,
    distanceKm: 0,
    loggedAfterwards: false,
    ...over,
  }) as SessionSummary;

describe('a finished workout', () => {
  it('UI-28: shows cardio by its time, not as sets', () => {
    const log = [set({}), run()];
    const facts = sessionFacts(summary({ completedCardio: 1, timedSeconds: 1800, distanceKm: 5 }), log);
    expect(facts.map((f) => [f.label, f.value])).toEqual([
      ['Active time', '1 h'],
      ['Sets done', '1'],
      ['Reps', '8'],
      ['Volume', '480 kg'],
      ['Cardio', '30 min'],
      ['Distance', '5 km'],
    ]);
  });

  it('leaves sets, reps and volume out of a workout of only cardio', () => {
    const facts = sessionFacts(summary({ completedSets: 0, completedCardio: 1, totalReps: 0, volumeKg: 0, timedSeconds: 1800, distanceKm: 5 }), [run()]);
    expect(facts.map((f) => f.label)).toEqual(['Active time', 'Cardio', 'Distance']);
  });

  it('keeps holds apart from cardio', () => {
    const plank = set({
      setId: 5,
      workoutExerciseId: 3,
      exerciseId: 3,
      kind: 'timed',
      weightKg: null,
      reps: null,
      volumeKg: null,
      e1rmKg: null,
      durationSeconds: 90,
    });
    const facts = sessionFacts(summary({ completedSets: 1, totalReps: 0, timedSeconds: 1890, completedCardio: 1, distanceKm: 5 }), [plank, run()]);
    expect(facts.map((f) => [f.label, f.value])).toEqual([
      ['Active time', '1 h'],
      ['Sets done', '1'],
      ['Cardio', '30 min'],
      ['Distance', '5 km'],
      ['Timed holds', '2 min'],
    ]);
  });

  it('UI-24: calls the time of a logged workout its duration, and prints no time of day per set', () => {
    expect(sessionFacts(summary({ loggedAfterwards: true }), [set({})])[0]).toEqual({ label: 'Duration', value: '1 h' });
    const [bench, running] = groupByExercise([set({}), set({ setId: 2, setNumber: 2 }), run()]) as [ExerciseGroup, ExerciseGroup];
    expect(bench.sets).toHaveLength(2);
    const live = pdfTable(bench, () => '19:20', true);
    expect(live.head.at(-1)).toBe('Done at');
    expect(live.rows[0]?.at(-1)).toBe('19:20');
    expect(live.numeric).toEqual([2, 3, 4, 5, 6]);
    const logged = pdfTable(running, () => '19:20', false);
    expect(logged.head).toEqual(['Interval', 'Status', 'Time', 'Distance (km)', 'Speed (km/h)', 'Incline (%)']);
    expect(logged.rows[0]).toEqual([1, 'Done', '30:00', '5', '10', '1']);
    expect(logged.numeric).toEqual([2, 3, 4, 5]);
  });
});
