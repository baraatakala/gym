import { Link } from 'react-router';
import { ChevronRight } from 'lucide-react';
import type { SessionSummary } from '@/data/types';
import { useFormatters } from '@/data/settings';
import { formatClock, formatDistance, formatDuration, formatKg, plural } from '@/lib/format';
import { wallClock } from '@/lib/dates';
import { DemoBadge, SessionStatusBadge } from './ui/Badge';

/** One workout in a list: when, what, how long, how much. Opens its details. */
export function SessionRow({ session }: { session: SessionSummary }) {
  const fmt = useFormatters();
  const day = wallClock(session.startedAt, fmt.timeZone).day;
  const weekday = fmt.day(session.startedAt).split(' ')[0];
  const open = session.status === 'in_progress' || session.status === 'paused';
  return (
    <li>
      <Link
        to={open ? `/workout/${session.id}` : `/history/${session.id}`}
        className="group flex items-center gap-4 rounded-xl px-2 py-3 transition-colors hover:bg-surface sm:px-3"
      >
        <span className="flex w-11 shrink-0 flex-col items-center leading-none" aria-hidden>
          <span className="text-[12px] font-semibold text-ink-2">{weekday}</span>
          <span className="num mt-1 text-[28px]">{day}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="truncate text-[16px] font-semibold">{session.title}</span>
            {session.isDemo && <DemoBadge />}
            {session.status !== 'completed' && <SessionStatusBadge status={session.status} />}
          </span>
          <span className="mt-0.5 flex flex-wrap gap-x-4 text-[14px] text-ink-2">
            <span>
              <span className="sr-only">{fmt.dayYear(session.startedAt)}, </span>
              {fmt.time(session.startedAt)}
            </span>
            <span>{formatDuration(session.activeSeconds)}</span>
            {/* A run is not a set (UI-28): a workout of only cardio shows its time or distance instead. */}
            {(session.completedSets > 0 || session.completedCardio === 0) && <span>{plural(session.completedSets, 'set')} done</span>}
            {session.volumeKg > 0 && <span>{formatKg(session.volumeKg, 0)}</span>}
            {session.distanceKm > 0 ? (
              <span>{formatDistance(session.distanceKm)}</span>
            ) : (
              session.timedSeconds > 0 && <span>{formatClock(session.timedSeconds)} timed</span>
            )}
          </span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Link>
    </li>
  );
}
