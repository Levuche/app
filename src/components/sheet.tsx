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
 *
 * `side` makes it a sidebar for long lists (Add a section): from `sm` up it
 * runs the whole height of the screen at the left, and on a phone it rises
 * almost to the top. Its title stays put while the rest scrolls; `under`
 * is a line beneath the title.
 */
export function Sheet({
  ref,
  id,
  title,
  under,
  side,
  children,
  onClose,
}: {
  ref: Ref<HTMLDialogElement>;
  id: string;
  title: string;
  under?: ReactNode;
  side?: boolean;
  children: ReactNode;
  onClose?: () => void;
}) {
  const head = (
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
  );
  if (side)
    return (
      <dialog
        ref={ref}
        id={id}
        aria-labelledby={`${id}-title`}
        data-sheet={id}
        onClose={onClose}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        className="bg-lv-card text-lv-text border-lv-border rounded-t-card sm:rounded-e-card mx-0 mt-auto mb-0 h-[92dvh] max-h-none w-full max-w-none overscroll-contain border-2 border-b-0 p-0 shadow-lg backdrop:bg-black/50 open:flex open:flex-col motion-safe:transition-[translate] motion-safe:duration-200 sm:my-0 sm:h-dvh sm:w-[28rem] sm:rounded-none sm:border-y-0 sm:border-s-0 sm:border-e-2 motion-safe:starting:open:translate-y-8 sm:motion-safe:starting:open:-translate-x-8 sm:motion-safe:starting:open:translate-y-0"
      >
        <div className="p-card flex shrink-0 flex-col gap-1 pb-3">
          {head}
          {under}
        </div>
        <div className="px-card flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          {children}
        </div>
      </dialog>
    );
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
        {head}
        {under}
        {children}
      </div>
    </dialog>
  );
}
