'use client';

import {
  type PointerEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  type Drop,
  dropAt,
  dropPlace,
  type Item,
  type Place,
} from '@/lib/courses/builder/outline';

export interface Dragged {
  id: string;
  over: string | null;
  where: Drop | null;
}

/** So a press that shakes a little is no drag. */
const START_PX = 6;
/** How near the edge of the window the list begins to scroll. */
const EDGE_PX = 72;

/**
 * Rows moved by hand, with the mouse, a pen or a finger on a row's handle.
 * It only says where the row may land; the list does the move. The same
 * moves are on the keyboard and in the row's menu.
 */
export function useRowDrag({
  list,
  items,
  onDrop,
}: {
  list: RefObject<HTMLElement | null>;
  items: () => readonly Item[];
  onDrop: (id: string, to: Place) => void;
}) {
  const [dragged, setDragged] = useState<Dragged | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const grab = (id: string, event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || stop.current) return;
    const { clientX: x0, clientY: y0, pointerId } = event;
    const handle = event.currentTarget;
    let at = { x: x0, y: y0 };
    let to: Place | null = null;
    let going = false;
    let frame = 0;

    const look = () => {
      const row = document
        .elementFromPoint(at.x, at.y)
        ?.closest<HTMLElement>('[data-item]');
      const over =
        row && list.current?.contains(row) ? (row.dataset.item ?? null) : null;
      let where: Drop | null = null;
      to = null;
      if (row && over && over !== id) {
        const box = row.getBoundingClientRect();
        where = dropAt(row.dataset.kind ?? '', at.y - box.top, box.height);
        to = dropPlace(items(), id, over, where);
        if (!to) where = null;
      }
      setDragged((was) =>
        was?.id === id && was.over === over && was.where === where
          ? was
          : { id, over, where }
      );
    };
    const scroll = () => {
      const low = window.innerHeight - EDGE_PX;
      const by =
        at.y < EDGE_PX
          ? (at.y - EDGE_PX) / 6
          : at.y > low
            ? (at.y - low) / 6
            : 0;
      if (by) {
        window.scrollBy(0, by);
        look();
      }
      frame = requestAnimationFrame(scroll);
    };
    const move = (next: globalThis.PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      at = { x: next.clientX, y: next.clientY };
      if (!going) {
        if (Math.hypot(at.x - x0, at.y - y0) < START_PX) return;
        going = true;
        frame = requestAnimationFrame(scroll);
      }
      look();
    };
    const end = (drop: boolean) => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key, true);
      stop.current = null;
      setDragged(null);
      if (drop && going && to) onDrop(id, to);
      if (going) handle.focus();
    };
    const up = (next: globalThis.PointerEvent) => {
      if (next.pointerId === pointerId) end(true);
    };
    const cancel = () => end(false);
    const key = (next: KeyboardEvent) => {
      if (next.key !== 'Escape') return;
      next.preventDefault();
      next.stopPropagation();
      end(false);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key, true);
    stop.current = cancel;
  };
  return { dragged, grab };
}
