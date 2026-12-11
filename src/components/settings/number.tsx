'use client';

import type { SettingField } from '@levuche/ui';
import { useId } from 'react';
import { slides } from '@/lib/number-slider';
import {
  FieldRow,
  asText,
  control,
  describedBy,
  fallbackOf,
  partIds,
  type ControlProps,
} from './parts';

type NumberField = Extract<SettingField, { type: 'number' }>;

/**
 * A number. With a range (Picture size, a turn's seconds), a slider and a
 * small box with the value, kept in step, so the range shows and a drag
 * changes the preview as it goes; the label names the slider. Without one,
 * a narrow box with its unit after it ("px", "seconds").
 */
export function NumberControl({
  field,
  value,
  onChange,
  disabled,
}: ControlProps) {
  const id = useId();
  const number = field as NumberField;
  const shown = value ?? fallbackOf(field);
  const typed = asText(shown);
  const set = (raw: string) => onChange(raw === '' ? undefined : Number(raw));
  const unit = number.unit ? (
    <span className="text-lv-text-2">{number.unit}</span>
  ) : null;

  if (!slides(field)) {
    return (
      <FieldRow id={id} field={field} labelFor={id}>
        <div className="flex items-center gap-2">
          <input
            id={id}
            type="number"
            className={`${control} max-w-28`}
            min={number.min}
            max={number.max}
            step={number.step}
            value={typed}
            disabled={disabled}
            aria-describedby={describedBy(id, field)}
            onChange={(e) => set(e.target.value)}
          />
          {unit}
        </div>
      </FieldRow>
    );
  }

  const min = number.min as number;
  const max = number.max as number;
  // An unset number with no default sits at the start of the slider; the
  // box stays empty, so nothing is saved until the creator moves it.
  const at = typeof shown === 'number' ? shown : min;
  return (
    <FieldRow id={id} field={field} labelFor={id}>
      <div className="min-h-app-control flex items-center gap-3">
        <input
          id={id}
          type="range"
          className="accent-lv-primary h-8 min-w-0 flex-1 cursor-pointer disabled:cursor-default"
          min={min}
          max={max}
          step={number.step ?? 1}
          value={at}
          disabled={disabled}
          aria-describedby={describedBy(id, field)}
          aria-valuetext={number.unit ? `${at} ${number.unit}` : undefined}
          onChange={(e) => set(e.target.value)}
        />
        <div className="flex shrink-0 items-center gap-1.5">
          <input
            type="number"
            // Not the field's own label, so the label names one control.
            aria-label="Exact value"
            aria-describedby={partIds(id).label}
            className={`${control} w-20 px-2 text-right tabular-nums`}
            min={min}
            max={max}
            step={number.step}
            value={typed}
            disabled={disabled}
            onChange={(e) => set(e.target.value)}
          />
          {unit}
        </div>
      </div>
    </FieldRow>
  );
}
