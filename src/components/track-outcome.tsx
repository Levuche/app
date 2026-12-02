'use client';

import { useTrackOnce } from '@/hooks/use-track-event';
import { outcomeEvent, type EditorEvent } from '@/lib/editor-events';

/**
 * Sends the event an action's `?done=` outcome stands for (#166), once,
 * on the page the action came back to. Draws nothing.
 */
export function TrackOutcome({
  workspaceId,
  done,
}: {
  workspaceId: string;
  done: string | undefined;
}) {
  const event = outcomeEvent(done);
  useTrackOnce(
    event?.name,
    event?.props,
    event ? `${workspaceId}:${done}` : null
  );
  return null;
}

/** Sends `name` once for `trackKey` in this tab (#166). Draws nothing. */
export function TrackOnce({
  name,
  trackKey,
}: {
  name: EditorEvent;
  trackKey: string;
}) {
  useTrackOnce(name, undefined, trackKey);
  return null;
}
