'use client';

import type { SettingField } from '@levuche/ui';
import { createContext, useState, type ReactNode } from 'react';
import { cn } from '@levuche/kit';
import { fieldBox } from '@/components/app-ui/field';
import { HelpIcon } from '@/components/app-icons';
import { countWords, showsCount } from '@/lib/field-limits';
import { useSay } from '@/components/app-words';
import { Tip } from '@/components/app-ui/tooltip';

/*
 * The pieces every setting's control is drawn with: its row (the label
 * beside the control, or above it for long ones), its label, and its help
 * line behind a small Help button. One file per kind of control sits
 * beside this one; settings-fields.tsx picks which one draws a field.
 */

/**
 * The open section's own rule for a setting (#249, section-links.ts), by
 * the setting's path: what's wrong with this value, or null. A control
 * shows it under its row once the box is left.
 */
export const FieldRule = createContext<
  (path: string, value: string) => string | null
>(() => null);

/** What every control is given. */
export type ControlProps = {
  field: SettingField;
  value: unknown;
  onChange: (value: unknown) => void;
  disabled?: boolean;
  /** The empty choice of a field with no default, as "As the section has it". */
  unsetLabel?: string;
  /** The field's own path in the block's settings, as "links.0.label". */
  path: string;
  /** The values of the fields beside this one, as the panel has them. */
  siblings?: Record<string, unknown>;
  /**
   * Sets this field and some of the fields beside it at once, as a clip
   * and the still made from it (app#999).
   */
  onChangeWith?: (value: unknown, others: Record<string, unknown>) => void;
};

/**
 * The box every typed-in control shares: the app's field (app#840), 32 px
 * with a mouse, 44 px and 16 px text on touch so phones don't zoom.
 */
export const control = cn(fieldBox, 'min-h-app-control');

export const asText = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

/** The field's default, when its type has one. */
export const fallbackOf = (field: SettingField) =>
  'default' in field ? field.default : undefined;

/** The ids a control's parts share, from one useId(). */
export const partIds = (id: string) => ({
  help: `${id}-help`,
  label: `${id}-label`,
  error: `${id}-error`,
  count: `${id}-count`,
});

/** "(needed)" after the label of a field the section can't show without. */
function Needed({ field }: { field: SettingField }) {
  const say = useSay();
  return field.required ? (
    <span className="text-lv-text-2 font-normal"> {say('(needed)')}</span>
  ) : null;
}

/**
 * A setting's row. `inline` puts the label beside the control (from 20rem
 * of panel width; narrower, above it); `stacked` puts it above, for long
 * words, lists and groups. The help line sits under the row: always shown
 * for a needed field, otherwise behind the Help button beside the
 * label. Either way the control names it in aria-describedby, so a screen
 * reader reads it with the field.
 */
export function FieldRow({
  id,
  field,
  layout = 'inline',
  labelFor,
  children,
  after,
}: {
  /** From useId(): the help line is `${id}-help`, the label `${id}-label`. */
  id: string;
  field: SettingField;
  /** `end`: the label, then the control at the row's end (a switch). */
  layout?: 'inline' | 'stacked' | 'end';
  /** The control the label names; left out, the label is a plain span. */
  labelFor?: string;
  children: ReactNode;
  /** Lines under the row, as an upload's status or a link's error. */
  after?: ReactNode;
}) {
  const ids = partIds(id);
  const say = useSay();
  const [open, setOpen] = useState(false);
  const shown = Boolean(field.help) && (open || Boolean(field.required));
  const label = labelFor ? (
    <label id={ids.label} htmlFor={labelFor} className="font-semibold">
      {field.label}
      <Needed field={field} />
    </label>
  ) : (
    <span id={ids.label} className="font-semibold">
      {field.label}
      <Needed field={field} />
    </span>
  );
  return (
    <div
      data-row={layout}
      className={
        layout === 'inline'
          ? 'grid grid-cols-1 gap-1.5 @min-[22.5rem]:grid-cols-[7.5rem_minmax(0,1fr)] @min-[22.5rem]:items-center @min-[22.5rem]:gap-x-3'
          : layout === 'end'
            ? 'min-h-app-control grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5'
            : 'flex flex-col gap-1.5'
      }
    >
      <div className="flex min-w-0 items-center gap-1">
        {label}
        {field.help && !field.required ? (
          <Tip label={say('About {name}', { name: field.label.toLowerCase() })}>
            <button
              type="button"
              data-help
              // A toggle, not aria-expanded: the section's own button is
              // the one a section is found and opened by.
              aria-pressed={open}
              aria-controls={ids.help}
              // Named "Help", not "About …", so the field's label names only
              // the field (getByLabel and voice control find the box).
              aria-label={say('Help')}
              className="text-lv-text-2 hover:text-lv-link grid size-8 shrink-0 cursor-pointer place-items-center rounded-full bg-transparent transition-colors motion-reduce:transition-none"
              onClick={() => setOpen((was) => !was)}
            >
              <HelpIcon size={16} />
            </button>
          </Tip>
        ) : null}
      </div>
      <div className="min-w-0">{children}</div>
      {field.help ? (
        <p
          id={ids.help}
          hidden={!shown}
          className="text-lv-text-2 text-app-small col-span-full m-0"
        >
          {field.help}
        </p>
      ) : null}
      {after ? (
        <div className="col-span-full flex flex-col gap-1.5">{after}</div>
      ) : null}
    </div>
  );
}

/** What a control's aria-describedby names: its help line, when it has one. */
export const describedBy = (id: string, field: SettingField) =>
  field.help ? partIds(id).help : undefined;

/** Ids for aria-describedby, the ones that are set, or undefined. */
export const describedByAll = (...ids: (string | undefined | false)[]) =>
  ids.filter(Boolean).join(' ') || undefined;

/**
 * "285 of 300 characters" under a box from nine tenths of its limit
 * (#261), so a creator sees the end coming before the box stops taking
 * letters.
 */
export function LengthCount({
  id,
  length,
  limit,
  always = false,
}: {
  /** From useId(): the line is `${id}-count`. */
  id: string;
  length: number;
  limit: number;
  /** Show it from the first letter, as custom style does (#728). */
  always?: boolean;
}) {
  const say = useSay();
  return always || showsCount(length, limit) ? (
    <p id={partIds(id).count} className="text-lv-text-2 text-app-small m-0">
      {say('{count} of {limit} characters', {
        count: countWords(length),
        limit: countWords(limit),
      })}
    </p>
  ) : null;
}
