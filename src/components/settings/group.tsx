'use client';

import type { SettingField } from '@levuche/ui';
import { useContext, useId, useState } from 'react';
import { ChevronDownIcon } from '@/components/app-icons';
import { useSay } from '@/components/app-words';
import { askedInside } from '@/lib/edit-paths';
import { groupSummary } from '@/lib/list-summary';
import { WhileOpen } from '../while-open';
import { SettingsFields } from '../settings-fields';
import { AskedSetting } from './asked';
import { describedBy, partIds, type ControlProps } from './parts';

type GroupField = Extract<SettingField, { type: 'group' }>;
type Values = Record<string, unknown>;

/**
 * A few settings that belong together (a contact card), folded to one row
 * (#181): the group's name and what's set ("Asha Rao · 2 more set", or
 * "Not set"), which opens its settings under it. A native <details>, like
 * a list item, and a part picked on the page opens it (AskedSetting). Its
 * settings are drawn only once it's open. An empty group is left out of the
 * saved settings.
 */
export function GroupControl({
  field,
  value,
  onChange,
  disabled,
  path,
}: ControlProps) {
  const say = useSay();
  const id = useId();
  const ids = partIds(id);
  const group = field as GroupField;
  const [open, setOpen] = useState(false);
  // A part picked on the page opens the group around its setting, in the
  // same drawing, so the editor finds the setting's box.
  const asked = useContext(AskedSetting);
  const [answered, setAnswered] = useState<typeof asked>(null);
  if (asked !== answered) {
    setAnswered(asked);
    if (askedInside(path, asked?.path)) setOpen(true);
  }
  return (
    <details
      open={open}
      className="border-lv-line rounded-app-md border"
      onToggle={(e) => {
        // Opened by the browser itself, as before the script has loaded.
        if (e.currentTarget.open !== open) setOpen(e.currentTarget.open);
      }}
    >
      <summary
        className="hover:bg-lv-line-strong/10 flex min-h-14 cursor-pointer list-none items-center gap-3 px-3 py-1.5 transition-colors motion-reduce:transition-none [&::-webkit-details-marker]:hidden"
        onClick={(e) => {
          e.preventDefault();
          setOpen((was) => !was);
        }}
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span id={ids.label} className="font-semibold">
            {field.label}
          </span>
          <span className="text-lv-text-2 text-app-small truncate">
            {groupSummary(group.fields, value, say)}
          </span>
        </span>
        <ChevronDownIcon
          size={18}
          aria-hidden
          className={`text-lv-text-2 shrink-0 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
        />
      </summary>
      <div
        role="group"
        aria-labelledby={ids.label}
        aria-describedby={describedBy(id, field)}
        className="flex flex-col gap-3 px-3 pt-1 pb-3"
      >
        <WhileOpen open={open}>
          {field.help ? (
            <p id={ids.help} className="text-lv-text-2 text-app-small m-0">
              {field.help}
            </p>
          ) : null}
          <SettingsFields
            fields={group.fields}
            values={
              typeof value === 'object' && value !== null
                ? (value as Values)
                : {}
            }
            disabled={disabled}
            path={`${path}.`}
            onChange={(next) =>
              onChange(Object.keys(next).length ? next : undefined)
            }
          />
        </WhileOpen>
      </div>
    </details>
  );
}
