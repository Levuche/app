// Page views, short-link clicks and link presses on creator pages (#167,
// #455), counted by the sites Worker itself in Workers Analytics Engine, so
// the page runs no script and sets no cookie (docs/SITES.md "Page stats",
// docs/ANALYTICS.md section 4).
//
// One data point per counted request, schema v2 (blobs 1 to 5 keep their v1
// meaning, so old rows still read):
//   index1  site id (Analytics Engine's one index, its sampling key)
//   blob1   'view', 'click' (a short link) or 'link' (a link on the page)
//   blob2   the page's path ('/' for home, '/shop', '/go/spring')
//   blob3   country, two letters from request.cf ('' when unknown)
//   blob4   'phone', 'tablet' or 'desktop', from the user agent
//   blob5   the referrer's host only ('' when none)
//   blob6-10  utm_source, utm_medium, utm_campaign, utm_content, utm_term,
//           cleaned by cleanTag
//   blob11  the social app whose own browser opened the page, or ''
//   blob12  the channel, one word for where the visit came from (channelOf)
//   blob13  which ad network's click id was on the address, never its value
//   blob14  link key: '<block id>.<n>', 'footer.<slot>', or a short link's name
//   blob15  the link's block type ('' for views and short links)
//   blob16  the target's host (links and short links)
//   blob17  the target's path, no query or fragment, at most 200 characters
//   blob18  the link's label, the creator's own words, at most 100 characters
//   blob19  how it was counted: 'get', 'ping' or 'redirect'
//   blob20  '2', the schema version
//   double1 the live version the page was published as
//   double2 reserved, always 0
// Never the visitor's IP, full user agent, query parameters other than the
// five utm_ tags, an ad click id's value, the referrer's path, or anything
// kept on their device. Count with SUM(_sample_interval), never COUNT().

import { MISSED_CLICK } from '../../src/lib/page-stats.ts';
import { isCountedVisit } from '../../src/lib/short-links.ts';
import { loggable } from './log.ts';
import { cleanTag } from '../../src/lib/clean-tag.ts';
import { VIA_PARAM } from '../../src/lib/visit-marks.ts';

/** What the Worker needs of the binding (`AnalyticsEngineDataset`). */
export interface StatsDataset {
  writeDataPoint(point: {
    indexes?: string[];
    blobs?: string[];
    doubles?: number[];
  }): void;
}

export const STATS_SCHEMA = '2';

export type StatKind = 'view' | 'click' | 'link';
export type CountedBy = 'get' | 'ping' | 'redirect';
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

export type App =
  | 'instagram'
  | 'facebook'
  | 'tiktok'
  | 'snapchat'
  | 'linkedin'
  | 'pinterest'
  | 'line'
  | 'threads'
  | '';

/** Which social app's own browser opened the page, from the user agent. */
export function appOf(ua: string | null): App {
  const s = ua ?? '';
  // Threads' browser also says Instagram, and may call itself only
  // Barcelona (its code name), so it goes first.
  if (/\bBarcelona\b|\bThreads\b/i.test(s)) return 'threads';
  if (/\bInstagram\b/i.test(s)) return 'instagram';
  if (/\bFBAN\b|\bFBAV\b|\bFB_IAB\b|\bFBIOS\b/.test(s)) return 'facebook';
  if (/musical_ly|BytedanceWebview|\bTikTok\b|trill_/i.test(s)) return 'tiktok';
  if (/\bSnapchat\b/i.test(s)) return 'snapchat';
  if (/LinkedInApp/i.test(s)) return 'linkedin';
  if (/\bPinterest\b/i.test(s)) return 'pinterest';
  if (/\bLine\//.test(s)) return 'line';
  return '';
}

/** A request a browser or app made ahead of a person opening the page. */
export function isPrefetch(headers: Headers): boolean {
  const purpose = ['Sec-Purpose', 'Purpose', 'X-Purpose', 'X-Moz']
    .map((name) => headers.get(name) ?? '')
    .join(' ')
    .toLowerCase();
  return /prefetch|prerender|preview/.test(purpose);
}

/** The visitor asked not to be tracked (Global Privacy Control or Do Not Track, D5). */
export function optedOut(headers: Headers): boolean {
  return (
    headers.get('Sec-GPC')?.trim() === '1' || headers.get('DNT')?.trim() === '1'
  );
}

/**
 * A person opening the page, not a robot, a preview, a prefetch or a
 * script. Short links count these in D1 (#30) whatever the visitor asked;
 * a point is written only when `counted` is also true.
 */
export function isPerson(request: Request): boolean {
  if (request.method !== 'GET' && request.method !== 'POST') return false;
  return (
    isCountedVisit(request.headers.get('User-Agent')) &&
    !isPrefetch(request.headers)
  );
}

/** A person who didn't opt out: their request writes a point. */
export const isCounted = (request: Request) =>
  isPerson(request) && !optedOut(request.headers);

/** Countries where link pings are off (Worker var STATS_PING_OFF, e.g. "DE,AT"; D9). */
export function pingOff(list: string | undefined, country: string): boolean {
  if (!list || !country) return false;
  return list
    .split(',')
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean)
    .includes(country.toUpperCase());
}

export const UTM_KEYS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
] as const;
export type Utm = Record<(typeof UTM_KEYS)[number], string>;

// cleanTag lives in src/lib/clean-tag.ts: the app's bio links (#462)
// clean what creators type with the same rules.
export { cleanTag };

/** A query parameter by name in any case (UTM_Source shows up). */
function param(url: URL, name: string): string | null {
  for (const [key, value] of url.searchParams)
    if (key.toLowerCase() === name) return value;
  return null;
}

export function utmOf(url: URL): Utm {
  const out = {} as Utm;
  for (const key of UTM_KEYS) out[key] = cleanTag(param(url, key));
  return out;
}

export type ClickId = 'meta' | 'google' | 'tiktok' | 'microsoft' | '';

/** An ad network's click id was on the address; only which, never its value. */
export function clickIdOf(url: URL): ClickId {
  const keys = new Set(
    [...url.searchParams.keys()].map((k) => k.toLowerCase())
  );
  if (keys.has('fbclid')) return 'meta';
  if (keys.has('gclid') || keys.has('gbraid') || keys.has('wbraid'))
    return 'google';
  if (keys.has('ttclid')) return 'tiktok';
  if (keys.has('msclkid')) return 'microsoft';
  return '';
}

/**
 * Levuche's own marker on an address (src/lib/visit-marks.ts): `self` on
 * the app's links to the creator's own page, `qr` in its QR codes.
 * Anything else is ''.
 */
export type Via = 'self' | 'qr' | '';
export function viaOf(url: URL): Via {
  const via = param(url, VIA_PARAM)?.trim().toLowerCase();
  return via === 'self' || via === 'qr' ? via : '';
}

export const CHANNELS = [
  'instagram',
  'facebook',
  'tiktok',
  'threads',
  'youtube',
  'x',
  'linkedin',
  'pinterest',
  'snapchat',
  'whatsapp',
  'telegram',
  'reddit',
  'line',
  'search',
  'email',
  'qr',
  'levuche',
  'internal',
  'self',
  'other',
  'direct',
] as const;
export type Channel = (typeof CHANNELS)[number];

const HOST_CHANNELS: [RegExp, Channel][] = [
  [/(^|\.)instagram\.com$/, 'instagram'],
  [/(^|\.)threads\.(net|com)$/, 'threads'],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/, 'facebook'],
  [/(^|\.)tiktok\.com$/, 'tiktok'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'],
  [/(^|\.)(t\.co|x\.com|twitter\.com)$/, 'x'],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, 'linkedin'],
  [/(^|\.)(pinterest\.[a-z.]+|pin\.it)$/, 'pinterest'],
  [/(^|\.)snapchat\.com$/, 'snapchat'],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, 'whatsapp'],
  [/(^|\.)(t\.me|telegram\.org)$/, 'telegram'],
  [/(^|\.)reddit\.com$/, 'reddit'],
  // Webmail before search: mail.google.com isn't a search.
  [
    /(^|\.)(mail\.google\.com|outlook\.live\.com|outlook\.office\.com|mail\.yahoo\.com)$/,
    'email',
  ],
  [
    /(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|search\.yahoo\.com|yandex\.[a-z]+|ecosia\.org|search\.brave\.com)$/,
    'search',
  ],
  [/(^|\.)levuche\.(com|page)$/, 'levuche'],
];

const SOURCE_CHANNELS: Record<string, Channel> = {
  ig: 'instagram',
  instagram: 'instagram',
  facebook: 'facebook',
  fb: 'facebook',
  tiktok: 'tiktok',
  tt: 'tiktok',
  threads: 'threads',
  youtube: 'youtube',
  yt: 'youtube',
  x: 'x',
  twitter: 'x',
  linkedin: 'linkedin',
  pinterest: 'pinterest',
  snapchat: 'snapchat',
  whatsapp: 'whatsapp',
  telegram: 'telegram',
  reddit: 'reddit',
  line: 'line',
  google: 'search',
  bing: 'search',
  newsletter: 'email',
  email: 'email',
  qr: 'qr',
  levuche: 'levuche',
};

/**
 * Where a visit came from, in one word, by the first rule that answers:
 * the app's own marker (self, qr), a tagged source the creator set, the
 * social app's browser, the referring site, then direct.
 */
export function channelOf(p: {
  ownHost: string;
  referrerHost: string;
  utmSource: string;
  utmMedium: string;
  app: App;
  via: Via;
}): Channel {
  if (p.via) return p.via;
  if (p.utmSource) {
    const known = SOURCE_CHANNELS[p.utmSource];
    if (known) return known;
    if (p.utmMedium === 'email') return 'email';
    return 'other';
  }
  if (p.app) return p.app;
  if (p.referrerHost) {
    if (p.referrerHost === p.ownHost) return 'internal';
    for (const [re, ch] of HOST_CHANNELS)
      if (re.test(p.referrerHost)) return ch;
    return 'other';
  }
  return 'direct';
}

/** Where a request came from: the source fields of a point (blobs 5 to 13). */
export interface Source {
  referrer: string;
  utm: Utm;
  app: App;
  channel: Channel;
  clickId: ClickId;
}

export function sourceOf(request: Request, url = new URL(request.url)): Source {
  const referrer = referrerHost(request.headers.get('Referer'));
  const utm = utmOf(url);
  const app = appOf(request.headers.get('User-Agent'));
  return {
    referrer,
    utm,
    app,
    channel: channelOf({
      ownHost: url.hostname.toLowerCase(),
      referrerHost: referrer,
      utmSource: utm.utm_source,
      utmMedium: utm.utm_medium,
      app,
      via: viaOf(url),
    }),
    clickId: clickIdOf(url),
  };
}

/** No source at all: a ping's own request says nothing of where the visit came from. */
export const NO_SOURCE: Source = {
  referrer: '',
  utm: {
    utm_source: '',
    utm_medium: '',
    utm_campaign: '',
    utm_content: '',
    utm_term: '',
  },
  app: '',
  channel: 'direct',
  clickId: '',
};

/** What was pressed, for a 'link' or 'click' point (blobs 14 to 18). */
export interface LinkFields {
  key: string;
  blockType: string;
  targetHost: string;
  targetPath: string;
  label: string;
}

/** A target address as kept: its host and its path, no query or fragment. */
export function targetParts(href: string): {
  targetHost: string;
  targetPath: string;
} {
  try {
    const url = new URL(href);
    if (url.protocol === 'http:' || url.protocol === 'https:')
      return {
        targetHost: url.hostname.toLowerCase(),
        targetPath: url.pathname.slice(0, 200),
      };
    // mailto:, tel:, sms: and the like: only which kind, never the address.
    return { targetHost: url.protocol.replace(/:$/, ''), targetPath: '' };
  } catch {
    return { targetHost: '', targetPath: '' };
  }
}

export interface Visit {
  siteId: string;
  /** The page's path in the site, as `locate` gives it ('' for home). */
  path: string;
  /** The live version number. */
  version: number;
}

/** The blobs of one point, in schema v2's order. */
export function pointBlobs(
  kind: StatKind,
  request: Request,
  visit: Pick<Visit, 'path'>,
  how: { by: CountedBy; source: Source; link?: LinkFields }
): string[] {
  const { source, link } = how;
  return [
    kind,
    `/${visit.path}`,
    countryOf(request),
    deviceClass(request.headers.get('User-Agent')),
    source.referrer,
    source.utm.utm_source,
    source.utm.utm_medium,
    source.utm.utm_campaign,
    source.utm.utm_content,
    source.utm.utm_term,
    source.app,
    source.channel,
    source.clickId,
    link?.key ?? '',
    link?.blockType ?? '',
    link?.targetHost ?? '',
    (link?.targetPath ?? '').slice(0, 200),
    (link?.label ?? '').slice(0, 100),
    how.by,
    STATS_SCHEMA,
  ];
}

/**
 * Writes one point for a view, a short-link click or a link press. Does
 * nothing without the binding (local dev, tests), and never throws: a
 * failed count mustn't stop the visitor. Whether the request counts
 * (`isCounted`) is the caller's.
 */
export function record(
  dataset: StatsDataset | undefined,
  kind: StatKind,
  request: Request,
  visit: Visit,
  how: { by: CountedBy; source?: Source; link?: LinkFields } = { by: 'get' }
): void {
  if (!dataset) return;
  try {
    dataset.writeDataPoint({
      indexes: [visit.siteId],
      blobs: pointBlobs(kind, request, visit, {
        by: how.by,
        source: how.source ?? sourceOf(request),
        link: how.link,
      }),
      doubles: [visit.version, 0],
    });
  } catch (error) {
    console.error('A page stat was not recorded', error);
  }
}

/**
 * A short link's click that couldn't be added to its total in D1 (#1506):
 * logged with the site and the link, and counted for the team's Growth
 * screen in Analytics Engine, which works while the database doesn't.
 * Nothing about the visitor is in either. The point isn't under a site's id,
 * so no page's stats and no nightly total ever has it.
 */
export function clickMissed(
  dataset: StatsDataset | undefined,
  siteId: string,
  linkName: string,
  error: unknown
): void {
  console.error(
    `A short link click was not counted: site ${siteId}, link ${linkName}`,
    loggable(error)
  );
  try {
    dataset?.writeDataPoint({
      indexes: [MISSED_CLICK],
      blobs: [MISSED_CLICK],
      doubles: [0, 0],
    });
  } catch (failed) {
    console.error('A page stat was not recorded', failed);
  }
}
