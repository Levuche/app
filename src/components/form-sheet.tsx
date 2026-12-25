'use client';

import { type ReactNode, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@levuche/kit';
import { useHydrated } from './app-ui/popover';
import { Sheet } from './sheet';

/**
 * Where Buildbase's lists and dialogs are drawn: an element of its own at
 * the end of the page, never inside the sheet that holds their button.
 */
const LISTS = 'saas-os-portal';

/**
 * The wide sheet for one of Buildbase's own forms (a product's). A modal
 * `<dialog>` makes everything outside it dead and draws over it, so a list
 * that opens from the form (Stock) could be neither seen nor picked from.
 * This one looks and works like `Sheet`, but isn't modal: it opens with
 * `show()`, draws its own shade, and makes the rest of the page inert
 * itself, all but the element those lists are drawn in, which globals.css
 * puts over the sheet while it's open.
 *
 * Escape closes an open list first, then the sheet. Closing gives focus
 * back to what opened it.
 */
export function FormSheet({
  id,
  title,
  help,
  open,
  onClose,
  children,
}: {
  id: string;
  title: string;
  /** Beside Close: the GuideLink to this sheet's part of a guide (#1040). */
  help?: ReactNode;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const host = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const hydrated = useHydrated();

  useEffect(() => {
    const sheet = dialog.current;
    if (!hydrated || !open || !sheet) return;
    const opener = document.activeElement;
    sheet.show();
    const rest = [...document.body.children].filter(
      (one): one is HTMLElement =>
        one instanceof HTMLElement &&
        one !== host.current &&
        one.id !== LISTS &&
        !one.inert
    );
    for (const one of rest) one.inert = true;
    // An open list takes its own Escape (and marks it as used), and so does
    // a modal dialog over this sheet, as the help panel, wherever focus is.
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.querySelector('dialog:modal')) return;
      if (event.target instanceof Element && event.target.closest(`#${LISTS}`))
        return;
      sheet.close();
    };
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('keydown', escape);
      for (const one of rest) one.inert = false;
      if (sheet.open) sheet.close();
      if (opener instanceof HTMLElement && opener.isConnected)
        opener.focus({ preventScroll: true });
    };
  }, [hydrated, open]);

  if (!hydrated) return null;
  return createPortal(
    <div ref={host} data-form-sheet={open ? 'open' : 'closed'}>
      <div
        aria-hidden
        data-form-sheet-shade
        onClick={() => dialog.current?.close()}
        className={cn(
          'bg-lv-overlay fixed inset-0 z-(--lv-z-dialog) transition-[opacity,display] transition-discrete duration-(--lv-duration-base) starting:opacity-0',
          !open && 'hidden opacity-0'
        )}
      />
      <Sheet
        ref={dialog}
        id={id}
        title={title}
        help={help}
        detail
        broad
        onClose={() => {
          if (!dialog.current?.open) onClose();
        }}
      >
        {children}
      </Sheet>
    </div>,
    document.body
  );
}
