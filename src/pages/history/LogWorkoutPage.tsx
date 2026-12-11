import { useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ChevronLeft, Plus, X } from 'lucide-react';
import { useExercises } from '@/data/exercises';
import { usePlanItems, usePlans } from '@/data/plans';
import { useLogPastWorkout } from '@/data/pastWorkouts';
import { useFormatters } from '@/data/settings';
import type { CatalogExercise, PlanItem, PlanSummary } from '@/data/types';
import { useToday } from '@/hooks/useToday';
import { errorMessage } from '@/lib/errors';
import { EXERCISE_KIND, setName } from '@/lib/labels';
import { draftFromPlan, planRows, toPastWorkout, type PastExerciseDraft, type PastWorkoutDraft } from '@/lib/pastWorkout';
import { EMPTY_DRAFT, NO_TARGET, type SetDraft } from '@/lib/setInput';
import { toast } from '@/lib/toast';
import { cx } from '@/lib/cx';
import { Button, ButtonLink, IconButton } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { ErrorState, PageLoader } from '@/components/ui/feedback';
import { SelectField, TextAreaField, TextField } from '@/components/ui/fields';
import { PageHeader, SectionTitle } from '@/components/ui/PageHeader';
import { AddExerciseDialog } from '@/pages/workout/AddExerciseDialog';
import { SetInputs } from '@/pages/workout/SetEditor';

/** Log a workout done without the app (UI-24): when it was, then what was done, saved as one finished workout. */
export function LogWorkoutPage() {
  const plans = usePlans();
  const items = usePlanItems();
  const catalog = useExercises();
  if (plans.isPending || items.isPending || catalog.isPending) return <PageLoader label="Loading" />;
  if (plans.isError || items.isError || catalog.isError) {
    return (
      <div className="mx-auto max-w-xl px-4 py-10">
        <ErrorState
          error={plans.error ?? items.error ?? catalog.error}
          onRetry={() => void Promise.all([plans.refetch(), items.refetch(), catalog.refetch()])}
        />
      </div>
    );
  }
  return <LogWorkoutForm plans={plans.data.filter((p) => p.isActive && p.exerciseCount > 0)} items={items.data} catalog={catalog.data} />;
}

const hasValues = (exercises: readonly PastExerciseDraft[]) => exercises.some((e) => e.sets.some((s) => Object.values(s).some((v) => v.trim() !== '')));

function LogWorkoutForm({ plans, items, catalog }: { plans: PlanSummary[]; items: PlanItem[]; catalog: CatalogExercise[] }) {
  const fmt = useFormatters();
  const today = useToday();
  const navigate = useNavigate();
  const log = useLogPastWorkout();
  const lastKey = useRef(0);
  const nextKey = () => ++lastKey.current;
  const [draft, setDraft] = useState<PastWorkoutDraft>({ date: today, start: '', minutes: '', title: '', planId: null, notes: '', exercises: [] });
  const [adding, setAdding] = useState(false);
  // A plan chosen while sets are filled in waits for a yes before it replaces them.
  const [replaceWith, setReplaceWith] = useState<PlanSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const plan = plans.find((p) => p.id === draft.planId);
  const byId = new Map(catalog.map((e) => [e.id, e]));

  // A change answers the last refusal, so it goes; Save checks again.
  const patch = (p: Partial<PastWorkoutDraft>) => {
    setError(null);
    setDraft((d) => ({ ...d, ...p }));
  };
  const patchExercise = (key: number, change: (e: PastExerciseDraft) => PastExerciseDraft) => {
    setError(null);
    setDraft((d) => ({ ...d, exercises: d.exercises.map((e) => (e.key === key ? change(e) : e)) }));
  };

  const applyPlan = (p: PlanSummary | null) => {
    setReplaceWith(null);
    patch({ planId: p?.id ?? null, exercises: p ? draftFromPlan(items, p, byId, nextKey) : [] });
  };
  // Choosing "No plan" keeps what is filled in; choosing a plan over filled-in sets asks first.
  const choosePlan = (id: string) => {
    const p = plans.find((x) => String(x.id) === id) ?? null;
    const filled = hasValues(draft.exercises);
    if (!p) return filled ? patch({ planId: null }) : applyPlan(null);
    if (filled) setReplaceWith(p);
    else applyPlan(p);
  };

  const save = () => {
    const result = toPastWorkout(draft, fmt.timeZone);
    if (!result.ok) return setError(result.error);
    setError(null);
    log.mutate(result.workout, {
      onSuccess: (id) => {
        toast.success('Workout logged.');
        navigate(`/history/${id}`, { replace: true });
      },
      onError: (e) => setError(errorMessage(e)),
    });
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-4 pb-10 sm:px-6 lg:px-10 lg:pt-10">
      <ButtonLink to="/history" variant="ghost" className="-ml-3 mb-2" icon={<ChevronLeft className="size-5" aria-hidden />}>
        History
      </ButtonLink>
      <PageHeader
        title="Log a past workout"
        lead="For a workout done without the app. It is saved as finished, and its sets count toward progress on its day."
      />

      <section aria-labelledby="when-title" className="mb-8">
        <SectionTitle id="when-title">When</SectionTitle>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <TextField
            label="Date"
            type="date"
            required
            max={today}
            value={draft.date}
            onChange={(e) => patch({ date: e.target.value })}
            fieldClassName="col-span-2 sm:col-span-1"
          />
          <TextField label="Started at" type="time" required value={draft.start} onChange={(e) => patch({ start: e.target.value })} />
          <TextField
            label="Minutes"
            hint="How long it lasted"
            inputMode="numeric"
            autoComplete="off"
            required
            value={draft.minutes}
            onChange={(e) => patch({ minutes: e.target.value })}
          />
        </div>
      </section>

      <section aria-labelledby="what-title" className="mb-8">
        <SectionTitle id="what-title">Workout</SectionTitle>
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField label="Plan" hint="Fills in its exercises" value={draft.planId ?? ''} onChange={(e) => choosePlan(e.target.value)}>
            <option value="">No plan</option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Name (optional)"
            placeholder={plan?.name ?? 'Workout'}
            maxLength={80}
            value={draft.title}
            onChange={(e) => patch({ title: e.target.value })}
          />
        </div>
      </section>

      <section aria-labelledby="exercises-title" className="mb-8">
        <SectionTitle id="exercises-title" aside="Leave a set blank if it wasn’t done">
          Exercises
        </SectionTitle>
        {draft.exercises.length === 0 ? (
          <p className="border-y border-line py-6 text-[15px] text-ink-2">Choose a plan above, or add the exercises you did.</p>
        ) : (
          <ol className="border-t border-line">
            {draft.exercises.map((e) => (
              <ExerciseRows
                key={e.key}
                exercise={e}
                onChange={(change) => patchExercise(e.key, change)}
                onRemove={() => patch({ exercises: draft.exercises.filter((x) => x.key !== e.key) })}
              />
            ))}
          </ol>
        )}
        <Button className="mt-4" icon={<Plus className="size-5" aria-hidden />} onClick={() => setAdding(true)}>
          Add exercise
        </Button>
      </section>

      <section aria-labelledby="notes-title" className="mb-8">
        <SectionTitle id="notes-title">Notes</SectionTitle>
        <TextAreaField label="Notes (optional)" rows={3} maxLength={2000} value={draft.notes} onChange={(e) => patch({ notes: e.target.value })} />
      </section>

      <div className="flex flex-col gap-3 border-t border-line pt-5">
        {error && (
          <p role="alert" className="text-[15px] font-medium text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" size="lg" loading={log.isPending} onClick={save}>
            Save workout
          </Button>
          <ButtonLink to="/history" size="lg">
            Cancel
          </ButtonLink>
        </div>
      </div>

      <AddExerciseDialog
        open={adding}
        onClose={() => setAdding(false)}
        existing={new Set(draft.exercises.map((e) => e.exerciseId))}
        allowDuplicates
        askCardioTarget={false}
        pending={false}
        confirmLabel="Add exercise"
        onAdd={(exerciseId, plannedSets) => {
          const ex = byId.get(exerciseId);
          setAdding(false);
          if (!ex) return;
          const row: PastExerciseDraft = {
            key: nextKey(),
            exerciseId,
            name: ex.name,
            kind: ex.kind,
            isBodyweight: ex.isBodyweight,
            sets: planRows({ plannedSets, target: NO_TARGET }, ex.kind),
          };
          patch({ exercises: [...draft.exercises, row] });
        }}
      />

      <ConfirmDialog
        open={replaceWith !== null}
        onClose={() => setReplaceWith(null)}
        onConfirm={() => applyPlan(replaceWith)}
        title={`Use ${replaceWith?.name ?? 'this plan'}?`}
        description="Its exercises replace the ones filled in below."
        confirmLabel="Use plan"
      />
    </div>
  );
}

/** One exercise: a row of inputs per set, in a group named after the set so each field says which set it is. */
function ExerciseRows({
  exercise: e,
  onChange,
  onRemove,
}: {
  exercise: PastExerciseDraft;
  onChange: (change: (e: PastExerciseDraft) => PastExerciseDraft) => void;
  onRemove: () => void;
}) {
  const setRow = (index: number, p: Partial<SetDraft>) => onChange((x) => ({ ...x, sets: x.sets.map((s, i) => (i === index ? { ...s, ...p } : s)) }));
  const last = e.sets.length;
  const unit = e.kind === 'cardio' ? 'interval' : 'set';
  const id = useId();
  return (
    <li className="border-b border-line py-4">
      <div className="mb-3 flex items-center gap-3">
        <h3 className="min-w-0 flex-1 text-[19px] leading-tight font-bold [font-stretch:84%]">
          {e.name}
          {e.kind !== 'strength' && <span className="block text-[14px] font-normal text-ink-2">{EXERCISE_KIND[e.kind].label}</span>}
        </h3>
        <IconButton label={`Remove ${e.name}`} onClick={onRemove}>
          <X className="size-5" aria-hidden />
        </IconButton>
      </div>
      <div className="flex flex-col gap-4">
        {e.sets.map((row, i) => {
          const name = setName(e.kind, i + 1, last);
          // One row of inputs (strength, timed): the set's name beside them on wider screens.
          const beside = name !== null && e.kind !== 'cardio';
          return (
            <div
              key={i}
              role="group"
              aria-labelledby={`${id}-${i}`}
              className={beside ? 'grid gap-2 sm:grid-cols-[5.5rem_minmax(0,1fr)] sm:items-end sm:gap-4' : 'flex flex-col gap-2'}
            >
              <span id={`${id}-${i}`} className={name ? cx('text-[15px] font-bold', beside && 'sm:pb-4') : 'sr-only'}>
                {name ?? e.name}
              </span>
              <SetInputs kind={e.kind} isBodyweight={e.isBodyweight} draft={row} onChange={(p) => setRow(i, p)} />
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          icon={<Plus className="size-5" aria-hidden />}
          disabled={last >= 20}
          onClick={() => onChange((x) => ({ ...x, sets: [...x.sets, { ...EMPTY_DRAFT }] }))}
        >
          Add {unit}
        </Button>
        {last > 1 && (
          <Button variant="ghost" onClick={() => onChange((x) => ({ ...x, sets: x.sets.slice(0, -1) }))}>
            Remove {unit} {last}
          </Button>
        )}
      </div>
    </li>
  );
}
