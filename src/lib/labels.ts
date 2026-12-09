import type { ExpiryReason, SessionStatus } from '@/data/types';

export type BadgeTone = 'neutral' | 'done' | 'warn' | 'danger' | 'now' | 'outline';

export const SESSION_STATUS: Record<SessionStatus, { label: string; tone: BadgeTone }> = {
  in_progress: { label: 'In progress', tone: 'now' },
  paused: { label: 'Paused', tone: 'warn' },
  completed: { label: 'Completed', tone: 'done' },
  expired: { label: 'Ended by time limit', tone: 'neutral' },
  cancelled: { label: 'Cancelled', tone: 'outline' },
};

export const sessionStatusLabel = (status: SessionStatus) => SESSION_STATUS[status].label;

/** Why a workout ends (or ended) on its own, in plain words. */
export function expiryReasonText(reason: ExpiryReason, limits: { inactivityMinutes: number; maxPauseMinutes: number; maxSessionMinutes: number }) {
  switch (reason) {
    case 'inactivity':
      return `${limits.inactivityMinutes} minutes without a logged set`;
    case 'pause':
      return `paused for ${limits.maxPauseMinutes} minutes`;
    case 'max_duration':
      return `the ${formatLimit(limits.maxSessionMinutes)} limit`;
    case 'midnight':
      return 'midnight';
  }
}

const formatLimit = (minutes: number) => (minutes % 60 === 0 ? `${minutes / 60}-hour` : `${minutes}-minute`);
