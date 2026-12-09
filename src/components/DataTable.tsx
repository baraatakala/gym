import { useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { sortBy, type SortDirection } from '@/lib/analytics';
import { cx } from '@/lib/cx';

export interface Column<T> {
  key: string;
  header: string;
  numeric?: boolean;
  /** Enables sorting by this column. Nulls always sort last. */
  sortValue?: (row: T) => number | string | null;
  cell: (row: T) => ReactNode;
}

interface DataTableProps<T> {
  rows: readonly T[];
  columns: ReadonlyArray<Column<T>>;
  rowKey: (row: T) => string | number;
  caption: string;
  defaultSort?: { key: string; direction: SortDirection };
  /** Tailwind min-width class for wide tables, e.g. 'min-w-[46rem]'; the table then scrolls sideways. */
  minWidth?: string;
  /** Keep the first column in view while the table scrolls sideways. */
  stickyFirstColumn?: boolean;
  className?: string;
}

const pinned = 'sticky left-0 z-[1] bg-page shadow-[1px_0_0_var(--line)]';

/** A plain table whose column headers sort it. */
export function DataTable<T>({ rows, columns, rowKey, caption, defaultSort, minWidth, stickyFirstColumn = false, className }: DataTableProps<T>) {
  const [sort, setSort] = useState(defaultSort ?? null);
  const column = sort ? columns.find((c) => c.key === sort.key) : undefined;
  const sorted = column?.sortValue && sort ? sortBy(rows, column.sortValue, sort.direction) : rows;

  function toggle(c: Column<T>) {
    setSort((s) =>
      s?.key === c.key
        ? { key: c.key, direction: s.direction === 'asc' ? 'desc' : 'asc' }
        : // Numbers start with the biggest; text starts at A.
          { key: c.key, direction: c.numeric ? 'desc' : 'asc' },
    );
  }

  return (
    <div className={cx('overflow-x-auto', className)}>
      <table className={cx('w-full border-collapse text-left text-[15px]', minWidth)}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line-strong text-[13px] text-ink-2">
            {columns.map((c, index) => {
              const state = sort?.key === c.key ? sort.direction : null;
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={state === 'asc' ? 'ascending' : state === 'desc' ? 'descending' : undefined}
                  className={cx('py-1 pr-3 font-semibold whitespace-nowrap last:pr-0', c.numeric && 'text-right', stickyFirstColumn && index === 0 && pinned)}
                >
                  {c.sortValue ? (
                    <button
                      type="button"
                      className={cx('inline-flex min-h-9 items-center gap-1 rounded-md hover:text-ink', state && 'text-ink', c.numeric && 'flex-row-reverse')}
                      onClick={() => toggle(c)}
                    >
                      {c.header}
                      {state === 'asc' ? (
                        <ArrowUp className="size-3.5" aria-hidden />
                      ) : state === 'desc' ? (
                        <ArrowDown className="size-3.5" aria-hidden />
                      ) : (
                        <ArrowUpDown className="size-3.5 opacity-50" aria-hidden />
                      )}
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr key={rowKey(row)} className="border-b border-line">
              {columns.map((c, index) => (
                <td
                  key={c.key}
                  className={cx(
                    'py-2.5 pr-3 align-top last:pr-0',
                    c.numeric && 'num text-right whitespace-nowrap',
                    stickyFirstColumn && index === 0 && cx(pinned, 'min-w-36'),
                  )}
                >
                  {c.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
