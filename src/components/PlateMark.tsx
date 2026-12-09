import { cx } from '@/lib/cx';

/** The app mark: a 15 kg plate seen face-on. Decorative; the app name carries meaning. */
export function PlateMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden className={cx('shrink-0', className)}>
      <rect width="48" height="48" rx="12" fill="var(--ink)" />
      <circle cx="24" cy="24" r="17" fill="var(--now)" />
      <circle cx="24" cy="24" r="12.5" fill="none" stroke="var(--now-ink)" strokeOpacity="0.28" strokeWidth="1.5" />
      <circle cx="24" cy="24" r="4.5" fill="var(--ink)" />
    </svg>
  );
}
