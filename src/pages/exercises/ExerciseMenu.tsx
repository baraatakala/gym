import { useState } from 'react';
import { useDeleteExercise, useSetExerciseActive } from '@/data/exercises';
import type { CatalogExercise } from '@/data/types';
import { toast } from '@/lib/toast';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog';

/** Archive or restore an exercise, or delete one that no plan or workout uses. */
export function ExerciseMenu({
  exercise,
  open,
  onClose,
  onDeleted,
}: {
  exercise: CatalogExercise;
  open: boolean;
  onClose: () => void;
  /** After a delete, e.g. to leave the exercise's own page. */
  onDeleted?: () => void;
}) {
  const setActive = useSetExerciseActive();
  const remove = useDeleteExercise();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const used = exercise.planCount > 0 || exercise.historyCount > 0;

  return (
    <>
      <Dialog open={open} onClose={onClose} title={exercise.name} variant="sheet">
        <div className="flex flex-col gap-2">
          <Button
            className="justify-start"
            loading={setActive.isPending}
            onClick={() =>
              setActive.mutate(
                { id: exercise.id, active: !exercise.isActive },
                {
                  onSuccess: () => {
                    onClose();
                    toast.success(exercise.isActive ? 'Exercise archived. Its history is kept.' : 'Exercise restored.');
                  },
                },
              )
            }
          >
            {exercise.isActive ? 'Archive exercise' : 'Restore exercise'}
          </Button>
          {used ? (
            <p className="text-[14px] text-ink-2">Used in a plan or a workout, so it can be archived but not deleted.</p>
          ) : (
            <Button
              variant="ghost"
              className="justify-start text-danger"
              onClick={() => {
                onClose();
                setConfirmDelete(true);
              }}
            >
              Delete exercise
            </Button>
          )}
        </div>
      </Dialog>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() =>
          remove.mutate(exercise.id, {
            onSuccess: () => {
              toast.success('Exercise deleted.');
              onDeleted?.();
            },
          })
        }
        pending={remove.isPending}
        title={`Delete ${exercise.name}?`}
        description="It is not used by any plan or workout, so nothing else changes."
        confirmLabel="Delete exercise"
        tone="danger"
      />
    </>
  );
}
