'use client';

import type { ChoiceValue, SettingField } from '@levuche/ui';
import { useId } from 'react';
import {
  FieldRow,
  control,
  describedBy,
  fallbackOf,
  partIds,
  type ControlProps,
} from './parts';

type ChoiceField = Extract<SettingField, { type: 'choice' }>;

/** An option's name: its label when the field gives one. */
export const optionName = (field: ChoiceField, option: ChoiceValue) =>
  field.optionLabels?.[String(option)] ?? String(option);

/**
 * One of a few options. The value saved is the option itself; the select's
 * own values are the options' places, so numbers and words both work. A
 * field with no default offers an empty choice first (`unsetLabel`), which
 * leaves the setting out.
 */
export function ChoiceControl({
  field,
  value,
  onChange,
  disabled,
  unsetLabel = 'Not set',
}: ControlProps) {
  const id = useId();
  const choice = field as ChoiceField;
  if (choice.multiple)
    return (
      <ManyChoice
        field={choice}
        value={value}
        onChange={onChange}
        disabled={disabled}
      />
    );
  const fallback = fallbackOf(field);
  const current =
    value === undefined ? fallback : (value as ChoiceValue | undefined);
  const index = choice.options.findIndex((o) => o === current);
  return (
    <FieldRow id={id} field={field} labelFor={id}>
      <select
        id={id}
        className={control}
        value={index < 0 ? '' : String(index)}
        disabled={disabled}
        aria-describedby={describedBy(id, field)}
        onChange={(e) =>
          onChange(
            e.target.value === ''
              ? undefined
              : choice.options[Number(e.target.value)]
          )
        }
      >
        {fallback === undefined ? <option value="">{unsetLabel}</option> : null}
        {choice.options.map((option, i) => (
          <option key={String(option)} value={String(i)}>
            {optionName(choice, option)}
          </option>
        ))}
      </select>
    </FieldRow>
  );
}

/** Any of a few options, as checkboxes. Nothing picked leaves it out. */
function ManyChoice({
  field,
  value,
  onChange,
  disabled,
}: {
  field: ChoiceField;
  value: unknown;
  onChange: (value: unknown) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const fallback = fallbackOf(field);
  const picked: unknown[] = Array.isArray(value)
    ? value
    : Array.isArray(fallback)
      ? fallback
      : [];
  return (
    <FieldRow id={id} field={field}>
      <div
        role="group"
        aria-labelledby={partIds(id).label}
        aria-describedby={describedBy(id, field)}
        className="flex flex-wrap gap-x-4 gap-y-1"
      >
        {field.options.map((option) => (
          <label
            key={String(option)}
            className="flex min-h-8 items-center gap-2"
          >
            <input
              type="checkbox"
              className="accent-lv-primary size-5"
              checked={picked.includes(option)}
              disabled={disabled}
              onChange={(e) => {
                const next = field.options.filter((o) =>
                  o === option ? e.target.checked : picked.includes(o)
                );
                onChange(next.length ? next : undefined);
              }}
            />
            {optionName(field, option)}
          </label>
        ))}
      </div>
    </FieldRow>
  );
}
