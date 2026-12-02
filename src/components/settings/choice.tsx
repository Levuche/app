'use client';

import type { ChoiceValue, SettingField } from '@levuche/ui';
import { useId } from 'react';
import { choiceControl, offersAuto, optionName } from '@/lib/choice-control';
import { OptionIcon } from './option-icons';
import {
  FieldRow,
  control,
  describedBy,
  fallbackOf,
  partIds,
  type ControlProps,
} from './parts';
import { Segments, type Segment } from './segments';
import { InPageColours, swatchOf } from './swatch-theme';

type ChoiceField = Extract<SettingField, { type: 'choice' }>;

/** The key a choice's empty option (no value: "Auto") has. */
const AUTO = 'auto-unset';

/**
 * One of a few options, drawn as choice-control.ts decides (#176): a row
 * of buttons with their names, a row of small drawings, a row of colour
 * swatches, or the browser's list for many or long options. The value
 * saved is the option itself; the controls key options by their place, so
 * numbers and words both work. A field with no default offers Auto first
 * (`unsetLabel` names it), which leaves the setting out.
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
  const kind = choiceControl(choice);
  if (kind === 'many')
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
  const pick = (key: string) =>
    onChange(key === AUTO ? undefined : choice.options[Number(key)]);

  if (kind === 'select')
    return (
      <FieldRow id={id} field={field} labelFor={id}>
        <select
          id={id}
          className={control}
          value={index < 0 ? '' : String(index)}
          disabled={disabled}
          aria-describedby={describedBy(id, field)}
          onChange={(e) => pick(e.target.value === '' ? AUTO : e.target.value)}
        >
          {fallback === undefined ? (
            <option value="">{unsetLabel}</option>
          ) : null}
          {choice.options.map((option, i) => (
            <option key={String(option)} value={String(i)}>
              {optionName(choice, option)}
            </option>
          ))}
        </select>
      </FieldRow>
    );

  const segments: Segment[] = [
    ...(offersAuto(choice)
      ? [{ key: AUTO, name: 'Auto', title: unsetLabel }]
      : []),
    ...choice.options.map((option, i) => {
      const name = optionName(choice, option);
      return {
        key: String(i),
        name,
        ...(kind === 'icons'
          ? {
              picture: <OptionIcon name={field.name} option={String(option)} />,
            }
          : {}),
        ...(kind === 'swatches'
          ? { swatch: swatchOf(field.name, String(option)) }
          : {}),
      };
    }),
  ].map((segment) =>
    // Auto shows its word in a row of drawings or swatches.
    segment.key === AUTO && kind !== 'segments'
      ? { ...segment, picture: <span className="px-1">Auto</span> }
      : segment
  );
  const row = (
    <Segments
      labelledBy={partIds(id).label}
      describedBy={describedBy(id, field)}
      kind={
        kind === 'swatches'
          ? 'swatches'
          : kind === 'icons'
            ? 'pictures'
            : 'words'
      }
      segments={segments}
      picked={
        index < 0 ? (offersAuto(choice) ? AUTO : undefined) : String(index)
      }
      onPick={pick}
      disabled={disabled}
    />
  );
  return (
    <FieldRow id={id} field={field}>
      {kind === 'swatches' ? <InPageColours>{row}</InPageColours> : row}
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
