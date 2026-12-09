import { useId } from 'react';
import { RANGE_PRESETS, type ISODate } from '@/lib/dates';
import type { RangeChoice, RangeState } from '@/lib/range';
import { controlClass } from './ui/fields';
import { cx } from '@/lib/cx';

/** Date range: presets first (what people reach for), custom dates behind them. */
export function RangeFilter({ value, onChange, today }: { value: RangeState; onChange: (next: RangeState) => void; today: ISODate }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[14px] font-semibold">
        Dates
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <select
          id={id}
          className={cx(controlClass, 'h-11 w-auto pr-8')}
          value={value.choice}
          onChange={(e) => onChange({ ...value, choice: e.target.value as RangeChoice })}
        >
          {RANGE_PRESETS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.value === 'all' ? p.label : `Last ${p.label}`}
            </option>
          ))}
          <option value="custom">Custom dates</option>
        </select>
        {value.choice === 'custom' && (
          <>
            <input
              type="date"
              aria-label="From"
              className={cx(controlClass, 'h-11 w-auto')}
              max={today}
              value={value.customFrom}
              onChange={(e) => e.target.value && onChange({ ...value, customFrom: e.target.value })}
            />
            <span className="text-ink-2">to</span>
            <input
              type="date"
              aria-label="To"
              className={cx(controlClass, 'h-11 w-auto')}
              max={today}
              value={value.customTo}
              onChange={(e) => e.target.value && onChange({ ...value, customTo: e.target.value })}
            />
          </>
        )}
      </div>
    </div>
  );
}
