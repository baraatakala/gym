import type { ReactNode } from 'react';
import { cx } from '@/lib/cx';
import type { SessionStatus } from '@/data/types';
import { SESSION_STATUS, type BadgeTone as Tone } from '@/lib/labels';

const tones: Record<Tone, string> = {
  neutral: 'bg-sunken text-ink-2',
  done: 'bg-done-soft text-done',
  warn: 'bg-warn-soft text-warn',
  danger: 'bg-danger-soft text-danger',
  now: 'bg-now text-now-ink',
  outline: 'border border-line-strong text-ink-2',
};

export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cx('inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[13px] font-semibold whitespace-nowrap', tones[tone], className)}>
      {children}
    </span>
  );
}

export function SessionStatusBadge({ status }: { status: SessionStatus }) {
  const b = SESSION_STATUS[status];
  return <Badge tone={b.tone}>{b.label}</Badge>;
}

/** Demo rows are always labelled so they are never read as real results. */
export function DemoBadge() {
  return (
    <Badge tone="warn" className="border border-warn/40">
      Demo data
    </Badge>
  );
}
