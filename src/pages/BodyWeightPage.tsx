import { useState, type FormEvent } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { useAddWeight, useBodyWeights, useDeleteWeight, useUpdateWeight, type Dataset } from '@/data/bodyWeight';
import { useFormatters } from '@/data/settings';
import type { BodyWeightEntry } from '@/data/types';
import { weightStats } from '@/lib/analytics';
import { addDays, dateInZone, instantToZonedLocal, tryZonedLocalToInstant } from '@/lib/dates';
import { formatKg, formatNumber, plural } from '@/lib/format';
import { validateWeight } from '@/lib/weightInput';
import { resolveRange, type RangeState } from '@/lib/range';
import { useMinuteNow } from '@/hooks/useNow';
import { useToday } from '@/hooks/useToday';
import { DEMO_FLAG_KEY, useLocalFlag } from '@/hooks/useLocalStorage';
import { PageHeader } from '@/components/ui/PageHeader';
import { Button, IconButton } from '@/components/ui/Button';
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog';
import { EmptyState, ErrorState, Spinner } from '@/components/ui/feedback';
import { Segmented, TextField } from '@/components/ui/fields';
import { DemoBadge } from '@/components/ui/Badge';
import { toast } from '@/components/ui/toastStore';
import { RangeFilter } from '@/components/RangeFilter';
import { DataTable } from '@/components/DataTable';
import { ChartFrame } from '@/components/charts/ChartFrame';
import { LineChart } from '@/components/charts/LineChart';

const READINGS_SHOWN = 20;

export function BodyWeightPage() {
  const today = useToday();
  const fmt = useFormatters();
  const [showDemo] = useLocalFlag(DEMO_FLAG_KEY);
  const [datasetChoice, setDatasetChoice] = useState<Dataset>('real');
  const dataset: Dataset = showDemo ? datasetChoice : 'real';
  const weights = useBodyWeights(dataset);
  const [range, setRange] = useState<RangeState>({ choice: '90d', customFrom: addDays(today, -89), customTo: today });
  const [editing, setEditing] = useState<BodyWeightEntry | null>(null);
  const [deleting, setDeleting] = useState<BodyWeightEntry | null>(null);
  const [showAll, setShowAll] = useState(false);
  const remove = useDeleteWeight();

  const dates = resolveRange(range, today);
  const all = weights.data ?? [];
  const inRange = all.filter((e) => {
    const d = dateInZone(e.measuredAt, fmt.timeZone);
    return (dates.from === null || d >= dates.from) && d <= dates.to;
  });
  const stats = weightStats(inRange);
  const ascending = [...inRange].reverse();
  // Change from the reading before, across all readings (not just this range).
  const previousOf = new Map<number, number>();
  for (let i = 0; i < all.length - 1; i++) previousOf.set(all[i]!.id, all[i + 1]!.weightKg);
  const readOnly = dataset === 'demo';

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pt-2 sm:px-6 lg:px-10 lg:pt-10">
      <PageHeader title="Body weight" />

      {showDemo && (
        <Segmented
          className="mb-6"
          label="Records"
          value={dataset}
          onChange={setDatasetChoice}
          options={[
            { value: 'real', label: 'Your records' },
            { value: 'demo', label: 'Demo data' },
          ]}
        />
      )}

      {readOnly ? (
        <p className="mb-6 rounded-xl bg-warn-soft px-4 py-3 text-[15px] font-semibold text-warn">
          Demo data: sample readings, shown read-only and never mixed with yours.
        </p>
      ) : (
        <AddReading />
      )}

      <div className="mb-6 flex flex-wrap items-end gap-4 border-b border-line pb-5">
        <RangeFilter value={range} onChange={setRange} today={today} />
      </div>

      {weights.isError ? (
        <ErrorState error={weights.error} onRetry={() => weights.refetch()} />
      ) : weights.isPending ? (
        <Spinner />
      ) : !stats ? (
        <EmptyState title={all.length === 0 ? 'No readings yet' : 'No readings in this range'}>
          {all.length === 0 ? (readOnly ? 'The demo sample has no readings.' : 'Log your first reading above.') : 'Try a longer date range.'}
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-10">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
            <Stat label="Latest" value={formatKg(stats.latest.weightKg, 1)} note={fmt.dateTime(stats.latest.measuredAt)} />
            <Stat
              label="Change in range"
              value={stats.count < 2 ? '–' : stats.change === 0 ? 'No change' : `${stats.change > 0 ? '+' : '−'}${formatKg(Math.abs(stats.change), 1)}`}
              note={stats.count < 2 ? 'Needs two readings' : `since ${fmt.dayYear(stats.first.measuredAt)}`}
            />
            <Stat label="Lowest to highest" value={`${formatNumber(stats.min, 1)}–${formatKg(stats.max, 1)}`} />
            <Stat label="Readings" value={formatNumber(stats.count, 0)} />
          </dl>

          <ChartFrame
            title="Trend"
            description="Each reading at the time it was taken."
            busy={weights.isFetching}
            table={
              <DataTable
                caption="Body weight readings"
                rows={inRange}
                rowKey={(e) => e.id}
                defaultSort={{ key: 'when', direction: 'desc' }}
                columns={[
                  { key: 'when', header: 'Date and time', sortValue: (e) => e.measuredAt, cell: (e) => fmt.dateTime(e.measuredAt) },
                  { key: 'weight', header: 'Weight (kg)', numeric: true, sortValue: (e) => e.weightKg, cell: (e) => formatNumber(e.weightKg, 2) },
                  { key: 'notes', header: 'Note', cell: (e) => e.notes ?? '' },
                ]}
              />
            }
          >
            <LineChart
              label="Body weight over time"
              points={ascending.map((e) => ({ x: Date.parse(e.measuredAt), title: fmt.dateTime(e.measuredAt) }))}
              series={[{ key: 'weight', name: 'Body weight', color: 'var(--series-1)', values: ascending.map((e) => e.weightKg) }]}
              formatValue={(v) => formatKg(v, 1)}
              formatTick={(ms) => fmt.calendarShort(dateInZone(ms, fmt.timeZone))}
            />
          </ChartFrame>

          <section aria-labelledby="readings-title">
            <h2 id="readings-title" className="mb-2 text-[22px] leading-tight font-bold [font-stretch:80%]">
              Readings
            </h2>
            <ul className="divide-y divide-line border-y border-line">
              {(showAll ? inRange : inRange.slice(0, READINGS_SHOWN)).map((e) => {
                const previous = previousOf.get(e.id);
                const delta = previous === undefined ? null : Math.round((e.weightKg - previous) * 10) / 10;
                return (
                  <li key={e.id} className="flex items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-baseline gap-x-3">
                        <span className="num text-[22px]">{formatKg(e.weightKg, 2)}</span>
                        {delta !== null && (
                          <span className="text-[14px] text-ink-2">
                            {delta === 0 ? 'same as before' : `${delta > 0 ? '+' : '−'}${formatNumber(Math.abs(delta), 1)} since the reading before`}
                          </span>
                        )}
                        {e.isDemo && <DemoBadge />}
                      </p>
                      <p className="text-[14px] text-ink-2">
                        {fmt.dateTime(e.measuredAt)}
                        {e.notes && `. ${e.notes}`}
                      </p>
                    </div>
                    {!readOnly && (
                      <>
                        <IconButton label={`Edit the reading from ${fmt.dateTime(e.measuredAt)}`} onClick={() => setEditing(e)}>
                          <Pencil className="size-5" aria-hidden />
                        </IconButton>
                        <IconButton label={`Delete the reading from ${fmt.dateTime(e.measuredAt)}`} onClick={() => setDeleting(e)}>
                          <Trash2 className="size-5" aria-hidden />
                        </IconButton>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="mt-2 flex flex-wrap items-center gap-x-4">
              <p className="text-[14px] text-ink-2">{plural(stats.count, 'reading')} in this range.</p>
              {inRange.length > READINGS_SHOWN && (
                <Button variant="ghost" className="-ml-3" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
                  {showAll ? `Show the newest ${READINGS_SHOWN}` : `Show all ${inRange.length}`}
                </Button>
              )}
            </div>
          </section>
        </div>
      )}

      {editing && <EditReading key={editing.id} entry={editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={() =>
          deleting &&
          remove.mutate(deleting.id, {
            onSuccess: () => {
              setDeleting(null);
              toast.success('Reading deleted.');
            },
          })
        }
        pending={remove.isPending}
        title="Delete this reading?"
        description={deleting ? `${formatKg(deleting.weightKg, 2)} on ${fmt.dateTime(deleting.measuredAt)}. This can’t be undone.` : undefined}
        confirmLabel="Delete reading"
        tone="danger"
      />
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex flex-col-reverse justify-end">
      <dt className="text-[14px] text-ink-2">
        {label}
        {note && <span className="block text-[13px]">{note}</span>}
      </dt>
      <dd className="text-[30px] leading-none font-bold [font-stretch:72%]">{value}</dd>
    </div>
  );
}

/** Weight first, time defaults to now; most readings need one field and one tap. */
function AddReading() {
  const fmt = useFormatters();
  const now = useMinuteNow();
  const add = useAddWeight();
  const [weight, setWeight] = useState('');
  const [when, setWhen] = useState<string | null>(null); // null = "now"
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<{ field: 'weight' | 'when'; text: string } | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    const measuredAt = when === null ? new Date() : tryZonedLocalToInstant(when, fmt.timeZone);
    const check = validateWeight(weight, measuredAt, Date.now());
    if (!check.ok) {
      setError({ field: check.field, text: check.error });
      return;
    }
    setError(null);
    add.mutate(
      { weightKg: check.weightKg, measuredAt: measuredAt.toISOString(), notes },
      {
        onSuccess: () => {
          setWeight('');
          setNotes('');
          setWhen(null);
          toast.success(`Logged ${formatKg(check.weightKg, 2)}.`);
        },
      },
    );
  }

  return (
    <form onSubmit={submit} noValidate className="mb-8 rounded-2xl bg-sunken p-4 sm:p-5">
      <h2 className="mb-3 text-[18px] font-bold [font-stretch:82%]">Log a reading</h2>
      <div className="grid gap-3 sm:grid-cols-[9rem_14rem_minmax(0,1fr)]">
        <TextField
          label="Weight, kg"
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="done"
          placeholder="78.4"
          className="num text-[20px]"
          value={weight}
          onChange={(e) => setWeight(e.target.value)}
          error={error?.field === 'weight' ? error.text : null}
        />
        <TextField
          label="Date and time"
          type="datetime-local"
          value={when ?? instantToZonedLocal(now, fmt.timeZone)}
          max={instantToZonedLocal(now, fmt.timeZone)}
          onChange={(e) => setWhen(e.target.value || null)}
          error={error?.field === 'when' ? error.text : null}
          hint={when === null ? 'Now, unless you change it.' : undefined}
        />
        <TextField label="Note (optional)" value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} placeholder="Morning, before breakfast" />
      </div>
      <Button type="submit" variant="primary" className="mt-4" loading={add.isPending}>
        Log weight
      </Button>
    </form>
  );
}

function EditReading({ entry, onClose }: { entry: BodyWeightEntry; onClose: () => void }) {
  const fmt = useFormatters();
  const update = useUpdateWeight();
  const [weight, setWeight] = useState(String(entry.weightKg));
  const [when, setWhen] = useState(instantToZonedLocal(entry.measuredAt, fmt.timeZone));
  const [notes, setNotes] = useState(entry.notes ?? '');
  const [error, setError] = useState<{ field: 'weight' | 'when'; text: string } | null>(null);

  function save() {
    const measuredAt = tryZonedLocalToInstant(when, fmt.timeZone);
    const check = validateWeight(weight, measuredAt, Date.now());
    if (!check.ok) {
      setError({ field: check.field, text: check.error });
      return;
    }
    setError(null);
    update.mutate(
      { id: entry.id, weightKg: check.weightKg, measuredAt: measuredAt.toISOString(), notes },
      {
        onSuccess: () => {
          toast.success('Reading saved.');
          onClose();
        },
      },
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Edit reading"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={update.isPending} onClick={save}>
            Save reading
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <TextField
          label="Weight, kg"
          inputMode="decimal"
          autoComplete="off"
          className="num text-[20px]"
          value={weight}
          onChange={(e) => setWeight(e.target.value)}
          error={error?.field === 'weight' ? error.text : null}
        />
        <TextField
          label="Date and time"
          type="datetime-local"
          value={when}
          onChange={(e) => setWhen(e.target.value)}
          error={error?.field === 'when' ? error.text : null}
        />
        <TextField label="Note (optional)" value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} />
        <button type="submit" className="hidden" />
      </form>
    </Dialog>
  );
}
