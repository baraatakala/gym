import type { PlanItem } from '@/data/types';
import { cx } from '@/lib/cx';
import { planItemDetail } from '@/lib/format';

/** A plan's exercises in order, each with its sets or its cardio target. */
export function PlanExerciseList({ items, className }: { items: readonly PlanItem[]; className?: string }) {
  return (
    <ol className={cx('flex flex-col gap-1 text-[15px]', className)}>
      {items.map((item, index) => (
        <li key={item.position} className="flex min-w-0 items-baseline gap-2">
          <span className="num w-5 shrink-0 text-right text-[14px] text-ink-3" aria-hidden>
            {index + 1}
          </span>
          <span className="min-w-0 flex-1 truncate">{item.exercise.name}</span>
          <span className="shrink-0 text-[14px] text-ink-2">{planItemDetail(item)}</span>
        </li>
      ))}
    </ol>
  );
}
