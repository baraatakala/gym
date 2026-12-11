import { describe, expect, it } from 'vitest';
import { planRotation } from './planOrder';

const plan = (name: string, lastStartedAt: string | null, over: { isActive?: boolean; exerciseCount?: number } = {}) => ({
  name,
  lastStartedAt,
  isActive: over.isActive ?? true,
  exerciseCount: over.exerciseCount ?? 5,
});

describe('planRotation', () => {
  it('puts the plan done longest ago first, a plan never done before it, and leaves archived plans out', () => {
    const order = planRotation([
      plan('Shoulder', '2026-12-08T15:00:00Z'),
      plan('Leg', '2026-12-09T19:15:00Z'),
      plan('Chest + Triceps', null),
      plan('Back + Biceps', '2026-12-05T15:00:00Z'),
      plan('Old split', null, { isActive: false }),
    ]);
    expect(order.map((p) => p.name)).toEqual(['Chest + Triceps', 'Back + Biceps', 'Shoulder', 'Leg']);
  });

  it('a plan with no exercises cannot be started, so it comes last; ties go by name', () => {
    const order = planRotation([plan('Empty', null, { exerciseCount: 0 }), plan('B', null), plan('A', null)]);
    expect(order.map((p) => p.name)).toEqual(['A', 'B', 'Empty']);
  });
});
