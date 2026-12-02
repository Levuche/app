'use client';

import type { SettingField } from '@levuche/ui';
import { useId } from 'react';
import { SettingsFields } from '../settings-fields';
import { describedBy, partIds, type ControlProps } from './parts';

type GroupField = Extract<SettingField, { type: 'group' }>;
type Values = Record<string, unknown>;

/**
 * A few settings that belong together (a button's words and link), drawn
 * inside one box under the group's name. An empty group is left out.
 */
export function GroupControl({
  field,
  value,
  onChange,
  disabled,
  path,
}: ControlProps) {
  const id = useId();
  const group = field as GroupField;
  return (
    <fieldset
      className="border-lv-border rounded-tile m-0 flex flex-col gap-3 border-2 p-3"
      aria-describedby={describedBy(id, field)}
    >
      <legend className="px-1 font-semibold">{field.label}</legend>
      {field.help ? (
        <p id={partIds(id).help} className="text-lv-text-2 text-small m-0">
          {field.help}
        </p>
      ) : null}
      <SettingsFields
        fields={group.fields}
        values={
          typeof value === 'object' && value !== null ? (value as Values) : {}
        }
        disabled={disabled}
        path={`${path}.`}
        onChange={(next) =>
          onChange(Object.keys(next).length ? next : undefined)
        }
      />
    </fieldset>
  );
}
