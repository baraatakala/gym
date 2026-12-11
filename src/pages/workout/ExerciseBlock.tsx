import { useState } from 'react';
import { Ban, Check, ChevronDown, Ellipsis, Pencil, Plus, Undo2 } from 'lucide-react';
import type { PreviousPerformance, SetStatus, SetValues, WorkoutExercise, WorkoutSet } from '@/data/types';
import { useFormatters } from '@/data/settings';
import { cx } from '@/lib/cx';
import { formatCardioTarget, formatSetValues } from '@/lib/format';
import { EXERCISE_KIND, setName } from '@/lib/labels';
import { hasTarget, suggestSet, toDraft, validateSetDraft, type SetDraft, type SuggestionSource } from '@/lib/setInput';
import { Button, IconButton } from '@/components/ui/Button';
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog';
import { SetInputs } from './SetEditor';
import { RestClock, Stopwatch, type RestFrom } from './SetTimers';

export interface WorkoutActions {
  completeSet: (exercise: WorkoutExercise, set: WorkoutSet, values: SetValues) => void;
  updateSetValues: (set: WorkoutSet, values: SetValues) => void;
  setStatus: (set: WorkoutSet, status: SetStatus) => void;
  skipExercise: (exercise: WorkoutExercise, skip: boolean) => void;
  addSet: (exercise: WorkoutExercise) => void;
  removeSet: (set: WorkoutSet) => void;
  removeExercise: (exercise: WorkoutExercise) => void;
  /** The set a write is in flight for, if any. */
  pendingSetId: number | null;
  /** An exercise-level write (add/remove/skip) is in flight. */
  busy: boolean;
}

interface Props {
  exercise: WorkoutExercise;
  /** 1-based place in the workout's order. */
  number: number;
  expanded: boolean;
  onExpand: () => void;
  last: PreviousPerformance | undefined;
  /** Paused: everything is read-only until the workout resumes. */
  locked: boolean;
  actions: WorkoutActions;
  /** Where the rest clock of the current set counts from; none, no clock. */
  rest?: RestFrom;
}

export function ExerciseBlock({ exercise, number, expanded, onExpand, last, locked, actions, rest }: Props) {
  const fmt = useFormatters();
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const { sets } = exercise;
  const done = sets.filter((s) => s.status === 'completed').length;
  const planned = sets.filter((s) => s.status === 'planned').length;
  const skipped = sets.filter((s) => s.status === 'skipped').length;
  const current = sets.find((s) => s.status === 'planned');
  const lastSet = sets.at(-1);
  const canRemoveLastSet = lastSet?.status === 'planned' && sets.length > 1;
  const { isBodyweight, kind } = exercise.exercise;
  const panelId = `exercise-${exercise.id}`;

  return (
    <section className={cx('border-b border-line', expanded && 'pb-4')} aria-label={exercise.exercise.name}>
      <h2>
        <button type="button" aria-expanded={expanded} aria-controls={panelId} onClick={onExpand} className="flex w-full items-center gap-3 py-4 text-left">
          <ExerciseMarker exercise={exercise} number={number} />
          <span className="min-w-0 flex-1">
            <span className="block text-[19px] leading-tight font-bold [font-stretch:84%]">{exercise.exercise.name}</span>
            <span className="block text-[14px] text-ink-2">
              {[kind !== 'strength' ? EXERCISE_KIND[kind].label : null, exercise.exercise.primaryMuscle, exercise.exercise.equipment]
                .filter(Boolean)
                .join(', ')}
            </span>
            {kind === 'cardio' && hasTarget(exercise.target) && (
              <span className="block text-[14px] text-ink-2">Plan: {formatCardioTarget(exercise.target)}</span>
            )}
          </span>
          <span className="num shrink-0 text-[22px]" aria-label={`${done} of ${sets.length} ${kind === 'cardio' ? 'done' : 'sets done'}`}>
            {done}
            <span className="text-ink-3">/{sets.length}</span>
          </span>
          <ChevronDown className={cx('size-5 shrink-0 text-ink-2 transition-transform', expanded && 'rotate-180')} aria-hidden />
        </button>
      </h2>

      <div id={panelId} hidden={!expanded}>
        {expanded && (
          <>
            {last && last.sets.length > 0 && (
              <p className="mb-3 text-[14px] text-ink-2">
                Last time, {fmt.day(last.startedAt)}: {last.sets.map((s) => formatSetValues(s, kind, isBodyweight)).join(', ')}
              </p>
            )}
            <ol className="flex flex-col">
              {sets.map((set) =>
                set.status === 'completed' ? (
                  <DoneSetRow key={set.id} set={set} exercise={exercise} locked={locked} actions={actions} />
                ) : set.status === 'skipped' ? (
                  <SkippedSetRow key={set.id} set={set} name={setName(kind, set.setNumber, sets.length)} locked={locked} actions={actions} />
                ) : set.id === current?.id ? (
                  <CurrentSet key={set.id} exercise={exercise} set={set} last={last} locked={locked} actions={actions} rest={rest} />
                ) : (
                  <PlannedSetRow key={set.id} set={set} name={setName(kind, set.setNumber, sets.length)} />
                ),
              )}
            </ol>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button icon={<Plus className="size-5" aria-hidden />} disabled={locked || actions.busy} onClick={() => actions.addSet(exercise)}>
                {kind === 'cardio' ? 'Add interval' : 'Add set'}
              </Button>
              <Button icon={<Ellipsis className="size-5" aria-hidden />} disabled={locked || actions.busy} onClick={() => setMenuOpen(true)}>
                More
              </Button>
            </div>
          </>
        )}
      </div>

      <Dialog open={menuOpen} onClose={() => setMenuOpen(false)} title={exercise.exercise.name} variant="sheet">
        <div className="flex flex-col gap-2">
          {planned > 0 && (
            <Button
              className="justify-start"
              onClick={() => {
                setMenuOpen(false);
                actions.skipExercise(exercise, true);
              }}
            >
              {done === 0 ? 'Skip this exercise' : `Skip the remaining ${planned === 1 ? 'set' : `${planned} sets`}`}
            </Button>
          )}
          {skipped > 0 && (
            <Button
              className="justify-start"
              onClick={() => {
                setMenuOpen(false);
                actions.skipExercise(exercise, false);
              }}
            >
              Bring back skipped sets
            </Button>
          )}
          {canRemoveLastSet && lastSet && (
            <Button
              className="justify-start"
              onClick={() => {
                setMenuOpen(false);
                actions.removeSet(lastSet);
              }}
            >
              Remove set {lastSet.setNumber}
            </Button>
          )}
          {done === 0 ? (
            <Button
              variant="ghost"
              className="justify-start text-danger"
              onClick={() => {
                setMenuOpen(false);
                setConfirmRemove(true);
              }}
            >
              Remove exercise from this workout
            </Button>
          ) : (
            <p className="text-[14px] text-ink-2">An exercise with done sets stays in the workout. Skip its remaining sets instead.</p>
          )}
        </div>
      </Dialog>

      <ConfirmDialog
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        onConfirm={() => {
          setConfirmRemove(false);
          actions.removeExercise(exercise);
        }}
        title={`Remove ${exercise.exercise.name}?`}
        description="Its planned sets are removed from this workout. The exercise stays in your library and plans."
        confirmLabel="Remove exercise"
        tone="danger"
      />
    </section>
  );
}

function ExerciseMarker({ exercise, number }: { exercise: WorkoutExercise; number: number }) {
  if (exercise.status === 'completed') {
    return (
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-done text-on-done" title="Done">
        <Check className="size-5" aria-hidden strokeWidth={3} />
        <span className="sr-only">Done</span>
      </span>
    );
  }
  if (exercise.status === 'skipped') {
    return (
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-ink-3 text-ink-3" title="Skipped">
        <Ban className="size-4" aria-hidden />
        <span className="sr-only">Skipped</span>
      </span>
    );
  }
  return (
    <span
      className={cx(
        'num flex size-9 shrink-0 items-center justify-center rounded-full border-2 text-[17px]',
        exercise.status === 'in_progress' ? 'border-ink text-ink' : 'border-line-strong text-ink-2',
      )}
    >
      {number}
      <span className="sr-only">{exercise.status === 'in_progress' ? ', in progress' : ', not started'}</span>
    </span>
  );
}

/** "Set 2" or "Interval 2"; nothing for a single block of cardio. */
function SetLabel({ name }: { name: string | null }) {
  return name ? <span className="min-w-14 shrink-0 text-[14px] font-semibold text-ink-2">{name}</span> : null;
}

const SOURCE_TEXT: Record<Exclude<SuggestionSource, null>, string> = {
  'previous-set': 'Filled from your last set',
  plan: 'Filled from your plan',
  'last-time': 'Filled from last time',
};

function DoneSetRow({ set, exercise, locked, actions }: { set: WorkoutSet; exercise: WorkoutExercise; locked: boolean; actions: WorkoutActions }) {
  const fmt = useFormatters();
  const { isBodyweight, kind } = exercise.exercise;
  const name = setName(kind, set.setNumber, exercise.sets.length);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<SetDraft>(() => toDraft(set));
  const [error, setError] = useState<string | null>(null);
  const pending = actions.pendingSetId === set.id;

  if (editing && !locked) {
    const save = () => {
      const result = validateSetDraft(kind, draft);
      if (!result.ok) return setError(result.error);
      setError(null);
      setEditing(false);
      actions.updateSetValues(set, result.values);
    };
    return (
      <li className="my-1 flex flex-col gap-3 rounded-xl border border-line-strong bg-surface p-3">
        <p className="text-[14px] font-semibold">{name ? `Edit ${name.toLowerCase()}` : 'Edit'}</p>
        <SetInputs kind={kind} isBodyweight={isBodyweight} draft={draft} onChange={(patch) => setDraft((d) => ({ ...d, ...patch }))} onEnter={save} />
        {error && <p className="text-[14px] text-danger">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={save}>
            Save
          </Button>
          <Button
            onClick={() => {
              setEditing(false);
              actions.setStatus(set, 'planned');
            }}
          >
            Mark as not done
          </Button>
          <Button variant="ghost" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        </div>
      </li>
    );
  }

  return (
    <li className="flex min-h-14 items-center gap-3 py-1.5">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-done text-on-done">
        <Check className="size-4" aria-hidden strokeWidth={3} />
      </span>
      <SetLabel name={name} />
      <span className="min-w-0 flex-1">
        <span className="num block text-[22px] leading-tight">{formatSetValues(set, kind, isBodyweight)}</span>
        {set.performedAt && <span className="block text-[13px] text-ink-2">Done at {fmt.time(set.performedAt)}</span>}
      </span>
      <IconButton
        label={`Edit ${name ? name.toLowerCase() : exercise.exercise.name}`}
        disabled={locked || pending}
        onClick={() => {
          setDraft(toDraft(set));
          setEditing(true);
        }}
      >
        <Pencil className="size-5" aria-hidden />
      </IconButton>
    </li>
  );
}

function SkippedSetRow({ set, name, locked, actions }: { set: WorkoutSet; name: string | null; locked: boolean; actions: WorkoutActions }) {
  return (
    <li className="flex min-h-14 items-center gap-3 py-1.5 text-ink-2">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-ink-3">
        <Ban className="size-4" aria-hidden />
      </span>
      <SetLabel name={name} />
      <span className="flex-1 text-[16px] font-semibold">Skipped</span>
      <Button
        variant="ghost"
        icon={<Undo2 className="size-4" aria-hidden />}
        disabled={locked || actions.pendingSetId === set.id}
        onClick={() => actions.setStatus(set, 'planned')}
      >
        Undo
      </Button>
    </li>
  );
}

function PlannedSetRow({ set, name }: { set: WorkoutSet; name: string | null }) {
  return (
    <li className="flex min-h-12 items-center gap-3 py-1.5 text-ink-2">
      <span className="num flex size-8 shrink-0 items-center justify-center rounded-full border-2 border-line-strong text-[15px]">{set.setNumber}</span>
      <SetLabel name={name} />
      <span className="text-[15px]">To do</span>
    </li>
  );
}

/** The set you are on: big inputs, pre-filled, one tap to record. */
function CurrentSet({
  exercise,
  set,
  last,
  locked,
  actions,
  rest,
}: {
  exercise: WorkoutExercise;
  set: WorkoutSet;
  last: PreviousPerformance | undefined;
  locked: boolean;
  actions: WorkoutActions;
  rest?: RestFrom;
}) {
  const { source, ...suggested } = suggestSet(exercise, set, last);
  const { kind } = exercise.exercise;
  const name = setName(kind, set.setNumber, exercise.sets.length);
  // Only the fields changed here; the others show the suggestion (it may arrive after the first render).
  const [edits, setEdits] = useState<Partial<SetDraft>>({});
  const [error, setError] = useState<string | null>(null);
  const draft: SetDraft = { ...suggested, ...edits };
  const pending = actions.pendingSetId === set.id;
  // A hold or a run can be timed here; the time goes into the inputs when it stops.
  const [timerFrom, setTimerFrom] = useState<number | null>(null);

  /** Stops the timer and puts its time in the inputs; returns that time as input text. */
  const stopTimer = (): Partial<SetDraft> => {
    if (timerFrom === null) return {};
    const seconds = Math.max(1, Math.round((Date.now() - timerFrom) / 1000));
    const time = { minutes: String(Math.floor(seconds / 60)), seconds: String(seconds % 60) };
    setTimerFrom(null);
    setEdits((e) => ({ ...e, ...time }));
    return time;
  };

  const done = () => {
    if (locked || pending) return;
    // Done while the timer runs records the time so far.
    const result = validateSetDraft(kind, { ...draft, ...stopTimer() });
    if (!result.ok) return setError(result.error);
    setError(null);
    actions.completeSet(exercise, set, result.values);
  };

  return (
    <li className="my-1 flex flex-col gap-3 rounded-xl border-2 border-now bg-now-soft p-3 sm:p-4" aria-label={`${name ?? exercise.exercise.name}, current`}>
      {(name || source) && (
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <div className="flex items-baseline gap-4">
            {name && <p className="text-[17px] font-bold">{name}</p>}
            {/* A strength set has no timer row: its rest shows beside the set's name. */}
            {kind === 'strength' && rest && !locked && <RestClock rest={rest} />}
          </div>
          {source && <p className="text-[13px] text-ink-2">{SOURCE_TEXT[source]}</p>}
        </div>
      )}
      {kind !== 'strength' && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Stopwatch startedAt={timerFrom} onStart={() => setTimerFrom(Date.now())} onStop={stopTimer} disabled={locked || pending} />
          {rest && !locked && <RestClock rest={rest} />}
        </div>
      )}
      <SetInputs
        kind={kind}
        isBodyweight={exercise.exercise.isBodyweight}
        draft={draft}
        onChange={(patch) => setEdits((e) => ({ ...e, ...patch }))}
        disabled={locked}
        onEnter={done}
      />
      {error && (
        <p role="alert" className="text-[14px] font-medium text-danger">
          {error}
        </p>
      )}
      <div className="grid grid-cols-[auto_1fr] gap-2">
        <Button disabled={locked || pending} onClick={() => actions.setStatus(set, 'skipped')}>
          {kind === 'cardio' ? 'Skip' : 'Skip set'}
        </Button>
        <Button variant="primary" size="lg" icon={<Check className="size-5" aria-hidden strokeWidth={3} />} loading={pending} disabled={locked} onClick={done}>
          Done
        </Button>
      </div>
    </li>
  );
}
