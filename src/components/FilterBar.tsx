import { useState, type ReactNode } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { cx } from '@/lib/cx';
import { Button } from './ui/Button';

/**
 * One row of filters above the content they scope. On phones only the main
 * controls show; the rest open from "More filters", which counts the ones in use.
 */
export function FilterBar({ primary, more, activeCount }: { primary: ReactNode; more: ReactNode; activeCount: number }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-6 flex flex-wrap items-end gap-x-4 gap-y-3 border-b border-line pb-5">
      {primary}
      <Button
        className="sm:hidden"
        aria-expanded={open}
        icon={<SlidersHorizontal className="size-4" aria-hidden />}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? 'Fewer filters' : activeCount > 0 ? `More filters (${activeCount})` : 'More filters'}
      </Button>
      <div className={cx('contents', !open && 'max-sm:hidden')}>{more}</div>
    </div>
  );
}
