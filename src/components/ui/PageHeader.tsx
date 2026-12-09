import type { ReactNode } from 'react';
import { cx } from '@/lib/cx';

/** Page title in the condensed display cut, with the page's main actions beside it. */
export function PageHeader({ title, lead, actions, className }: { title: string; lead?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <header className={cx('mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 lg:mb-8', className)}>
      <div className="min-w-0">
        <h1 className="display text-[40px] sm:text-[52px]">{title}</h1>
        {lead && <div className="mt-2 max-w-prose text-[15px] text-ink-2">{lead}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** Section heading inside a page. */
export function SectionTitle({ children, aside, className, id }: { children: ReactNode; aside?: ReactNode; className?: string; id?: string }) {
  return (
    <div className={cx('mb-3 flex items-baseline justify-between gap-4', className)}>
      <h2 id={id} className="text-[22px] font-bold [font-stretch:80%]">
        {children}
      </h2>
      {aside && <div className="text-[14px] text-ink-2">{aside}</div>}
    </div>
  );
}
