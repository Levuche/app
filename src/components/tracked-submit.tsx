'use client';

import type { ReactNode } from 'react';
import { useTrackEvent } from '@/hooks/use-track-event';
import type { EditorEvent } from '@/lib/editor-events';

/**
 * A form's submit button that sends one of the editor's events as it is
 * pressed (#166), for an action that comes back with no outcome to read.
 * With no event it is a plain submit button.
 */
export function TrackedSubmit({
  event,
  className,
  children,
}: {
  event?: EditorEvent;
  className: string;
  children: ReactNode;
}) {
  const send = useTrackEvent();
  return (
    <button
      type="submit"
      className={className}
      onClick={event ? () => send(event) : undefined}
    >
      {children}
    </button>
  );
}
