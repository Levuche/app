import { PUSH_SERVICE_WORKER_SCRIPT } from '@buildbase/sdk';
import { textResponse } from '@/lib/agent-discovery';

export const dynamic = 'force-static';

/**
 * push-sw.js: the script a browser keeps to show push notifications. The
 * Enable button in Buildbase's Notifications settings registers it at this
 * address, which can't be changed and can't redirect, and fails when it's
 * missing. The script comes from the SDK, never a copy, so it follows each
 * SDK update. `no-cache`: a browser asks again before it uses a kept one.
 */
export function GET() {
  return textResponse(
    PUSH_SERVICE_WORKER_SCRIPT,
    'text/javascript; charset=utf-8',
    'no-cache'
  );
}
