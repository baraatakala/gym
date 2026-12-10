import { useId, useMemo, useState, type FormEvent } from 'react';
import { Ellipsis, Plus, Search } from 'lucide-react';
import { useDeleteExercise, useExercises, useSaveExercise, useSetExerciseActive } from '@/data/exercises';
import { useFormatters } from '@/data/settings';
import type { CatalogExercise, ExerciseKind } from '@/data/types';
import { canonicalMuscle, MUSCLE_GROUPS, tidyExerciseName } from '@/lib/exerciseText';
import { plural } from '@/lib/format';
import { EXERCISE_KIND, EXERCISE_KINDS } from '@/lib/labels';
import { cx } from '@/lib/cx';
import { Button, IconButton } from '@/components/ui/Button';
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog';
import { EmptyState, ErrorState, Spinner } from '@/components/ui/feedback';
import { Checkbox, controlClass, Segmented, SelectField, TextAreaField, TextField } from '@/components/ui/fields';
import { PageHeader } from '@/components/ui/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { toast } from '@/lib/toast';
import { LibraryTabs } from '@/components/LibraryTabs';

export function ExercisesPage() {
  const exercises = useExercises();
  const [query, setQuery] = useState('');
  const [muscle, setMuscle] = useState('all');
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<CatalogExercise | 'new' | null>(null);

  const muscles = useMemo(
    () => [...new Set((exercises.data ?? []).map((e) => e.primaryMuscle).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [exercises.data],
  );
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (exercises.data ?? [])
      .filter((e) => showArchived || e.isActive)
      .filter((e) => muscle === 'all' || e.primaryMuscle === muscle)
      .filter((e) => !q || [e.name, e.primaryMuscle, e.equipment ?? ''].some((v) => v.toLowerCase().includes(q)));
  }, [exercises.data, query, muscle, showArchived]);
  const archivedCount = (exercises.data ?? []).filter((e) => !e.isActive).length;

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pt-2 sm:px-6 lg:px-10 lg:pt-10">
      <PageHeader
        title="Exercises"
        actions={
          <Button variant="primary" icon={<Plus className="size-5" aria-hidden />} onClick={() => setEditing('new')}>
            New exercise
          </Button>
        }
      />
      <LibraryTabs />

      <div className="mb-5 flex flex-wrap items-end gap-x-4 gap-y-3">
        <label className="relative flex min-w-56 flex-1 flex-col gap-1.5">
          <span className="text-[14px] font-semibold">Search</span>
          <Search className="pointer-events-none absolute bottom-3 left-3 size-5 text-ink-3" aria-hidden />
          <input
            type="search"
            className={cx(controlClass, 'h-11 pl-10')}
            placeholder="Name, muscle or equipment"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <SelectField label="Muscle" value={muscle} onChange={(e) => setMuscle(e.target.value)} fieldClassName="w-52">
          <option value="all">All muscles</option>
          {muscles.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </SelectField>
        {archivedCount > 0 && (
          <Checkbox
            className="h-11 items-center"
            label={`Show archived (${archivedCount})`}
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
          />
        )}
      </div>

      {exercises.isPending ? (
        <Spinner />
      ) : exercises.isError ? (
        <ErrorState error={exercises.error} onRetry={() => exercises.refetch()} />
      ) : visible.length === 0 ? (
        <EmptyState title={exercises.data.length === 0 ? 'No exercises yet' : 'No exercise matches'}>
          {exercises.data.length === 0 ? 'Add the exercises you train; plans and workouts are built from them.' : 'Clear the search or choose All muscles.'}
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {visible.map((e) => (
            <ExerciseRow key={e.id} exercise={e} onEdit={() => setEditing(e)} />
          ))}
        </ul>
      )}

      {editing !== null && (
        <ExerciseDialog
          key={editing === 'new' ? 'new' : editing.id}
          exercise={editing === 'new' ? null : editing}
          muscles={muscles}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function ExerciseRow({ exercise, onEdit }: { exercise: CatalogExercise; onEdit: () => void }) {
  const fmt = useFormatters();
  const setActive = useSetExerciseActive();
  const remove = useDeleteExercise();
  const [menu, setMenu] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const used = exercise.planCount > 0 || exercise.historyCount > 0;

  return (
    <li className="flex items-center gap-3 py-4">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[17px] font-semibold">{exercise.name}</p>
          {exercise.kind !== 'strength' && <Badge>{EXERCISE_KIND[exercise.kind].label}</Badge>}
          {exercise.isBodyweight && <Badge>Bodyweight</Badge>}
          {!exercise.isActive && <Badge tone="outline">Archived</Badge>}
        </div>
        <p className="text-[14px] text-ink-2">{[exercise.primaryMuscle, exercise.equipment].filter(Boolean).join(', ')}</p>
        <p className="text-[14px] text-ink-2">
          {used ? `In ${plural(exercise.planCount, 'plan')} and ${plural(exercise.historyCount, 'workout')}.` : 'Not used yet.'}
          {exercise.lastPerformedAt && ` Last done ${fmt.dayYear(exercise.lastPerformedAt)}.`}
        </p>
      </div>
      <Button onClick={onEdit}>Edit</Button>
      <IconButton label={`More actions for ${exercise.name}`} tone="outlined" onClick={() => setMenu(true)}>
        <Ellipsis className="size-5" aria-hidden />
      </IconButton>

      <Dialog open={menu} onClose={() => setMenu(false)} title={exercise.name} variant="sheet">
        <div className="flex flex-col gap-2">
          <Button
            className="justify-start"
            loading={setActive.isPending}
            onClick={() =>
              setActive.mutate(
                { id: exercise.id, active: !exercise.isActive },
                {
                  onSuccess: () => {
                    setMenu(false);
                    toast.success(exercise.isActive ? 'Exercise archived. Its history is kept.' : 'Exercise restored.');
                  },
                },
              )
            }
          >
            {exercise.isActive ? 'Archive exercise' : 'Restore exercise'}
          </Button>
          {used ? (
            <p className="text-[14px] text-ink-2">Used in a plan or a workout, so it can be archived but not deleted.</p>
          ) : (
            <Button
              variant="ghost"
              className="justify-start text-danger"
              onClick={() => {
                setMenu(false);
                setConfirmDelete(true);
              }}
            >
              Delete exercise
            </Button>
          )}
        </div>
      </Dialog>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => remove.mutate(exercise.id, { onSuccess: () => toast.success('Exercise deleted.') })}
        pending={remove.isPending}
        title={`Delete ${exercise.name}?`}
        description="It is not used by any plan or workout, so nothing else changes."
        confirmLabel="Delete exercise"
        tone="danger"
      />
    </li>
  );
}

function ExerciseDialog({ exercise, muscles, onClose }: { exercise: CatalogExercise | null; muscles: string[]; onClose: () => void }) {
  const save = useSaveExercise();
  const listId = useId();
  const [name, setName] = useState(exercise?.name ?? '');
  const [primaryMuscle, setPrimaryMuscle] = useState(exercise?.primaryMuscle ?? '');
  const [equipment, setEquipment] = useState(exercise?.equipment ?? '');
  const [notes, setNotes] = useState(exercise?.notes ?? '');
  const [isBodyweight, setIsBodyweight] = useState(exercise?.isBodyweight ?? false);
  const [kind, setKind] = useState<ExerciseKind>(exercise?.kind ?? 'strength');
  const [submitted, setSubmitted] = useState(false);
  // Past workouts recorded it this way, or a plan sets it up this way: the database refuses a change (UI-26).
  const kindLock =
    (exercise?.historyCount ?? 0) > 0
      ? 'It can’t change: past workouts recorded this exercise that way.'
      : (exercise?.planCount ?? 0) > 0
        ? 'It can’t change while the exercise is in a plan. Remove it from the plan first.'
        : null;
  // Saved tidied (UI-23): show what will be saved when it differs from what was typed.
  const tidyName = tidyExerciseName(name);
  const tidyMuscle = canonicalMuscle(primaryMuscle);
  const savedAs = (typed: string, saved: string) => (saved && saved !== typed.trim() ? `Saved as “${saved}”.` : undefined);
  const suggestions = [...new Map([...MUSCLE_GROUPS, ...muscles].map((m) => [m.toLowerCase(), m])).values()];

  function submit(event?: FormEvent) {
    event?.preventDefault();
    setSubmitted(true);
    if (!tidyName || !tidyMuscle) return;
    save.mutate(
      { id: exercise?.id ?? null, name, primaryMuscle, equipment, notes, isBodyweight, kind },
      {
        onSuccess: () => {
          toast.success(exercise ? 'Exercise saved.' : 'Exercise added.');
          onClose();
        },
      },
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={exercise ? 'Edit exercise' : 'New exercise'}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={save.isPending} onClick={() => submit()}>
            {exercise ? 'Save exercise' : 'Add exercise'}
          </Button>
        </>
      }
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <TextField
          label="Name"
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          error={submitted && !tidyName ? 'Give the exercise a name.' : null}
          hint={savedAs(name, tidyName)}
        />
        {kindLock ? (
          <p className="text-[15px]">
            <span className="font-semibold">Type: {EXERCISE_KIND[kind].label}.</span> <span className="text-ink-2">{kindLock}</span>
          </p>
        ) : (
          <div>
            <Segmented
              label="Type"
              showLabel
              value={kind}
              options={EXERCISE_KINDS.map((k) => ({ value: k, label: EXERCISE_KIND[k].label }))}
              onChange={setKind}
            />
            <p className="mt-1.5 text-[14px] text-ink-2">{EXERCISE_KIND[kind].hint}</p>
          </div>
        )}
        <TextField
          label="Main muscle group"
          list={listId}
          value={primaryMuscle}
          maxLength={60}
          onChange={(e) => setPrimaryMuscle(e.target.value)}
          error={submitted && !tidyMuscle ? 'Enter the main muscle group it trains.' : null}
          hint={savedAs(primaryMuscle, tidyMuscle) ?? (kind === 'cardio' ? 'For cardio, Full body or Legs.' : undefined)}
        />
        <datalist id={listId}>
          {suggestions.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
        <TextField label="Equipment (optional)" value={equipment} maxLength={80} onChange={(e) => setEquipment(e.target.value)} />
        <TextAreaField label="Notes (optional)" rows={2} value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} />
        {kind === 'strength' && (
          <Checkbox
            label="Bodyweight exercise"
            hint="The weight field records added load only. Bodyweight sets add no volume and get no 1RM estimate, in past workouts too."
            checked={isBodyweight}
            onChange={(e) => setIsBodyweight(e.target.checked)}
          />
        )}
        <button type="submit" className="hidden" />
      </form>
    </Dialog>
  );
}
