import { useId } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { ExerciseKind } from '@/data/types';
import { cx } from '@/lib/cx';
import { stepValue, type SetDraft, type TargetDraft } from '@/lib/setInput';

interface StepperProps {
  label: string;
  unit?: string;
  value: string;
  onChange: (value: string) => void;
  step: number;
  min: number;
  decimals: boolean;
  disabled?: boolean;
  onEnter?: () => void;
}

/** A large number field with −/+ buttons: most changes need a tap, not a keyboard. */
export function Stepper({ label, unit, value, onChange, step, min, decimals, disabled, onEnter }: StepperProps) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-[13px] font-semibold text-ink-2">
        {label}
        {unit && <span className="sr-only"> in {unit}</span>}
      </label>
      <div
        className={cx(
          'grid h-14 grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] overflow-hidden rounded-[10px] border border-line-strong bg-surface',
          'focus-within:border-ink focus-within:ring-2 focus-within:ring-ink/15',
          disabled && 'opacity-50',
        )}
      >
        <button
          type="button"
          className="flex items-center justify-center text-ink hover:bg-sunken disabled:cursor-not-allowed"
          aria-label={`${label}: minus ${step}`}
          disabled={disabled}
          onClick={() => onChange(stepValue(value, -step, min))}
        >
          <Minus className="size-5" aria-hidden />
        </button>
        <input
          id={id}
          className="num w-full min-w-0 bg-transparent text-center text-[28px] outline-none disabled:cursor-not-allowed"
          inputMode={decimals ? 'decimal' : 'numeric'}
          enterKeyHint="done"
          autoComplete="off"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && onEnter) {
              e.preventDefault();
              onEnter();
            }
          }}
        />
        <button
          type="button"
          className="flex items-center justify-center text-ink hover:bg-sunken disabled:cursor-not-allowed"
          aria-label={`${label}: plus ${step}`}
          disabled={disabled}
          onClick={() => onChange(stepValue(value, step, min))}
        >
          <Plus className="size-5" aria-hidden />
        </button>
      </div>
    </div>
  );
}

interface SetInputsProps {
  kind: ExerciseKind;
  isBodyweight: boolean;
  draft: SetDraft;
  onChange: (patch: Partial<SetDraft>) => void;
  disabled?: boolean;
  onEnter?: () => void;
}

/** The inputs one set needs: weight and reps (strength), a time (timed), or a time, speed, incline and distance (cardio). */
export function SetInputs({ kind, isBodyweight, draft, onChange, disabled, onEnter }: SetInputsProps) {
  const shared = { disabled, onEnter };
  if (kind === 'strength') {
    return (
      <div className="grid grid-cols-2 gap-3">
        <Stepper
          label={isBodyweight ? 'Added weight, kg' : 'Weight, kg'}
          unit="kilograms"
          value={draft.weight}
          onChange={(weight) => onChange({ weight })}
          step={2.5}
          min={0}
          decimals
          {...shared}
        />
        <Stepper label="Reps" value={draft.reps} onChange={(reps) => onChange({ reps })} step={1} min={1} decimals={false} {...shared} />
      </div>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-3">
      <Stepper label="Minutes" value={draft.minutes} onChange={(minutes) => onChange({ minutes })} step={1} min={0} decimals={false} {...shared} />
      <Stepper label="Seconds" value={draft.seconds} onChange={(seconds) => onChange({ seconds })} step={5} min={0} decimals={false} {...shared} />
      {kind === 'cardio' && (
        <>
          <Stepper
            label="Speed, km/h (optional)"
            unit="kilometres per hour"
            value={draft.speed}
            onChange={(speed) => onChange({ speed })}
            step={0.5}
            min={0}
            decimals
            {...shared}
          />
          <Stepper
            label="Incline, % (optional)"
            unit="percent"
            value={draft.incline}
            onChange={(incline) => onChange({ incline })}
            step={0.5}
            min={0}
            decimals
            {...shared}
          />
          <Stepper
            label="Distance, km (optional)"
            unit="kilometres"
            value={draft.distance}
            onChange={(distance) => onChange({ distance })}
            step={0.1}
            min={0}
            decimals
            {...shared}
          />
        </>
      )}
    </div>
  );
}

/** What a plan asks of a cardio exercise: a time, speed and incline, each optional. */
export function CardioTargetInputs({ draft, onChange }: { draft: TargetDraft; onChange: (patch: Partial<TargetDraft>) => void }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <Stepper label="Time, min" unit="minutes" value={draft.minutes} onChange={(minutes) => onChange({ minutes })} step={5} min={0} decimals={false} />
      <Stepper label="Speed, km/h" unit="kilometres per hour" value={draft.speed} onChange={(speed) => onChange({ speed })} step={0.5} min={0} decimals />
      <Stepper label="Incline, %" unit="percent" value={draft.incline} onChange={(incline) => onChange({ incline })} step={0.5} min={0} decimals />
    </div>
  );
}
