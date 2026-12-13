'use client';

import {
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { SIDE_BY_SIDE_GAP, sideBySideScale } from '@/lib/side-by-side';

/**
 * The widest editor that offers every screen side by side (#733): 1280 px,
 * Tailwind's `xl`. Below it the three would be too small to read.
 */
export const SIDE_BY_SIDE_MEDIA = '(min-width: 80rem)';

/** Whether the editor is wide enough to show the screens side by side. */
export function useSideBySideFits() {
  return useSyncExternalStore(
    (change) => {
      const media = window.matchMedia(SIDE_BY_SIDE_MEDIA);
      media.addEventListener('change', change);
      return () => media.removeEventListener('change', change);
    },
    () => window.matchMedia(SIDE_BY_SIDE_MEDIA).matches,
    () => false
  );
}

export type SideScreen = {
  key: string;
  label: string;
  /** How wide the page is drawn, in CSS pixels. */
  width: number;
};

/**
 * The page drawn at each screen's width at once, scaled to fit beside each
 * other, each named above it (#733). Each one is drawn at its true
 * width, so the page's own layout for that width shows, then zoomed down.
 *
 * They're a picture of the page: inert and hidden from screen readers,
 * since the same page is in the editor and the single preview. Pick one
 * screen to type on the page or arrange it.
 */
export function SideBySide({
  screens,
  page,
}: {
  screens: readonly SideScreen[];
  page: (screen: SideScreen) => ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setRoom(el.clientWidth);
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const scale = room
    ? sideBySideScale(
        room,
        screens.map((screen) => screen.width)
      )
    : 0;
  return (
    <div
      ref={box}
      className="flex w-full items-start"
      style={{ gap: SIDE_BY_SIDE_GAP }}
      data-side-by-side
    >
      {scale
        ? screens.map((screen) => (
            <figure
              key={screen.key}
              className="m-0 flex shrink-0 flex-col gap-2"
              style={{ width: screen.width * scale }}
              data-side-screen={screen.key}
            >
              <figcaption className="text-app-small text-lv-text-2 font-semibold">
                {screen.label} · {screen.width} px
              </figcaption>
              <div
                aria-hidden
                inert
                className="bg-lv-surface rounded-app-md shadow-app-sm overflow-hidden text-base"
                style={{ width: screen.width, zoom: scale }}
              >
                {page(screen)}
              </div>
            </figure>
          ))
        : null}
    </div>
  );
}
