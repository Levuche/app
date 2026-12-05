'use client';

import { useId } from 'react';
import { showsCount, textLimit } from '@/lib/field-limits';
import {
  FieldRow,
  LengthCount,
  asText,
  control,
  describedBy,
  describedByAll,
  fallbackOf,
  partIds,
  type ControlProps,
} from './parts';

/**
 * Words on several lines: the label above a box that starts two lines tall
 * and grows with its words (field-sizing), up to about eight lines. The
 * count shows near the box's limit (#261).
 */
export function LongTextControl({
  field,
  value,
  onChange,
  disabled,
}: ControlProps) {
  const id = useId();
  const typed = asText(value ?? fallbackOf(field));
  const limit = textLimit(field) ?? 5000;
  return (
    <FieldRow
      id={id}
      field={field}
      labelFor={id}
      layout="stacked"
      after={<LengthCount id={id} length={typed.length} limit={limit} />}
    >
      <textarea
        id={id}
        rows={2}
        className={`${control} field-sizing-content max-h-64 min-h-20 py-2`}
        value={typed}
        disabled={disabled}
        aria-describedby={describedByAll(
          describedBy(id, field),
          showsCount(typed.length, limit) && partIds(id).count
        )}
        maxLength={limit}
        onChange={(e) => onChange(e.target.value)}
      />
    </FieldRow>
  );
}
