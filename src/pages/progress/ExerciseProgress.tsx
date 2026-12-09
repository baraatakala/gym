import { useFormatters } from '@/data/settings';
import type { ExerciseRecord, ExerciseSession } from '@/lib/analytics';
import { dateInZone, type ISODate } from '@/lib/dates';
import { formatKg, formatSet, plural } from '@/lib/format';
import { SelectField } from '@/components/ui/fields';
import { DataTable } from '@/components/DataTable';
import { ChartFrame } from '@/components/charts/ChartFrame';
import { LineChart, type LineSeries } from '@/components/charts/LineChart';
import { DASH } from './shared';

/** One exercise over time: a line chart, its records and a workout-by-workout table. */
export function ExerciseProgress({
  records,
  selected,
  history,
  busy,
  onSelect,
}: {
  records: ExerciseRecord[];
  selected: ExerciseRecord;
  history: ExerciseSession[];
  busy: boolean;
  onSelect: (id: number) => void;
}) {
  const fmt = useFormatters();
  const bodyweight = selected.isBodyweight;
  const points = history.map((h) => ({ x: Date.parse(h.startedAt), title: fmt.dayYear(h.startedAt) }));
  const spanDays = points.length > 1 ? (points[points.length - 1]!.x - points[0]!.x) / 86_400_000 : 0;
  const tickLabel = (ms: number) => {
    const date = dateInZone(ms, fmt.timeZone);
    return spanDays > 300 ? fmt.monthShort(date) : fmt.calendarShort(date);
  };
  const series: LineSeries[] = bodyweight
    ? [{ key: 'reps', name: 'Most reps in a set', color: 'var(--series-1)', values: history.map((h) => h.maxReps) }]
    : [
        { key: 'e1rm', name: 'Best est. 1RM', color: 'var(--series-1)', values: history.map((h) => h.bestE1rmKg) },
        { key: 'top', name: 'Heaviest set', color: 'var(--series-2)', values: history.map((h) => h.topWeightKg) },
      ];

  return (
    <ChartFrame
      title={`${selected.name} over time`}
      description={
        bodyweight
          ? 'Most reps in one set, per workout. Bodyweight exercises have no 1RM estimate.'
          : 'Per workout: the best estimated 1RM (Epley, sets of 1 to 12 reps) and the heaviest set.'
      }
      busy={busy}
      controls={
        <SelectField label="Exercise" value={selected.exerciseId} onChange={(e) => onSelect(Number(e.target.value))} fieldClassName="w-72 max-w-full">
          {records.map((r) => (
            <option key={r.exerciseId} value={r.exerciseId}>
              {r.name} ({plural(r.sessions, 'workout')})
            </option>
          ))}
        </SelectField>
      }
      table={
        <DataTable
          caption={`${selected.name}, workout by workout`}
          rows={history}
          rowKey={(h) => h.sessionId}
          defaultSort={{ key: 'date', direction: 'desc' }}
          columns={[
            { key: 'date', header: 'Date', sortValue: (h) => h.startedAt, cell: (h) => fmt.calendar(h.date) },
            { key: 'sets', header: 'Sets', numeric: true, sortValue: (h) => h.sets, cell: (h) => h.sets },
            {
              key: 'top',
              header: 'Heaviest set',
              numeric: true,
              sortValue: (h) => h.topWeightKg,
              cell: (h) => (h.topWeightKg !== null && h.repsAtTopWeight !== null ? formatSet(h.topWeightKg, h.repsAtTopWeight, bodyweight) : DASH),
            },
            {
              key: 'e1rm',
              header: 'Best est. 1RM',
              numeric: true,
              sortValue: (h) => h.bestE1rmKg,
              cell: (h) => (h.bestE1rmKg !== null ? formatKg(h.bestE1rmKg, 1) : DASH),
            },
            { key: 'reps', header: 'Most reps', numeric: true, sortValue: (h) => h.maxReps, cell: (h) => h.maxReps },
            {
              key: 'volume',
              header: 'Volume',
              numeric: true,
              sortValue: (h) => h.volumeKg,
              cell: (h) => (h.volumeKg !== null ? formatKg(h.volumeKg, 0) : DASH),
            },
          ]}
        />
      }
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_14rem]">
        <LineChart
          label={`${selected.name}: ${series.map((s) => s.name.toLowerCase()).join(' and ')} per workout`}
          points={points}
          series={series}
          formatValue={(v) => (bodyweight ? plural(v, 'rep') : formatKg(v, 1))}
          formatTick={tickLabel}
          zeroBased={bodyweight}
        />
        <dl className="grid grid-cols-2 content-start gap-x-6 gap-y-4 lg:grid-cols-1">
          <RecordFact
            label="Heaviest set"
            value={selected.heaviest ? formatSet(selected.heaviest.weightKg, selected.heaviest.reps, bodyweight) : null}
            date={selected.heaviest?.date}
          />
          {!bodyweight && (
            <RecordFact label="Best est. 1RM" value={selected.bestE1rm ? formatKg(selected.bestE1rm.e1rmKg, 1) : null} date={selected.bestE1rm?.date} />
          )}
          <RecordFact
            label="Most reps"
            value={selected.mostReps ? formatSet(selected.mostReps.weightKg, selected.mostReps.reps, bodyweight) : null}
            date={selected.mostReps?.date}
          />
          {!bodyweight && (
            <RecordFact
              label="Best workout volume"
              value={selected.bestSessionVolume ? formatKg(selected.bestSessionVolume.volumeKg, 0) : null}
              date={selected.bestSessionVolume?.date}
            />
          )}
        </dl>
      </div>
    </ChartFrame>
  );
}

function RecordFact({ label, value, date }: { label: string; value: string | null; date?: ISODate }) {
  const fmt = useFormatters();
  return (
    <div className="flex flex-col-reverse justify-end">
      <dt className="text-[14px] text-ink-2">
        {label}
        {date && <span className="block text-[13px]">{fmt.calendar(date)}</span>}
      </dt>
      <dd className="text-[22px] leading-tight font-bold [font-stretch:76%]">{value ?? <span className="text-ink-3">None yet</span>}</dd>
    </div>
  );
}
