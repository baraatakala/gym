import { useFormatters } from '@/data/settings';
import type { ExerciseRecord } from '@/lib/analytics';
import type { ISODate } from '@/lib/dates';
import { formatClock, formatDistance, formatKg, formatSet, formatSpeed, formatTimed } from '@/lib/format';
import { DataTable, type Column as TableColumn } from '@/components/DataTable';
import { e1rmSource } from './exerciseView';
import { DASH } from './shared';

/** The best results per exercise within the filters, as sortable tables: strength, then timed and cardio. */
export function RecordsTable({ records }: { records: ExerciseRecord[] }) {
  const fmt = useFormatters();
  const strength = records.filter((r) => r.kind === 'strength');
  const timed = records.filter((r) => r.kind !== 'strength');
  const name: TableColumn<ExerciseRecord> = {
    key: 'name',
    header: 'Exercise',
    sortValue: (r) => r.name,
    cell: (r) => (
      <>
        <span className="font-semibold">{r.name}</span>
        <span className="block text-[13px] text-ink-2">{r.muscle}</span>
      </>
    ),
  };
  const tail: Array<TableColumn<ExerciseRecord>> = [
    { key: 'sessions', header: 'Workouts', numeric: true, sortValue: (r) => r.sessions, cell: (r) => r.sessions },
    { key: 'last', header: 'Last done', numeric: true, sortValue: (r) => r.lastDate, cell: (r) => fmt.calendar(r.lastDate) },
  ];
  const strengthColumns: Array<TableColumn<ExerciseRecord>> = [
    name,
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
      // UI-21: the set it came from, which can be lighter than the heaviest (sets over 12 reps get no estimate).
      cell: (r) => (
        <RecordCell value={r.bestE1rm ? formatKg(r.bestE1rm.e1rmKg, 1) : null} note={r.bestE1rm ? e1rmSource(r.bestE1rm) : undefined} date={r.bestE1rm?.date} />
      ),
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
    ...tail,
  ];
  const timedColumns: Array<TableColumn<ExerciseRecord>> = [
    name,
    {
      key: 'longest',
      header: 'Longest set',
      numeric: true,
      sortValue: (r) => r.longest?.durationSeconds ?? null,
      cell: (r) => <RecordCell value={r.longest ? formatTimed(r.longest.durationSeconds, r.longest.distanceKm) : null} date={r.longest?.date} />,
    },
    {
      key: 'farthest',
      header: 'Farthest',
      numeric: true,
      sortValue: (r) => r.farthest?.distanceKm ?? null,
      cell: (r) => (
        <RecordCell
          value={r.farthest ? formatDistance(r.farthest.distanceKm ?? 0) : null}
          note={r.farthest ? `in ${formatClock(r.farthest.durationSeconds)}` : undefined}
          date={r.farthest?.date}
        />
      ),
    },
    {
      key: 'fastest',
      header: 'Fastest',
      numeric: true,
      sortValue: (r) => r.fastest?.speedKmh ?? null,
      cell: (r) => (
        <RecordCell
          value={r.fastest ? formatSpeed(r.fastest.speedKmh) : null}
          note={r.fastest ? formatTimed(r.fastest.durationSeconds, r.fastest.distanceKm) : undefined}
          date={r.fastest?.date}
        />
      ),
    },
    ...tail,
  ];
  return (
    <section aria-labelledby="records-title">
      <h2 id="records-title" className="text-[22px] leading-tight font-bold [font-stretch:80%]">
        Personal records
      </h2>
      <p className="mt-0.5 mb-3 text-[14px] text-ink-2">The best results within the filters above. Select a column heading to sort.</p>
      {strength.length > 0 && (
        <DataTable
          caption="Personal records per exercise"
          rows={strength}
          rowKey={(r) => r.exerciseId}
          columns={strengthColumns}
          defaultSort={{ key: 'name', direction: 'asc' }}
          minWidth="min-w-[46rem]"
          stickyFirstColumn
        />
      )}
      {timed.length > 0 && (
        <>
          <h3 className="mt-6 mb-2 text-[17px] font-bold">Timed and cardio</h3>
          <DataTable
            caption="Personal records of timed and cardio exercises"
            rows={timed}
            rowKey={(r) => r.exerciseId}
            columns={timedColumns}
            defaultSort={{ key: 'name', direction: 'asc' }}
            minWidth="min-w-[40rem]"
            stickyFirstColumn
          />
        </>
      )}
    </section>
  );
}

function RecordCell({ value, date, note }: { value: string | null; date?: ISODate; note?: string }) {
  const fmt = useFormatters();
  if (value === null) return <span className="text-ink-3">{DASH}</span>;
  return (
    <>
      {value}
      {note && <span className="block text-[13px] font-normal text-ink-2">{note}</span>}
      {date && <span className="block text-[13px] font-normal text-ink-2 [font-variant-numeric:normal]">{fmt.calendar(date)}</span>}
    </>
  );
}
