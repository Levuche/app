'use client';

import {
  useId,
  useRef,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { cn } from '@levuche/kit';
import { moveIndex, typeAhead } from '@/lib/app-ui';
import { buttonClasses, type ButtonLook } from '@/lib/button';
import { Tip } from './tooltip';

export type MenuItem = {
  label: string;
  onSelect: () => void;
  icon?: ReactNode;
  /** Can't be undone, or takes something away: drawn red, after a line, last. */
  destructive?: boolean;
  /** Why it can't be used now; the item stays, greyed, with this as its hint. */
  disabledReason?: string;
};

/**
 * A list of actions on one thing, opened from a ⋯ or a named button
 * (app#840). Arrow keys move, Enter runs, Escape closes and puts focus back
 * on the button, and typing a letter jumps to an item. Destructive items
 * come last, after a line; they should open a confirm dialog when they
 * can't be undone.
 */
export function Menu({
  label,
  trigger,
  items,
  look = 'ghost',
  iconOnly = false,
  align = 'end',
}: {
  /** The button's name, and the menu's. */
  label: string;
  /** What the button shows; its name is `label` either way. */
  trigger: ReactNode;
  items: MenuItem[];
  look?: ButtonLook;
  iconOnly?: boolean;
  align?: 'start' | 'end';
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  return (
    <span className="relative inline-flex">
      <Tip>
        <button
          ref={button}
          type="button"
          popoverTarget={`${id}-menu`}
          aria-haspopup="menu"
          aria-label={iconOnly ? label : undefined}
          className={buttonClasses(
            look,
            iconOnly ? 'aspect-square px-0' : undefined
          )}
        >
          {trigger}
        </button>
      </Tip>
      <MenuBox
        id={`${id}-menu`}
        label={label}
        items={items}
        from={button}
        align={align}
      />
    </span>
  );
}

/**
 * The menu itself, for a list whose rows share one: a menu in each of a
 * thousand rows is a thousand menus. Point `from` at the row's button, then
 * call `showPopover()` on `ref`.
 */
export function MenuBox({
  ref,
  id,
  label,
  items,
  from,
  align = 'end',
}: {
  ref?: RefObject<HTMLDivElement | null>;
  id: string;
  label: string;
  items: MenuItem[];
  /** The button it opened from, which gets the focus back. */
  from: RefObject<HTMLElement | null>;
  align?: 'start' | 'end';
}) {
  const own = useRef<HTMLDivElement>(null);
  const menu = ref ?? own;
  const ordered = [
    ...items.filter((item) => !item.destructive),
    ...items.filter((item) => item.destructive),
  ];
  const firstDestructive = ordered.findIndex((item) => item.destructive);

  const itemsEls = () =>
    Array.from(
      menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ??
        []
    );
  const focusAt = (index: number) => itemsEls()[index]?.focus();
  const close = () => {
    menu.current?.hidePopover();
    from.current?.focus();
  };

  // Under its button, lined up with its start or end, and above it when
  // there's no room below; kept on the screen.
  const place = () => {
    const at = from.current?.getBoundingClientRect();
    const box = menu.current;
    if (!at || !box) return;
    const { width, height } = box.getBoundingClientRect();
    const gap = 4;
    const below = at.bottom + gap + height <= window.innerHeight;
    const top = below ? at.bottom + gap : Math.max(gap, at.top - gap - height);
    const wanted = align === 'end' ? at.right - width : at.left;
    const left = Math.min(
      Math.max(gap, wanted),
      window.innerWidth - width - gap
    );
    box.style.top = `${top}px`;
    box.style.left = `${left}px`;
    box.style.transformOrigin = `${align === 'end' ? 'right' : 'left'} ${below ? 'top' : 'bottom'}`;
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const at = itemsEls().indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === 'Tab') {
      menu.current?.hidePopover();
      return;
    }
    const moved = moveIndex(at, ordered.length, event.key, 'vertical');
    if (moved !== null) {
      event.preventDefault();
      focusAt(moved);
      return;
    }
    const jump = typeAhead(
      ordered.map((item) => ({
        label: item.label,
        disabled: Boolean(item.disabledReason),
      })),
      at,
      event.key
    );
    if (jump !== null) focusAt(jump);
  };

  return (
    <div
      ref={menu}
      id={id}
      popover="auto"
      role="menu"
      aria-label={label}
      onKeyDown={onKeyDown}
      onToggle={(event) => {
        if ((event as unknown as { newState: string }).newState !== 'open')
          return;
        place();
        requestAnimationFrame(() => focusAt(0));
      }}
      className={cn(
        'font-app bg-lv-surface border-lv-line rounded-app-lg shadow-app-md text-lv-text ease-app-out fixed inset-auto z-(--lv-z-dropdown) m-0 max-h-[calc(100dvh-1rem)] min-w-50 overflow-y-auto p-1 transition-[opacity,scale,display,overlay] transition-discrete duration-(--lv-duration-base) motion-reduce:transition-none starting:open:scale-[0.97] starting:open:opacity-0'
      )}
    >
      {ordered.map((item, index) => (
        // By place: two items can say the same, as two products can share a
        // name, and React leaves doubles behind when keys repeat.
        <div key={index}>
          {index === firstDestructive && index > 0 ? (
            <hr className="border-lv-line -mx-1 my-1 border-0 border-t" />
          ) : null}
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            aria-disabled={item.disabledReason ? true : undefined}
            aria-describedby={
              item.disabledReason ? `${id}-why-${index}` : undefined
            }
            onClick={() => {
              if (item.disabledReason) return;
              close();
              item.onSelect();
            }}
            className={cn(
              'text-app-body rounded-app-sm hover:bg-lv-surface-2 focus-visible:bg-lv-surface-2 flex h-8 w-full cursor-pointer items-center gap-2 border-0 bg-transparent px-2 text-left focus-visible:outline-none pointer-coarse:h-11',
              item.destructive ? 'text-lv-danger' : 'text-lv-text',
              item.disabledReason &&
                'text-lv-text-3 cursor-not-allowed hover:bg-transparent'
            )}
          >
            {item.icon}
            {item.label}
          </button>
          {item.disabledReason ? (
            <p
              id={`${id}-why-${index}`}
              className="text-app-small text-lv-text-3 m-0 px-2 pb-1"
            >
              {item.disabledReason}
            </p>
          ) : null}
        </div>
      ))}
    </div>
  );
}
