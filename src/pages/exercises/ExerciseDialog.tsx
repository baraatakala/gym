import { useId, useState, type FormEvent } from 'react';
import { useSaveExercise } from '@/data/exercises';
import type { CatalogExercise, ExerciseKind } from '@/data/types';
import { canonicalMuscle, MUSCLE_GROUPS, tidyExerciseName } from '@/lib/exerciseText';
import { EXERCISE_KIND, EXERCISE_KINDS } from '@/lib/labels';
import { toast } from '@/lib/toast';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Checkbox, Segmented, TextAreaField, TextField } from '@/components/ui/fields';

/** Add an exercise to the library, or change one: its name, type, muscle, equipment and notes. */
export function ExerciseDialog({ exercise, muscles, onClose }: { exercise: CatalogExercise | null; muscles: string[]; onClose: () => void }) {
  const save = useSaveExercise();
  const listId = useId();
  const [name, setName] = useState(exercise?.name ?? '');
  const [primaryMuscle, setPrimaryMuscle] = useState(exercise?.primaryMuscle ?? '');
  const [equipment, setEquipment] = useState(exercise?.equipment ?? '');
  const [notes, setNotes] = useState(exercise?.notes ?? '');
  const [isBodyweight, setIsBodyweight] = useState(exercise?.isBodyweight ?? false);
  const [kind, setKind] = useState<ExerciseKind>(exercise?.kind ?? 'strength');
  const [submitted, setSubmitted] = useState(false);
  // Past workouts recorded it this way, or a plan sets it up this way: the database refuses a change (UI-26).
  const kindLock =
    (exercise?.historyCount ?? 0) > 0
      ? 'It can’t change: past workouts recorded this exercise that way.'
      : (exercise?.planCount ?? 0) > 0
        ? 'It can’t change while the exercise is in a plan. Remove it from the plan first.'
        : null;
  // Saved tidied (UI-23): show what will be saved when it differs from what was typed.
  const tidyName = tidyExerciseName(name);
  const tidyMuscle = canonicalMuscle(primaryMuscle);
  const savedAs = (typed: string, saved: string) => (saved && saved !== typed.trim() ? `Saved as “${saved}”.` : undefined);
  const suggestions = [...new Map([...MUSCLE_GROUPS, ...muscles].map((m) => [m.toLowerCase(), m])).values()];

  function submit(event?: FormEvent) {
    event?.preventDefault();
    setSubmitted(true);
    if (!tidyName || !tidyMuscle) return;
    save.mutate(
      { id: exercise?.id ?? null, name, primaryMuscle, equipment, notes, isBodyweight, kind },
      {
        onSuccess: () => {
          toast.success(exercise ? 'Exercise saved.' : 'Exercise added.');
          onClose();
        },
      },
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={exercise ? 'Edit exercise' : 'New exercise'}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={save.isPending} onClick={() => submit()}>
            {exercise ? 'Save exercise' : 'Add exercise'}
          </Button>
        </>
      }
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <TextField
          label="Name"
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          error={submitted && !tidyName ? 'Give the exercise a name.' : null}
          hint={savedAs(name, tidyName)}
        />
        {kindLock ? (
          <p className="text-[15px]">
            <span className="font-semibold">Type: {EXERCISE_KIND[kind].label}.</span> <span className="text-ink-2">{kindLock}</span>
          </p>
        ) : (
          <div>
            <Segmented
              label="Type"
              showLabel
              value={kind}
              options={EXERCISE_KINDS.map((k) => ({ value: k, label: EXERCISE_KIND[k].label }))}
              onChange={setKind}
            />
            <p className="mt-1.5 text-[14px] text-ink-2">{EXERCISE_KIND[kind].hint}</p>
          </div>
        )}
        <TextField
          label="Main muscle group"
          list={listId}
          value={primaryMuscle}
          maxLength={60}
          onChange={(e) => setPrimaryMuscle(e.target.value)}
          error={submitted && !tidyMuscle ? 'Enter the main muscle group it trains.' : null}
          hint={savedAs(primaryMuscle, tidyMuscle) ?? (kind === 'cardio' ? 'For cardio, Full body or Legs.' : undefined)}
        />
        <datalist id={listId}>
          {suggestions.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
        <TextField label="Equipment (optional)" value={equipment} maxLength={80} onChange={(e) => setEquipment(e.target.value)} />
        <TextAreaField label="Notes (optional)" rows={2} value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} />
        {kind === 'strength' && (
          <Checkbox
            label="Bodyweight exercise"
            hint="The weight field records added load only. Bodyweight sets add no volume and get no 1RM estimate, in past workouts too."
            checked={isBodyweight}
            onChange={(e) => setIsBodyweight(e.target.checked)}
          />
        )}
        <button type="submit" className="hidden" />
      </form>
    </Dialog>
  );
}
