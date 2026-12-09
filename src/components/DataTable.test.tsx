import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DataTable, type Column } from './DataTable';

interface Row {
  name: string;
  kg: number | null;
}

const rows: Row[] = [
  { name: 'Seated Cable Row', kg: 60 },
  { name: 'Barbell Curl', kg: null },
  { name: 'Lat Pulldown', kg: 75 },
];

const columns: Column<Row>[] = [
  { key: 'name', header: 'Exercise', sortValue: (r) => r.name, cell: (r) => r.name },
  { key: 'kg', header: 'Heaviest', numeric: true, sortValue: (r) => r.kg, cell: (r) => r.kg ?? '–' },
];

const firstColumn = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0]!.textContent);

describe('DataTable', () => {
  it('sorts by a column heading: numbers start with the biggest, empty values stay last', async () => {
    render(<DataTable rows={rows} columns={columns} rowKey={(r) => r.name} caption="Records" defaultSort={{ key: 'name', direction: 'asc' }} />);
    expect(screen.getByRole('table', { name: 'Records' })).toBeInTheDocument();
    expect(firstColumn()).toEqual(['Barbell Curl', 'Lat Pulldown', 'Seated Cable Row']);
    expect(screen.getByRole('columnheader', { name: /Exercise/ })).toHaveAttribute('aria-sort', 'ascending');

    await userEvent.click(screen.getByRole('button', { name: /Heaviest/ }));
    expect(firstColumn()).toEqual(['Lat Pulldown', 'Seated Cable Row', 'Barbell Curl']);
    expect(screen.getByRole('columnheader', { name: /Heaviest/ })).toHaveAttribute('aria-sort', 'descending');
    expect(screen.getByRole('columnheader', { name: /Exercise/ })).not.toHaveAttribute('aria-sort');

    await userEvent.click(screen.getByRole('button', { name: /Heaviest/ }));
    expect(firstColumn()).toEqual(['Seated Cable Row', 'Lat Pulldown', 'Barbell Curl']);
    expect(screen.getByRole('columnheader', { name: /Heaviest/ })).toHaveAttribute('aria-sort', 'ascending');
  });
});
