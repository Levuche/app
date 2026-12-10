/*
 * Showcase pages (#565): a page the Levuche team makes for a creator from
 * their public profile, to show them before they've signed up. Until the
 * creator claims it (#566), it is never public:
 *
 * - it opens only at a share link, /showcase/<token> on the app, made by
 *   pressing Share; each link works for SHARE_HOURS and each press makes a
 *   new one, leaving the others to end on their own time;
 * - it can't be published, and its private preview link stays off, so its
 *   address on levuche.page shows nothing while its handle stays held;
 * - the share link's page carries no analytics, tags, cookie banner or
 *   error tracking (private-paths.ts), says `noindex` in a header and a
 *   meta tag, isn't in any sitemap, isn't cached and sends no referrer;
 * - every view carries the "Preview only" banner, and the sections that
 *   would speak or collect for the creator are left out (LEFT_OUT).
 *
 * Plain functions with no Next.js or database, so they're tested alone;
 * the database side is showcase-store.ts.
 */
/**
 * How long one share link works (owner, 10 Dec 2026: creators don't always
 * look the same day). Never past the showcase's own end: a link made late
 * ends with it (shareShowcase).
 */
export const SHARE_DAYS = 15;
export const SHARE_HOURS = SHARE_DAYS * 24;
/** The same, in words: "15 days". */
export const SHARE_FOR = `${SHARE_DAYS} days`;

/**
 * How long a team member's removal can be undone from the browser they
 * pressed Remove in (owner, 9 Dec 2026). After that, the team restores it
 * from /staff/showcases or restore_showcase.
 */
export const UNDO_MINUTES = 10;

/** The shortest reason an admin's override takes: it must say why. */
export const OVERRIDE_REASON_MIN = 20;

/** How long a showcase waits to be claimed before it ends (decision C3). */
export const SHOWCASE_DAYS = 30;

/**
 * The end time of a share link made while its showcase is permanent: never,
 * in practice. Kept as a far-off time rather than NULL so every "still
 * working" check stays one comparison.
 */
export const FOREVER = '9999-12-31T23:59:59.999Z';

/** The platforms a showcase can be made for. Instagram first. */
export const SHOWCASE_PLATFORMS = ['instagram'] as const;
export type ShowcasePlatform = (typeof SHOWCASE_PLATFORMS)[number];

/** The account a showcase was made for: a platform and a public handle. */
export interface ShowcaseFor {
  platform: ShowcasePlatform;
  handle: string;
}

const PLATFORM_NAMES: Record<ShowcasePlatform, string> = {
  instagram: 'Instagram',
};

/**
 * An Instagram username: 1 to 30 letters, digits, dots and underscores,
 * not starting or ending with a dot, and no two dots together.
 */
const INSTAGRAM_HANDLE = /^(?!\.)(?!.*\.\.)(?!.*\.$)[a-z0-9._]{1,30}$/;

/**
 * The handle typed on the staff screen, as `@name`, `name` or a profile
 * link (instagram.com/name), in lower case; null when it isn't one.
 */
export function readShowcaseFor(
  typed: unknown,
  platform: ShowcasePlatform = 'instagram'
): ShowcaseFor | null {
  if (typeof typed !== 'string') return null;
  let value = typed.trim().toLowerCase();
  const link =
    /^(?:https?:\/\/)?(?:www\.)?instagram\.com\/([^/?#]+)\/?(?:[?#].*)?$/.exec(
      value
    );
  if (link) value = link[1];
  value = value.replace(/^@/, '');
  return INSTAGRAM_HANDLE.test(value) ? { platform, handle: value } : null;
}

/** As stored in sites.showcase_for: '<platform>:<handle>'. */
export const showcaseKey = ({ platform, handle }: ShowcaseFor) =>
  `${platform}:${handle}`;

/** sites.showcase_for read back; null for an ordinary page. */
export function parseShowcaseKey(key: string | null): ShowcaseFor | null {
  if (!key) return null;
  const at = key.indexOf(':');
  const platform = key.slice(0, at);
  if (!(SHOWCASE_PLATFORMS as readonly string[]).includes(platform))
    return null;
  return readShowcaseFor(key.slice(at + 1), platform as ShowcasePlatform);
}

/** "@maya on Instagram", for the banner and the staff screen. */
export const showcaseName = ({ platform, handle }: ShowcaseFor) =>
  `@${handle} on ${PLATFORM_NAMES[platform]}`;

/** The account's public profile, linked from the staff screen. */
export const showcaseProfile = ({ handle }: ShowcaseFor) =>
  `https://www.instagram.com/${handle}/`;

/**
 * Sections a showcase never shows, because each would speak or collect for
 * a creator who hasn't said yes: a form takes visitors' answers, Save
 * contact hands out contact details as theirs, a message button starts a
 * conversation in their name, and selling takes money. The editor keeps
 * them in the draft; the share link leaves them out, and the staff screen
 * names them.
 */
const SELLING = new Set(['featured-pack', 'pack-row']);
const LEFT_OUT = new Set(['form-section', 'save-contact', 'message-card']);

/**
 * Whether a section is left out. The selling sections are named here as
 * well as in blocks.ts's SELLING_BLOCKS, because blocks.ts can't load in
 * plain tests; the share link's page also checks isSellingBlock, so a new
 * selling section is left out even before it's added here.
 */
export const leftOutOfShowcase = (type: string) =>
  LEFT_OUT.has(type) || SELLING.has(type);

const LEFT_OUT_NAMES: Record<string, string> = {
  'form-section': 'Form',
  'save-contact': 'Save contact',
  'message-card': 'Message button',
};

/** The names of the sections a showcase leaves out, once each, in order. */
export function leftOutNames(blocks: readonly { type: string }[]): string[] {
  const names = blocks
    .filter((block) => leftOutOfShowcase(block.type))
    .map((block) => LEFT_OUT_NAMES[block.type] ?? 'Selling');
  return [...new Set(names)];
}

/** A share link's token: 32 random bytes as 64 letters and digits. */
export function newShareToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('');
}

/** Whether a string could be a share token, before any database read. */
export const isShareToken = (token: string) => /^[0-9a-z]{64}$/.test(token);

/** The token's SHA-256 in hex: all that's kept of it. */
export async function hashShareToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(token)
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');
}

/** `hours` after `from`, as an ISO time. */
export const hoursAfter = (from: Date, hours: number) =>
  new Date(from.getTime() + hours * 3600_000).toISOString();

/** The words on every view of a showcase. */
export const SHOWCASE_WORDS = {
  badge: 'Preview only',
  /** "Made by Levuche as a preview for @maya on Instagram." */
  madeFor: (name: string) => `Made by Levuche as a preview for ${name}.`,
  notRunBy:
    'Not run by them, and not live: only people with this link can see it.',
  claimAsk:
    'Is this you? Make it yours: sign in and pay the one-time page fee.',
  claim: 'Claim this page',
  removeAsk: 'Not you, or don’t want it?',
  remove: 'Remove this page',
  title: 'Page preview',
  removed: {
    title: 'This page is gone',
    body: 'It was taken down at once, and won’t be made again. Nothing about you is kept beyond the account name it was made for.',
  },
  /** Asked before anything is recorded (owner, 9 Dec 2026). */
  confirmRemove: {
    title: 'Remove this page for good?',
    body: 'The creator won’t be shown it again.',
    yes: 'Yes, remove it',
    no: 'Keep it',
  },
  /** Shown to the team member who removed it, for UNDO_MINUTES. */
  undo: {
    ask: (minutes: number) =>
      `Removed it by mistake? You’re signed in as the Levuche team, so you can undo this for ${minutes} minutes.`,
    button: 'Undo',
    refused: {
      expired:
        'Undo has ended. Restore it from Showcase pages in the team’s screens instead.',
      'not-yours':
        'Only the team member who removed it can undo it here. Restore it from Showcase pages instead.',
      'not-now':
        'It couldn’t come back: the page was paused, deleted or claimed meanwhile.',
      gone: 'Nothing to undo: it may have been brought back already.',
    } as Record<string, string>,
  },
  gone: {
    title: 'This link has ended',
    body: `Preview links work for ${SHARE_FOR}. Ask whoever sent it for a new one.`,
  },
  /**
   * A permanent showcase (owner, 9 Dec 2026): an example the team keeps,
   * linked from levuche.com/showcases. Its link is public, so it offers no
   * claim or removal, and it says it's an example rather than a preview.
   */
  permanent: {
    badge: 'Example page',
    madeFor: (name: string) => `Made by Levuche as an example for ${name}.`,
    notRunBy: 'Not run by them: it shows what a Levuche page can look like.',
    copy: 'Make a page like this',
  },
} as const;

/**
 * Where a showcase stands, for the team's table (#564). The first that
 * holds wins: removed (from a share link), claimed, paused, permanent, ended, someone at
 * the checkout, a share link working, or none working.
 */
export type ShowcaseState =
  | 'removed'
  | 'claimed'
  | 'paused'
  | 'permanent'
  | 'ended'
  | 'paying'
  | 'shared'
  | 'waiting';

export const SHOWCASE_STATES: Record<
  ShowcaseState,
  { label: string; tone: 'good' | 'busy' | 'quiet' | 'bad' }
> = {
  shared: { label: 'Link working', tone: 'busy' },
  waiting: { label: 'Not shared now', tone: 'quiet' },
  paying: { label: 'At checkout', tone: 'busy' },
  permanent: { label: 'Permanent', tone: 'good' },
  claimed: { label: 'Claimed', tone: 'good' },
  ended: { label: 'Ended', tone: 'quiet' },
  paused: { label: 'Paused', tone: 'bad' },
  removed: { label: 'Removed', tone: 'bad' },
};

export function showcaseState(
  row: {
    claim: unknown;
    removedAt: string | null;
    status: string;
    endsAt: string | null;
    paying: number;
    openLinks: number;
    permanent?: boolean;
  },
  now: string
): ShowcaseState {
  if (row.removedAt) return 'removed';
  if (row.claim) return 'claimed';
  if (row.status === 'paused') return 'paused';
  if (row.permanent) return 'permanent';
  if (!row.endsAt || row.endsAt <= now) return 'ended';
  if (row.paying > 0) return 'paying';
  return row.openLinks > 0 ? 'shared' : 'waiting';
}

/** How long starting to pay holds a showcase for one claimer (#566). */
export const CLAIM_HOLD_MINUTES = 30;
