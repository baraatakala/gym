import { useState } from 'react';
import { cx } from '@/lib/cx';
import { Button } from '../ui/Button';

export interface BarItem {
  key: string;
  label: string;
  value: number;
  /** The other numbers for this row, shown on hover and focus (they are also in the table). */
  detail: string;
}

interface BarListProps {
  items: readonly BarItem[];
  formatValue: (value: number) => string;
  label: string;
  /** Rows shown before "Show all". */
  limit?: number;
}

/** Ranked horizontal bars with the value at each tip. */
export function BarList({ items, formatValue, label, limit = 8 }: BarListProps) {
  const [expanded, setExpanded] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const max = Math.max(0, ...items.map((i) => i.value));
  const shown = expanded ? items : items.slice(0, limit);

  return (
    <div>
      <ul aria-label={label} className="flex flex-col gap-1">
        {shown.map((item) => (
          <li
            key={item.key}
            tabIndex={0}
            aria-label={`${item.label}: ${formatValue(item.value)}. ${item.detail}`}
            className="relative grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] items-center gap-3 rounded-md px-1 py-1.5 outline-offset-0 hover:bg-sunken sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)]"
            onPointerEnter={() => setActive(item.key)}
            onPointerLeave={() => setActive(null)}
            onFocus={() => setActive(item.key)}
            onBlur={() => setActive(null)}
          >
            <span className="truncate text-[15px]" title={item.label}>
              {item.label}
            </span>
            <span className="flex min-w-0 items-center gap-2">
              <span
                className="h-3.5 shrink-0 rounded-r-[4px] bg-series-1"
                style={{ width: max > 0 ? `max(2px, calc((100% - 4.5rem) * ${item.value / max}))` : 0 }}
                aria-hidden
              />
              <span className="text-[14px] font-semibold whitespace-nowrap">{formatValue(item.value)}</span>
            </span>
            {active === item.key && (
              <span
                className={cx(
                  'pointer-events-none absolute right-1 bottom-full z-10 mb-1 rounded-lg border border-line bg-surface px-3 py-2 text-left shadow-[0_4px_16px_rgb(0_0_0/0.12)]',
                )}
                aria-hidden
              >
                <span className="block text-[16px] font-bold">{formatValue(item.value)}</span>
                <span className="block text-[13px] text-ink-2">
                  {item.label}: {item.detail}
                </span>
              </span>
            )}
          </li>
        ))}
      </ul>
      {items.length > limit && (
        <Button variant="ghost" className="mt-1 -ml-3" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}>
          {expanded ? 'Show fewer' : `Show all ${items.length}`}
        </Button>
      )}
    </div>
  );
}
