import { textResponse } from '@/lib/agent-discovery';
import { robotsFor } from '@/lib/robots';
import { appUrl } from '@/lib/site';

export const dynamic = 'force-static';

/**
 * robots.txt: the app is for signed-in creators, so nothing is crawled,
 * except the public agent files on the production app (src/lib/robots.ts).
 */
export function GET() {
  return textResponse(robotsFor(appUrl), 'text/plain; charset=utf-8');
}
