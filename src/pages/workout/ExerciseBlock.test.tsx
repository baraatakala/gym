import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { keys } from '@/data/queryClient';
import type { CardioTarget, ExerciseKind, Settings, WorkoutExercise, WorkoutSet } from '@/data/types';
import { ExerciseBlock, type WorkoutActions } from './ExerciseBlock';
import type { RestFrom } from './SetTimers';

const settings: Settings = { timeZone: 'Asia/Dubai', timeFormat: '24h', maxSessionMinutes: 180, inactivityMinutes: 60, maxPauseMinutes: 30 };

const set = (setNumber: number, status: WorkoutSet['status'], weightKg: number | null = null, reps: number | null = null): WorkoutSet => ({
  id: 100 + setNumber,
  setNumber,
  status,
  weightKg,
  reps,
  durationSeconds: null,
  distanceKm: null,
  speedKmh: null,
  inclinePercent: null,
  performedAt: status === 'completed' ? '2026-12-08T12:05:00Z' : null,
});

const NO_TARGET: CardioTarget = { durationSeconds: null, speedKmh: null, inclinePercent: null };

const exercise = (sets: WorkoutSet[], kind: ExerciseKind = 'strength', name = 'Lat Pulldown', target = NO_TARGET): WorkoutExercise => ({
  id: 1,
  position: 1,
  plannedSets: sets.length,
  status: 'in_progress',
  notes: null,
  target,
  exercise: { id: 10, name, primaryMuscle: 'Back', equipment: 'Cable stack', isBodyweight: false, kind },
  sets,
});

function actions(): WorkoutActions {
  return {
    completeSet: vi.fn(),
    updateSetValues: vi.fn(),
    setStatus: vi.fn(),
    skipExercise: vi.fn(),
    addSet: vi.fn(),
    removeSet: vi.fn(),
    removeExercise: vi.fn(),
    pendingSetId: null,
    busy: false,
  };
}

function renderBlock(ex: WorkoutExercise, a: WorkoutActions, locked = false, rest?: RestFrom) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(keys.settings, settings);
  return render(
    <QueryClientProvider client={client}>
      <ExerciseBlock exercise={ex} number={1} expanded onExpand={() => {}} last={undefined} locked={locked} actions={a} rest={rest} />
    </QueryClientProvider>,
  );
}

const lifted = (weightKg: number, reps: number) => ({ weightKg, reps, durationSeconds: null, distanceKm: null, speedKmh: null, inclinePercent: null });

describe('ExerciseBlock', () => {
  const sets = [set(1, 'completed', 60, 10), set(2, 'skipped'), set(3, 'planned'), set(4, 'planned')];

  it('tells done, skipped, current and to-do sets apart by text, not colour alone', () => {
    renderBlock(exercise(sets), actions());
    expect(screen.getByText('60 kg × 10')).toBeInTheDocument();
    expect(screen.getByText('Done at 16:05')).toBeInTheDocument();
    expect(screen.getByText('Skipped')).toBeInTheDocument();
    expect(screen.getByRole('listitem', { name: 'Set 3, current' })).toBeInTheDocument();
    expect(screen.getByText('To do')).toBeInTheDocument();
    expect(screen.getByLabelText('1 of 4 sets done')).toBeInTheDocument();
  });

  it('pre-fills the current set from the set before and records it with one tap', async () => {
    const a = actions();
    renderBlock(exercise(sets), a);
    const current = screen.getByRole('listitem', { name: 'Set 3, current' });
    expect(within(current).getByText('Filled from your last set')).toBeInTheDocument();
    await userEvent.click(within(current).getByRole('button', { name: 'Done' }));
    expect(a.completeSet).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }), expect.objectContaining({ setNumber: 3 }), lifted(60, 10));
  });

  it('uses edited values and refuses invalid ones with a message', async () => {
    const a = actions();
    renderBlock(exercise(sets), a);
    const current = screen.getByRole('listitem', { name: 'Set 3, current' });
    const reps = within(current).getByLabelText('Reps');
    await userEvent.clear(reps);
    await userEvent.click(within(current).getByRole('button', { name: 'Done' }));
    expect(within(current).getByRole('alert')).toHaveTextContent('Enter the reps.');
    expect(a.completeSet).not.toHaveBeenCalled();

    await userEvent.type(reps, '8');
    await userEvent.click(within(current).getByRole('button', { name: 'Reps: plus 1' }));
    await userEvent.click(within(current).getByRole('button', { name: 'Done' }));
    expect(a.completeSet).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ setNumber: 3 }), lifted(60, 9));
  });

  it('skips the current set and undoes a skipped one', async () => {
    const a = actions();
    renderBlock(exercise(sets), a);
    await userEvent.click(screen.getByRole('button', { name: 'Skip set' }));
    expect(a.setStatus).toHaveBeenCalledWith(expect.objectContaining({ setNumber: 3 }), 'skipped');
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(a.setStatus).toHaveBeenCalledWith(expect.objectContaining({ setNumber: 2 }), 'planned');
  });

  it('locks every input while the workout is paused', () => {
    renderBlock(exercise(sets), actions(), true);
    expect(screen.getByRole('button', { name: 'Done' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Skip set' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Add set' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Edit set 1' })).toBeDisabled();
  });
});

describe('ExerciseBlock, timed and cardio', () => {
  const timedSet = (
    setNumber: number,
    durationSeconds: number,
    distanceKm: number | null = null,
    speedKmh: number | null = null,
    inclinePercent: number | null = null,
  ): WorkoutSet => ({
    ...set(setNumber, 'completed'),
    durationSeconds,
    distanceKm,
    speedKmh,
    inclinePercent,
  });

  it('UI-26: plans cardio as one block of time, filled in from the plan, with speed and incline', async () => {
    const a = actions();
    renderBlock(exercise([set(1, 'planned')], 'cardio', 'Running', { durationSeconds: 1800, speedKmh: 10, inclinePercent: 2 }), a);
    expect(screen.getByText('Plan: 30 min at 10 km/h, 2% incline')).toBeInTheDocument();
    expect(screen.getByLabelText('0 of 1 done')).toBeInTheDocument();
    // One block of cardio is not a "set".
    expect(screen.queryByText(/^Set \d/)).not.toBeInTheDocument();
    const current = screen.getByRole('listitem', { name: 'Running, current' });
    expect(within(current).getByText('Filled from your plan')).toBeInTheDocument();
    expect(within(current).getByLabelText('Minutes')).toHaveValue('30');
    expect(within(current).getByLabelText('Speed, km/h (optional) in kilometres per hour')).toHaveValue('10');
    expect(within(current).getByLabelText('Incline, % (optional) in percent')).toHaveValue('2');
    await userEvent.click(within(current).getByRole('button', { name: 'Incline, % (optional): plus 0.5' }));
    await userEvent.click(within(current).getByRole('button', { name: 'Done' }));
    expect(a.completeSet).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ setNumber: 1 }), {
      weightKg: null,
      reps: null,
      durationSeconds: 1800,
      distanceKm: null,
      speedKmh: 10,
      inclinePercent: 2.5,
    });
    expect(screen.getByRole('button', { name: 'Add interval' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Skip' })).toBeInTheDocument();
  });

  it('asks each cardio interval for its time, speed, incline and an optional distance, and records them', async () => {
    const a = actions();
    renderBlock(exercise([timedSet(1, 1500, 4, 9.5, 1), set(2, 'planned')], 'cardio', 'Treadmill Run'), a);
    expect(screen.getByText('4 km in 25:00 at 9.5 km/h, 1% incline')).toBeInTheDocument();
    expect(screen.getByText('Interval 1')).toBeInTheDocument();
    const current = screen.getByRole('listitem', { name: 'Interval 2, current' });
    expect(within(current).queryByLabelText('Reps')).not.toBeInTheDocument();
    const minutes = within(current).getByLabelText('Minutes');
    expect(minutes).toHaveValue('25');
    await userEvent.clear(minutes);
    await userEvent.type(minutes, '30');
    await userEvent.clear(within(current).getByLabelText('Distance, km (optional) in kilometres'));
    await userEvent.type(within(current).getByLabelText('Distance, km (optional) in kilometres'), '5.2');
    await userEvent.clear(within(current).getByLabelText('Speed, km/h (optional) in kilometres per hour'));
    await userEvent.type(within(current).getByLabelText('Speed, km/h (optional) in kilometres per hour'), '400');
    await userEvent.click(within(current).getByRole('button', { name: 'Done' }));
    expect(within(current).getByRole('alert')).toHaveTextContent('Speed must be 100 km/h or less.');
    expect(a.completeSet).not.toHaveBeenCalled();
    await userEvent.clear(within(current).getByLabelText('Speed, km/h (optional) in kilometres per hour'));
    await userEvent.click(within(current).getByRole('button', { name: 'Done' }));
    expect(a.completeSet).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ setNumber: 2 }), {
      weightKg: null,
      reps: null,
      durationSeconds: 1800,
      distanceKm: 5.2,
      speedKmh: null,
      inclinePercent: 1,
    });
  });

  it('asks a timed set for its time only, and refuses a blank one', async () => {
    const a = actions();
    renderBlock(exercise([timedSet(1, 75), set(2, 'planned')], 'timed', 'Plank'), a);
    expect(screen.getByText('1:15')).toBeInTheDocument();
    const current = screen.getByRole('listitem', { name: 'Set 2, current' });
    expect(within(current).queryByLabelText('Distance, km (optional) in kilometres')).not.toBeInTheDocument();
    await userEvent.clear(within(current).getByLabelText('Minutes'));
    await userEvent.clear(within(current).getByLabelText('Seconds'));
    await userEvent.click(within(current).getByRole('button', { name: 'Done' }));
    expect(within(current).getByRole('alert')).toHaveTextContent('Enter the time.');
    await userEvent.click(within(current).getByRole('button', { name: 'Seconds: plus 5' }));
    await userEvent.click(within(current).getByRole('button', { name: 'Done' }));
    expect(within(current).queryByLabelText('Speed, km/h (optional) in kilometres per hour')).not.toBeInTheDocument();
    expect(a.completeSet).toHaveBeenCalledWith(expect.anything(), expect.anything(), {
      weightKg: null,
      reps: null,
      durationSeconds: 5,
      distanceKm: null,
      speedKmh: null,
      inclinePercent: null,
    });
  });
});

describe('ExerciseBlock, timers', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the rest since the last done set beside the set, and none while paused', () => {
    vi.useFakeTimers({ now: new Date('2026-12-08T12:06:30Z') });
    const rest = { doneAt: '2026-12-08T12:05:00Z', offsetMs: 0 };
    const { unmount } = renderBlock(exercise([set(1, 'completed', 60, 10), set(2, 'planned')]), actions(), false, rest);
    const current = screen.getByRole('listitem', { name: 'Set 2, current' });
    expect(within(current).getByRole('timer')).toHaveTextContent('1:30');
    act(() => vi.advanceTimersByTime(5000));
    expect(within(current).getByRole('timer')).toHaveTextContent('1:35');
    unmount();
    renderBlock(exercise([set(1, 'completed', 60, 10), set(2, 'planned')]), actions(), true, rest);
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
  });

  it('times a hold: Stop puts the time in the inputs, and Done while it runs records the time so far', () => {
    // Clicks without user-event: its pauses wait on timers that are fake here.
    vi.useFakeTimers({ now: new Date('2026-12-08T12:00:00Z') });
    const a = actions();
    renderBlock(exercise([set(1, 'planned'), set(2, 'planned')], 'timed', 'Plank'), a);
    const current = screen.getByRole('listitem', { name: 'Set 1, current' });
    fireEvent.click(within(current).getByRole('button', { name: 'Start timer' }));
    act(() => vi.advanceTimersByTime(75_000));
    expect(within(current).getByRole('timer', { name: 'Timer, 1:15' })).toBeInTheDocument();
    fireEvent.click(within(current).getByRole('button', { name: 'Stop timer' }));
    expect(within(current).getByLabelText('Minutes')).toHaveValue('1');
    expect(within(current).getByLabelText('Seconds')).toHaveValue('15');
    expect(a.completeSet).not.toHaveBeenCalled();

    fireEvent.click(within(current).getByRole('button', { name: 'Start timer' }));
    act(() => vi.advanceTimersByTime(42_000));
    fireEvent.click(within(current).getByRole('button', { name: 'Done' }));
    expect(a.completeSet).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ setNumber: 1 }), expect.objectContaining({ durationSeconds: 42 }));
  });

  it('offers no stopwatch for a strength set', () => {
    renderBlock(exercise([set(1, 'planned')]), actions());
    expect(screen.queryByRole('button', { name: 'Start timer' })).not.toBeInTheDocument();
  });
});
