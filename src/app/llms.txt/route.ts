import { llmsTxt, textResponse } from '@/lib/agent-discovery';
import { discoverySite } from '@/lib/discovery-site';

export const dynamic = 'force-static';

/** llms.txt (llmstxt.org): what the app is and where an agent starts. */
export function GET() {
  return textResponse(llmsTxt(discoverySite), 'text/plain; charset=utf-8');
}
