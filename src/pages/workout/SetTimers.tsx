import { Square, Timer } from 'lucide-react';
import { useNow } from '@/hooks/useNow';
import { formatClock } from '@/lib/format';
import { restSeconds } from '@/lib/workoutClock';
import { Button } from '@/components/ui/Button';

/** Where rest is counted from: the latest done set, on the server's clock. */
export interface RestFrom {
  doneAt: string | null;
  offsetMs: number;
}

/** The rest since the last set done in the workout, counting up. Hidden before the first set and after half an hour. */
export function RestClock({ rest }: { rest: RestFrom }) {
  const now = useNow();
  const seconds = restSeconds(rest.doneAt, rest.offsetMs, now);
  if (seconds === null) return null;
  return (
    <p className="text-[15px] text-ink-2">
      Rest{' '}
      <span role="timer" className="num text-[20px] text-ink">
        {formatClock(seconds)}
      </span>
    </p>
  );
}

/** Times a hold or a run on this device: Start, then Stop puts the time in the minutes and seconds. */
export function Stopwatch({ startedAt, onStart, onStop, disabled }: { startedAt: number | null; onStart: () => void; onStop: () => void; disabled: boolean }) {
  if (startedAt === null) {
    return (
      <Button icon={<Timer className="size-5" aria-hidden />} disabled={disabled} onClick={onStart}>
        Start timer
      </Button>
    );
  }
  return <RunningStopwatch startedAt={startedAt} onStop={onStop} disabled={disabled} />;
}

function RunningStopwatch({ startedAt, onStop, disabled }: { startedAt: number; onStop: () => void; disabled: boolean }) {
  const now = useNow();
  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  return (
    <div className="flex items-center gap-3">
      <Button icon={<Square className="size-4" aria-hidden fill="currentColor" />} disabled={disabled} onClick={onStop}>
        Stop timer
      </Button>
      <span role="timer" aria-label={`Timer, ${formatClock(seconds)}`} className="num text-[32px] leading-none">
        {formatClock(seconds)}
      </span>
    </div>
  );
}
