import { useId, useState, type ReactNode } from 'react';
import { ChartColumn, Table } from 'lucide-react';
import { cx } from '@/lib/cx';
import { Button } from '../ui/Button';

interface ChartFrameProps {
  title: string;
  description?: ReactNode;
  /** Display choices for this chart (metric, grouping). Filters belong above the page, not here. */
  controls?: ReactNode;
  /** The same numbers as a table: the accessible twin of the chart. */
  table: ReactNode;
  children: ReactNode;
  /** True while newer data loads: the previous render stays, dimmed. */
  busy?: boolean;
  className?: string;
}

export function ChartFrame({ title, description, controls, table, children, busy, className }: ChartFrameProps) {
  const id = useId();
  const [view, setView] = useState<'chart' | 'table'>('chart');
  return (
    <section aria-labelledby={id} className={cx('min-w-0', className)}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 id={id} className="text-[22px] leading-tight font-bold [font-stretch:80%]">
            {title}
          </h2>
          {description && <p className="mt-0.5 text-[14px] text-ink-2">{description}</p>}
        </div>
        <Button
          variant="ghost"
          className="-mr-2"
          aria-pressed={view === 'table'}
          icon={view === 'chart' ? <Table className="size-4" aria-hidden /> : <ChartColumn className="size-4" aria-hidden />}
          onClick={() => setView((v) => (v === 'chart' ? 'table' : 'chart'))}
        >
          {view === 'chart' ? 'Show table' : 'Show chart'}
        </Button>
      </div>
      {controls && <div className="mb-3 flex flex-wrap items-center gap-2">{controls}</div>}
      <div className={cx('transition-opacity', busy && 'opacity-60')} aria-busy={busy || undefined}>
        {view === 'chart' ? children : table}
      </div>
    </section>
  );
}

/** Floating readout. Values lead; the label follows in a quieter style. */
export function ChartTooltip({ x, width, children }: { x: number; width: number; children: ReactNode }) {
  // Keep the box inside the chart: anchor it left or right near the edges.
  const anchor = x < 90 ? 'translate-x-0' : x > width - 90 ? '-translate-x-full' : '-translate-x-1/2';
  return (
    <div
      className={cx(
        'pointer-events-none absolute top-0 z-10 min-w-28 rounded-lg border border-line bg-surface px-3 py-2 shadow-[0_4px_16px_rgb(0_0_0/0.12)]',
        anchor,
      )}
      style={{ left: x }}
      aria-hidden
    >
      {children}
    </div>
  );
}
