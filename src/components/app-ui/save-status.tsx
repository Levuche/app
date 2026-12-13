'use client';

import { useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@levuche/kit';

export type SaveState = 'saved' | 'saving' | 'error';

const words: Record<SaveState, string> = {
  saved: 'Saved',
  saving: 'Saving…',
  error: 'Couldn’t save',
};

/**
 * Where a screen's edits stand (app#842): Saved, Saving… or Couldn't
 * save, with a dot, in a slot of fixed width so nothing beside it moves.
 * A failed save also shows an error toast with Retry; this line only says
 * where things stand. `message` replaces the words when a screen has its
 * own (a teammate's change it refused).
 */
export function SaveStatus({
  state,
  message,
  className,
}: {
  state: SaveState;
  message?: string;
  className?: string;
}) {
  return (
    <p
      role="status"
      data-save-status={state}
      className={cn(
        'font-app text-app-small m-0 flex min-w-[10ch] items-center justify-end gap-1.5 whitespace-nowrap',
        state === 'error' ? 'text-lv-danger font-medium' : 'text-lv-text-3',
        className
      )}
    >
      <span
        aria-hidden
        className={cn(
          'size-1.5 shrink-0 rounded-full',
          state === 'saved'
            ? 'bg-lv-success'
            : state === 'saving'
              ? 'bg-lv-text-3 motion-safe:animate-pulse'
              : 'bg-lv-danger'
        )}
      />
      {message ?? words[state]}
    </p>
  );
}

const noChange = () => () => {};

/**
 * Puts a screen's SaveStatus in the app shell's top bar, in the slot that
 * keeps Publish from moving, from 768 px where the top bar has room. On a
 * phone the screen shows it in its own place.
 */
export function SaveSlot(props: Parameters<typeof SaveStatus>[0]) {
  const slot = useSyncExternalStore(
    noChange,
    () => document.querySelector<HTMLElement>('[data-save-slot]'),
    () => null
  );
  return slot ? createPortal(<SaveStatus {...props} />, slot) : null;
}
