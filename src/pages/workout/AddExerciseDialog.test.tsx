import { beforeAll, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { keys } from '@/data/queryClient';
import type { CatalogExercise, ExerciseKind } from '@/data/types';
import { AddExerciseDialog } from './AddExerciseDialog';

beforeAll(() => {
  // jsdom has no modal dialogs; here, opening one only needs its open attribute.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});

const exercise = (id: number, name: string, kind: ExerciseKind): CatalogExercise => ({
  id,
  name,
  primaryMuscle: kind === 'cardio' ? 'Legs' : 'Back',
  equipment: kind === 'cardio' ? 'Treadmill' : 'Cable machine',
  notes: null,
  isActive: true,
  isBodyweight: false,
  kind,
  planCount: 0,
  historyCount: 0,
  lastPerformedAt: null,
});
const catalog = [exercise(1, 'Lat Pulldown', 'strength'), exercise(27, 'Running', 'cardio')];
const NO_TARGET = { durationSeconds: null, speedKmh: null, inclinePercent: null };

type Props = Parameters<typeof AddExerciseDialog>[0];

function renderDialog(overrides: Partial<Props> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(keys.exercises, catalog);
  const onAdd = vi.fn();
  const props: Props = {
    open: true,
    onClose: () => {},
    existing: new Set<number>(),
    allowDuplicates: false,
    askCardioTarget: true,
    pending: false,
    onAdd,
    confirmLabel: 'Add to plan',
    ...overrides,
  };
  const ui = (p: Props) => (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AddExerciseDialog {...p} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const view = render(ui(props));
  return { onAdd, rerender: (more: Partial<Props>) => view.rerender(ui({ ...props, ...more })) };
}

describe('AddExerciseDialog', () => {
  it('UI-26: plans cardio by its time, speed and incline, not by sets', async () => {
    const { onAdd } = renderDialog();
    await userEvent.click(screen.getByRole('radio', { name: /^Running/ }));
    expect(screen.queryByLabelText('Sets')).not.toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Plan the cardio' })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Time, min in minutes'), '30');
    await userEvent.type(screen.getByLabelText('Speed, km/h in kilometres per hour'), '10');
    await userEvent.type(screen.getByLabelText('Incline, % in percent'), '41');
    expect(screen.getByText('Incline must be 40 % or less.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add to plan' })).toBeDisabled();

    await userEvent.clear(screen.getByLabelText('Incline, % in percent'));
    await userEvent.type(screen.getByLabelText('Incline, % in percent'), '2');
    await userEvent.click(screen.getByRole('button', { name: 'Add to plan' }));
    expect(onAdd).toHaveBeenCalledWith(27, 1, { durationSeconds: 1800, speedKmh: 10, inclinePercent: 2 });
  });

  it('asks a strength exercise for its sets', async () => {
    const { onAdd } = renderDialog();
    await userEvent.click(screen.getByRole('radio', { name: /^Lat Pulldown/ }));
    expect(screen.getByLabelText('Sets')).toHaveValue('3');
    expect(screen.queryByRole('group', { name: 'Plan the cardio' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Add to plan' }));
    expect(onAdd).toHaveBeenCalledWith(1, 3, NO_TARGET);
  });

  it('adds cardio to a workout as one block, to record when it is done', async () => {
    const { onAdd } = renderDialog({ askCardioTarget: false, allowDuplicates: true, confirmLabel: 'Add to workout' });
    await userEvent.click(screen.getByRole('radio', { name: /^Running/ }));
    expect(screen.getByText('Cardio is recorded by time: enter the time, speed and incline when you do it.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Sets')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Time, min in minutes')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Add to workout' }));
    expect(onAdd).toHaveBeenCalledWith(27, 1, NO_TARGET);
  });

  it('starts afresh each time it opens, so the exercise just added is not still chosen', async () => {
    const { rerender } = renderDialog();
    await userEvent.click(screen.getByRole('radio', { name: /^Running/ }));
    await userEvent.type(screen.getByLabelText('Time, min in minutes'), '30');
    rerender({ open: false, existing: new Set([27]) });
    rerender({ open: true, existing: new Set([27]) });
    const running = screen.getByRole('radio', { name: /^Running/ });
    expect(running).not.toBeChecked();
    expect(running).toBeDisabled();
    expect(screen.queryByLabelText('Time, min in minutes')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add to plan' })).toBeDisabled();
  });
});
