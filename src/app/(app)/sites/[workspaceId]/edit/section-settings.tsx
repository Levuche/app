'use client';

import type { SettingField } from '@levuche/ui';
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { useSay } from '@/components/app-words';
import { SettingsFields } from '@/components/settings-fields';
import { RichText } from '@/components/settings/long-text';
import { FieldRule } from '@/components/settings/parts';
import { SettingNote, type NoteFor } from '@/components/settings/setting-note';
import { whenIdle } from '@/lib/when-idle';
import { sayFields } from '@/lib/app-words/fields';
import { PANEL_LABELS, splitByPanel, type Panel } from '@/lib/setting-panels';

type Values = Record<string, unknown>;

const noProblem = () => null;
const noNote: NoteFor = () => null;

/**
 * An open section's settings, in tabs (#175): Content (what it shows),
 * Style (how it looks, with the shared look) and More (screen-reader
 * words, how links open, Hide on). A tab with nothing on it isn't drawn,
 * and a section with one tab draws none. The editor keeps which tab is
 * open per section, so a part picked on the page can switch to its tab.
 * The tabs stick to the top of the window while a long tab scrolls under
 * them, and a focused setting scrolls clear of them (#182).
 */
export function SectionSettings({
  id,
  settings,
  look,
  values,
  disabled,
  panel,
  onPanel,
  onChange,
  fieldProblem = noProblem,
  settingNote = noNote,
  styleTop,
}: {
  /** The section's id, for the tabs' ids. */
  id: string;
  settings: readonly SettingField[];
  look: readonly SettingField[];
  values: Values;
  disabled?: boolean;
  /** The tab asked for; the first tab when it's missing or empty. */
  panel?: Panel;
  onPanel: (panel: Panel) => void;
  onChange: (values: Values) => void;
  /**
   * The section's own rule for a setting, by its path (#249): what's wrong
   * with a value, shown under its box once it's left.
   */
  fieldProblem?: (path: string, value: string) => string | null;
  /** A line under a setting, by its path, from the page around it (#755). */
  settingNote?: NoteFor;
  /** Drawn at the top of the Style tab: the style preset (#730). */
  styleTop?: ReactNode;
}) {
  const say = useSay();
  const tabs = splitByPanel(settings, look);
  const shown = tabs.find((tab) => tab.panel === panel) ?? tabs[0];
  const buttons = useRef<Partial<Record<Panel, HTMLButtonElement | null>>>({});
  // The rich text editor comes on its own once the screen has settled, so
  // a text, quote or FAQ section opened next needn't wait for it.
  useEffect(() => whenIdle(() => void RichText.load()), []);
  if (!shown) return null;

  // Their names in the person's language; what's saved doesn't change.
  const named = {
    settings: sayFields(shown.settings, say),
    look: sayFields(shown.look, say),
  };
  const fields = (
    <FieldRule.Provider value={fieldProblem}>
      <SettingNote.Provider value={settingNote}>
        {shown.panel === 'style' ? styleTop : null}
        {shown.settings.length ? (
          <SettingsFields
            fields={named.settings}
            values={values}
            disabled={disabled}
            onChange={onChange}
          />
        ) : null}
        {shown.look.length ? (
          <SettingsFields
            fields={named.look}
            values={values}
            disabled={disabled}
            unsetLabel={say('As the section has it')}
            onChange={onChange}
          />
        ) : null}
      </SettingNote.Provider>
    </FieldRule.Provider>
  );
  if (tabs.length < 2)
    return <div className="flex flex-col gap-3">{fields}</div>;

  const tabId = (panel: Panel) => `${id}-tab-${panel}`;
  // Arrow keys move along the tabs and open the one they land on.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const at = tabs.indexOf(shown);
    const to =
      event.key === 'ArrowRight'
        ? (at + 1) % tabs.length
        : event.key === 'ArrowLeft'
          ? (at - 1 + tabs.length) % tabs.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? tabs.length - 1
              : -1;
    if (to < 0) return;
    event.preventDefault();
    onPanel(tabs[to].panel);
    buttons.current[tabs[to].panel]?.focus();
  };

  return (
    <div className="flex flex-col gap-4">
      {/* The tabs stay in view while a long tab scrolls (#182). */}
      <div className="bg-lv-surface sticky top-0 z-10 -mx-4 -my-2 px-4 py-2">
        <div
          role="tablist"
          aria-label={say('Settings')}
          className="bg-lv-surface-2 rounded-app-md flex gap-1 p-1"
          onKeyDown={onKeyDown}
        >
          {tabs.map((tab) => {
            const selected = tab === shown;
            return (
              <button
                key={tab.panel}
                ref={(element) => void (buttons.current[tab.panel] = element)}
                id={tabId(tab.panel)}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`${id}-panel`}
                tabIndex={selected ? 0 : -1}
                className={`rounded-app-md min-h-10 flex-1 cursor-pointer px-3 font-[inherit] font-semibold transition-colors motion-reduce:transition-none ${
                  selected
                    ? 'bg-lv-surface text-lv-text shadow-app-sm'
                    : 'text-lv-text-2 hover:text-lv-link bg-transparent'
                }`}
                onClick={() => onPanel(tab.panel)}
              >
                {say(PANEL_LABELS[tab.panel])}
              </button>
            );
          })}
        </div>
      </div>
      <div
        id={`${id}-panel`}
        role="tabpanel"
        aria-labelledby={tabId(shown.panel)}
        className="flex flex-col gap-3 [&_*]:scroll-mt-20"
      >
        {fields}
      </div>
    </div>
  );
}
