import { feedByCode, feedIcs, readFeed } from '@/lib/selling/booking-feed';
import { pauseSellerConfig } from '@/lib/selling/pause-seller';
import { database } from '@/lib/sites';

/** A calendar app reads it, never a search engine or a shared cache. */
const PRIVATE = {
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
};

const said = (status: number, more: Record<string, string> = {}) =>
  new Response(null, { status, headers: { ...PRIVATE, ...more } });

/**
 * GET /api/calendar/<code>/bookings.ics (#372): a page's bookings for its
 * creator's own calendar app. The code is the permission: no session. 404
 * for a code never made, 410 once it's ended, and 503 when Buildbase can't
 * be read, so the calendar keeps what it has instead of emptying.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ code: string }> }
) {
  const { code } = await params;
  const open = await feedByCode(await database(), code);
  if (!open) return said(404);
  if (open.kind === 'ended') return said(410);
  const config = pauseSellerConfig();
  if (!config) return said(503, { 'Retry-After': '3600' });
  try {
    const bookings = await readFeed(config, open);
    return new Response(feedIcs(open.name, bookings), {
      headers: {
        ...PRIVATE,
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': 'inline; filename="bookings.ics"',
      },
    });
  } catch (error) {
    // Never the code: whoever has it reads the feed.
    console.error(
      'A bookings calendar was not read',
      error instanceof Error ? error.message : 'unknown'
    );
    return said(503, { 'Retry-After': '600' });
  }
}
