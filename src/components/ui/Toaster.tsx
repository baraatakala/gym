import { useSyncExternalStore } from 'react';
import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { cx } from '@/lib/cx';
import { currentToasts, dismissToast, subscribeToToasts } from '@/lib/toast';

/** Messages after an action: errors stay longer and say how to fix the problem. */
export function Toaster() {
  const toasts = useSyncExternalStore(subscribeToToasts, currentToasts, currentToasts);
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 flex flex-col items-center gap-2 px-4 lg:bottom-6"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          role={t.kind === 'error' ? 'alert' : 'status'}
          className={cx(
            'pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-xl border px-4 py-3 text-[15px] shadow-lg',
            t.kind === 'error' ? 'border-danger/40 bg-danger-soft text-ink' : 'border-line bg-surface text-ink',
          )}
        >
          {t.kind === 'error' ? (
            <CircleAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
          ) : (
            <CircleCheck className="mt-0.5 size-5 shrink-0 text-done" aria-hidden />
          )}
          <p className="flex-1">{t.message}</p>
          <button type="button" onClick={() => dismissToast(t.id)} className="-m-1 rounded p-1 text-ink-2 hover:text-ink" aria-label="Dismiss message">
            <X className="size-4" aria-hidden />
          </button>
        </div>
      ))}
    </div>
  );
}
