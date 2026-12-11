import { useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { ArrowDown, ArrowUp, ChevronLeft, Plus, X } from 'lucide-react';
import { usePlan, useSavePlan } from '@/data/plans';
import { useExercises } from '@/data/exercises';
import type { PlanDetail, PlanExercise } from '@/data/types';
import { planContents } from '@/lib/format';
import { EXERCISE_KIND } from '@/lib/labels';
import { NO_TARGET, toTargetDraft, validateCardioTarget, type TargetDraft } from '@/lib/setInput';
import { Button, ButtonLink, IconButton } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { ErrorState, PageLoader } from '@/components/ui/feedback';
import { TextAreaField, TextField } from '@/components/ui/fields';
import { Badge } from '@/components/ui/Badge';
import { toast } from '@/lib/toast';
import { AddExerciseDialog } from './workout/AddExerciseDialog';
import { CardioTargetInputs, Stepper } from './workout/SetEditor';
import { NotFoundPage } from './NotFoundPage';

export function PlanEditorPage() {
  const params = useParams();
  const planId = params.id ? Number(params.id) : null;
  const plan = usePlan(planId);
  if (planId !== null && (!Number.isInteger(planId) || planId <= 0)) return <NotFoundPage />;
  if (planId !== null && plan.isPending) return <PageLoader label="Loading plan" />;
  if (plan.isError) {
    return (
      <div className="mx-auto max-w-xl px-4 py-10">
        <ErrorState error={plan.error} onRetry={() => plan.refetch()} />
      </div>
    );
  }
  if (planId !== null && !plan.data) return <NotFoundPage title="Plan not found" />;
  return <PlanForm key={planId ?? 'new'} initial={plan.data ?? null} />;
}

interface Item extends PlanExercise {
  key: number;
  /** A cardio exercise's target as typed; read when the plan is saved. */
  draft: TargetDraft;
}

/** What the editor compares to see whether anything changed. */
const comparable = ({ exerciseId, plannedSets, notes, target }: PlanExercise, draft = toTargetDraft(target)) => ({ exerciseId, plannedSets, notes, draft });

function PlanForm({ initial }: { initial: PlanDetail | null }) {
  const navigate = useNavigate();
  const catalog = useExercises();
  const save = useSavePlan();
  const [name, setName] = useState(initial?.name ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [items, setItems] = useState<Item[]>(() => (initial?.exercises ?? []).map((e, i) => ({ ...e, key: i, draft: toTargetDraft(e.target) })));
  const [nextKey, setNextKey] = useState(items.length);
  const [adding, setAdding] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const byId = useMemo(() => new Map((catalog.data ?? []).map((e) => [e.id, e])), [catalog.data]);
  const isCardio = (i: Item) => byId.get(i.exerciseId)?.kind === 'cardio';
  // Cardio is planned by time, speed and incline: one set, whatever the editor held before.
  const targetOf = (i: Item) => (isCardio(i) ? validateCardioTarget(i.draft) : ({ ok: true, target: NO_TARGET } as const));
  const dirty =
    name !== (initial?.name ?? '') ||
    notes !== (initial?.notes ?? '') ||
    JSON.stringify(items.map((i) => comparable(i, i.draft))) !== JSON.stringify((initial?.exercises ?? []).map((e) => comparable(e)));
  const nameError = submitted && !name.trim() ? 'Give the plan a name.' : null;
  const itemsError = submitted && items.length === 0 ? 'Add at least one exercise.' : null;
  const setsValid = items.every((i) => isCardio(i) || (Number.isInteger(i.plannedSets) && i.plannedSets >= 1 && i.plannedSets <= 20));
  const targetsValid = items.every((i) => targetOf(i).ok);
  const contents = planContents({
    exerciseCount: items.length,
    plannedSetCount: items.reduce((t, i) => t + (!isCardio(i) && Number.isFinite(i.plannedSets) ? i.plannedSets : 0), 0),
    cardioCount: items.filter(isCardio).length,
    plannedCardioSeconds: items.reduce((t, i) => {
      const result = targetOf(i);
      return t + (result.ok ? (result.target.durationSeconds ?? 0) : 0);
    }, 0),
  });

  const update = (key: number, patch: Partial<Item>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  const move = (index: number, by: -1 | 1) =>
    setItems((list) => {
      const next = [...list];
      const [item] = next.splice(index, 1);
      next.splice(index + by, 0, item!);
      return next;
    });

  function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    // Without the library, a cardio exercise cannot be told apart, and its target would be lost.
    if (!name.trim() || items.length === 0 || !setsValid || !targetsValid || !catalog.data) return;
    const exercises = items.map((i): PlanExercise => {
      const result = targetOf(i);
      return { exerciseId: i.exerciseId, plannedSets: isCardio(i) ? 1 : i.plannedSets, notes: i.notes, target: result.ok ? result.target : NO_TARGET };
    });
    save.mutate(
      { id: initial?.id ?? null, name: name.trim(), notes, exercises },
      {
        onSuccess: () => {
          toast.success('Plan saved.');
          navigate('/plans');
        },
      },
    );
  }

  const leave = () => (dirty ? setConfirmLeave(true) : navigate('/plans'));

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-4 sm:px-6 lg:px-10 lg:pt-10">
      <ButtonLink
        to="/plans"
        variant="ghost"
        className="-ml-3 mb-2"
        icon={<ChevronLeft className="size-5" aria-hidden />}
        onClick={(e) => {
          if (dirty) {
            e.preventDefault();
            setConfirmLeave(true);
          }
        }}
      >
        Plans
      </ButtonLink>
      <h1 className="display mb-6 text-[40px] sm:text-[52px]">{initial ? 'Edit plan' : 'New plan'}</h1>

      <form onSubmit={submit} noValidate className="flex flex-col gap-6">
        <TextField label="Name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} error={nameError} placeholder="Back + Biceps" />
        <TextAreaField label="Notes (optional)" value={notes} maxLength={2000} rows={2} onChange={(e) => setNotes(e.target.value)} />

        <section aria-labelledby="plan-exercises">
          <div className="mb-3 flex items-baseline justify-between gap-4">
            <h2 id="plan-exercises" className="text-[22px] font-bold [font-stretch:80%]">
              Exercises, in order
            </h2>
            <p className="text-[14px] text-ink-2">{contents}</p>
          </div>

          {items.length === 0 ? (
            <p className={itemsError ? 'text-[15px] text-danger' : 'text-[15px] text-ink-2'}>{itemsError ?? 'No exercises yet.'}</p>
          ) : (
            <ol className="divide-y divide-line border-y border-line">
              {items.map((item, index) => {
                const exercise = byId.get(item.exerciseId);
                const label = exercise?.name ?? 'Exercise';
                const target = targetOf(item);
                return (
                  <li key={item.key} className="flex flex-col gap-3 py-4">
                    <div className="flex items-start gap-3">
                      <span className="num mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full border-2 border-line-strong text-[16px]">
                        {index + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[17px] font-semibold">{label}</p>
                        <p className="text-[14px] text-ink-2">
                          {[exercise && exercise.kind !== 'strength' ? EXERCISE_KIND[exercise.kind].label : null, exercise?.primaryMuscle, exercise?.equipment]
                            .filter(Boolean)
                            .join(', ')}
                          {exercise && !exercise.isActive && (
                            <Badge tone="outline" className="ml-2">
                              Archived
                            </Badge>
                          )}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center">
                        <IconButton label={`Move ${label} up`} disabled={index === 0} onClick={() => move(index, -1)}>
                          <ArrowUp className="size-5" aria-hidden />
                        </IconButton>
                        <IconButton label={`Move ${label} down`} disabled={index === items.length - 1} onClick={() => move(index, 1)}>
                          <ArrowDown className="size-5" aria-hidden />
                        </IconButton>
                        <IconButton label={`Remove ${label}`} onClick={() => setItems((list) => list.filter((i) => i.key !== item.key))}>
                          <X className="size-5" aria-hidden />
                        </IconButton>
                      </div>
                    </div>
                    {isCardio(item) ? (
                      <div className="flex flex-col gap-3 pl-11">
                        <CardioTargetInputs draft={item.draft} onChange={(patch) => update(item.key, { draft: { ...item.draft, ...patch } })} />
                        {!target.ok && <p className="text-[14px] text-danger">{target.error}</p>}
                        <ItemNote exercise={label} value={item.notes} onChange={(notes) => update(item.key, { notes })} className="-ml-3" />
                      </div>
                    ) : (
                      <div className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)] items-end gap-3 pl-11">
                        <div>
                          <Stepper
                            label="Sets"
                            value={Number.isFinite(item.plannedSets) ? String(item.plannedSets) : ''}
                            onChange={(v) => update(item.key, { plannedSets: v.trim() === '' ? Number.NaN : Number(v) })}
                            step={1}
                            min={1}
                            decimals={false}
                          />
                          {!(Number.isInteger(item.plannedSets) && item.plannedSets >= 1 && item.plannedSets <= 20) && (
                            <p className="mt-1 text-[14px] text-danger">1 to 20 sets.</p>
                          )}
                        </div>
                        <ItemNote exercise={label} value={item.notes} onChange={(notes) => update(item.key, { notes })} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          <Button className="mt-4" icon={<Plus className="size-5" aria-hidden />} onClick={() => setAdding(true)}>
            Add exercise
          </Button>
        </section>

        <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 -mx-4 flex gap-2 border-t border-line bg-page/95 px-4 py-3 backdrop-blur sm:mx-0 sm:px-0 lg:bottom-0">
          <Button variant="primary" size="lg" type="submit" loading={save.isPending} disabled={!catalog.data} className="flex-1 sm:flex-none">
            Save plan
          </Button>
          <Button size="lg" onClick={leave}>
            Cancel
          </Button>
        </div>
      </form>

      <AddExerciseDialog
        open={adding}
        onClose={() => setAdding(false)}
        existing={new Set(items.map((i) => i.exerciseId))}
        allowDuplicates={false}
        askCardioTarget
        pending={false}
        confirmLabel="Add to plan"
        onAdd={(exerciseId, plannedSets, target) => {
          setItems((list) => [...list, { exerciseId, plannedSets, notes: null, target, key: nextKey, draft: toTargetDraft(target) }]);
          setNextKey((k) => k + 1);
          setAdding(false);
        }}
      />

      <ConfirmDialog
        open={confirmLeave}
        onClose={() => setConfirmLeave(false)}
        onConfirm={() => navigate('/plans')}
        title="Discard your changes?"
        description="The plan stays as it was before you started editing."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        tone="danger"
      />
    </div>
  );
}

/**
 * A note for one exercise of the plan: a field once asked for, or when it already has one, so the list stays short.
 * Beside the sets, it takes the whole row on a phone once it opens.
 */
function ItemNote({
  exercise,
  value,
  onChange,
  className,
}: {
  exercise: string;
  value: string | null;
  onChange: (value: string | null) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(value !== null);
  if (!open) {
    return (
      <div className={className}>
        <Button variant="ghost" aria-label={`Add a note to ${exercise}`} onClick={() => setOpen(true)}>
          Add note
        </Button>
      </div>
    );
  }
  return (
    <TextField
      label="Note (optional)"
      value={value ?? ''}
      maxLength={500}
      onChange={(e) => onChange(e.target.value || null)}
      fieldClassName="col-span-2 sm:col-span-1"
    />
  );
}
