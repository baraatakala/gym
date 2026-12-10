import { describe, expect, it } from 'vitest';
import {
  createFormatters,
  formatClock,
  formatDistance,
  formatDuration,
  formatKg,
  formatNumber,
  formatSet,
  formatSetValues,
  formatSpeed,
  plural,
} from './format';

describe('numbers', () => {
  it('groups thousands and drops trailing zeros', () => {
    expect(formatNumber(12940)).toBe('12,940');
    expect(formatNumber(42.5)).toBe('42.5');
    expect(formatNumber(42)).toBe('42');
    expect(formatNumber(42.25, 2)).toBe('42.25');
    expect(formatKg(80)).toBe('80 kg');
    expect(plural(1, 'set')).toBe('1 set');
    expect(plural(2, 'set')).toBe('2 sets');
    expect(plural(1200, 'rep')).toBe('1,200 reps');
  });

  it('writes a set the way a lifter reads it', () => {
    expect(formatSet(80, 5, false)).toBe('80 kg × 5');
    expect(formatSet(42.5, 10, false)).toBe('42.5 kg × 10');
    expect(formatSet(0, 12, true)).toBe('12 reps');
    expect(formatSet(10, 8, true)).toBe('+10 kg × 8');
  });

  it('writes timed and cardio sets as a clock, with the distance first', () => {
    const time = (durationSeconds: number, distanceKm: number | null = null) => ({ weightKg: null, reps: null, durationSeconds, distanceKm });
    expect(formatSetValues(time(45), 'timed', false)).toBe('0:45');
    expect(formatSetValues(time(1800, 5), 'cardio', false)).toBe('5 km in 30:00');
    expect(formatSetValues(time(3725, 21.1), 'cardio', false)).toBe('21.1 km in 1:02:05');
    expect(formatSetValues(time(1200), 'cardio', false)).toBe('20:00');
    expect(formatSetValues({ weightKg: 80, reps: 5, durationSeconds: null, distanceKm: null }, 'strength', false)).toBe('80 kg × 5');
    expect(formatDistance(0.75)).toBe('0.75 km');
    expect(formatSpeed(10)).toBe('10 km/h');
    expect(formatSpeed(9.46)).toBe('9.5 km/h');
  });
});

describe('durations', () => {
  it('formats a stopwatch', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(42 * 60 + 7)).toBe('42:07');
    expect(formatClock(3725)).toBe('1:02:05');
    expect(formatClock(-5)).toBe('0:00');
  });

  it('formats a summary', () => {
    expect(formatDuration(45)).toBe('45 s');
    expect(formatDuration(42 * 60)).toBe('42 min');
    expect(formatDuration(3720)).toBe('1 h 2 min');
    expect(formatDuration(3 * 3600)).toBe('3 h');
  });
});

describe('createFormatters', () => {
  const at = '2026-12-08T12:05:00Z'; // 16:05 in Dubai

  it('shows times in the tracker time zone, 24- or 12-hour', () => {
    expect(createFormatters({ timeZone: 'Asia/Dubai', hour12: false }).time(at)).toBe('16:05');
    expect(createFormatters({ timeZone: 'Asia/Dubai', hour12: true }).time(at)).toMatch(/^4:05\sPM$/u);
  });

  it('renders calendar dates without shifting the day', () => {
    const fmt = createFormatters({ timeZone: 'Asia/Dubai', hour12: false });
    expect(fmt.calendar('2026-12-08')).toBe('8 Dec 2026');
    expect(fmt.calendarShort('2026-12-08')).toBe('8 Dec');
    expect(fmt.monthYear('2026-12-01')).toBe('December 2026');
  });

  it('says Today and Yesterday by the Dubai date', () => {
    const fmt = createFormatters({ timeZone: 'Asia/Dubai', hour12: false });
    const now = Date.parse('2026-12-08T10:00:00Z'); // 14:00 Dubai, 8 Dec
    expect(fmt.relativeDay('2026-12-08T05:00:00Z', now)).toBe('Today');
    expect(fmt.relativeDay('2026-12-07T19:00:00Z', now)).toBe('Yesterday'); // 23:00 Dubai, 7 Dec
    expect(fmt.relativeDay('2026-12-07T20:30:00Z', now)).toBe('Today'); // 00:30 Dubai, 8 Dec
  });
});
