'use client';

import type { SettingField } from '@levuche/ui';
import { useId } from 'react';
import { buttonClasses } from '@/lib/button';
import { SettingControl, SettingsFields } from '../settings-fields';
import { describedBy, partIds, type ControlProps } from './parts';

type ListField = Extract<SettingField, { type: 'list' }>;
type Values = Record<string, unknown>;

/**
 * A list (links, questions, pictures): one card per item with its own
 * settings, Up and Remove, and Add under the list. Items with several
 * fields name each by its path ("links.0.label"); plain items ("tags.2")
 * are one box each.
 */
export function ListControl({
  field,
  value,
  onChange,
  disabled,
  path,
}: ControlProps) {
  const id = useId();
  const list = field as ListField;
  const items = Array.isArray(value) ? (value as unknown[]) : [];
  const itemLabel = list.itemLabel ?? 'Item';
  const full = list.max !== undefined && items.length >= list.max;
  const set = (next: unknown[]) => onChange(next);
  const blank = list.fields ? {} : '';
  return (
    <fieldset
      className="m-0 flex flex-col gap-3 border-0 p-0"
      aria-describedby={describedBy(id, field)}
    >
      <legend className="mb-1.5 p-0 font-semibold">
        {field.label}
        {field.required ? (
          <span className="text-lv-text-2 font-normal"> (needed)</span>
        ) : null}
      </legend>
      {field.help ? (
        <p id={partIds(id).help} className="text-lv-text-2 text-small m-0">
          {field.help}
        </p>
      ) : null}
      {items.length === 0 ? (
        <p className="text-lv-text-2 text-small m-0">None yet.</p>
      ) : null}
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {items.map((item, i) => (
          <li
            key={i}
            className="border-lv-border rounded-tile flex flex-col gap-3 border-2 p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">
                {itemLabel} {i + 1}
              </span>
              <span className="flex gap-1">
                <button
                  type="button"
                  className={buttonClasses('quiet', 'px-3')}
                  disabled={disabled || i === 0}
                  aria-label={`Move ${itemLabel.toLowerCase()} ${i + 1} up`}
                  onClick={() => {
                    const next = [...items];
                    [next[i - 1], next[i]] = [next[i], next[i - 1]];
                    set(next);
                  }}
                >
                  Up
                </button>
                <button
                  type="button"
                  className={buttonClasses('quiet', 'px-3')}
                  disabled={disabled}
                  aria-label={`Remove ${itemLabel.toLowerCase()} ${i + 1}`}
                  onClick={() => set(items.filter((_, j) => j !== i))}
                >
                  Remove
                </button>
              </span>
            </div>
            {list.fields ? (
              <SettingsFields
                fields={list.fields}
                values={
                  typeof item === 'object' && item !== null
                    ? (item as Values)
                    : {}
                }
                disabled={disabled}
                path={`${path}.${i}.`}
                onChange={(next) =>
                  set(items.map((old, j) => (j === i ? next : old)))
                }
              />
            ) : (
              <div data-setting={`${path}.${i}`} className="contents">
                <SettingControl
                  field={{
                    name: String(i),
                    label: `${itemLabel} ${i + 1}`,
                    type: list.of ?? 'text',
                  }}
                  value={item}
                  disabled={disabled}
                  path={`${path}.${i}`}
                  onChange={(next) =>
                    set(items.map((old, j) => (j === i ? next : old)))
                  }
                />
              </div>
            )}
          </li>
        ))}
      </ol>
      <button
        type="button"
        className={buttonClasses('outline', 'self-start')}
        disabled={disabled || full}
        onClick={() => set([...items, blank])}
      >
        Add {itemLabel.toLowerCase()}
      </button>
    </fieldset>
  );
}
