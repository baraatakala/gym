import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cx } from '@/lib/cx';

export const controlClass =
  'w-full rounded-[10px] border border-line-strong bg-surface px-3 text-[16px] text-ink outline-none transition-[border-color,box-shadow] focus:border-ink focus:ring-2 focus:ring-ink/15 disabled:opacity-60 aria-[invalid=true]:border-danger';

interface FieldShellProps {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  id: string;
  children: ReactNode;
  className?: string;
}

function FieldShell({ label, hint, error, id, children, className }: FieldShellProps) {
  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-[14px] font-semibold text-ink">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-[14px] text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-[14px] text-ink-2">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

const describedBy = (id: string, error?: string | null, hint?: ReactNode) => (error ? `${id}-error` : hint ? `${id}-hint` : undefined);

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  fieldClassName?: string;
}

export function TextField({ label, hint, error, fieldClassName, className, ...rest }: TextFieldProps) {
  const id = useId();
  return (
    <FieldShell label={label} hint={hint} error={error} id={id} className={fieldClassName}>
      <input
        id={id}
        className={cx(controlClass, 'h-11', className)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, error, hint)}
        {...rest}
      />
    </FieldShell>
  );
}

interface TextAreaFieldProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  fieldClassName?: string;
}

export function TextAreaField({ label, hint, error, fieldClassName, className, rows = 3, ...rest }: TextAreaFieldProps) {
  const id = useId();
  return (
    <FieldShell label={label} hint={hint} error={error} id={id} className={fieldClassName}>
      <textarea
        id={id}
        rows={rows}
        className={cx(controlClass, 'py-2.5 leading-normal', className)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, error, hint)}
        {...rest}
      />
    </FieldShell>
  );
}

interface SelectFieldProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'> {
  label: ReactNode;
  hint?: ReactNode;
  fieldClassName?: string;
}

export function SelectField({ label, hint, fieldClassName, className, children, ...rest }: SelectFieldProps) {
  const id = useId();
  return (
    <FieldShell label={label} hint={hint} id={id} className={fieldClassName}>
      <select id={id} className={cx(controlClass, 'h-11 pr-8', className)} aria-describedby={describedBy(id, null, hint)} {...rest}>
        {children}
      </select>
    </FieldShell>
  );
}

interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'id'> {
  label: ReactNode;
  hint?: ReactNode;
}

export function Checkbox({ label, hint, className, ...rest }: CheckboxProps) {
  const id = useId();
  return (
    <div className={cx('flex items-start gap-3', className)}>
      <input id={id} type="checkbox" className="mt-0.5 size-5 shrink-0 accent-ink" aria-describedby={hint ? `${id}-hint` : undefined} {...rest} />
      <div className="flex flex-col">
        <label htmlFor={id} className="text-[15px] font-medium leading-snug">
          {label}
        </label>
        {hint && (
          <span id={`${id}-hint`} className="text-[14px] text-ink-2">
            {hint}
          </span>
        )}
      </div>
    </div>
  );
}

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (value: T) => void;
  /** Show the label visually (it is always available to screen readers). */
  showLabel?: boolean;
  className?: string;
}

/** A row of mutually exclusive choices (radio group semantics). */
export function Segmented<T extends string>({ label, value, options, onChange, showLabel = false, className }: SegmentedProps<T>) {
  const name = useId();
  return (
    <fieldset className={cx('flex flex-col gap-1.5', className)}>
      <legend className={showLabel ? 'mb-1.5 text-[14px] font-semibold' : 'sr-only'}>{label}</legend>
      <div className="inline-flex w-full flex-wrap gap-1 rounded-xl bg-sunken p-1 sm:w-auto">
        {options.map((o) => (
          <label
            key={o.value}
            className={cx(
              'relative flex h-11 flex-1 items-center justify-center rounded-lg px-3 text-[14px] font-semibold whitespace-nowrap transition-colors has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-[var(--focus)] sm:flex-none',
              o.value === value ? 'bg-surface text-ink shadow-sm' : 'text-ink-2 hover:text-ink',
            )}
          >
            <input type="radio" name={name} value={o.value} checked={o.value === value} onChange={() => onChange(o.value)} className="sr-only" />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
