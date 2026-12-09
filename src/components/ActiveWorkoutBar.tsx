import { Link } from 'react-router';
import { ChevronRight, Pause } from 'lucide-react';
import type { SessionSummary } from '@/data/types';
import { useNow } from '@/hooks/useNow';
import { formatClock } from '@/lib/format';
import { liveActiveSeconds } from '@/lib/workoutClock';

/** Shown on every page while a workout runs: the way back to it, with its live clock. */
export function ActiveWorkoutBar({ session }: { session: SessionSummary }) {
  const now = useNow();
  const total = session.completedSets + session.skippedSets + session.remainingSets;
  const paused = session.status === 'paused';
  return (
    <Link
      to={`/workout/${session.id}`}
      className="flex items-center gap-3 bg-now px-4 py-2.5 text-now-ink hover:brightness-95 lg:mx-10 lg:mt-6 lg:rounded-xl"
    >
      {paused && <Pause className="size-5 shrink-0" aria-hidden />}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-bold">{session.title}</span>
        <span className="block text-[13px] font-medium">
          {paused ? 'Paused' : 'In progress'}, {session.completedSets} of {total} sets done
        </span>
      </span>
      <span className="num text-[26px] leading-none" aria-label={`Active time ${formatClock(liveActiveSeconds(session, now))}`}>
        {formatClock(liveActiveSeconds(session, now))}
      </span>
      <span className="sr-only">Return to workout</span>
      <ChevronRight className="size-5 shrink-0" aria-hidden />
    </Link>
  );
}
