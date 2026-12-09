import type { ReactNode } from 'react';
import { CircleAlert, LoaderCircle } from 'lucide-react';
import { cx } from '@/lib/cx';
import { errorMessage } from '@/lib/errors';
import { Button } from './Button';

export function Spinner({ label = 'Loading', className }: { label?: string; className?: string }) {
  return (
    <span role="status" className={cx('inline-flex items-center gap-2 text-ink-2', className)}>
      <LoaderCircle className="size-5 animate-spin" aria-hidden />
      <span className="sr-only">{label}</span>
    </span>
  );
}

export function PageLoader({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <Spinner label={label} />
    </div>
  );
}

export function ErrorState({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  return (
    <div role="alert" className={cx('flex flex-col items-start gap-3 rounded-xl border border-danger/30 bg-danger-soft p-4', className)}>
      <div className="flex items-start gap-2">
        <CircleAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
        <p className="text-[15px]">{errorMessage(error)}</p>
      </div>
      {onRetry && (
        <Button onClick={onRetry} className="h-10">
          Try again
        </Button>
      )}
    </div>
  );
}

/** An empty screen says what belongs here and offers the action that fills it. */
export function EmptyState({ title, children, action, className }: { title: string; children?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cx('flex flex-col items-start gap-3 border-l-4 border-line py-2 pl-4', className)}>
      <p className="text-[17px] font-semibold">{title}</p>
      {children && <div className="max-w-prose text-[15px] text-ink-2">{children}</div>}
      {action}
    </div>
  );
}
