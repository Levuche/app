'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { CloseIcon } from '@/components/app-icons';
import { IconButton } from '@/components/icon-button';
import { buttonClasses } from '@/lib/button';
import type { LinkChoice } from '@/lib/paste-link';

/**
 * True when `target` takes typing, so a paste there is the creator's own
 * text and not a block to add: a field, a list, or words edited on the page.
 */
export function isTextField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    Boolean(target.closest('input, textarea, select, [contenteditable]'))
  );
}

/** The text a paste carries: words first, else a dragged or copied address. */
export function pastedText(data: DataTransfer | null): string {
  if (!data) return '';
  const words = data.getData('text/plain');
  if (words.trim()) return words;
  // A list of addresses, one a line; lines starting with # are notes.
  return (
    data
      .getData('text/uri-list')
      .split(/\r?\n/)
      .find((line) => line.trim() && !line.startsWith('#')) ?? ''
  );
}

/** Where the paste menu and the "Added" note sit: low on the screen, in view. */
const FLOATING =
  'fixed inset-x-0 bottom-4 max-lg:bottom-24 max-md:bottom-[calc(var(--shell-tabbar-h,0px)+6rem)] z-40 flex justify-center px-4 pointer-events-none';
const CARD =
  'bg-lv-surface border-lv-line rounded-app-lg p-card pointer-events-auto flex w-full max-w-md flex-col gap-3 border shadow-app-lg';

/**
 * The blocks a pasted link can become, when more than one fits (#12). A
 * menu: the first choice has the keyboard, the arrow keys, Home and End
 * move between them, Enter adds one, and Escape, Cancel or a click outside
 * close it and give the keyboard back to where it was.
 */
export function LinkMenu({
  link,
  choices,
  onPick,
  onClose,
}: {
  link: string;
  choices: LinkChoice[];
  onPick: (choice: LinkChoice) => void;
  onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const [active, setActive] = useState(0);
  const id = useId();

  // Opened: the first choice is ready. (Each paste opens a new menu.)
  useEffect(() => {
    items.current[0]?.focus();
  }, []);

  // A press anywhere else closes it.
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (!panel.current?.contains(event.target as Node)) onClose();
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [onClose]);

  const focusItem = (index: number) => {
    const next = (index + choices.length) % choices.length;
    setActive(next);
    items.current[next]?.focus();
  };

  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (!(event.target as HTMLElement).matches('[role="menuitem"]')) return;
    const moves: Record<string, number> = {
      ArrowDown: active + 1,
      ArrowUp: active - 1,
      Home: 0,
      End: choices.length - 1,
    };
    if (event.key in moves) {
      event.preventDefault();
      focusItem(moves[event.key]);
    }
  };

  return (
    <div className={FLOATING}>
      <div
        ref={panel}
        data-link-menu
        className={CARD}
        onKeyDown={keys}
        onBlur={(event) => {
          // The keyboard went somewhere else on the page: close.
          if (
            event.relatedTarget &&
            !panel.current?.contains(event.relatedTarget as Node)
          )
            onClose();
        }}
      >
        <div className="flex min-w-0 flex-col gap-0.5">
          <p id={`${id}-title`} className="text-app-heading m-0 font-semibold">
            Add this link as
          </p>
          <p className="text-lv-text-2 text-app-small m-0 truncate">{link}</p>
        </div>
        <div
          role="menu"
          aria-labelledby={`${id}-title`}
          className="flex flex-col gap-1"
        >
          {choices.map((choice, index) => (
            <button
              key={`${choice.type}-${choice.label}`}
              ref={(element) => {
                items.current[index] = element;
              }}
              type="button"
              role="menuitem"
              tabIndex={index === active ? 0 : -1}
              onClick={() => onPick(choice)}
              onFocus={() => setActive(index)}
              className="text-lv-text hover:bg-lv-surface-2 focus-visible:bg-lv-surface-2 min-h-app-control rounded-app-md flex cursor-pointer flex-col items-start justify-center border-0 bg-transparent px-3 py-2 text-start font-[inherit]"
            >
              {/* The name is the visible label and hint together, so it
                  matches what is on screen (WCAG 2.5.3). */}
              <span className="font-semibold">{choice.label}</span>{' '}
              <span className="text-lv-text-2 text-app-small">
                {choice.hint}
              </span>
            </button>
          ))}
        </div>
        <button
          type="button"
          className={buttonClasses('quiet', 'self-end px-3')}
          onClick={onClose}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

/**
 * The line that says what a pasted link added, with the way to take it back
 * (the editor has no undo of its own). A polite live region, so screen
 * readers hear it without the keyboard moving.
 */
export function PastedNotice({
  children,
  actions,
  onDismiss,
}: {
  children?: ReactNode;
  actions?: ReactNode;
  onDismiss: () => void;
}) {
  return (
    <div role="status" data-pasted-notice className={FLOATING}>
      {children ? (
        <div className={`${CARD} flex-row flex-wrap items-center`}>
          <p className="m-0 min-w-0 flex-1 font-semibold">{children}</p>
          <span className="flex items-center gap-1">
            {actions}
            <IconButton
              label="Dismiss"
              icon={<CloseIcon />}
              align="end"
              onClick={onDismiss}
            />
          </span>
        </div>
      ) : null}
    </div>
  );
}
