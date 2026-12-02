'use client';

import { useId } from 'react';
import { FieldRow, describedBy, fallbackOf, type ControlProps } from './parts';

/** On or off: a checkbox beside its label. */
export function ToggleControl({
  field,
  value,
  onChange,
  disabled,
}: ControlProps) {
  const id = useId();
  return (
    <FieldRow id={id} field={field} labelFor={id}>
      <input
        id={id}
        type="checkbox"
        className="accent-lv-primary size-5"
        checked={Boolean(value ?? fallbackOf(field))}
        disabled={disabled}
        aria-describedby={describedBy(id, field)}
        onChange={(e) => onChange(e.target.checked)}
      />
    </FieldRow>
  );
}
