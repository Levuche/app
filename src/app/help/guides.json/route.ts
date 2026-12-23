import { GUIDES } from '@/lib/help-guides';

export const dynamic = 'force-static';

/**
 * Every help guide, for the panel that opens over a screen
 * (src/components/help-panel.tsx), which asks for it when Help first opens.
 * The same words as the public /help pages, so anyone may read it; those
 * are what search engines should list. Kept a few minutes by the browser,
 * then used while it asks again, so a changed guide shows soon after a
 * deploy.
 */
export function GET() {
  return Response.json(GUIDES, {
    headers: {
      'Cache-Control': 'public, max-age=300, stale-while-revalidate=86400',
      'X-Robots-Tag': 'noindex',
    },
  });
}
