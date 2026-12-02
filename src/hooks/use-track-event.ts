'use client';

import { useTracking } from '@buildbase/sdk/tracking';
import { useCallback, useEffect, useRef } from 'react';
import type { EditorEvent, EventProps } from '@/lib/editor-events';

/**
 * A stable function that sends one of the editor's events (#166), so an
 * effect that depends on it doesn't run again on every render. Sending
 * never throws: analytics must not break the editor.
 */
export function useTrackEvent() {
  const { track } = useTracking();
  const latest = useRef(track);
  useEffect(() => {
    latest.current = track;
  }, [track]);
  return useCallback((name: EditorEvent, props?: EventProps) => {
    try {
      latest.current(name, props);
    } catch {
      // As above.
    }
  }, []);
}

/**
 * Sends `name` once for `key` in this tab, when the page shows an action's
 * outcome: not again on a re-render or a reload of the same address. With
 * no key, sends nothing.
 */
export function useTrackOnce(
  name: EditorEvent | undefined,
  props: EventProps | undefined,
  key: string | null
) {
  const send = useTrackEvent();
  const sent = useRef<string | null>(null);
  const shape = JSON.stringify(props ?? {});
  useEffect(() => {
    if (!name || !key || sent.current === key) return;
    sent.current = key;
    const stored = `lv-tracked:${key}`;
    try {
      if (window.sessionStorage.getItem(stored)) return;
      window.sessionStorage.setItem(stored, '1');
    } catch {
      // Without storage a reload may send it again; that's all.
    }
    send(name, JSON.parse(shape) as EventProps);
  }, [name, shape, key, send]);
}
