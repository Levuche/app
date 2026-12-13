'use client';

import { useId } from 'react';
import { FieldRow, describedBy, fallbackOf, type ControlProps } from './parts';

/**
 * On or off (#177): a switch at the end of its row. The row's label names
 * it and, being its <label>, switches it too.
 */
export function ToggleControl({
  field,
  value,
  onChange,
  disabled,
}: ControlProps) {
  const id = useId();
  const on = Boolean(value ?? fallbackOf(field));
  return (
    <FieldRow id={id} field={field} labelFor={id} layout="end">
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={on}
        aria-describedby={describedBy(id, field)}
        disabled={disabled}
        className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border p-0 transition-colors motion-reduce:transition-none ${
          on
            ? 'bg-lv-primary border-lv-primary'
            : 'bg-lv-surface-2 border-lv-line-strong hover:border-lv-link'
        }`}
        onClick={() => onChange(!on)}
      >
        <span
          aria-hidden
          className={`bg-lv-surface shadow-app-sm size-5 rounded-full transition-transform motion-reduce:transition-none ${
            on ? 'translate-x-[1.375rem]' : 'translate-x-0.5'
          }`}
        />
      </button>
    </FieldRow>
  );
}
