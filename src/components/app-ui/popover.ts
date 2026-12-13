'use client';

import { useSyncExternalStore } from 'react';

/*
 * What the date fields share (app#993): where a popover sits under its
 * field, whether the page has its script yet, and whether the screen is
 * wide enough for two months side by side.
 */

/**
 * Puts a floating box under (or, with no room, above) the element it opens
 * from, lined up with its start or end and kept on the screen. The same
 * rule as Menu.
 */
export function placeUnder(
  from: Element | null,
  box: HTMLElement | null,
  align: 'start' | 'end' = 'start',
  /** As wide as what it opens from, at least (a list of times). */
  matchWidth = false
) {
  const anchor = from?.getBoundingClientRect();
  if (!anchor || !box) return;
  if (matchWidth) box.style.minWidth = `${anchor.width}px`;
  // offsetWidth/offsetHeight ignore the opening scale, so the box is placed
  // by its settled size and never runs past the screen edge.
  const width = box.offsetWidth;
  const height = box.offsetHeight;
  const gap = 4;
  const below = anchor.bottom + gap + height <= window.innerHeight;
  const top = below
    ? anchor.bottom + gap
    : Math.max(gap, anchor.top - gap - height);
  const wanted = align === 'end' ? anchor.right - width : anchor.left;
  const left = Math.min(
    Math.max(gap, wanted),
    Math.max(gap, window.innerWidth - width - gap)
  );
  box.style.top = `${top}px`;
  box.style.left = `${left}px`;
  box.style.transformOrigin = `${align === 'end' ? 'right' : 'left'} ${below ? 'top' : 'bottom'}`;
}

const noChanges = () => () => {};

/**
 * False on the server and in the first drawing, true once the page's script
 * runs. Date fields draw the browser's own date box until then, so a form
 * works with no script and posts the same value.
 */
export const useHydrated = () =>
  useSyncExternalStore(
    noChanges,
    () => true,
    () => false
  );

/** Whether a media query matches, kept up to date; false on the server. */
export function useMedia(query: string) {
  return useSyncExternalStore(
    (changed) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', changed);
      return () => list.removeEventListener('change', changed);
    },
    () => window.matchMedia(query).matches,
    () => false
  );
}

/** Opens or closes a popover, where the browser has them. */
export function togglePopover(box: HTMLElement | null, open: boolean) {
  if (!box || typeof box.showPopover !== 'function') return;
  const isOpen = box.matches(':popover-open');
  if (open && !isOpen) box.showPopover();
  if (!open && isOpen) box.hidePopover();
}
