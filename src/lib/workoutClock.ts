import type { SessionSummary } from '@/data/types';

/**
 * Live timing for an open workout, extrapolated from the last database read.
 * The database computed active_seconds and expires_at at `serverNow`; the
 * browser's clock may differ from the server's, so the countdown is measured on
 * the server's clock (browser time + offset).
 */
export function serverOffsetMs(s: Pick<SessionSummary, 'serverNow' | 'fetchedAt'>): number {
  return new Date(s.serverNow).getTime() - s.fetchedAt;
}

/** Active (unpaused) seconds now. Frozen while paused or closed. */
export function liveActiveSeconds(s: Pick<SessionSummary, 'status' | 'activeSeconds' | 'fetchedAt'>, now: number): number {
  if (s.status !== 'in_progress') return s.activeSeconds;
  return s.activeSeconds + Math.max(0, (now - s.fetchedAt) / 1000);
}

/** Seconds until the database will end the workout; null when it is closed. */
export function secondsUntilExpiry(s: Pick<SessionSummary, 'expiresAt' | 'serverNow' | 'fetchedAt'>, now: number): number | null {
  if (!s.expiresAt) return null;
  return (new Date(s.expiresAt).getTime() - (now + serverOffsetMs(s))) / 1000;
}

/** Seconds the current pause has lasted. */
export function livePauseSeconds(s: Pick<SessionSummary, 'pausedAt' | 'serverNow' | 'fetchedAt'>, now: number): number {
  if (!s.pausedAt) return 0;
  return Math.max(0, (now + serverOffsetMs(s) - new Date(s.pausedAt).getTime()) / 1000);
}
