import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Ellipsis, Play, Plus } from 'lucide-react';
import { useDeletePlan, usePlanItems, usePlans, useSetPlanActive } from '@/data/plans';
import { useActiveSession, useStartWorkout } from '@/data/workouts';
import { useFormatters } from '@/data/settings';
import type { PlanItem, PlanSummary } from '@/data/types';
import { planContents, plural } from '@/lib/format';
import { Button, ButtonLink, IconButton } from '@/components/ui/Button';
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog';
import { EmptyState, ErrorState, Spinner } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { toast } from '@/lib/toast';
import { LibraryTabs } from '@/components/LibraryTabs';
import { PlanExerciseList } from '@/components/PlanExerciseList';

export function PlansPage() {
  const plans = usePlans();
  const items = usePlanItems();
  const [showArchived, setShowArchived] = useState(false);
  const active = plans.data?.filter((p) => p.isActive) ?? [];
  const archived = plans.data?.filter((p) => !p.isActive) ?? [];
  const itemsOf = (plan: PlanSummary) => items.data?.filter((i) => i.planId === plan.id);

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pt-2 sm:px-6 lg:px-10 lg:pt-10">
      <PageHeader
        title="Plans"
        actions={
          <ButtonLink to="/plans/new" variant="primary" icon={<Plus className="size-5" aria-hidden />}>
            New plan
          </ButtonLink>
        }
      />
      <LibraryTabs />
      {plans.isPending ? (
        <Spinner />
      ) : plans.isError ? (
        <ErrorState error={plans.error} onRetry={() => plans.refetch()} />
      ) : (
        <>
          {items.isError && <ErrorState className="mb-4" error={items.error} onRetry={() => items.refetch()} />}
          {active.length === 0 ? (
            <EmptyState title="No active plans">Create a plan to start workouts with their exercises and sets ready.</EmptyState>
          ) : (
            <ul className="divide-y divide-line border-y border-line">
              {active.map((p) => (
                <PlanRow key={p.id} plan={p} items={itemsOf(p)} />
              ))}
            </ul>
          )}
          {archived.length > 0 && (
            <div className="mt-8">
              <Button variant="ghost" className="-ml-3" aria-expanded={showArchived} onClick={() => setShowArchived((v) => !v)}>
                {showArchived ? 'Hide' : 'Show'} archived plans ({archived.length})
              </Button>
              {showArchived && (
                <ul className="mt-2 divide-y divide-line border-y border-line">
                  {archived.map((p) => (
                    <PlanRow key={p.id} plan={p} items={itemsOf(p)} />
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** A plan: what it holds, when it was last done, and its exercises in order (once they have loaded). */
function PlanRow({ plan, items }: { plan: PlanSummary; items: PlanItem[] | undefined }) {
  const fmt = useFormatters();
  const navigate = useNavigate();
  const activeSession = useActiveSession();
  const start = useStartWorkout();
  const setActive = useSetPlanActive();
  const remove = useDeletePlan();
  const [menu, setMenu] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const workoutRunning = Boolean(activeSession.data);

  return (
    <li className="py-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[21px] font-bold [font-stretch:82%]">{plan.name}</h2>
            {!plan.isActive && <Badge tone="outline">Archived</Badge>}
          </div>
          {plan.notes && <p className="mt-0.5 line-clamp-2 max-w-prose text-[15px] text-ink-2">{plan.notes}</p>}
          <p className="mt-1 text-[14px] text-ink-2">
            {planContents(plan)}.{' '}
            {plan.sessionCount > 0 && plan.lastStartedAt
              ? `Done ${plural(plan.sessionCount, 'time')}, last on ${fmt.dayYear(plan.lastStartedAt)}.`
              : 'Not done yet.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {plan.isActive && (
            <Button
              variant="primary"
              icon={<Play className="size-4" aria-hidden />}
              disabled={workoutRunning || plan.exerciseCount === 0}
              title={workoutRunning ? 'Finish the running workout first' : undefined}
              loading={start.isPending}
              onClick={() => start.mutate({ planId: plan.id }, { onSuccess: (id) => navigate(`/workout/${id}`) })}
            >
              Start
            </Button>
          )}
          <ButtonLink to={`/plans/${plan.id}`}>Edit</ButtonLink>
          <IconButton label={`More actions for ${plan.name}`} tone="outlined" onClick={() => setMenu(true)}>
            <Ellipsis className="size-5" aria-hidden />
          </IconButton>
        </div>
      </div>
      {items && items.length > 0 && <PlanExerciseList className="mt-3 max-w-xl" items={items} />}

      <Dialog open={menu} onClose={() => setMenu(false)} title={plan.name} variant="sheet">
        <div className="flex flex-col gap-2">
          <Button
            className="justify-start"
            loading={setActive.isPending}
            onClick={() =>
              setActive.mutate(
                { id: plan.id, active: !plan.isActive },
                {
                  onSuccess: () => {
                    setMenu(false);
                    toast.success(plan.isActive ? 'Plan archived. Its history is kept.' : 'Plan restored.');
                  },
                },
              )
            }
          >
            {plan.isActive ? 'Archive plan' : 'Restore plan'}
          </Button>
          {plan.hasHistory ? (
            <p className="text-[14px] text-ink-2">This plan has workouts in its history, so it can be archived but not deleted.</p>
          ) : (
            <Button
              variant="ghost"
              className="justify-start text-danger"
              onClick={() => {
                setMenu(false);
                setConfirmDelete(true);
              }}
            >
              Delete plan
            </Button>
          )}
        </div>
      </Dialog>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => remove.mutate(plan.id, { onSuccess: () => toast.success('Plan deleted.') })}
        pending={remove.isPending}
        title={`Delete ${plan.name}?`}
        description="The plan has never been used, so no history is lost. The exercises stay in your library."
        confirmLabel="Delete plan"
        tone="danger"
      />
    </li>
  );
}
