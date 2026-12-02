'use client';

import { useId } from 'react';
import {
  FieldRow,
  asText,
  control,
  describedBy,
  fallbackOf,
  type ControlProps,
} from './parts';

/** A date and time, as the browser's own picker, beside its label. */
export function DateTimeControl({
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
        type="datetime-local"
        className={control}
        value={asText(value ?? fallbackOf(field)).slice(0, 16)}
        disabled={disabled}
        aria-describedby={describedBy(id, field)}
        onChange={(e) => onChange(e.target.value || undefined)}
      />
    </FieldRow>
  );
}
