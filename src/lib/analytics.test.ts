import { describe, expect, it } from 'vitest';
import {
  breakdown,
  exerciseHistory,
  listTotals,
  notCountedNote,
  periodSeries,
  personalRecords,
  sortBy,
  summarize,
  toSetRow,
  weightStats,
  type SetLogView,
  type SetRow,
} from './analytics';

let nextId = 1;
const row = (over: Partial<SetRow> = {}): SetRow => ({
  setId: nextId++,
  sessionId: 1,
  sessionTitle: 'Back + Biceps',
  sessionStatus: 'completed',
  sessionDate: '2026-12-01',
  sessionStartedAt: '2026-12-01T05:00:00Z',
  planId: 1,
  exerciseId: 10,
  exerciseName: 'Lat Pulldown',
  muscle: 'Back',
  isBodyweight: false,
  setNumber: 1,
  status: 'completed',
  weightKg: 50,
  reps: 10,
  volumeKg: 500,
  e1rmKg: 66.7,
  isDemo: false,
  ...over,
});
const skipped = (over: Partial<SetRow> = {}) => row({ status: 'skipped', weightKg: null, reps: null, volumeKg: null, e1rmKg: null, ...over });

describe('toSetRow', () => {
  const base: SetLogView = {
    set_id: 1,
    session_id: 2,
    session_title: 'Back',
    session_status: 'completed',
    session_date: '2026-12-01',
    session_started_at: '2026-12-01T05:00:00Z',
    workout_plan_id: null,
    exercise_id: 3,
    exercise_name: 'Row',
    primary_muscle: 'Back',
    is_bodyweight: false,
    set_number: 1,
    status: 'completed',
    weight_kg: 40,
    reps: 8,
    volume_kg: 320,
    estimated_1rm_kg: 50.7,
    is_demo: false,
  };

  it('narrows a complete view row', () => {
    expect(toSetRow(base)).toMatchObject({ setId: 1, sessionId: 2, exerciseId: 3, status: 'completed', weightKg: 40, volumeKg: 320 });
  });

  it('drops rows missing keys or with an unknown status, instead of guessing', () => {
    expect(toSetRow({ ...base, set_id: null })).toBeNull();
    expect(toSetRow({ ...base, session_date: null })).toBeNull();
    expect(toSetRow({ ...base, status: 'mystery' })).toBeNull();
  });
});

describe('summarize', () => {
  it('counts only completed sets in the totals and skipped sets separately', () => {
    const rows = [
      row({ sessionId: 1, weightKg: 50, reps: 10, volumeKg: 500 }),
      row({ sessionId: 1, setNumber: 2, weightKg: 60, reps: 8, volumeKg: 480 }),
      skipped({ sessionId: 1, setNumber: 3 }),
      // A workout with only a skipped set is not a workout done.
      skipped({ sessionId: 2, sessionDate: '2026-12-02' }),
    ];
    expect(summarize(rows)).toEqual({
      workouts: 1,
      completedSets: 2,
      skippedSets: 2,
      reps: 18,
      volumeKg: 980,
      exercises: 1,
      trainingDays: 1,
    });
  });

  it('adds no volume for bodyweight sets (the view leaves it NULL)', () => {
    const rows = [row({ isBodyweight: true, weightKg: 0, reps: 15, volumeKg: null, e1rmKg: null }), row({ volumeKg: 400 })];
    expect(summarize(rows).volumeKg).toBe(400);
    expect(summarize(rows).reps).toBe(25);
  });

  it('is all zeros for no rows', () => {
    expect(summarize([])).toEqual({ workouts: 0, completedSets: 0, skippedSets: 0, reps: 0, volumeKg: 0, exercises: 0, trainingDays: 0 });
  });
});

describe('periodSeries', () => {
  it('fills weeks without training with zeros', () => {
    const rows = [
      row({ sessionId: 1, sessionDate: '2026-11-17', volumeKg: 500 }), // week of Mon 16 Nov
      skipped({ sessionId: 1, sessionDate: '2026-11-17' }),
      row({ sessionId: 3, sessionDate: '2026-12-06', volumeKg: 300, reps: 6 }), // week of Mon 30 Nov
    ];
    const series = periodSeries(rows, 'week', { from: '2026-11-16', to: '2026-12-06' });
    expect(series.map((p) => p.start)).toEqual(['2026-11-16', '2026-11-23', '2026-11-30']);
    expect(series.map((p) => p.sets)).toEqual([1, 0, 1]);
    expect(series.map((p) => p.volumeKg)).toEqual([500, 0, 300]);
    expect(series[1]).toEqual({ start: '2026-11-23', volumeKg: 0, sets: 0, reps: 0, workouts: 0 });
  });

  it('starts an open-ended range at the earliest completed set', () => {
    const rows = [row({ sessionDate: '2026-10-20' }), row({ sessionDate: '2026-12-01' })];
    const series = periodSeries(rows, 'month', { from: null, to: '2026-12-08' });
    expect(series.map((p) => p.start)).toEqual(['2026-10-01', '2026-11-01', '2026-12-01']);
  });

  it('returns nothing when there is no data and no start date', () => {
    expect(periodSeries([], 'week', { from: null, to: '2026-12-08' })).toEqual([]);
  });
});

describe('exerciseHistory', () => {
  it('summarises each workout for one exercise, oldest first', () => {
    const rows = [
      row({ sessionId: 2, sessionStartedAt: '2026-12-05T05:00:00Z', sessionDate: '2026-12-05', weightKg: 80, reps: 5, volumeKg: 400, e1rmKg: 93.3 }),
      row({
        sessionId: 2,
        sessionStartedAt: '2026-12-05T05:00:00Z',
        sessionDate: '2026-12-05',
        setNumber: 2,
        weightKg: 80,
        reps: 6,
        volumeKg: 480,
        e1rmKg: 96,
      }),
      row({
        sessionId: 2,
        sessionStartedAt: '2026-12-05T05:00:00Z',
        sessionDate: '2026-12-05',
        setNumber: 3,
        weightKg: 70,
        reps: 14,
        volumeKg: 980,
        e1rmKg: null,
      }),
      skipped({ sessionId: 2, setNumber: 4 }),
      row({ sessionId: 1, sessionStartedAt: '2026-12-01T05:00:00Z', weightKg: 75, reps: 5, volumeKg: 375, e1rmKg: 87.5 }),
      row({ sessionId: 1, exerciseId: 99, weightKg: 200 }), // another exercise
    ];
    const history = exerciseHistory(rows, 10);
    expect(history.map((h) => h.sessionId)).toEqual([1, 2]);
    expect(history[1]).toMatchObject({ topWeightKg: 80, repsAtTopWeight: 6, bestE1rmKg: 96, maxReps: 14, totalReps: 25, volumeKg: 1860, sets: 3 });
  });

  it('has no volume or 1RM for bodyweight exercises', () => {
    const rows = [row({ isBodyweight: true, weightKg: 0, reps: 12, volumeKg: null, e1rmKg: null })];
    expect(exerciseHistory(rows, 10)[0]).toMatchObject({ volumeKg: null, bestE1rmKg: null, maxReps: 12 });
  });
});

describe('personalRecords', () => {
  it('breaks a tie on weight by reps, then by the earlier date', () => {
    const rows = [
      row({ sessionId: 1, sessionStartedAt: '2026-11-01T05:00:00Z', sessionDate: '2026-11-01', weightKg: 100, reps: 5 }),
      row({ sessionId: 2, sessionStartedAt: '2026-11-08T05:00:00Z', sessionDate: '2026-11-08', weightKg: 100, reps: 6 }),
      row({ sessionId: 3, sessionStartedAt: '2026-11-15T05:00:00Z', sessionDate: '2026-11-15', weightKg: 100, reps: 6 }),
    ];
    const [record] = personalRecords(rows);
    expect(record?.heaviest).toEqual({ weightKg: 100, reps: 6, date: '2026-11-08', sessionId: 2 });
  });

  it('gives bodyweight exercises a most-reps record but no load, 1RM or volume record', () => {
    const rows = [
      row({ exerciseId: 4, exerciseName: 'Back Extension', isBodyweight: true, weightKg: 0, reps: 15, volumeKg: null, e1rmKg: null }),
      row({ exerciseId: 4, exerciseName: 'Back Extension', isBodyweight: true, weightKg: 0, reps: 18, volumeKg: null, e1rmKg: null }),
    ];
    const [record] = personalRecords(rows);
    expect(record).toMatchObject({ heaviest: null, bestE1rm: null, bestSessionVolume: null, completedSets: 2, sessions: 1 });
    expect(record?.mostReps?.reps).toBe(18);
  });

  it('ignores skipped sets entirely', () => {
    expect(personalRecords([skipped()])).toEqual([]);
  });

  it('finds the best single-workout volume', () => {
    const rows = [row({ sessionId: 1, volumeKg: 500 }), row({ sessionId: 1, volumeKg: 500 }), row({ sessionId: 2, sessionDate: '2026-12-03', volumeKg: 900 })];
    expect(personalRecords(rows)[0]?.bestSessionVolume).toEqual({ volumeKg: 1000, date: '2026-12-01', sessionId: 1 });
  });
});

describe('breakdown', () => {
  it('groups completed sets by plan, naming workouts without a plan', () => {
    const rows = [
      row({ planId: 1 }),
      row({ planId: 1 }),
      row({ planId: null, sessionId: 5 }),
      row({ planId: 7, sessionId: 6, sessionTitle: 'Old plan workout' }),
      skipped({ planId: 1 }),
    ];
    const result = breakdown(rows, 'plan', new Map([[1, 'Back + Biceps']]));
    expect(result.map((r) => [r.label, r.sets])).toEqual([
      ['Back + Biceps', 2],
      ['Old plan workout', 1],
      ['Without a plan', 1],
    ]);
  });

  it('groups muscles case-insensitively', () => {
    const rows = [row({ muscle: 'Back' }), row({ muscle: 'back' }), row({ muscle: 'Biceps' })];
    expect(breakdown(rows, 'muscle').map((r) => [r.key, r.sets])).toEqual([
      ['back', 2],
      ['biceps', 1],
    ]);
  });
});

describe('sortBy', () => {
  const items = [
    { name: 'b', v: 2 },
    { name: 'n1', v: null },
    { name: 'a', v: 1 },
    { name: 'c', v: 2 },
    { name: 'n2', v: null },
  ];

  it('puts nulls last in both directions and keeps ties in their original order', () => {
    expect(sortBy(items, (i) => i.v, 'asc').map((i) => i.name)).toEqual(['a', 'b', 'c', 'n1', 'n2']);
    expect(sortBy(items, (i) => i.v, 'desc').map((i) => i.name)).toEqual(['b', 'c', 'a', 'n1', 'n2']);
  });

  it('sorts text alphabetically', () => {
    expect(sortBy(['pear', 'Apple', 'fig'], (s) => s, 'asc')).toEqual(['Apple', 'fig', 'pear']);
  });
});

describe('weightStats', () => {
  it('summarises readings in any order', () => {
    const stats = weightStats([
      { id: 2, measuredAt: '2026-12-08T04:00:00Z', weightKg: 79.1 },
      { id: 1, measuredAt: '2026-11-01T04:00:00Z', weightKg: 80.3 },
      { id: 3, measuredAt: '2026-11-20T04:00:00Z', weightKg: 78.6 },
    ]);
    expect(stats).toMatchObject({ change: -1.2, min: 78.6, max: 80.3, count: 3 });
    expect(stats?.first.id).toBe(1);
    expect(stats?.latest.id).toBe(2);
  });

  it('is null without readings', () => {
    expect(weightStats([])).toBeNull();
  });
});

describe('History totals', () => {
  const listed = (status: string, completedSets: number) => ({ status, completedSets, totalReps: completedSets * 10, volumeKg: completedSets * 500 });

  it('UI-17, UI-19: count completed and timed-out workouts with a set done, as Progress does', () => {
    const t = listTotals([listed('completed', 3), listed('expired', 2), listed('cancelled', 4), listed('expired', 0)]);
    expect(t).toEqual({ workouts: 2, sets: 5, reps: 50, volume: 2500, cancelled: 1, empty: 1 });
  });

  it('says what is listed but not counted', () => {
    expect(notCountedNote(listTotals([listed('completed', 1)]))).toBe('');
    expect(notCountedNote(listTotals([listed('completed', 1), listed('cancelled', 2)]))).toBe(', plus 1 cancelled (not counted)');
    expect(notCountedNote(listTotals([listed('expired', 0), listed('expired', 0)]))).toBe(', plus 2 with no set done (not counted)');
    expect(notCountedNote(listTotals([listed('cancelled', 0), listed('expired', 0)]))).toBe(', plus 1 cancelled and 1 with no set done (not counted)');
  });
});
