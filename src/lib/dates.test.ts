import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  dateInZone,
  diffDays,
  instantToZonedLocal,
  periodStart,
  periodsBetween,
  presetRange,
  startOfDayInstant,
  tryZonedLocalToInstant,
  zonedLocalToInstant,
} from './dates';

const DUBAI = 'Asia/Dubai';

describe('Dubai calendar dates', () => {
  it('turns the date at Dubai midnight (20:00 UTC), not UTC midnight', () => {
    expect(dateInZone('2026-12-08T19:59:59Z', DUBAI)).toBe('2026-12-08');
    expect(dateInZone('2026-12-08T20:00:00Z', DUBAI)).toBe('2026-12-09');
    expect(dateInZone('2026-12-08T23:30:00Z', DUBAI)).toBe('2026-12-09');
  });

  it('converts wall-clock time to an instant and back', () => {
    expect(zonedLocalToInstant('2026-12-09T00:00', DUBAI).toISOString()).toBe('2026-12-08T20:00:00.000Z');
    expect(instantToZonedLocal('2026-12-08T20:00:00Z', DUBAI)).toBe('2026-12-09T00:00');
    expect(startOfDayInstant('2026-12-09', DUBAI).toISOString()).toBe('2026-12-08T20:00:00.000Z');
  });

  it('handles a zone with daylight saving time', () => {
    expect(zonedLocalToInstant('2026-07-01T12:00', 'Europe/London').toISOString()).toBe('2026-07-01T11:00:00.000Z');
    expect(zonedLocalToInstant('2026-01-15T12:00', 'Europe/London').toISOString()).toBe('2026-01-15T12:00:00.000Z');
  });

  it('rejects malformed input: throwing in the strict form, Invalid Date in the safe one', () => {
    expect(() => zonedLocalToInstant('', DUBAI)).toThrow();
    expect(Number.isNaN(tryZonedLocalToInstant('', DUBAI).getTime())).toBe(true);
    expect(tryZonedLocalToInstant('2026-12-08T07:30', DUBAI).toISOString()).toBe('2026-12-08T03:30:00.000Z');
  });
});

describe('calendar arithmetic', () => {
  it('adds days across month and year ends', () => {
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(diffDays('2027-01-01', '2026-12-25')).toBe(7);
  });

  it('clamps to the last day when adding months', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-28');
    expect(addMonths('2026-12-08', -12)).toBe('2025-12-08');
  });

  it('finds the Monday of a week and the first of a month', () => {
    expect(periodStart('2026-12-08', 'week')).toBe('2026-12-07'); // Tuesday → Monday
    expect(periodStart('2026-12-07', 'week')).toBe('2026-12-07');
    expect(periodStart('2026-12-13', 'week')).toBe('2026-12-07'); // Sunday belongs to the week before
    expect(periodStart('2026-12-08', 'month')).toBe('2026-12-01');
  });

  it('lists every period between two dates', () => {
    expect(periodsBetween('2026-11-30', '2026-12-14', 'week')).toEqual(['2026-11-30', '2026-12-07', '2026-12-14']);
    expect(periodsBetween('2026-10-15', '2026-12-08', 'month')).toEqual(['2026-10-01', '2026-11-01', '2026-12-01']);
  });
});

describe('presetRange', () => {
  it('counts today as the last day of the range', () => {
    expect(presetRange('30d', '2026-12-08')).toEqual({ from: '2026-11-09', to: '2026-12-08' });
    expect(presetRange('90d', '2026-12-08')).toEqual({ from: '2026-09-10', to: '2026-12-08' });
    expect(presetRange('6m', '2026-12-08')).toEqual({ from: '2026-06-09', to: '2026-12-08' });
    expect(presetRange('1y', '2026-12-08')).toEqual({ from: '2025-12-09', to: '2026-12-08' });
    expect(presetRange('all', '2026-12-08')).toEqual({ from: null, to: '2026-12-08' });
  });
});
