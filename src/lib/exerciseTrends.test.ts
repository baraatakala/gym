import { describe, expect, it } from 'vitest';
import type { SetRow } from './analytics';
import { changePercent, changeText, exerciseTrends, exerciseWorkouts, trendText } from './exerciseTrends';
import type { ISODate } from './dates';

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
  kind: 'strength',
  setNumber: 1,
  status: 'completed',
  weightKg: 50,
  reps: 10,
  durationSeconds: null,
  distanceKm: null,
  volumeKg: 500,
  e1rmKg: 66.7,
  speedKmh: null,
  enteredSpeedKmh: null,
  inclinePercent: null,
  isDemo: false,
  ...over,
});
const on = (sessionId: number, date: ISODate) => ({ sessionId, sessionDate: date, sessionStartedAt: `${date}T05:00:00Z` });
const noLoad = { weightKg: null, reps: null, volumeKg: null, e1rmKg: null };

describe('exerciseTrends', () => {
  it('measures loaded strength by the best estimated 1RM, first workout to latest', () => {
    const [t] = exerciseTrends([
      row({ ...on(1, '2026-11-01'), e1rmKg: 60 }),
      row({ ...on(2, '2026-11-08'), e1rmKg: 62.5 }),
      row({ ...on(3, '2026-11-15'), e1rmKg: 65 }),
    ]);
    expect(t).toMatchObject({ measure: 'e1rm', first: { value: 60, date: '2026-11-01' }, latest: { value: 65, sessionId: 3 }, change: 5 });
    expect(changeText(t!)).toBe('Up 5 kg');
    expect(changePercent(t!)).toBe('+8%');
    expect(trendText(t!)).toBe('Up 5 kg (+8%)');
  });

  it('falls back to the heaviest set when a workout has no estimate (sets over 12 reps), at both ends alike', () => {
    const [t] = exerciseTrends([
      row({ ...on(1, '2026-11-01'), weightKg: 36, reps: 15, e1rmKg: null }),
      row({ ...on(2, '2026-11-08'), weightKg: 40, reps: 10, e1rmKg: 53.3 }),
    ]);
    expect(t).toMatchObject({ measure: 'top', first: { value: 36 }, latest: { value: 40 }, change: 4 });
  });

  it('bodyweight: most reps; timed: the longest; cardio: the distance, else the time', () => {
    const trends = exerciseTrends([
      row({ ...on(1, '2026-11-01'), exerciseId: 11, exerciseName: 'Pull-up', isBodyweight: true, weightKg: 0, reps: 8, volumeKg: null, e1rmKg: null }),
      row({ ...on(2, '2026-11-08'), exerciseId: 11, exerciseName: 'Pull-up', isBodyweight: true, weightKg: 0, reps: 7, volumeKg: null, e1rmKg: null }),
      row({ ...on(1, '2026-11-01'), exerciseId: 12, exerciseName: 'Plank', kind: 'timed', ...noLoad, durationSeconds: 60 }),
      row({ ...on(2, '2026-11-08'), exerciseId: 12, exerciseName: 'Plank', kind: 'timed', ...noLoad, durationSeconds: 90 }),
      row({ ...on(1, '2026-11-01'), exerciseId: 13, exerciseName: 'Run', kind: 'cardio', ...noLoad, durationSeconds: 1500, distanceKm: 4 }),
      row({ ...on(2, '2026-11-08'), exerciseId: 13, exerciseName: 'Run', kind: 'cardio', ...noLoad, durationSeconds: 1500, distanceKm: 4.5 }),
      row({ ...on(1, '2026-11-01'), exerciseId: 14, exerciseName: 'Bike', kind: 'cardio', ...noLoad, durationSeconds: 1200 }),
      row({ ...on(2, '2026-11-08'), exerciseId: 14, exerciseName: 'Bike', kind: 'cardio', ...noLoad, durationSeconds: 1200 }),
    ]);
    const byName = Object.fromEntries(trends.map((t) => [t.record.name, t]));
    expect(byName['Pull-up']).toMatchObject({ measure: 'reps', change: -1 });
    expect(changeText(byName['Pull-up']!)).toBe('Down 1 rep');
    expect(byName['Plank']).toMatchObject({ measure: 'longest', change: 30 });
    expect(changeText(byName['Plank']!)).toBe('Up 0:30');
    expect(byName['Run']).toMatchObject({ measure: 'distance', change: 0.5 });
    expect(changeText(byName['Run']!)).toBe('Up 0.5 km');
    expect(byName['Bike']).toMatchObject({ measure: 'time', change: 0 });
    expect(changeText(byName['Bike']!)).toBe('No change');
  });

  it('UI-22: one workout is not a trend: no change, and nothing to say about it', () => {
    const [t] = exerciseTrends([row()]);
    expect(t).toMatchObject({ first: { value: 66.7 }, latest: { value: 66.7 }, change: null });
    expect(changeText(t!)).toBeNull();
    expect(changePercent(t!)).toBeNull();
    expect(trendText(t!)).toBe('No trend yet');
  });

  it('lists the most trained exercise first, skipped sets aside', () => {
    const trends = exerciseTrends([
      row({ ...on(1, '2026-11-01'), exerciseId: 20, exerciseName: 'Curl' }),
      row({ ...on(1, '2026-11-01') }),
      row({ ...on(2, '2026-11-08') }),
      row({ ...on(3, '2026-11-15'), exerciseId: 21, exerciseName: 'Row', status: 'skipped' }),
    ]);
    expect(trends.map((t) => t.record.name)).toEqual(['Lat Pulldown', 'Curl']);
  });
});

describe('exerciseWorkouts', () => {
  it('gives each workout its sets in order, as entered, newest first', () => {
    const rows = [
      row({ ...on(1, '2026-11-01'), setNumber: 2, weightKg: 52.5, reps: 8 }),
      row({ ...on(1, '2026-11-01'), setNumber: 1, weightKg: 50, reps: 10 }),
      row({ ...on(2, '2026-11-08'), exerciseId: 13, kind: 'cardio', ...noLoad, durationSeconds: 1530, distanceKm: 4.2, speedKmh: 9.9, inclinePercent: 1.5 }),
      row({ ...on(3, '2026-11-15'), weightKg: 55, reps: 6 }),
    ];
    expect(exerciseWorkouts(rows, 10)).toEqual([
      { sessionId: 3, title: 'Back + Biceps', date: '2026-11-15', startedAt: '2026-11-15T05:00:00Z', sets: ['55 kg × 6'] },
      { sessionId: 1, title: 'Back + Biceps', date: '2026-11-01', startedAt: '2026-11-01T05:00:00Z', sets: ['50 kg × 10', '52.5 kg × 8'] },
    ]);
    // The speed the view derived from distance and time was not set on the machine, so it is not shown as if it were.
    expect(exerciseWorkouts(rows, 13)[0]!.sets).toEqual(['4.2 km in 25:30, 1.5% incline']);
  });
});
