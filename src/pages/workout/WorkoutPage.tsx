import { useCallback, useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { ChevronLeft, Ellipsis, Pause, Play, Plus, TriangleAlert } from 'lucide-react';
import {
  useAddExercise,
  useAddSet,
  useDeleteSession,
  useLastPerformance,
  useRemoveExercise,
  useRemoveSet,
  useSession,
  useSessionAction,
  useSessionExercises,
  useSkipExercise,
  useUpdateSessionDetails,
  useUpdateSet,
  setValuesPatch,
} from '@/data/workouts';
import { invalidateWorkoutData } from '@/data/queryClient';
import { useFormatters, useSettings } from '@/data/settings';
import type { SessionSummary, Settings, WorkoutExercise } from '@/data/types';
import { useNow } from '@/hooks/useNow';
import { cx } from '@/lib/cx';
import { formatClock, formatDuration, plural } from '@/lib/format';
import { expiryReasonText } from '@/lib/labels';
import { liveActiveSeconds, livePauseSeconds, secondsUntilExpiry } from '@/lib/workoutClock';
import { Button, ButtonLink, IconButton } from '@/components/ui/Button';
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog';
import { EmptyState, ErrorState, PageLoader } from '@/components/ui/feedback';
import { TextAreaField, TextField } from '@/components/ui/fields';
import { toast } from '@/lib/toast';
import { NotFoundPage } from '../NotFoundPage';
import { AddExerciseDialog } from './AddExerciseDialog';
import { ExerciseBlock, type WorkoutActions } from './ExerciseBlock';

export function WorkoutPage() {
  const id = Number(useParams().id);
  if (!Number.isInteger(id) || id <= 0) return <NotFoundPage />;
  return <Workout key={id} id={id} />;
}

function Workout({ id }: { id: number }) {
  const session = useSession(id, { live: true });
  const exercises = useSessionExercises(id);

  if (session.isPending) return <PageLoader label="Loading workout" />;
  if (session.isError) {
    return (
      <div className="mx-auto max-w-xl px-4 py-10">
        <ErrorState error={session.error} onRetry={() => session.refetch()} />
      </div>
    );
  }
  const s = session.data;
  if (!s) return <NotFoundPage title="Workout not found" />;
  if (s.status === 'completed') return <Navigate to={`/history/${id}`} replace />;
  if (s.status === 'expired' || s.status === 'cancelled') return <WorkoutEnded session={s} />;
  if (exercises.isPending) return <PageLoader label="Loading workout" />;
  if (exercises.isError) {
    return (
      <div className="mx-auto max-w-xl px-4 py-10">
        <ErrorState error={exercises.error} onRetry={() => exercises.refetch()} />
      </div>
    );
  }
  return <LiveWorkout session={s} exercises={exercises.data} />;
}

type DialogName = 'menu' | 'rename' | 'add' | 'finish' | 'cancel';

function LiveWorkout({ session, exercises }: { session: SessionSummary; exercises: WorkoutExercise[] }) {
  const navigate = useNavigate();
  const { data: settings } = useSettings();
  const last = useLastPerformance(
    session.id,
    exercises.map((e) => e.exercise.id),
  );
  const sessionAction = useSessionAction(session.id);
  const updateSet = useUpdateSet(session.id);
  const skipExercise = useSkipExercise(session.id);
  const addSet = useAddSet(session.id);
  const removeSet = useRemoveSet(session.id);
  const addExercise = useAddExercise(session.id);
  const removeExercise = useRemoveExercise(session.id);
  const details = useUpdateSessionDetails(session.id);
  const deleteSession = useDeleteSession();

  const [focusedId, setFocusedId] = useState<number | null>(null);
  const [dialog, setDialog] = useState<DialogName | null>(null);
  const [notes, setNotes] = useState(session.notes ?? '');
  const [title, setTitle] = useState(session.title);
  // The bar's title and clock repeat the big ones, so they appear only once those scroll away.
  const [heroVisible, setHeroVisible] = useState(true);
  const heroRef = useCallback((node: HTMLDivElement | null) => {
    if (!node || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver((entries) => setHeroVisible(entries[0]?.isIntersecting ?? true), { rootMargin: '-64px 0px 0px 0px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const paused = session.status === 'paused';
  // Counted from the rows on screen, so a set marked done a moment ago already counts.
  const allSets = exercises.flatMap((e) => e.sets);
  const doneCount = allSets.filter((s) => s.status === 'completed').length;
  const plannedCount = allSets.filter((s) => s.status === 'planned').length;
  /** With no set done the workout is not history yet: leaving deletes it instead of keeping it as cancelled. */
  const discard = doneCount === 0;

  const firstWithPlanned = exercises.find((e) => e.sets.some((s) => s.status === 'planned'));
  const expandedId = focusedId !== null && exercises.some((e) => e.id === focusedId) ? focusedId : (firstWithPlanned?.id ?? null);

  const actions: WorkoutActions = {
    completeSet: (exercise, set, values) => {
      const wasLastPlanned = exercise.sets.filter((s) => s.status === 'planned').length === 1;
      updateSet.mutate({ setId: set.id, patch: { status: 'completed', ...setValuesPatch(values) } });
      // Move on to the next exercise once this one has nothing left to do.
      if (wasLastPlanned && focusedId === exercise.id) setFocusedId(null);
    },
    updateSetValues: (set, values) => updateSet.mutate({ setId: set.id, patch: setValuesPatch(values) }),
    setStatus: (set, status) => updateSet.mutate({ setId: set.id, patch: { status } }),
    skipExercise: (exercise, skip) => {
      skipExercise.mutate({ workoutExerciseId: exercise.id, skip });
      if (skip && focusedId === exercise.id) setFocusedId(null);
    },
    addSet: (exercise) => addSet.mutate({ workoutExerciseId: exercise.id, setNumber: (exercise.sets.at(-1)?.setNumber ?? 0) + 1 }),
    removeSet: (set) => removeSet.mutate(set.id),
    removeExercise: (exercise) => removeExercise.mutate(exercise.id),
    pendingSetId: updateSet.isPending ? (updateSet.variables?.setId ?? null) : null,
    busy: skipExercise.isPending || addSet.isPending || removeSet.isPending || removeExercise.isPending,
  };

  const finish = async () => {
    try {
      if (notes.trim() !== (session.notes ?? '').trim()) await details.mutateAsync({ notes: notes.trim() || null });
      await sessionAction.mutateAsync(plannedCount > 0 ? 'complete-skip-remaining' : 'complete');
      setDialog(null);
      toast.success('Workout saved.');
      navigate(`/history/${session.id}`, { replace: true });
    } catch {
      setDialog(null); // The error is already shown; the screen reloads to the real state.
    }
  };

  const cancel = async () => {
    try {
      if (discard) {
        await deleteSession.mutateAsync(session.id);
        toast.success('Workout discarded.');
      } else {
        await sessionAction.mutateAsync('cancel');
        toast.success('Workout cancelled.');
      }
      navigate('/', { replace: true });
    } catch {
      setDialog(null);
    }
  };

  return (
    <>
      <ExpiryWatcher session={session} />
      <header className="sticky top-0 z-30 border-b border-line bg-page/95 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-1 px-2 py-2 sm:gap-2 sm:px-4">
          <IconButton label="Back to Today" onClick={() => navigate('/')}>
            <ChevronLeft className="size-6" aria-hidden />
          </IconButton>
          <div className={cx('min-w-0 flex-1 transition-opacity duration-200', heroVisible && 'opacity-0')} aria-hidden={heroVisible || undefined}>
            <p className="truncate text-[15px] font-bold">{session.title}</p>
            <CompactClock session={session} />
          </div>
          {paused ? (
            <Button
              variant="now"
              icon={<Play className="size-4" aria-hidden />}
              loading={sessionAction.isPending}
              onClick={() => sessionAction.mutate('resume')}
            >
              Resume
            </Button>
          ) : (
            <Button icon={<Pause className="size-4" aria-hidden />} loading={sessionAction.isPending} onClick={() => sessionAction.mutate('pause')}>
              Pause
            </Button>
          )}
          <IconButton label="Workout options" onClick={() => setDialog('menu')}>
            <Ellipsis className="size-6" aria-hidden />
          </IconButton>
        </div>
      </header>

      <div className="mx-auto max-w-3xl px-4 sm:px-6">
        <div ref={heroRef} className="pt-6 pb-4">
          <h1 className="display text-[40px] sm:text-[52px]">{session.title}</h1>
          {settings && <TimingPanel session={session} settings={settings} />}
        </div>

        {paused && (
          <div className="mb-4 flex flex-col gap-3 rounded-xl border-2 border-warn/50 bg-warn-soft p-4 sm:flex-row sm:items-center">
            <p className="flex-1 text-[15px]">
              <strong>Paused.</strong> Sets are locked until you resume.
            </p>
            <Button
              variant="now"
              size="lg"
              icon={<Play className="size-5" aria-hidden />}
              loading={sessionAction.isPending}
              onClick={() => sessionAction.mutate('resume')}
            >
              Resume workout
            </Button>
          </div>
        )}

        {exercises.length === 0 ? (
          <EmptyState
            className="my-6"
            title="No exercises yet"
            action={
              <Button variant="primary" icon={<Plus className="size-5" aria-hidden />} disabled={paused} onClick={() => setDialog('add')}>
                Add an exercise
              </Button>
            }
          >
            Add the first exercise to start logging sets.
          </EmptyState>
        ) : (
          <div className="border-t border-line">
            {exercises.map((exercise, index) => (
              <ExerciseBlock
                key={exercise.id}
                exercise={exercise}
                number={index + 1}
                expanded={exercise.id === expandedId}
                onExpand={() => setFocusedId(exercise.id)}
                last={last.data?.get(exercise.exercise.id)}
                locked={paused}
                actions={actions}
              />
            ))}
            <div className="py-4">
              <Button icon={<Plus className="size-5" aria-hidden />} disabled={paused || addExercise.isPending} onClick={() => setDialog('add')}>
                Add exercise
              </Button>
            </div>
          </div>
        )}
      </div>

      <div className="sticky bottom-0 z-20 mt-6 border-t border-line bg-page/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3 sm:px-6">
          <p className="flex-1 text-[14px] text-ink-2">
            {paused ? 'Resume to finish.' : plannedCount > 0 ? `${plural(plannedCount, 'set')} left` : doneCount > 0 ? 'All sets done.' : 'No sets done yet.'}
          </p>
          <Button variant="primary" size="lg" disabled={paused} onClick={() => setDialog('finish')}>
            Finish workout
          </Button>
        </div>
      </div>

      <Dialog open={dialog === 'menu'} onClose={() => setDialog(null)} title="Workout options" variant="sheet">
        <div className="flex flex-col gap-2">
          <Button className="justify-start" onClick={() => setDialog('rename')}>
            Rename workout
          </Button>
          <Button className="justify-start" disabled={paused} onClick={() => setDialog('add')}>
            Add exercise
          </Button>
          <Button variant="ghost" className="justify-start text-danger" onClick={() => setDialog('cancel')}>
            {discard ? 'Discard workout' : 'Cancel workout'}
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={dialog === 'rename'}
        onClose={() => setDialog(null)}
        title="Rename workout"
        footer={
          <>
            <Button onClick={() => setDialog(null)}>Cancel</Button>
            <Button
              variant="primary"
              disabled={!title.trim()}
              loading={details.isPending}
              onClick={() => details.mutate({ title: title.trim() }, { onSuccess: () => setDialog(null) })}
            >
              Save name
            </Button>
          </>
        }
      >
        <TextField label="Name" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
      </Dialog>

      <AddExerciseDialog
        open={dialog === 'add'}
        onClose={() => setDialog(null)}
        existing={new Set(exercises.map((e) => e.exercise.id))}
        allowDuplicates
        askCardioTarget={false}
        pending={addExercise.isPending}
        confirmLabel="Add to workout"
        onAdd={(exerciseId, plannedSets) =>
          addExercise.mutate(
            { exerciseId, plannedSets },
            {
              onSuccess: () => {
                setDialog(null);
                setFocusedId(null);
              },
            },
          )
        }
      />

      {dialog === 'finish' &&
        (doneCount === 0 ? (
          <ConfirmDialog
            open
            onClose={() => setDialog(null)}
            onConfirm={() => setDialog('cancel')}
            title="No set is done yet"
            description="A workout is saved only once at least one set is done. Log a set first, or discard the workout."
            confirmLabel="Discard workout instead"
            cancelLabel="Keep training"
            tone="danger"
          />
        ) : (
          <ConfirmDialog
            open
            onClose={() => setDialog(null)}
            onConfirm={finish}
            pending={details.isPending || sessionAction.isPending}
            title={plannedCount > 0 ? `Finish with ${plural(plannedCount, 'set')} not done?` : 'Finish workout?'}
            description={
              plannedCount > 0
                ? `They will be saved as skipped. You did ${plural(doneCount, 'set')}.`
                : `You did ${plural(doneCount, 'set')}. The workout is saved to your history.`
            }
            confirmLabel={plannedCount > 0 ? 'Skip them and finish' : 'Finish workout'}
            cancelLabel="Keep training"
          >
            <TextAreaField label="Notes (optional)" placeholder="How did it go?" value={notes} maxLength={2000} onChange={(e) => setNotes(e.target.value)} />
          </ConfirmDialog>
        ))}

      <ConfirmDialog
        open={dialog === 'cancel'}
        onClose={() => setDialog(null)}
        onConfirm={cancel}
        pending={sessionAction.isPending || deleteSession.isPending}
        title={discard ? 'Discard this workout?' : 'Cancel this workout?'}
        description={
          discard
            ? 'No set is done yet, so it is deleted instead of being kept in your history.'
            : 'It stays in your history marked as cancelled. Its sets do not count toward progress.'
        }
        confirmLabel={discard ? 'Discard workout' : 'Cancel workout'}
        cancelLabel="Keep training"
        tone="danger"
      />
    </>
  );
}

/** Asks the database to close the workout the moment its deadline passes, then reloads. */
function ExpiryWatcher({ session }: { session: SessionSummary }) {
  const now = useNow();
  const remaining = secondsUntilExpiry(session, now);
  const due = remaining !== null && remaining <= 0;
  useEffect(() => {
    if (due) void invalidateWorkoutData(session.id);
  }, [due, session.id]);
  return null;
}

function CompactClock({ session }: { session: SessionSummary }) {
  const now = useNow();
  if (session.status === 'paused') {
    return <p className="num text-[15px] text-warn">Paused {formatClock(livePauseSeconds(session, now))}</p>;
  }
  return <p className="num text-[15px] text-ink-2">{formatClock(liveActiveSeconds(session, now))} active</p>;
}

function TimingPanel({ session, settings }: { session: SessionSummary; settings: Settings }) {
  const now = useNow();
  const fmt = useFormatters();
  const remaining = secondsUntilExpiry(session, now);
  const soon = remaining !== null && remaining < 10 * 60;
  return (
    <div className="mt-4">
      <p className="flex flex-wrap items-baseline gap-x-4">
        <span className="num text-[64px] leading-none sm:text-[76px]">{formatClock(liveActiveSeconds(session, now))}</span>
        <span className="text-[15px] text-ink-2">
          active time, started {fmt.time(session.startedAt)}
          {session.status === 'paused' && `, paused for ${formatDuration(livePauseSeconds(session, now))}`}
        </span>
      </p>
      {session.expiresAt && session.expiryReason && remaining !== null && (
        <p className={cx('mt-3 flex items-start gap-2 text-[15px]', soon ? 'font-semibold text-warn' : 'text-ink-2')}>
          {soon && <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />}
          <span>
            {soon
              ? `Ends in ${formatDuration(Math.max(0, remaining))}, at ${fmt.time(session.expiresAt)}`
              : `Ends on its own at ${fmt.time(session.expiresAt)}`}{' '}
            ({expiryReasonText(session.expiryReason, settings)}).
          </span>
        </p>
      )}
    </div>
  );
}

function WorkoutEnded({ session }: { session: SessionSummary }) {
  const fmt = useFormatters();
  const { data: settings } = useSettings();
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4 px-4 py-10">
      <h1 className="display text-[44px]">This workout has ended</h1>
      <p className="text-[16px] text-ink-2">
        {session.status === 'expired'
          ? `“${session.title}” ended on its own${session.endedAt ? ` at ${fmt.time(session.endedAt)}` : ''} when it reached one of its limits${
              settings
                ? `: ${settings.inactivityMinutes} minutes without a logged set, a ${settings.maxPauseMinutes}-minute pause, ${settings.maxSessionMinutes / 60} hours in total, or midnight`
                : ''
            }. The sets you did are saved.`
          : `“${session.title}” was cancelled. Its sets do not count toward progress.`}
      </p>
      <div className="flex flex-wrap gap-2">
        <ButtonLink to={`/history/${session.id}`} variant="primary">
          View workout
        </ButtonLink>
        <ButtonLink to="/">Back to Today</ButtonLink>
      </div>
    </div>
  );
}
