import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Plus } from 'lucide-react';
import { useStartWorkout } from '@/data/workouts';
import { Button } from './ui/Button';
import { Dialog } from './ui/Dialog';
import { TextField } from './ui/fields';

/** Starts a workout without a plan; exercises are added as you go. */
export function StartEmptyWorkout({ disabled }: { disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const start = useStartWorkout();
  const navigate = useNavigate();

  return (
    <>
      <Button icon={<Plus className="size-5" aria-hidden />} onClick={() => setOpen(true)} disabled={disabled}>
        Start an empty workout
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Start an empty workout"
        description="Add exercises as you go. Use this for days that don’t follow a plan."
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={start.isPending}
              onClick={() =>
                start.mutate(
                  { title: title.trim() || null },
                  {
                    onSuccess: (id) => {
                      setOpen(false);
                      navigate(`/workout/${id}`);
                    },
                  },
                )
              }
            >
              Start workout
            </Button>
          </>
        }
      >
        <TextField label="Name" placeholder="Quick workout" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
      </Dialog>
    </>
  );
}
