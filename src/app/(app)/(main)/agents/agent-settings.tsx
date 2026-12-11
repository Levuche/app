'use client';

import { useActionState } from 'react';
import {
  type AgentMode,
  GROUP_TEXT,
  type SettableGroup,
  SETTABLE_GROUPS,
} from '@/lib/agent/requests';
import { buttonClasses } from '@/lib/button';
import { saveAgentSettings } from './actions';

const CHOICES: { mode: AgentMode; label: string }[] = [
  { mode: 'ask', label: 'Ask me each time' },
  { mode: 'allow', label: 'Allow without asking' },
];

/**
 * What agents may do without asking, one choice per group of actions, and
 * buying, which always asks. One Save for all of them.
 */
export function AgentSettings({
  settings,
}: {
  settings: Record<SettableGroup, AgentMode>;
}) {
  const [saved, save, saving] = useActionState(saveAgentSettings, null);
  return (
    <form action={save} data-agent-settings className="flex flex-col gap-4">
      {SETTABLE_GROUPS.map((group) => (
        <fieldset
          key={group}
          data-group={group}
          className="bg-lv-card border-lv-border rounded-card p-card m-0 flex flex-col gap-3 border-2"
        >
          <legend className="text-lead float-left m-0 w-full p-0 font-semibold">
            {GROUP_TEXT[group].name}
          </legend>
          <p className="text-lv-text-2 m-0">{GROUP_TEXT[group].covers}</p>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {CHOICES.map(({ mode, label }) => (
              <label
                key={mode}
                className="min-h-control flex cursor-pointer items-center gap-2"
              >
                <input
                  type="radio"
                  name={group}
                  value={mode}
                  defaultChecked={settings[group] === mode}
                  className="size-5"
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <div
        data-group="billing"
        className="bg-lv-card border-lv-border rounded-card p-card flex flex-col gap-1 border-2"
      >
        <p className="text-lead m-0 font-semibold">{GROUP_TEXT.billing.name}</p>
        <p className="text-lv-text-2 m-0">{GROUP_TEXT.billing.covers}</p>
        <p className="text-small m-0 font-bold">Always asks</p>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={saving}
          className={buttonClasses('primary')}
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
        <p
          role="status"
          data-agent-settings-status
          className={`text-small m-0 empty:hidden ${saved?.ok === false ? 'text-lv-danger' : ''}`}
        >
          {saved?.message ?? ''}
        </p>
      </div>
    </form>
  );
}
