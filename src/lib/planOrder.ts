import type { PlanSummary } from '@/data/types';

type Ordered = Pick<PlanSummary, 'name' | 'isActive' | 'exerciseCount' | 'lastStartedAt'>;

/**
 * Active plans in the order a rotation reaches them: the one done longest ago first, a plan never done before any
 * done plan, then by name. A plan with no exercises cannot be started, so it comes last.
 */
export function planRotation<T extends Ordered>(plans: readonly T[]): T[] {
  return plans
    .filter((p) => p.isActive)
    .sort(
      (a, b) =>
        Number(a.exerciseCount === 0) - Number(b.exerciseCount === 0) ||
        (a.lastStartedAt ?? '').localeCompare(b.lastStartedAt ?? '') ||
        a.name.localeCompare(b.name),
    );
}
