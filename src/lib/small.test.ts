/** Tests for the small helpers: environment checks, live workout clock, weight input, axis scales, date ranges, set names. */
import { describe, expect, it } from 'vitest';
import { isSecretKey, readEnv } from './env';
import { liveActiveSeconds, livePauseSeconds, secondsUntilExpiry, serverOffsetMs } from './workoutClock';
import { validateWeight } from './weightInput';
import { axisFormatter, niceCeiling, niceTicks } from './scale';
import { describeRange, resolveRange } from './range';
import { setName } from './labels';

const base64url = (value: object) => btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwt = (payload: object) => `${base64url({ alg: 'HS256', typ: 'JWT' })}.${base64url(payload)}.signature`;

describe('env', () => {
  it('recognises keys that must never reach a browser', () => {
    expect(isSecretKey('sb_secret_abc123')).toBe(true);
    expect(isSecretKey(jwt({ role: 'service_role', iss: 'supabase' }))).toBe(true);
    expect(isSecretKey(jwt({ role: 'anon', iss: 'supabase' }))).toBe(false);
    expect(isSecretKey('sb_publishable_abc123')).toBe(false);
    expect(isSecretKey('not.a.jwt')).toBe(false);
  });

  it('reports missing or unsafe configuration', () => {
    expect(readEnv({}).problem).toBe('missing');
    expect(readEnv({ url: 'https://x.supabase.co', key: ' ' }).problem).toBe('missing');
    expect(readEnv({ url: 'https://x.supabase.co', key: 'sb_secret_x' }).problem).toBe('secret-key');
    expect(readEnv({ url: ' https://x.supabase.co ', key: ' sb_publishable_x ' })).toEqual({
      supabaseUrl: 'https://x.supabase.co',
      supabaseKey: 'sb_publishable_x',
      problem: null,
    });
  });
});

describe('workout clock', () => {
  // The browser clock runs 5 s ahead of the server's.
  const serverNow = '2026-12-08T10:00:00.000Z';
  const fetchedAt = Date.parse('2026-12-08T10:00:05.000Z');

  it('measures the browser/server clock difference', () => {
    expect(serverOffsetMs({ serverNow, fetchedAt })).toBe(-5000);
  });

  it('keeps counting active time only while the workout runs', () => {
    expect(liveActiveSeconds({ status: 'in_progress', activeSeconds: 600, fetchedAt }, fetchedAt + 30_000)).toBe(630);
    expect(liveActiveSeconds({ status: 'paused', activeSeconds: 600, fetchedAt }, fetchedAt + 30_000)).toBe(600);
    expect(liveActiveSeconds({ status: 'completed', activeSeconds: 600, fetchedAt }, fetchedAt + 30_000)).toBe(600);
  });

  it('counts down to the deadline on the server clock', () => {
    const s = { expiresAt: '2026-12-08T10:10:00.000Z', serverNow, fetchedAt };
    expect(secondsUntilExpiry(s, fetchedAt + 60_000)).toBe(540);
    expect(secondsUntilExpiry({ ...s, expiresAt: null }, fetchedAt)).toBeNull();
  });

  it('measures the current pause on the server clock', () => {
    expect(livePauseSeconds({ pausedAt: '2026-12-08T09:58:00.000Z', serverNow, fetchedAt }, fetchedAt)).toBe(120);
    expect(livePauseSeconds({ pausedAt: null, serverNow, fetchedAt }, fetchedAt)).toBe(0);
  });
});

describe('validateWeight', () => {
  const now = Date.parse('2026-12-08T10:00:00Z');
  const at = new Date(now - 3_600_000);

  it('accepts a reading in range with up to two decimals', () => {
    expect(validateWeight('78.4', at, now)).toEqual({ ok: true, weightKg: 78.4 });
    expect(validateWeight(' 78,45 ', at, now)).toEqual({ ok: true, weightKg: 78.45 });
    expect(validateWeight('20', at, now)).toEqual({ ok: true, weightKg: 20 });
    expect(validateWeight('400', at, now)).toEqual({ ok: true, weightKg: 400 });
  });

  it.each([
    ['', 'weight'],
    ['1e2', 'weight'],
    ['-80', 'weight'],
    ['19.99', 'weight'],
    ['400.01', 'weight'],
    ['78.456', 'weight'],
  ])('rejects %j', (text, field) => {
    expect(validateWeight(text, at, now)).toMatchObject({ ok: false, field });
  });

  it('rejects a time in the future, allowing a minute for clock drift', () => {
    expect(validateWeight('78', new Date(now + 30_000), now).ok).toBe(true);
    expect(validateWeight('78', new Date(now + 120_000), now)).toMatchObject({ ok: false, field: 'when' });
    expect(validateWeight('78', new Date(Number.NaN), now)).toMatchObject({ ok: false, field: 'when' });
  });
});

describe('axis scales', () => {
  it('rounds up to clean numbers', () => {
    expect(niceCeiling(0)).toBe(0);
    expect(niceCeiling(7)).toBe(10);
    expect(niceCeiling(12)).toBe(20);
    expect(niceCeiling(23)).toBe(25);
    expect(niceCeiling(3235)).toBe(5000);
    expect(niceCeiling(0.65)).toBe(1);
  });

  it('makes ticks that cover the data', () => {
    expect(niceTicks(0, 12940, 4)).toEqual([0, 5000, 10000, 15000]);
    expect(niceTicks(70.1, 72.9, 4)).toEqual([70, 71, 72, 73]);
    expect(niceTicks(5, 5)).toEqual([5]);
  });

  it('uses one label style per axis', () => {
    const compact = axisFormatter([0, 5000, 10000, 15000]);
    expect([0, 5000, 10000, 15000].map(compact)).toEqual(['0', '5K', '10K', '15K']);
    const full = axisFormatter([0, 2000, 4000]);
    expect([0, 2000, 4000].map(full)).toEqual(['0', '2,000', '4,000']);
  });
});

describe('date range control', () => {
  const today = '2026-12-08';

  it('puts swapped custom dates in order', () => {
    expect(resolveRange({ choice: 'custom', customFrom: '2026-12-01', customTo: '2026-11-01' }, today)).toEqual({ from: '2026-11-01', to: '2026-12-01' });
    expect(resolveRange({ choice: '30d', customFrom: today, customTo: today }, today)).toEqual({ from: '2026-11-09', to: today });
  });

  it('describes the range for report headers', () => {
    const format = (d: string) => d;
    const label = (p: string) => (p === '90d' ? '90 days' : p);
    expect(describeRange({ choice: 'all', customFrom: today, customTo: today }, { from: null, to: today }, format, label)).toBe('All time');
    expect(describeRange({ choice: '90d', customFrom: today, customTo: today }, { from: '2026-09-10', to: today }, format, label)).toBe('Last 90 days');
    expect(describeRange({ choice: 'custom', customFrom: '2026-11-01', customTo: today }, { from: '2026-11-01', to: today }, format, label)).toBe(
      '2026-11-01 to 2026-12-08',
    );
  });
});

describe('setName', () => {
  it('UI-26: names strength and timed sets, but not a single block of cardio; several are intervals', () => {
    expect(setName('strength', 2, 3)).toBe('Set 2');
    expect(setName('timed', 1, 1)).toBe('Set 1');
    expect(setName('cardio', 1, 1)).toBeNull();
    expect(setName('cardio', 2, 3)).toBe('Interval 2');
  });
});
