import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { ChevronLeft, FileDown, Pencil, Trash2 } from 'lucide-react';
import { useDeleteSession, useSession, useSessionLog, useUpdateSessionDetails, type LoggedSet } from '@/data/workouts';
import { useFormatters } from '@/data/settings';
import type { ExerciseKind, SessionSummary } from '@/data/types';
import { formatClock, formatDistance, formatDuration, formatKg, formatNumber, formatSetValues, formatSpeed, formatTimed } from '@/lib/format';
import { cx } from '@/lib/cx';
import { EXERCISE_KIND, sessionStatusLabel } from '@/lib/labels';
import { createReport, pdfFileName } from '@/lib/pdf';
import { errorMessage } from '@/lib/errors';
import { useMinuteNow } from '@/hooks/useNow';
import { Button, ButtonLink } from '@/components/ui/Button';
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog';
import { ErrorState, PageLoader } from '@/components/ui/feedback';
import { TextAreaField, TextField } from '@/components/ui/fields';
import { DemoBadge, SessionStatusBadge } from '@/components/ui/Badge';
import { toast } from '@/lib/toast';
import { NotFoundPage } from './NotFoundPage';

export function SessionDetailPage() {
  const id = Number(useParams().id);
  if (!Number.isInteger(id) || id <= 0) return <NotFoundPage />;
  return <SessionDetail key={id} id={id} />;
}

interface ExerciseGroup {
  workoutExerciseId: number;
  name: string;
  muscle: string;
  equipment: string | null;
  isBodyweight: boolean;
  kind: ExerciseKind;
  status: string;
  sets: LoggedSet[];
}

function groupByExercise(log: readonly LoggedSet[]): ExerciseGroup[] {
  const groups = new Map<number, ExerciseGroup>();
  for (const s of log) {
    const g = groups.get(s.workoutExerciseId) ?? {
      workoutExerciseId: s.workoutExerciseId,
      name: s.exerciseName,
      muscle: s.muscle,
      equipment: s.equipment,
      isBodyweight: s.isBodyweight,
      kind: s.kind,
      status: s.exerciseStatus,
      sets: [],
    };
    g.sets.push(s);
    groups.set(s.workoutExerciseId, g);
  }
  return [...groups.values()];
}

const SET_STATUS_TEXT = { completed: 'Done', skipped: 'Skipped', planned: 'Not done' } as const;

const blank = (value: number | null, text: (v: number) => string | number) => (value !== null ? text(value) : '');

/** The PDF table of one exercise: the columns its kind records. "Done at" is the time of day. */
function pdfTable(ex: ExerciseGroup, time: (iso: string) => string): { head: string[]; rows: (string | number)[][]; numeric: number[] } {
  const done = (s: LoggedSet) => (s.status === 'completed' ? s : null);
  const at = (s: LoggedSet) => (s.performedAt ? time(s.performedAt) : '');
  if (ex.kind === 'strength') {
    return {
      head: ['Set', 'Status', 'Weight (kg)', 'Reps', 'Volume (kg)', 'Est. 1RM (kg)', 'Done at'],
      rows: ex.sets.map((s) => [
        s.setNumber,
        SET_STATUS_TEXT[s.status],
        blank(done(s)?.weightKg ?? null, (v) => formatNumber(v, 2)),
        blank(done(s)?.reps ?? null, (v) => v),
        blank(s.volumeKg, (v) => formatNumber(v, 1)),
        blank(s.e1rmKg, (v) => formatNumber(v, 1)),
        at(s),
      ]),
      numeric: [2, 3, 4, 5, 6],
    };
  }
  if (ex.kind === 'cardio') {
    return {
      head: ['Interval', 'Status', 'Time', 'Distance (km)', 'Speed (km/h)', 'Incline (%)', 'Done at'],
      rows: ex.sets.map((s) => [
        s.setNumber,
        SET_STATUS_TEXT[s.status],
        blank(done(s)?.durationSeconds ?? null, formatClock),
        blank(done(s)?.distanceKm ?? null, (v) => formatNumber(v, 3)),
        blank(s.speedKmh, (v) => formatNumber(v, 1)),
        blank(done(s)?.inclinePercent ?? null, (v) => formatNumber(v, 1)),
        at(s),
      ]),
      numeric: [2, 3, 4, 5, 6],
    };
  }
  return {
    head: ['Set', 'Status', 'Time', 'Done at'],
    rows: ex.sets.map((s) => [s.setNumber, SET_STATUS_TEXT[s.status], blank(done(s)?.durationSeconds ?? null, formatClock), at(s)]),
    numeric: [2, 3],
  };
}

/** The headline numbers, on the page and in its PDF. Reps and volume are left out of a workout of only timed and cardio sets. */
function sessionFacts(session: SessionSummary): { label: string; value: string; note?: string }[] {
  const facts = [
    { label: 'Active time', value: formatDuration(session.activeSeconds) },
    { label: 'Sets done', value: formatNumber(session.completedSets, 0), note: session.skippedSets ? `${session.skippedSets} skipped` : undefined },
  ];
  if (session.totalReps > 0 || session.timedSeconds === 0) {
    facts.push({ label: 'Reps', value: formatNumber(session.totalReps, 0) }, { label: 'Volume', value: formatKg(session.volumeKg, 0) });
  }
  if (session.timedSeconds > 0) facts.push({ label: 'Timed and cardio', value: formatDuration(session.timedSeconds) });
  if (session.distanceKm > 0) facts.push({ label: 'Distance', value: formatDistance(session.distanceKm) });
  return facts;
}

/** The small print under the sets: what the derived numbers mean, for the kinds shown. */
function footnote(exercises: ExerciseGroup[]): string {
  return [
    exercises.some((e) => e.kind === 'strength') &&
      'Est. 1RM is an estimate (Epley formula) for loaded sets of 1 to 12 reps. Bodyweight exercises add no volume.',
    exercises.some((e) => e.kind === 'cardio') && 'Speed is the speed entered, or else the distance divided by the time.',
  ]
    .filter(Boolean)
    .join(' ');
}

function SessionDetail({ id }: { id: number }) {
  const session = useSession(id);
  const log = useSessionLog(id);

  if (session.isPending || log.isPending) return <PageLoader label="Loading workout" />;
  if (session.isError || log.isError) {
    return (
      <div className="mx-auto max-w-xl px-4 py-10">
        <ErrorState error={session.error ?? log.error} onRetry={() => void Promise.all([session.refetch(), log.refetch()])} />
      </div>
    );
  }
  const s = session.data;
  if (!s) return <NotFoundPage title="Workout not found" />;
  if (s.status === 'in_progress' || s.status === 'paused') return <Navigate to={`/workout/${id}`} replace />;
  return <Detail session={s} log={log.data} />;
}

function Detail({ session, log }: { session: SessionSummary; log: LoggedSet[] }) {
  const fmt = useFormatters();
  const now = useMinuteNow();
  const navigate = useNavigate();
  const update = useUpdateSessionDetails(session.id);
  const remove = useDeleteSession();
  const [dialog, setDialog] = useState<'rename' | 'notes' | 'delete' | null>(null);
  const [title, setTitle] = useState(session.title);
  const [notes, setNotes] = useState(session.notes ?? '');
  const [exporting, setExporting] = useState(false);
  const exercises = groupByExercise(log);
  const facts = sessionFacts(session);

  async function exportPdf() {
    setExporting(true);
    try {
      const report = await createReport({
        title: session.title,
        subtitle: `${fmt.dayLong(session.startedAt)}, ${fmt.time(session.startedAt)}${session.endedAt ? ` to ${fmt.time(session.endedAt)}` : ''}. ${sessionStatusLabel(session.status)}.`,
        generatedAt: fmt.dateTime(now),
        demo: session.isDemo,
      });
      report.facts(facts.map((f) => [f.label, f.value]));
      if (session.notes) report.paragraph(`Notes: ${session.notes}`);
      for (const ex of exercises) {
        report.heading(ex.name);
        const table = pdfTable(ex, fmt.time);
        report.table(table.head, table.rows, { numeric: table.numeric });
      }
      if (exercises.length > 0) report.paragraph(footnote(exercises));
      report.save(pdfFileName('workout', session.startedOn));
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pt-4 sm:px-6 lg:px-10 lg:pt-10">
      <ButtonLink to="/history" variant="ghost" className="-ml-3 mb-2" icon={<ChevronLeft className="size-5" aria-hidden />}>
        History
      </ButtonLink>
      <header className="mb-6">
        <div className="flex flex-wrap items-center gap-2">
          <SessionStatusBadge status={session.status} />
          {session.isDemo && <DemoBadge />}
        </div>
        <h1 className="display mt-3 text-[40px] sm:text-[52px]">{session.title}</h1>
        <p className="mt-2 text-[16px] text-ink-2">
          {fmt.dayLong(session.startedAt)}, {fmt.time(session.startedAt)}
          {session.endedAt && ` to ${fmt.time(session.endedAt)}`}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button icon={<FileDown className="size-5" aria-hidden />} onClick={exportPdf} loading={exporting}>
            Export PDF
          </Button>
          <Button icon={<Pencil className="size-5" aria-hidden />} onClick={() => setDialog('rename')}>
            Rename
          </Button>
          <Button onClick={() => setDialog('notes')}>{session.notes ? 'Edit notes' : 'Add notes'}</Button>
          {session.completedSets === 0 && (
            <Button variant="ghost" className="text-danger" icon={<Trash2 className="size-5" aria-hidden />} onClick={() => setDialog('delete')}>
              Delete
            </Button>
          )}
        </div>
      </header>

      <dl className="mb-8 grid grid-cols-2 gap-x-6 gap-y-4 border-y border-line py-5 sm:grid-cols-4">
        {facts.map((f) => (
          <Fact key={f.label} {...f} />
        ))}
      </dl>

      {session.status === 'expired' && (
        <p className="mb-6 rounded-xl bg-sunken px-4 py-3 text-[15px] text-ink-2">
          This workout ended on its own when it reached a time limit. The sets that were done are kept and count toward progress.
        </p>
      )}
      {session.status === 'cancelled' && (
        <p className="mb-6 rounded-xl bg-sunken px-4 py-3 text-[15px] text-ink-2">This workout was cancelled. Its sets do not count toward progress.</p>
      )}

      {session.notes && (
        <section className="mb-8">
          <h2 className="mb-2 text-[18px] font-bold [font-stretch:82%]">Notes</h2>
          <p className="max-w-prose text-[16px] whitespace-pre-wrap">{session.notes}</p>
        </section>
      )}

      {exercises.length === 0 ? (
        <p className="text-[15px] text-ink-2">No exercises were added to this workout.</p>
      ) : (
        <div className="flex flex-col gap-8">
          {exercises.map((ex) => (
            <section key={ex.workoutExerciseId} aria-labelledby={`ex-${ex.workoutExerciseId}`}>
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4">
                <h2 id={`ex-${ex.workoutExerciseId}`} className="text-[20px] font-bold [font-stretch:82%]">
                  {ex.name}
                </h2>
                <p className="text-[14px] text-ink-2">
                  {[ex.kind !== 'strength' ? EXERCISE_KIND[ex.kind].label : null, ex.muscle, ex.equipment, ex.isBodyweight ? 'bodyweight' : null]
                    .filter(Boolean)
                    .join(', ')}
                </p>
              </div>
              <SetTable exercise={ex} time={fmt.time} />
            </section>
          ))}
          <p className="text-[13px] text-ink-2">{footnote(exercises)}</p>
        </div>
      )}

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
              loading={update.isPending}
              onClick={() => update.mutate({ title: title.trim() }, { onSuccess: () => setDialog(null) })}
            >
              Save name
            </Button>
          </>
        }
      >
        <TextField label="Name" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
      </Dialog>

      <Dialog
        open={dialog === 'notes'}
        onClose={() => setDialog(null)}
        title="Notes"
        description="Notes and the name are the only parts of a finished workout that can change."
        footer={
          <>
            <Button onClick={() => setDialog(null)}>Cancel</Button>
            <Button
              variant="primary"
              loading={update.isPending}
              onClick={() => update.mutate({ notes: notes.trim() || null }, { onSuccess: () => setDialog(null) })}
            >
              Save notes
            </Button>
          </>
        }
      >
        <TextAreaField label="Notes" rows={5} value={notes} maxLength={2000} onChange={(e) => setNotes(e.target.value)} />
      </Dialog>

      <ConfirmDialog
        open={dialog === 'delete'}
        onClose={() => setDialog(null)}
        onConfirm={() =>
          remove.mutate(session.id, {
            onSuccess: () => {
              toast.success('Workout deleted.');
              navigate('/history', { replace: true });
            },
          })
        }
        pending={remove.isPending}
        title="Delete this workout?"
        description="No set was done in it, so no results are lost."
        confirmLabel="Delete workout"
        tone="danger"
      />
    </div>
  );
}

interface ScreenColumn {
  header: string;
  text: (s: LoggedSet) => string | null;
  /** Shown on phones too; the others move under the result there, instead of needing a sideways scroll. */
  phone: boolean;
}

/** The columns after the result, by the kind of exercise. */
const SCREEN_COLUMNS: Record<ExerciseKind, ScreenColumn[]> = {
  strength: [
    { header: 'Volume', text: (s) => (s.volumeKg !== null ? formatKg(s.volumeKg, 1) : null), phone: true },
    { header: 'Est. 1RM', text: (s) => (s.e1rmKg !== null ? formatKg(s.e1rmKg, 1) : null), phone: false },
  ],
  timed: [],
  cardio: [
    { header: 'Speed', text: (s) => (s.speedKmh !== null ? formatSpeed(s.speedKmh) : null), phone: true },
    { header: 'Incline', text: (s) => (s.status === 'completed' && s.inclinePercent !== null ? `${formatNumber(s.inclinePercent, 1)}%` : null), phone: false },
  ],
};

/** A done set as the result column shows it. Cardio's speed and incline have columns of their own. */
const resultText = (s: LoggedSet, ex: ExerciseGroup) =>
  ex.kind === 'cardio' && s.durationSeconds !== null ? formatTimed(s.durationSeconds, s.distanceKm) : formatSetValues(s, ex.kind, ex.isBodyweight);

function SetTable({ exercise: ex, time }: { exercise: ExerciseGroup; time: (iso: string) => string }) {
  const columns = SCREEN_COLUMNS[ex.kind];
  return (
    <table className="w-full border-collapse text-left text-[15px]">
      <thead>
        <tr className="border-b border-line-strong text-[13px] text-ink-2">
          <th scope="col" className="w-12 py-2 pr-3 font-semibold">
            {ex.kind === 'cardio' ? 'Interval' : 'Set'}
          </th>
          <th scope="col" className="py-2 pr-3 font-semibold">
            Result
          </th>
          {columns.map((c) => (
            <th key={c.header} scope="col" className={cx('py-2 pr-3 text-right font-semibold', !c.phone && 'hidden sm:table-cell')}>
              {c.header}
            </th>
          ))}
          <th scope="col" className="hidden py-2 text-right font-semibold sm:table-cell">
            Done at
          </th>
        </tr>
      </thead>
      <tbody>
        {ex.sets.map((s) => {
          const below = [...columns.filter((c) => !c.phone && c.text(s)).map((c) => `${c.header} ${c.text(s)}`), s.performedAt ? time(s.performedAt) : null];
          return (
            <tr key={s.setId} className="border-b border-line">
              <td className="num py-2.5 pr-3 align-top text-[17px]">{s.setNumber}</td>
              <td className="py-2.5 pr-3">
                {s.status === 'completed' ? (
                  <span className="num text-[18px]">{resultText(s, ex)}</span>
                ) : (
                  <span className="text-ink-2">{SET_STATUS_TEXT[s.status]}</span>
                )}
                {below.some(Boolean) && <span className="block text-[13px] text-ink-2 sm:hidden">{below.filter(Boolean).join(', ')}</span>}
              </td>
              {columns.map((c) => (
                <td key={c.header} className={cx('num py-2.5 pr-3 text-right align-top', !c.phone && 'hidden sm:table-cell')}>
                  {c.text(s) ?? <Dash />}
                </td>
              ))}
              <td className="num hidden py-2.5 text-right align-top text-ink-2 sm:table-cell">{s.performedAt ? time(s.performedAt) : <Dash />}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Fact({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-[13px] text-ink-2">
        {label}
        {note && <span className="block">{note}</span>}
      </dt>
      <dd className="text-[28px] leading-tight font-bold [font-stretch:74%]">{value}</dd>
    </div>
  );
}

function Dash() {
  return (
    <span className="text-ink-3" aria-label="none">
      –
    </span>
  );
}
