import { describe, expect, it } from 'vitest';
import { listTotals, notCountedNote, timedNote } from './historyTotals';

describe('History totals', () => {
  const listed = (status: string, completedSets: number, timedSeconds = 0, distanceKm = 0, completedCardio = 0) => ({
    status,
    completedSets,
    completedCardio,
    totalReps: completedSets * 10,
    volumeKg: completedSets * 500,
    timedSeconds,
    distanceKm,
  });

  it('UI-17, UI-19: count completed and timed-out workouts with a set done, as Progress does', () => {
    const t = listTotals([listed('completed', 3), listed('expired', 2), listed('cancelled', 4), listed('expired', 0)]);
    expect(t).toEqual({ workouts: 2, sets: 5, reps: 50, volume: 2500, timedSeconds: 0, distanceKm: 0, cancelled: 1, empty: 1 });
  });

  it('UI-28: a workout of only cardio counts, with no sets', () => {
    expect(listTotals([listed('completed', 0, 1500, 4.2, 1), listed('expired', 0)])).toMatchObject({ workouts: 1, sets: 0, empty: 1, distanceKm: 4.2 });
  });

  it('adds up the time and distance of timed and cardio sets, and says so only when there are any', () => {
    const t = listTotals([listed('completed', 2, 1800, 5.1), listed('completed', 1, 1500, 4.2), listed('cancelled', 1, 600, 2)]);
    expect(t).toMatchObject({ timedSeconds: 3300, distanceKm: 9.3 });
    expect(timedNote(t)).toBe(', 55 min timed and cardio, 9.3 km');
    expect(timedNote({ timedSeconds: 90, distanceKm: 0 })).toBe(', 2 min timed and cardio');
    expect(timedNote(listTotals([listed('completed', 3)]))).toBe('');
  });

  it('says what is listed but not counted', () => {
    expect(notCountedNote(listTotals([listed('completed', 1)]))).toBe('');
    expect(notCountedNote(listTotals([listed('completed', 1), listed('cancelled', 2)]))).toBe(', plus 1 cancelled (not counted)');
    expect(notCountedNote(listTotals([listed('expired', 0), listed('expired', 0)]))).toBe(', plus 2 with no set done (not counted)');
    expect(notCountedNote(listTotals([listed('cancelled', 0), listed('expired', 0)]))).toBe(', plus 1 cancelled and 1 with no set done (not counted)');
  });
});
