import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Search } from 'lucide-react';
import { useExercises } from '@/data/exercises';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { ErrorState, Spinner } from '@/components/ui/feedback';
import { controlClass } from '@/components/ui/fields';
import { Stepper } from './SetEditor';
import { cx } from '@/lib/cx';
import { EXERCISE_KIND } from '@/lib/labels';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Exercise ids already in the workout or plan. */
  existing: ReadonlySet<number>;
  /** Plans cannot hold an exercise twice; a workout can. */
  allowDuplicates: boolean;
  pending: boolean;
  onAdd: (exerciseId: number, plannedSets: number) => void;
  confirmLabel: string;
}

/** Pick an active exercise from the library, with a number of sets. */
export function AddExerciseDialog({ open, onClose, existing, allowDuplicates, pending, onAdd, confirmLabel }: Props) {
  const exercises = useExercises();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<number | null>(null);
  // null until changed here: a cardio exercise starts at one set (one run or ride), others at three.
  const [setsInput, setSets] = useState<string | null>(null);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (exercises.data ?? [])
      .filter((e) => e.isActive)
      .filter((e) => !q || e.name.toLowerCase().includes(q) || e.primaryMuscle.toLowerCase().includes(q) || (e.equipment ?? '').toLowerCase().includes(q));
  }, [exercises.data, query]);

  const kind = exercises.data?.find((e) => e.id === selected)?.kind;
  const sets = setsInput ?? (kind === 'cardio' ? '1' : '3');
  const plannedSets = Number(sets);
  const setsValid = Number.isInteger(plannedSets) && plannedSets >= 1 && plannedSets <= 20;

  const close = () => {
    setQuery('');
    setSelected(null);
    setSets(null);
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Add an exercise"
      wide
      footer={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button
            variant="primary"
            disabled={selected === null || !setsValid}
            loading={pending}
            onClick={() => {
              if (selected !== null && setsValid) onAdd(selected, plannedSets);
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-ink-3" aria-hidden />
        <input
          type="search"
          aria-label="Search exercises"
          placeholder="Search by name, muscle or equipment"
          className={cx(controlClass, 'h-11 pl-10')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {exercises.isPending ? (
        <Spinner />
      ) : exercises.isError ? (
        <ErrorState error={exercises.error} onRetry={() => exercises.refetch()} />
      ) : list.length === 0 ? (
        <p className="text-[15px] text-ink-2">
          No active exercise matches. Add new exercises in the{' '}
          <Link to="/exercises" className="font-semibold text-ink underline underline-offset-4">
            exercise library
          </Link>
          .
        </p>
      ) : (
        <fieldset>
          <legend className="sr-only">Exercise</legend>
          <ul className="max-h-[45dvh] divide-y divide-line overflow-y-auto rounded-xl border border-line">
            {list.map((e) => {
              const taken = existing.has(e.id) && !allowDuplicates;
              return (
                <li key={e.id}>
                  <label
                    className={cx(
                      'flex min-h-14 items-center gap-3 px-3 py-2',
                      taken ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:bg-sunken',
                      selected === e.id && 'bg-sunken',
                    )}
                  >
                    <input
                      type="radio"
                      name="exercise"
                      className="size-5 accent-ink"
                      checked={selected === e.id}
                      disabled={taken}
                      onChange={() => setSelected(e.id)}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{e.name}</span>
                      <span className="block text-[14px] text-ink-2">
                        {[e.kind !== 'strength' ? EXERCISE_KIND[e.kind].label : null, e.primaryMuscle, e.equipment].filter(Boolean).join(', ')}
                        {existing.has(e.id) && (allowDuplicates ? ' (already in this workout)' : ' (already in this plan)')}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}

      <div className="max-w-56">
        <Stepper label="Sets" value={sets} onChange={setSets} step={1} min={1} decimals={false} />
        {!setsValid && <p className="mt-1 text-[14px] text-danger">Choose between 1 and 20 sets.</p>}
      </div>
    </Dialog>
  );
}
