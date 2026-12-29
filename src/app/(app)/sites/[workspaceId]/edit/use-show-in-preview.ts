import { useEffect } from 'react';

/** The space left over a section brought into view, for its toolbar, in pixels. */
const ABOVE = 64;
/** How long to wait for a section just added to be drawn, in frames. */
const WAIT = 30;

/**
 * Where the preview scrolls to for a section, or null when enough of it is
 * in view already: all of it, or half the preview's height of a tall one.
 * So one picked on the preview itself never moves under the pointer.
 */
export function scrollFor(
  box: { top: number; height: number; scrolled: number },
  section: { top: number; height: number }
): number | null {
  const shown =
    Math.min(section.top + section.height, box.top + box.height) -
    Math.max(section.top, box.top);
  if (shown >= Math.min(section.height, box.height / 2)) return null;
  return Math.max(0, box.scrolled + section.top - box.top - ABOVE);
}

/**
 * Brings the open section into view on the preview beside the settings, so
 * the creator sees what they're changing. Where the preview has no scroll of
 * its own (a phone, which shows one or the other), nothing moves.
 */
export function useShowInPreview(selected: string | null) {
  useEffect(() => {
    if (!selected) return;
    let frame = 0;
    let waited = 0;
    const look = () => {
      const box = document.querySelector<HTMLElement>('[data-preview-screen]');
      const section = box?.querySelector<HTMLElement>(
        `[data-edit-block="${CSS.escape(selected)}"]`
      );
      if (!box || !section) {
        if (waited++ < WAIT) frame = requestAnimationFrame(look);
        return;
      }
      if (box.scrollHeight <= box.clientHeight) return;
      const from = box.getBoundingClientRect();
      const at = section.getBoundingClientRect();
      const top = scrollFor(
        { top: from.top, height: box.clientHeight, scrolled: box.scrollTop },
        { top: at.top, height: at.height }
      );
      if (top === null) return;
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      box.scrollTo({ top, behavior: still ? 'auto' : 'smooth' });
    };
    frame = requestAnimationFrame(look);
    return () => cancelAnimationFrame(frame);
  }, [selected]);
}
