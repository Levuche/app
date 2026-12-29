/*
 * The words the Stats tab (#461), the Home summary and agents (#463) use
 * for what page stats hold: channels, devices, block types and the lines
 * that say what is and isn't counted. Plain words for creators.
 */
import type { Range } from './page-stats.ts';

export const CHANNEL_NAMES: Record<string, string> = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  threads: 'Threads',
  youtube: 'YouTube',
  x: 'X (Twitter)',
  linkedin: 'LinkedIn',
  pinterest: 'Pinterest',
  snapchat: 'Snapchat',
  whatsapp: 'WhatsApp',
  telegram: 'Telegram',
  reddit: 'Reddit',
  line: 'LINE',
  search: 'Search engines',
  email: 'Email and newsletters',
  qr: 'QR code scans',
  levuche: 'Other Levuche pages',
  internal: 'Your own pages',
  self: 'Your own visits',
  other: 'Other sites',
  direct: 'Typed or unknown',
  '(other)': 'Others',
};

/**
 * A channel in creators' words. A visit with no channel recorded (an empty
 * value) is typed or unknown, like `direct`, never a blank name (#689).
 */
export const channelName = (value: string) =>
  CHANNEL_NAMES[value.trim() || 'direct'] ?? value;

/** Codes that aren't a country: none known (Cloudflare's XX, CLDR's ZZ), and Tor. */
const NOT_A_COUNTRY: Record<string, string> = {
  '': 'Unknown',
  XX: 'Unknown',
  ZZ: 'Unknown',
  T1: 'Tor network',
};

let regionNames: Intl.DisplayNames | null | undefined;

/**
 * A visitor's country by name, as "India" for `IN`, not the two-letter code
 * (#689). The code stays where no name is known for it.
 */
export function countryName(code: string): string {
  const upper = code.trim().toUpperCase();
  if (upper in NOT_A_COUNTRY) return NOT_A_COUNTRY[upper];
  if (regionNames === undefined) {
    try {
      regionNames = new Intl.DisplayNames(['en'], {
        type: 'region',
        fallback: 'none',
      });
    } catch {
      regionNames = null;
    }
  }
  try {
    return regionNames?.of(upper) ?? code;
  } catch {
    return code;
  }
}

export const DEVICE_NAMES: Record<string, string> = {
  phone: 'Phones',
  tablet: 'Tablets',
  desktop: 'Computers',
};

export const RANGE_NAMES: Record<Range, string> = {
  7: 'Last 7 days',
  30: 'Last 30 days',
  90: 'Last 90 days',
  365: 'Last 12 months',
};

/** The range before this one, for "up 25% from the 30 days before". */
export const RANGE_BEFORE: Record<Range, string> = {
  7: '7 days before',
  30: '30 days before',
  90: '90 days before',
  365: '12 months before',
};

/** "Home" for /, "/shop" as it is, a short link's name. */
export const pageName = (path: string) => (path === '/' ? 'Home' : path);

/** Where a link goes, in a few words: shop.example/hat, Email, Phone. */
export function targetName(host: string, path: string) {
  if (host === 'mailto') return 'Email';
  if (host === 'tel') return 'Phone call';
  if (host === 'sms') return 'Text message';
  if (!host) return 'Unknown';
  return `${host}${path && path !== '/' ? path : ''}`;
}

/** A section's name from its block type: link-list → Link list. */
export const sectionName = (blockType: string) =>
  blockType === 'footer'
    ? 'Footer'
    : blockType
      ? blockType.charAt(0).toUpperCase() +
        blockType.slice(1).replace(/-/g, ' ')
      : 'Section';

export const STATS_WORDS = {
  empty: 'No visits yet. Share your page to see where visitors come from.',
  unavailable: 'Stats can’t be read right now.',
  history:
    'Stats can’t be read right now, so these are the daily totals kept so far, up to yesterday.',
  sampled:
    'Busy days are counted from a sample, so some numbers are estimates.',
  explainer:
    'Counted with no cookies and nothing stored on visitors’ phones. Some browsers don’t report link clicks (Firefox, Brave and some blockers), and visitors who asked not to be tracked aren’t counted. A reload is another view.',
  shortLinksExact:
    'Short links are counted in every browser. Settings has each one’s exact total, with visitors who asked not to be tracked.',
};

/** Whether two time zones' clocks read the same at a moment. */
export function sameClock(a: string, b: string, at = new Date()): boolean {
  const clock = (timeZone: string) =>
    at.toLocaleString('en-GB', {
      timeZone,
      dateStyle: 'short',
      timeStyle: 'short',
    });
  return a === b || clock(a) === clock(b);
}

/**
 * Which time zone the days are in (#689). 12 months are in UTC whoever
 * looks, as only UTC daily totals are kept that far back.
 */
export function daysIn(zone: string, range: Range): string {
  if (range === 365)
    return 'Days here follow London’s winter time, because only daily totals are kept that far back.';
  return zone === 'UTC'
    ? 'Days here follow London’s winter time.'
    : `Days are in your time zone, ${zone.replaceAll('_', ' ')}.`;
}

/** "+25%", "−10%", "new" or "" for the change against the range before. */
export function change(now: number, before: number): string {
  if (!before) return now ? 'new' : '';
  const pct = Math.round(((now - before) / before) * 100);
  if (pct === 0) return 'same';
  return pct > 0 ? `+${pct}%` : `−${Math.abs(pct)}%`;
}

/**
 * The change against the range before as a line that reads on its own
 * beside the number (#708): "up 25% from the 30 days before", "down 10%
 * from…", "same as…", or "none in the 30 days before" when there was
 * nothing to compare with. Empty with nothing in either range.
 */
export function changeWords(now: number, before: number, range: Range) {
  const moved = change(now, before);
  const then = RANGE_BEFORE[range];
  if (!moved) return '';
  if (moved === 'new') return `none in the ${then}`;
  if (moved === 'same') return `same as the ${then}`;
  return moved.startsWith('+')
    ? `up ${moved.slice(1)} from the ${then}`
    : `down ${moved.slice(1)} from the ${then}`;
}

/** Link clicks ÷ views, as a percentage, or a dash with no views. */
export const clickRate = (links: number, views: number) =>
  views ? `${Math.round((links / views) * 100)}%` : '–';
