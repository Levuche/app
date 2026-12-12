'use client';

import { useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@levuche/kit';

const WIDE = '(min-width: 48rem)';

function subscribe(change: () => void) {
  const query = window.matchMedia(WIDE);
  query.addEventListener('change', change);
  return () => query.removeEventListener('change', change);
}

/** The top bar's slot for this screen's actions, from 768 px. */
function useTopBarSlot() {
  const wide = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(WIDE).matches,
    () => false
  );
  const slot = useSyncExternalStore(
    subscribe,
    () => document.querySelector<HTMLElement>('[data-topbar-actions]'),
    () => null
  );
  return wide ? slot : null;
}

/**
 * A screen's title and its actions (#907). The app shell's top bar already
 * names the screen from 768 px, so there the heading is for screen readers
 * only and the actions (Help, mostly) move into the top bar, beside Publish.
 * On a phone, where the top bar holds the page switcher, both show at the
 * top of the screen. `children` sits under the title on every width, for a
 * line that belongs to it.
 */
export function ScreenHeader({
  title,
  actions,
  children,
  className,
}: {
  title: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  const slot = useTopBarSlot();
  return (
    <div
      data-screen-header
      className={cn(
        'flex flex-wrap items-center justify-between gap-x-4 gap-y-1 md:contents',
        className
      )}
    >
      <h1 className="font-app-display text-app-title text-lv-text m-0 font-semibold break-words md:sr-only">
        {title}
      </h1>
      {actions ? (
        slot ? (
          createPortal(actions, slot)
        ) : (
          <div className="flex items-center gap-1 md:hidden">{actions}</div>
        )
      ) : null}
      {children}
    </div>
  );
}

/**
 * Puts `children` in the app shell's top bar from 768 px (#909), beside
 * Publish's place; narrower, `inline` draws them where the screen wants.
 */
export function TopBarActions({
  children,
  inline,
}: {
  children: React.ReactNode;
  inline: (children: React.ReactNode) => React.ReactNode;
}) {
  const slot = useTopBarSlot();
  return slot ? createPortal(children, slot) : inline(children);
}
