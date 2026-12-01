'use client';

import type { ReactNode, Ref } from 'react';
import { CloseIcon } from './app-icons';
import { IconButton } from './icon-button';

/**
 * A sheet: a native modal `<dialog>` that rises from the bottom of a phone
 * and sits in the middle of a larger screen. Open it with the ref's
 * `showModal()`. Escape, the Close button and a tap outside close it, and
 * the browser keeps the keyboard inside while it's open and gives it back
 * when it closes.
 */
export function Sheet({
  ref,
  id,
  title,
  children,
  onClose,
}: {
  ref: Ref<HTMLDialogElement>;
  id: string;
  title: string;
  children: ReactNode;
  onClose?: () => void;
}) {
  return (
    <dialog
      ref={ref}
      id={id}
      aria-labelledby={`${id}-title`}
      data-sheet={id}
      onClose={onClose}
      onClick={(event) => {
        // A tap on the backdrop lands on the dialog itself.
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      className="bg-lv-card text-lv-text border-lv-border rounded-card m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-lg border-2 p-0 shadow-lg backdrop:bg-black/50 max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none max-sm:border-b-0"
    >
      <div className="p-card flex flex-col gap-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between gap-3">
          <h2 id={`${id}-title`} className="text-lead m-0 font-bold">
            {title}
          </h2>
          <form method="dialog">
            <IconButton
              type="submit"
              label="Close"
              align="end"
              icon={<CloseIcon />}
            />
          </form>
        </div>
        {children}
      </div>
    </dialog>
  );
}
