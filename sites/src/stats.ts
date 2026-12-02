// Page views and short-link clicks on creator pages (#167), counted by the
// sites Worker itself in Workers Analytics Engine, so the page runs no
// script and sets no cookie (docs/SITES.md, "Page stats"). Recording only:
// reading them back for the overview comes later (#27).
//
// One data point per counted request, always in this shape:
//   index1  site id (Analytics Engine's one index, its sampling key)
//   blob1   'view' or 'click'
//   blob2   the page's path ('/' for home, '/shop', '/go/spring')
//   blob3   country, two letters from request.cf ('' when unknown)
//   blob4   'phone', 'tablet' or 'desktop', from the user agent
//   blob5   the referrer's host only ('' when none)
//   double1 the live version the page was published as
// Never the visitor's IP, full user agent, query string, the referrer's
// path, or anything kept on their device.

/** What the Worker needs of the binding (`AnalyticsEngineDataset`). */
export interface StatsDataset {
  writeDataPoint(point: {
    indexes?: string[];
    blobs?: string[];
    doubles?: number[];
  }): void;
}

export type StatKind = 'view' | 'click';
export type DeviceClass = 'phone' | 'tablet' | 'desktop';

/** The rough kind of device, from the user agent; nothing finer is kept. */
export function deviceClass(userAgent: string | null): DeviceClass {
  const ua = userAgent ?? '';
  if (/iPad|Tablet|PlayBook|Silk|Kindle|Nexus (7|9|10)\b/i.test(ua))
    return 'tablet';
  if (/Mobi|iPhone|iPod|Windows Phone|BlackBerry|Opera Mini/i.test(ua))
    return 'phone';
  // Android phones say "Mobile"; Android without it is a tablet.
  if (/Android/i.test(ua)) return 'tablet';
  return 'desktop';
}

/** The referring site's host, lowercased, or '' (no path, no query). */
export function referrerHost(referer: string | null): string {
  if (!referer) return '';
  try {
    const url = new URL(referer);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    return url.hostname.toLowerCase();
  } catch {
    return '';
  }
}

/** The visitor's country as Cloudflare gives it, or ''. */
export function countryOf(request: Request): string {
  const country = (request as { cf?: { country?: unknown } }).cf?.country;
  return typeof country === 'string' && /^[A-Z0-9]{2}$/.test(country)
    ? country
    : '';
}

export interface Visit {
  siteId: string;
  /** The page's path in the site, as `locate` gives it ('' for home). */
  path: string;
  /** The live version number. */
  version: number;
}

/**
 * Writes one point for a view or a click. Does nothing without the binding
 * (local dev, tests), and never throws: a failed count mustn't stop the
 * visitor. Whether the request counts (a person's GET) is the caller's.
 */
export function record(
  dataset: StatsDataset | undefined,
  kind: StatKind,
  request: Request,
  visit: Visit
): void {
  if (!dataset) return;
  try {
    dataset.writeDataPoint({
      indexes: [visit.siteId],
      blobs: [
        kind,
        `/${visit.path}`,
        countryOf(request),
        deviceClass(request.headers.get('User-Agent')),
        referrerHost(request.headers.get('Referer')),
      ],
      doubles: [visit.version],
    });
  } catch (error) {
    console.error('A page stat was not recorded', error);
  }
}
