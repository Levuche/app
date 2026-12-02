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

/**
 * Words on several lines: the label above a box that starts two lines tall
 * and grows with its words (field-sizing), up to about eight lines.
 */
export function LongTextControl({
  field,
  value,
  onChange,
  disabled,
}: ControlProps) {
  const id = useId();
  return (
    <FieldRow id={id} field={field} labelFor={id} layout="stacked">
      <textarea
        id={id}
        rows={2}
        className={`${control} field-sizing-content max-h-64 min-h-20 py-2`}
        value={asText(value ?? fallbackOf(field))}
        disabled={disabled}
        aria-describedby={describedBy(id, field)}
        maxLength={5000}
        onChange={(e) => onChange(e.target.value)}
      />
    </FieldRow>
  );
}
