'use client';

import { useSaaSAuth } from '@buildbase/sdk/react';
import { buttonClasses } from '@/lib/button';

/** Opens Buildbase's own list of connected agents, where they're disconnected. */
export function ConnectedAgentsButton() {
  const { openWorkspaceSettings } = useSaaSAuth();
  return (
    <button
      type="button"
      className={buttonClasses('outline', 'self-start')}
      onClick={() => openWorkspaceSettings('connected-agents')}
    >
      See and disconnect your assistants
    </button>
  );
}
