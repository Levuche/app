'use client';

import type { ChoiceValue, SettingField } from '@levuche/ui';
import { useId, type ReactNode } from 'react';
import {
  CheckIcon,
  ComputerIcon,
  PhoneIcon,
  TabletIcon,
} from '@/components/app-icons';
import { useSay } from '@/components/app-words';
import { choiceControl, offersAuto, optionName } from '@/lib/choice-control';
import { hasOptionIcon, OptionIcon } from './option-icons';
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
  unsetLabel,
}: ControlProps) {
  const say = useSay();
  const unset = unsetLabel ?? say('Not set');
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
          {fallback === undefined ? <option value="">{unset}</option> : null}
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
      ? [{ key: AUTO, name: say('Auto'), title: unset }]
      : []),
    ...choice.options.map((option, i) => {
      const name = optionName(choice, option);
      return {
        key: String(i),
        name,
        // A tile without a drawing shows its option's name.
        ...(kind === 'icons' && hasOptionIcon(field.name, String(option))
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
      ? { ...segment, picture: <span className="px-1">{say('Auto')}</span> }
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

/** Pictures for the options of a choice of several, where they help. */
const CHIP_ICONS: Record<string, Record<string, ReactNode>> = {
  hideOn: {
    phone: <PhoneIcon size={16} />,
    tablet: <TabletIcon size={16} />,
    desktop: <ComputerIcon size={16} />,
  },
};

/**
 * Any of a few options (#177): chips in one wrapping row, each pressed or
 * not. Nothing picked leaves the setting out.
 */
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
        className="flex flex-wrap gap-1.5"
      >
        {field.options.map((option) => {
          const on = picked.includes(option);
          return (
            <button
              key={String(option)}
              type="button"
              aria-pressed={on}
              disabled={disabled}
              data-option={String(option)}
              className={`text-app-small inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 font-[inherit] font-semibold transition-colors motion-reduce:transition-none ${
                on
                  ? 'bg-lv-primary text-lv-on-primary border-lv-primary'
                  : 'border-lv-line-strong bg-lv-surface text-lv-text hover:border-lv-link'
              }`}
              onClick={() => {
                const next = field.options.filter((o) =>
                  o === option ? !on : picked.includes(o)
                );
                onChange(next.length ? next : undefined);
              }}
            >
              {on ? (
                <CheckIcon size={16} />
              ) : (
                (CHIP_ICONS[field.name]?.[String(option)] ?? null)
              )}
              {optionName(field, option)}
            </button>
          );
        })}
      </div>
    </FieldRow>
  );
}
