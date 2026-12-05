import { sitemapXml, textResponse } from '@/lib/agent-discovery';
import { appUrl } from '@/lib/site';

export const dynamic = 'force-static';

/** sitemap.xml: the public files agents read first (robots.txt names it). */
export function GET() {
  return textResponse(sitemapXml({ appUrl }), 'application/xml; charset=utf-8');
}
