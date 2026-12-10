import { useFormatters } from '@/data/settings';
import type { ExerciseRecord, ExerciseSession } from '@/lib/analytics';
import { dateInZone, type ISODate } from '@/lib/dates';
import { plural } from '@/lib/format';
import { SelectField } from '@/components/ui/fields';
import { DataTable } from '@/components/DataTable';
import { ChartFrame } from '@/components/charts/ChartFrame';
import { LineChart, type LineSeries } from '@/components/charts/LineChart';
import { exerciseView } from './exerciseView';
import { DASH } from './shared';

const COLORS = ['var(--series-1)', 'var(--series-2)'];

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
  const view = exerciseView(selected);
  const points = history.map((h) => ({ x: Date.parse(h.startedAt), title: fmt.dayYear(h.startedAt) }));
  const spanDays = points.length > 1 ? (points[points.length - 1]!.x - points[0]!.x) / 86_400_000 : 0;
  const tickLabel = (ms: number) => {
    const date = dateInZone(ms, fmt.timeZone);
    return spanDays > 300 ? fmt.monthShort(date) : fmt.calendarShort(date);
  };
  const series: LineSeries[] = view.series.map((s, i) => ({ key: s.key, name: s.name, color: COLORS[i]!, values: history.map(s.value) }));

  return (
    <ChartFrame
      title={`${selected.name} over time`}
      description={view.description}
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
            ...view.columns.map((c) => ({
              key: c.key,
              header: c.header,
              numeric: true,
              sortValue: c.sortValue,
              cell: (h: ExerciseSession) => c.text(h) ?? DASH,
            })),
          ]}
        />
      }
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_14rem]">
        {history.length < 2 ? (
          // UI-22: one point is not a trend, so say so instead of drawing a lone dot.
          <div className="flex min-h-40 flex-col justify-center rounded-xl border border-dashed border-line-strong px-5 py-6">
            <p className="text-[17px] font-semibold">No trend yet</p>
            <p className="mt-1 max-w-prose text-[15px] text-ink-2">
              {history.length === 0
                ? 'No completed sets of this exercise in this range.'
                : `A trend needs at least two workouts with ${selected.name}, and this range has one, on ${fmt.calendar(history[0]!.date)}. Its results are listed here; the chart starts after the next one.`}
            </p>
          </div>
        ) : (
          <LineChart
            label={`${selected.name}: ${series.map((s) => s.name.toLowerCase()).join(' and ')} per workout`}
            points={points}
            series={series}
            formatValue={view.formatValue}
            formatTick={tickLabel}
            zeroBased={view.zeroBased}
          />
        )}
        <dl className="grid grid-cols-2 content-start gap-x-6 gap-y-4 lg:grid-cols-1">
          {view.records.map((r) => (
            <RecordFact key={r.label} {...r} />
          ))}
        </dl>
      </div>
    </ChartFrame>
  );
}

function RecordFact({ label, value, date, note }: { label: string; value: string | null; date?: ISODate; note?: string }) {
  const fmt = useFormatters();
  return (
    <div className="flex flex-col-reverse justify-end">
      <dt className="text-[14px] text-ink-2">
        {label}
        {note && <span className="block text-[13px]">{note}</span>}
        {date && <span className="block text-[13px]">{fmt.calendar(date)}</span>}
      </dt>
      <dd className="text-[22px] leading-tight font-bold [font-stretch:76%]">{value ?? <span className="text-ink-3">None yet</span>}</dd>
    </div>
  );
}
