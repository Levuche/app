'use client';

import type { ReactNode } from 'react';
import { PressOnce } from '@/components/press-once';
import { useTrackEvent } from '@/hooks/use-track-event';
import type { EditorEvent } from '@/lib/editor-events';

/**
 * A form's submit button that sends one of the editor's events as it is
 * pressed (#166), for an action that comes back with no outcome to read.
 * With no event it is a plain submit button. Held and saying `busy` while
 * the form is sent (PressOnce), so the event goes once too.
 */
export function TrackedSubmit({
  event,
  className,
  busy,
  children,
}: {
  event?: EditorEvent;
  className: string;
  busy: string;
  children: ReactNode;
}) {
  const send = useTrackEvent();
  return (
    <PressOnce
      className={className}
      busy={busy}
      onClick={event ? () => send(event) : undefined}
    >
      {children}
    </PressOnce>
  );
}
