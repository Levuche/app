'use client';

import { useId, useState, type FormEvent } from 'react';
import { control } from '@/components/settings/parts';
import { buttonClasses } from '@/lib/button';
import {
  MAX_PRESET_NAME,
  presetNameProblem,
  sectionCount,
  type StylePreset,
} from '@/lib/style-presets';

type Mode = 'idle' | 'save' | 'rename' | 'copy' | 'delete';

/** A page this person may also edit, to copy a preset to. */
export interface CopyTarget {
  workspaceId: string;
  name: string;
}

/**
 * The top of an open section's Style tab (#730): which style preset the
 * section follows, the settings it sets its own way with a way back to the
 * preset's, and saving, updating, renaming, copying and deleting presets.
 * A viewer only reads which preset the section follows.
 */
export function StylePresetBar({
  presets,
  following,
  overridden,
  readOnly,
  onPick,
  onSave,
  onUpdate,
  onReset,
  onRename,
  onDelete,
  loadTargets,
  onCopy,
}: {
  /** The page's presets for this kind of section. */
  presets: readonly StylePreset[];
  /** The preset the section follows, or null. */
  following: StylePreset | null;
  /** The look settings it sets its own way: name and label. */
  overridden: readonly { name: string; label: string }[];
  readOnly?: boolean;
  onPick: (presetId: string | null) => Promise<boolean>;
  onSave: (name: string) => Promise<string | null>;
  onUpdate: () => Promise<boolean>;
  onReset: (name: string) => void;
  onRename: (name: string) => Promise<string | null>;
  onDelete: () => Promise<boolean>;
  loadTargets: () => Promise<CopyTarget[] | string>;
  onCopy: (workspaceId: string) => Promise<string>;
}) {
  const id = useId();
  const [mode, setMode] = useState<Mode>('idle');
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [targets, setTargets] = useState<CopyTarget[] | null>(null);
  const [target, setTarget] = useState('');

  const open = (next: Mode) => {
    setMode(next);
    setProblem(null);
    setNote(null);
    setName(next === 'rename' && following ? following.name : '');
  };
  const busyWhile = async <T,>(work: () => Promise<T>) => {
    setBusy(true);
    try {
      return await work();
    } finally {
      setBusy(false);
    }
  };

  if (readOnly)
    return following ? (
      <p data-style-preset className="text-app-small text-lv-text-2 m-0">
        Follows the saved look <strong>{following.name}</strong>.
      </p>
    ) : null;

  const others = following ? following.sections.length - 1 : 0;

  const submitName = async (event: FormEvent) => {
    event.preventDefault();
    const wrong = presetNameProblem(name);
    if (wrong) return setProblem(wrong);
    const error = await busyWhile(() =>
      mode === 'save' ? onSave(name.trim()) : onRename(name.trim())
    );
    if (error) return setProblem(error);
    setMode('idle');
    setNote(mode === 'save' ? `Saved as “${name.trim()}”.` : 'Renamed.');
  };

  const startCopy = async () => {
    open('copy');
    const found = await busyWhile(loadTargets);
    if (typeof found === 'string') return setProblem(found);
    setTargets(found);
    setTarget(found[0]?.workspaceId ?? '');
  };

  return (
    <section
      data-style-preset
      aria-labelledby={`${id}-title`}
      className="bg-lv-surface-2 rounded-app-md flex flex-col gap-3 p-3"
    >
      <div className="flex flex-col gap-1">
        <label
          id={`${id}-title`}
          htmlFor={`${id}-pick`}
          className="font-semibold"
        >
          Saved look
        </label>
        <select
          id={`${id}-pick`}
          className={control}
          value={following?.id ?? ''}
          disabled={busy}
          aria-describedby={`${id}-help`}
          onChange={(event) => {
            const value = event.target.value || null;
            setNote(null);
            void busyWhile(() => onPick(value));
          }}
        >
          <option value="">None: this section’s own style</option>
          {presets.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.name}
            </option>
          ))}
        </select>
        <p id={`${id}-help`} className="text-app-small text-lv-text-2 m-0">
          {following
            ? others > 0
              ? `${others === 1 ? '1 more section on this page follows' : `${others} more sections on this page follow`} it. A change to the saved look changes ${others === 1 ? 'it' : 'them'} too.`
              : 'No other section follows it yet.'
            : presets.length
              ? 'Pick one to give this section the same look as others.'
              : 'Save this section’s look to use it on other sections.'}
        </p>
      </div>

      {following && overridden.length ? (
        <div data-preset-overrides className="flex flex-col gap-2">
          <p className="text-app-small m-0 font-semibold">
            Changed on this section
          </p>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {overridden.map((one) => (
              <li
                key={one.name}
                className="text-app-small flex items-center justify-between gap-2"
              >
                <span>{one.label}</span>
                <button
                  type="button"
                  className={buttonClasses('quiet', 'px-3')}
                  onClick={() => onReset(one.name)}
                >
                  Use the saved look’s
                  <span className="sr-only"> {one.label}</span>
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className={buttonClasses('outline', 'self-start')}
            disabled={busy}
            onClick={() =>
              void busyWhile(async () => {
                if (await onUpdate())
                  setNote(
                    others > 0
                      ? `Updated “${following.name}” and ${sectionCount(others)}.`
                      : `Updated “${following.name}”.`
                  );
              })
            }
          >
            Update the saved look
          </button>
        </div>
      ) : null}

      {mode === 'save' || mode === 'rename' ? (
        <form className="flex flex-col gap-2" onSubmit={submitName}>
          <label htmlFor={`${id}-name`} className="font-semibold">
            {mode === 'save' ? 'Name this look' : 'New name'}
          </label>
          <input
            id={`${id}-name`}
            className={control}
            value={name}
            maxLength={MAX_PRESET_NAME}
            autoFocus
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? `${id}-problem` : undefined}
            placeholder="Like Orange card"
            onChange={(event) => setName(event.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <button type="submit" className={buttonClasses()} disabled={busy}>
              {mode === 'save' ? 'Save this look' : 'Rename'}
            </button>
            <button
              type="button"
              className={buttonClasses('quiet')}
              onClick={() => open('idle')}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      {mode === 'copy' ? (
        <div className="flex flex-col gap-2">
          {targets && targets.length ? (
            <>
              <label htmlFor={`${id}-copy`} className="font-semibold">
                Copy “{following?.name}” to
              </label>
              <select
                id={`${id}-copy`}
                className={control}
                value={target}
                onChange={(event) => setTarget(event.target.value)}
              >
                {targets.map((one) => (
                  <option key={one.workspaceId} value={one.workspaceId}>
                    {one.name}
                  </option>
                ))}
              </select>
              <p className="text-app-small text-lv-text-2 m-0">
                It becomes that page’s own saved look. Nothing on this page
                changes.
              </p>
            </>
          ) : targets ? (
            <p className="text-app-small m-0">
              You don’t edit any other page yet.
            </p>
          ) : (
            <p className="text-app-small text-lv-text-2 m-0">
              Finding your pages…
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {targets && targets.length ? (
              <button
                type="button"
                className={buttonClasses()}
                disabled={busy || !target}
                onClick={() =>
                  void busyWhile(async () => {
                    const said = await onCopy(target);
                    setMode('idle');
                    setNote(said);
                  })
                }
              >
                Copy
              </button>
            ) : null}
            <button
              type="button"
              className={buttonClasses('quiet')}
              onClick={() => open('idle')}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {mode === 'delete' && following ? (
        <div
          role="alertdialog"
          aria-labelledby={`${id}-delete`}
          className="flex flex-col gap-2"
        >
          <p id={`${id}-delete`} className="text-app-small m-0">
            Delete “{following.name}”? The{' '}
            {sectionCount(following.sections.length)} that follow it keep the
            look they have now.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={buttonClasses('danger')}
              disabled={busy}
              onClick={() =>
                void busyWhile(async () => {
                  if (await onDelete()) {
                    setMode('idle');
                    setNote('Deleted. Sections kept their look.');
                  }
                })
              }
            >
              Delete saved look
            </button>
            <button
              type="button"
              className={buttonClasses('quiet')}
              onClick={() => open('idle')}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {problem ? (
        <p
          id={`${id}-problem`}
          role="alert"
          className="text-app-small text-lv-danger m-0"
        >
          {problem}
        </p>
      ) : null}
      {note ? (
        <p role="status" className="text-app-small text-lv-text-2 m-0">
          {note}
        </p>
      ) : null}

      {mode === 'idle' ? (
        <div className="-mx-1 flex flex-wrap gap-1">
          <button
            type="button"
            className={buttonClasses('quiet', 'px-3')}
            onClick={() => open('save')}
          >
            Save this look to use again
          </button>
          {following ? (
            <>
              <button
                type="button"
                className={buttonClasses('quiet', 'px-3')}
                onClick={() => open('rename')}
              >
                Rename
              </button>
              <button
                type="button"
                className={buttonClasses('quiet', 'px-3')}
                onClick={() => void startCopy()}
              >
                Copy to another page
              </button>
              <button
                type="button"
                className={buttonClasses('quiet', 'hover:text-lv-danger px-3')}
                onClick={() => open('delete')}
              >
                Delete
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
