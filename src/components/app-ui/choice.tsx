'use client';

import {
  useEffect,
  useRef,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';
import { cn } from '@levuche/kit';

/*
 * Checkbox, radio and switch (app#840): 16 px boxes and a 32 by 18 switch,
 * with the whole label as the place to tap (44 px tall on touch).
 * - Checkbox: options on their own, or saved with a Save button
 * - Radio: one of 2 to 5 options worth reading
 * - Switch: takes effect the moment it's flipped; never in a form with Save
 */
type ChoiceProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  label: ReactNode;
  /** A line under the label, as the reason it's disabled. */
  hint?: ReactNode;
};

const row =
  'font-app text-app-body text-lv-text inline-flex cursor-pointer items-start gap-2 has-disabled:cursor-not-allowed pointer-coarse:min-h-11 pointer-coarse:items-center';
const ring =
  'peer-focus-visible:outline-lv-focus peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2';

function Words({ label, hint }: { label: ReactNode; hint?: ReactNode }) {
  return (
    <span className="min-w-0">
      {label}
      {hint ? (
        <small className="text-app-small text-lv-text-3 block">{hint}</small>
      ) : null}
    </span>
  );
}

export function Checkbox({
  label,
  hint,
  indeterminate = false,
  className,
  ...input
}: ChoiceProps & { indeterminate?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <label className={cn(row, className)}>
      <input ref={ref} type="checkbox" className="peer sr-only" {...input} />
      <span
        aria-hidden
        className={cn(
          'border-lv-line-strong bg-lv-surface rounded-app-xs text-lv-on-primary peer-checked:border-lv-primary peer-checked:bg-lv-primary peer-indeterminate:border-lv-primary peer-indeterminate:bg-lv-primary mt-0.5 grid size-4 shrink-0 place-items-center border transition-colors duration-(--lv-duration-fast) peer-disabled:opacity-45 pointer-coarse:mt-0 peer-checked:[&>.on]:block peer-indeterminate:[&>.on]:hidden! peer-indeterminate:[&>.some]:block [&>svg]:hidden',
          ring
        )}
      >
        <svg
          viewBox="0 0 16 16"
          className="on size-3 fill-none stroke-current [stroke-width:2.25] [stroke-linecap:round] [stroke-linejoin:round]"
        >
          <path d="M3.5 8.5l3 3 6-7" />
        </svg>
        <svg
          viewBox="0 0 16 16"
          className="some size-3 fill-none stroke-current [stroke-width:2.25] [stroke-linecap:round]"
        >
          <path d="M4 8h8" />
        </svg>
      </span>
      <Words label={label} hint={hint} />
    </label>
  );
}

export function Radio({ label, hint, className, ...input }: ChoiceProps) {
  return (
    <label className={cn(row, className)}>
      <input type="radio" className="peer sr-only" {...input} />
      <span
        aria-hidden
        className={cn(
          'border-lv-line-strong bg-lv-surface peer-checked:border-lv-primary peer-checked:bg-lv-primary peer-checked:after:bg-lv-on-primary mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border transition-colors duration-(--lv-duration-fast) peer-disabled:opacity-45 after:size-1.5 after:rounded-full after:bg-transparent pointer-coarse:mt-0',
          ring
        )}
      />
      <Words label={label} hint={hint} />
    </label>
  );
}

/** A switch: on or off at once. Show a toast if saving it fails. */
export function Switch({ label, hint, className, ...input }: ChoiceProps) {
  return (
    <label className={cn(row, 'items-center', className)}>
      <input
        type="checkbox"
        role="switch"
        className="peer sr-only"
        {...input}
      />
      <span
        aria-hidden
        className={cn(
          'bg-lv-line-strong peer-checked:bg-lv-primary after:bg-lv-surface after:shadow-app-xs after:ease-app-out relative h-[18px] w-8 shrink-0 rounded-full transition-colors duration-(--lv-duration-fast) peer-disabled:opacity-45 after:absolute after:top-0.5 after:left-0.5 after:size-3.5 after:rounded-full after:transition-transform after:duration-(--lv-duration-base) peer-checked:after:translate-x-3.5 motion-reduce:after:transition-none',
          ring
        )}
      />
      <Words label={label} hint={hint} />
    </label>
  );
}
