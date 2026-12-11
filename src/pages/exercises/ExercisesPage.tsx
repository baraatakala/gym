import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Ellipsis, Plus, Search } from 'lucide-react';
import { useExercises } from '@/data/exercises';
import { useFormatters } from '@/data/settings';
import type { CatalogExercise } from '@/data/types';
import { plural } from '@/lib/format';
import { EXERCISE_KIND } from '@/lib/labels';
import { cx } from '@/lib/cx';
import { Button, IconButton } from '@/components/ui/Button';
import { EmptyState, ErrorState, Spinner } from '@/components/ui/feedback';
import { Checkbox, controlClass, SelectField } from '@/components/ui/fields';
import { PageHeader } from '@/components/ui/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { LibraryTabs } from '@/components/LibraryTabs';
import { ExerciseDialog } from './ExerciseDialog';
import { ExerciseMenu } from './ExerciseMenu';

export function ExercisesPage() {
  const exercises = useExercises();
  const [query, setQuery] = useState('');
  const [muscle, setMuscle] = useState('all');
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<CatalogExercise | 'new' | null>(null);

  const muscles = useMemo(
    () => [...new Set((exercises.data ?? []).map((e) => e.primaryMuscle).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [exercises.data],
  );
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (exercises.data ?? [])
      .filter((e) => showArchived || e.isActive)
      .filter((e) => muscle === 'all' || e.primaryMuscle === muscle)
      .filter((e) => !q || [e.name, e.primaryMuscle, e.equipment ?? ''].some((v) => v.toLowerCase().includes(q)));
  }, [exercises.data, query, muscle, showArchived]);
  const archivedCount = (exercises.data ?? []).filter((e) => !e.isActive).length;

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pt-2 sm:px-6 lg:px-10 lg:pt-10">
      <PageHeader
        title="Exercises"
        actions={
          <Button variant="primary" icon={<Plus className="size-5" aria-hidden />} onClick={() => setEditing('new')}>
            New exercise
          </Button>
        }
      />
      <LibraryTabs />

      <div className="mb-5 flex flex-wrap items-end gap-x-4 gap-y-3">
        <label className="relative flex min-w-56 flex-1 flex-col gap-1.5">
          <span className="text-[14px] font-semibold">Search</span>
          <Search className="pointer-events-none absolute bottom-3 left-3 size-5 text-ink-3" aria-hidden />
          <input
            type="search"
            className={cx(controlClass, 'h-11 pl-10')}
            placeholder="Name, muscle or equipment"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <SelectField label="Muscle" value={muscle} onChange={(e) => setMuscle(e.target.value)} fieldClassName="w-52">
          <option value="all">All muscles</option>
          {muscles.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </SelectField>
        {archivedCount > 0 && (
          <Checkbox
            className="h-11 items-center"
            label={`Show archived (${archivedCount})`}
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
          />
        )}
      </div>

      {exercises.isPending ? (
        <Spinner />
      ) : exercises.isError ? (
        <ErrorState error={exercises.error} onRetry={() => exercises.refetch()} />
      ) : visible.length === 0 ? (
        <EmptyState title={exercises.data.length === 0 ? 'No exercises yet' : 'No exercise matches'}>
          {exercises.data.length === 0 ? 'Add the exercises you train; plans and workouts are built from them.' : 'Clear the search or choose All muscles.'}
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {visible.map((e) => (
            <ExerciseRow key={e.id} exercise={e} onEdit={() => setEditing(e)} />
          ))}
        </ul>
      )}

      {editing !== null && (
        <ExerciseDialog
          key={editing === 'new' ? 'new' : editing.id}
          exercise={editing === 'new' ? null : editing}
          muscles={muscles}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function ExerciseRow({ exercise, onEdit }: { exercise: CatalogExercise; onEdit: () => void }) {
  const fmt = useFormatters();
  const [menu, setMenu] = useState(false);
  const used = exercise.planCount > 0 || exercise.historyCount > 0;

  return (
    <li className="flex items-center gap-3 py-3">
      <Link to={`/exercises/${exercise.id}`} className="group min-w-0 flex-1 rounded-lg py-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-[17px] font-semibold underline decoration-transparent underline-offset-4 group-hover:decoration-ink">{exercise.name}</span>
          {exercise.kind !== 'strength' && <Badge>{EXERCISE_KIND[exercise.kind].label}</Badge>}
          {exercise.isBodyweight && <Badge>Bodyweight</Badge>}
          {!exercise.isActive && <Badge tone="outline">Archived</Badge>}
        </span>
        <span className="block text-[14px] text-ink-2">{[exercise.primaryMuscle, exercise.equipment].filter(Boolean).join(', ')}</span>
        <span className="block text-[14px] text-ink-2">
          {used ? `In ${plural(exercise.planCount, 'plan')} and ${plural(exercise.historyCount, 'workout')}.` : 'Not used yet.'}
          {exercise.lastPerformedAt && ` Last done ${fmt.dayYear(exercise.lastPerformedAt)}.`}
        </span>
      </Link>
      <Button onClick={onEdit}>Edit</Button>
      <IconButton label={`More actions for ${exercise.name}`} tone="outlined" onClick={() => setMenu(true)}>
        <Ellipsis className="size-5" aria-hidden />
      </IconButton>
      <ExerciseMenu exercise={exercise} open={menu} onClose={() => setMenu(false)} />
    </li>
  );
}
