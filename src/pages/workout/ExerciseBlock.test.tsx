import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { keys } from '@/data/queryClient';
import type { ExerciseKind, Settings, WorkoutExercise, WorkoutSet } from '@/data/types';
import { ExerciseBlock, type WorkoutActions } from './ExerciseBlock';

const settings: Settings = { timeZone: 'Asia/Dubai', timeFormat: '24h', maxSessionMinutes: 180, inactivityMinutes: 60, maxPauseMinutes: 30 };

const set = (setNumber: number, status: WorkoutSet['status'], weightKg: number | null = null, reps: number | null = null): WorkoutSet => ({
  id: 100 + setNumber,
  setNumber,
  status,
  weightKg,
  reps,
  durationSeconds: null,
  distanceKm: null,
  performedAt: status === 'completed' ? '2026-12-08T12:05:00Z' : null,
});

const exercise = (sets: WorkoutSet[], kind: ExerciseKind = 'strength', name = 'Lat Pulldown'): WorkoutExercise => ({
  id: 1,
  position: 1,
  plannedSets: sets.length,
  status: 'in_progress',
  notes: null,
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

function renderBlock(ex: WorkoutExercise, a: WorkoutActions, locked = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(keys.settings, settings);
  return render(
    <QueryClientProvider client={client}>
      <ExerciseBlock exercise={ex} number={1} expanded onExpand={() => {}} last={undefined} locked={locked} actions={a} />
    </QueryClientProvider>,
  );
}

const lifted = (weightKg: number, reps: number) => ({ weightKg, reps, durationSeconds: null, distanceKm: null });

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
  const timedSet = (setNumber: number, durationSeconds: number, distanceKm: number | null = null): WorkoutSet => ({
    ...set(setNumber, 'completed'),
    durationSeconds,
    distanceKm,
  });

  it('asks a cardio set for minutes, seconds and an optional distance, and records them', async () => {
    const a = actions();
    renderBlock(exercise([timedSet(1, 1500, 4), set(2, 'planned')], 'cardio', 'Treadmill Run'), a);
    expect(screen.getByText('4 km in 25:00')).toBeInTheDocument();
    const current = screen.getByRole('listitem', { name: 'Set 2, current' });
    expect(within(current).queryByLabelText('Reps')).not.toBeInTheDocument();
    const minutes = within(current).getByLabelText('Minutes');
    expect(minutes).toHaveValue('25');
    await userEvent.clear(minutes);
    await userEvent.type(minutes, '30');
    await userEvent.clear(within(current).getByLabelText('Distance, km (optional) in kilometres'));
    await userEvent.type(within(current).getByLabelText('Distance, km (optional) in kilometres'), '5.2');
    await userEvent.click(within(current).getByRole('button', { name: 'Done' }));
    expect(a.completeSet).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ setNumber: 2 }), {
      weightKg: null,
      reps: null,
      durationSeconds: 1800,
      distanceKm: 5.2,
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
    expect(a.completeSet).toHaveBeenCalledWith(expect.anything(), expect.anything(), { weightKg: null, reps: null, durationSeconds: 5, distanceKm: null });
  });
});
