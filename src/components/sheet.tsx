'use client';

import type { ReactNode, Ref } from 'react';
import { cn } from '@levuche/kit';
import { CloseIcon } from './app-icons';
import { IconButton } from './icon-button';

/*
 * Dialogs and sheets (app#841): a native modal `<dialog>`, opened with the
 * ref's `showModal()`. The browser moves focus in, keeps it there and gives
 * it back to the button that opened it; Escape, Close and a tap on the
 * shade close it. It comes in from a 0.97 scale and no opacity, with
 * @starting-style, so opening and closing can be interrupted; reduced
 * motion fades only.
 *
 * - A dialog is 420 px in the middle of a larger screen. On a phone it
 *   rises from the bottom as a sheet, which keeps a form's fields above
 *   the keyboard.
 * - `side` is a sheet for long lists (Add a section): 400 px tall as the
 *   screen at the side from `sm` up (240 ms in, 180 ms out), and almost
 *   the whole height on a phone. Its title stays put while the rest
 *   scrolls; `under` is a line beneath the title.
 * - `wide` gives a dialog with more to read up to 560 px.
 * - `detail` is a side sheet for one thing's details and editing (a
 *   product, #1035): it comes in from the end of the screen, up to 44rem
 *   wide, and the whole screen on a phone. One that holds a Buildbase form
 *   is a FormSheet (form-sheet.tsx): a modal dialog would hide its lists.
 */
// The top layer already puts an open dialog over everything; the z-index
// says so too, for anything that ranks by it (the accessibility check's
// target size, against the phone's fixed tab bar).
const surface =
  'z-[var(--lv-z-dialog)] font-app bg-lv-surface text-lv-text border-lv-line text-app-body border shadow-app-lg backdrop:bg-lv-overlay p-0 overscroll-contain';

// Open: 240 ms on the sheet's own curve; closing is quicker (180 ms).
const motion =
  'transition-[opacity,scale,translate,display,overlay] transition-discrete duration-(--lv-duration-base) ease-app-out open:duration-(--lv-duration-slow) open:ease-app-drawer backdrop:transition-[opacity,display,overlay] backdrop:transition-discrete backdrop:duration-(--lv-duration-base) starting:open:backdrop:opacity-0 not-open:backdrop:opacity-0 motion-reduce:scale-100! motion-reduce:translate-0!';

/**
 * The middle-of-the-screen dialog's own classes, for a `<dialog>` that
 * can't use Sheet, like one inside a form (a form can't hold Sheet's
 * Close form). Pad its inside with p-5.
 */
export function dialogClasses(wide = false) {
  return cn(
    surface,
    motion,
    'rounded-app-xl m-auto max-h-[85dvh] w-[calc(100%-2rem)] not-open:scale-[0.97] not-open:opacity-0 starting:open:scale-[0.97] starting:open:opacity-0 max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none max-sm:border-b-0 max-sm:not-open:translate-y-8 max-sm:not-open:scale-100 max-sm:starting:open:translate-y-8 max-sm:starting:open:scale-100',
    wide ? 'max-w-app-form' : 'max-w-[420px]'
  );
}

/** The dialog's title, the same everywhere. */
export const dialogTitle = 'font-app-display text-app-title m-0';

export function Sheet({
  ref,
  id,
  title,
  help,
  under,
  foot,
  side,
  wide,
  detail,
  broad,
  children,
  onClose,
}: {
  ref: Ref<HTMLDialogElement>;
  id: string;
  title: string;
  /** Beside Close: the GuideLink to this sheet's part of a guide (#1040). */
  help?: ReactNode;
  under?: ReactNode;
  /** With side: a bar under the scrolling part, as a Done button, so it
   * stays in view and never lies over what scrolls. */
  foot?: ReactNode;
  side?: boolean;
  wide?: boolean;
  detail?: boolean;
  /** With detail: about 90% of the screen, for a record that reads in two
   * columns, like a product or an order. */
  broad?: boolean;
  children: ReactNode;
  onClose?: () => void;
}) {
  const head = (
    <div className="flex items-start justify-between gap-3">
      <h2 id={`${id}-title`} className={cn(dialogTitle, 'pt-0.5')}>
        {title}
      </h2>
      <div className="-me-2 -mt-1 flex shrink-0 items-center gap-1">
        {help}
        <form method="dialog">
          <IconButton type="submit" label="Close" icon={<CloseIcon />} />
        </form>
      </div>
    </div>
  );
  if (side || detail)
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
        className={cn(
          surface,
          motion,
          detail
            ? cn(
                'fixed inset-y-0 mx-0 my-0 h-dvh max-h-none w-full max-w-none border-y-0 not-open:translate-x-8 not-open:opacity-0 open:flex open:flex-col sm:ms-auto sm:border-e-0 starting:open:translate-x-8 starting:open:opacity-0',
                broad ? 'sm:w-[min(90vw,90rem)]' : 'sm:w-[min(44rem,100vw)]'
              )
            : 'rounded-t-app-xl sm:rounded-e-app-xl mx-0 mt-auto mb-0 h-[92dvh] max-h-none w-full max-w-none border-b-0 not-open:translate-y-8 not-open:opacity-0 open:flex open:flex-col sm:my-0 sm:h-dvh sm:w-[25rem] sm:rounded-none sm:border-y-0 sm:border-s-0 sm:not-open:-translate-x-8 sm:not-open:translate-y-0 starting:open:translate-y-8 starting:open:opacity-0 sm:starting:open:-translate-x-8 sm:starting:open:translate-y-0'
        )}
      >
        <div
          className={cn(
            'flex shrink-0 flex-col gap-1 p-5 pb-3',
            broad && 'border-lv-line sm:border-b sm:px-8 sm:py-5'
          )}
        >
          {head}
          {under}
        </div>
        <div
          className={cn(
            'flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]',
            broad && 'sm:px-8 sm:pt-6'
          )}
        >
          {children}
        </div>
        {foot ? (
          <div className="border-lv-line shrink-0 border-t px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {foot}
          </div>
        ) : null}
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
        // A tap on the shade lands on the dialog itself.
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      className={dialogClasses(wide)}
    >
      <div className="flex flex-col gap-3 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        {head}
        {under}
        {children}
      </div>
    </dialog>
  );
}

/**
 * A dialog's buttons: the safe one first (on the left, or under on a
 * phone), the main one last, on the right. Each says its verb again
 * ("Delete page", not "OK").
 */
export function DialogActions({ children }: { children: ReactNode }) {
  return (
    <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end [&>*]:max-sm:w-full">
      {children}
    </div>
  );
}
