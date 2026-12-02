'use client';

import type { SettingField } from '@levuche/ui';
import { useId } from 'react';
import {
  FieldRow,
  asText,
  control,
  describedBy,
  fallbackOf,
  type ControlProps,
} from './parts';

type NumberField = Extract<SettingField, { type: 'number' }>;

/** A number, with its unit after the box ("px", "seconds"). */
export function NumberControl({
  field,
  value,
  onChange,
  disabled,
}: ControlProps) {
  const id = useId();
  const number = field as NumberField;
  return (
    <FieldRow id={id} field={field} labelFor={id}>
      <div className="flex items-center gap-2">
        <input
          id={id}
          type="number"
          className={`${control} max-w-32`}
          min={number.min}
          max={number.max}
          step={number.step}
          value={asText(value ?? fallbackOf(field))}
          disabled={disabled}
          aria-describedby={describedBy(id, field)}
          onChange={(e) =>
            onChange(e.target.value === '' ? undefined : Number(e.target.value))
          }
        />
        {number.unit ? (
          <span className="text-lv-text-2">{number.unit}</span>
        ) : null}
      </div>
    </FieldRow>
  );
}
