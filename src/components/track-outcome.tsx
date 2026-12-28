'use client';

import { useTrackOnce } from '@/hooks/use-track-event';
import { outcomeEvent, PAGE_STARTED } from '@/lib/editor-events';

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

const [CREATED, LEAD] = PAGE_STARTED;

/**
 * Counts a page that was just made, once for each page: our own step and
 * the ad tags' `lead` (PAGE_STARTED). Draws nothing.
 */
export function TrackPageStarted({ workspaceId }: { workspaceId: string }) {
  useTrackOnce(CREATED.name, CREATED.props, `${workspaceId}:created`);
  useTrackOnce(LEAD.name, LEAD.props, `${workspaceId}:lead`);
  return null;
}
