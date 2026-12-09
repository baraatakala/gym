import { useFormatters } from '@/data/settings';
import type { ExerciseRecord } from '@/lib/analytics';
import type { ISODate } from '@/lib/dates';
import { formatKg, formatSet } from '@/lib/format';
import { DataTable, type Column as TableColumn } from '@/components/DataTable';
import { DASH } from './shared';

/** The best results per exercise within the filters, as a sortable table. */
export function RecordsTable({ records }: { records: ExerciseRecord[] }) {
  const fmt = useFormatters();
  const columns: Array<TableColumn<ExerciseRecord>> = [
    {
      key: 'name',
      header: 'Exercise',
      sortValue: (r) => r.name,
      cell: (r) => (
        <>
          <span className="font-semibold">{r.name}</span>
          <span className="block text-[13px] text-ink-2">{r.muscle}</span>
        </>
      ),
    },
    {
      key: 'heaviest',
      header: 'Heaviest set',
      numeric: true,
      sortValue: (r) => r.heaviest?.weightKg ?? null,
      cell: (r) => <RecordCell value={r.heaviest ? formatSet(r.heaviest.weightKg, r.heaviest.reps, r.isBodyweight) : null} date={r.heaviest?.date} />,
    },
    {
      key: 'e1rm',
      header: 'Best est. 1RM',
      numeric: true,
      sortValue: (r) => r.bestE1rm?.e1rmKg ?? null,
      cell: (r) => <RecordCell value={r.bestE1rm ? formatKg(r.bestE1rm.e1rmKg, 1) : null} date={r.bestE1rm?.date} />,
    },
    {
      key: 'reps',
      header: 'Most reps',
      numeric: true,
      sortValue: (r) => r.mostReps?.reps ?? null,
      cell: (r) => <RecordCell value={r.mostReps ? formatSet(r.mostReps.weightKg, r.mostReps.reps, r.isBodyweight) : null} date={r.mostReps?.date} />,
    },
    {
      key: 'volume',
      header: 'Best workout volume',
      numeric: true,
      sortValue: (r) => r.bestSessionVolume?.volumeKg ?? null,
      cell: (r) => <RecordCell value={r.bestSessionVolume ? formatKg(r.bestSessionVolume.volumeKg, 0) : null} date={r.bestSessionVolume?.date} />,
    },
    { key: 'sessions', header: 'Workouts', numeric: true, sortValue: (r) => r.sessions, cell: (r) => r.sessions },
    { key: 'last', header: 'Last done', numeric: true, sortValue: (r) => r.lastDate, cell: (r) => fmt.calendar(r.lastDate) },
  ];
  return (
    <section aria-labelledby="records-title">
      <h2 id="records-title" className="text-[22px] leading-tight font-bold [font-stretch:80%]">
        Personal records
      </h2>
      <p className="mt-0.5 mb-3 text-[14px] text-ink-2">The best results within the filters above. Select a column heading to sort.</p>
      <DataTable
        caption="Personal records per exercise"
        rows={records}
        rowKey={(r) => r.exerciseId}
        columns={columns}
        defaultSort={{ key: 'name', direction: 'asc' }}
        minWidth="min-w-[46rem]"
        stickyFirstColumn
      />
    </section>
  );
}

function RecordCell({ value, date }: { value: string | null; date?: ISODate }) {
  const fmt = useFormatters();
  if (value === null) return <span className="text-ink-3">{DASH}</span>;
  return (
    <>
      {value}
      {date && <span className="block text-[13px] font-normal text-ink-2 [font-variant-numeric:normal]">{fmt.calendar(date)}</span>}
    </>
  );
}
