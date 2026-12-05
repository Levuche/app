import { homeMarkdown, textResponse } from '@/lib/agent-discovery';
import { discoverySite } from '@/lib/discovery-site';

export const dynamic = 'force-static';

/**
 * The home page as Markdown. A request for `/` that asks for Markdown
 * (Accept: text/markdown) is rewritten here (next.config.ts). Private, so
 * no shared cache keeps it as the home page for a browser.
 */
export function GET() {
  const response = textResponse(
    homeMarkdown(discoverySite),
    'text/markdown; charset=utf-8',
    'private, max-age=300'
  );
  response.headers.set('Vary', 'Accept');
  return response;
}
