/*
 * Showcase pages (#565): a page the Levuche team makes for a creator from
 * their public profile, to show them before they've signed up. Until the
 * creator claims it (#566), it is never public:
 *
 * - it opens only at its share link, /showcase/<name>/<code> on the app
 *   (the page's name on levuche.page and a short random code, since 18 Dec
 *   2026; older links are /showcase/<64-letter token> and still work), made
 *   by pressing Share; neither the showcase nor its link ends (owner, 10 Dec
 *   2026), so the team turns the link off, or makes a new one, which turns
 *   the older one off;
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
import {
  accountUrl,
  isLeadPlatform,
  LEAD_PLATFORMS,
  parseAccount,
  PLATFORM_NAMES,
  type LeadPlatform,
} from './leads.ts';
/**
 * How long a team member's removal can be undone from the browser they
 * pressed Remove in (owner, 9 Dec 2026). After that, the team restores it
 * from /staff/showcases or restore_showcase.
 */
export const UNDO_MINUTES = 10;

/** The shortest reason an admin's override takes: it must say why. */
export const OVERRIDE_REASON_MIN = 20;

/**
 * The end time of every showcase and share link: never, in practice (owner,
 * 10 Dec 2026: the links can't be guessed and the pages stay out of search
 * and analytics, so they don't need to end; they used to end after 30 and
 * 15 days). Kept as a far-off time rather than NULL so every "still working"
 * check stays one comparison: removing a showcase still ends it, by setting
 * its end to the moment of removal.
 */
export const FOREVER = '9999-12-31T23:59:59.999Z';

/**
 * The platforms a showcase can be made for: every platform the lead
 * dashboard knows (owner, 10 Dec 2026: Levuche reaches creators on every
 * platform, not only Instagram). Accounts are read the same way as a
 * lead's, by leads.ts, so a showcase and its lead name one account alike.
 */
export const SHOWCASE_PLATFORMS = LEAD_PLATFORMS;
export type ShowcasePlatform = LeadPlatform;

/** The account a showcase was made for: a platform and a public handle. */
export interface ShowcaseFor {
  platform: ShowcasePlatform;
  handle: string;
}

/**
 * An Instagram username: 1 to 30 letters, digits, dots and underscores,
 * not starting or ending with a dot, and no two dots together.
 */
const INSTAGRAM_HANDLE = /^(?!\.)(?!.*\.\.)(?!.*\.$)[a-z0-9._]{1,30}$/;

/** sites.showcase_for holds 3 to 80 characters (migration 0026). */
const KEY_MAX = 80;

/**
 * The account typed on the staff screen or by an agent: `@name`, `name`
 * or a profile link, in lower case; null when it isn't one. A bare handle
 * is on `platform` (Instagram unless another is given); a link says its
 * own platform, and one that isn't on `platform`, when it is given, is
 * refused. A website is its https:// address and an email its address.
 */
export function readShowcaseFor(
  typed: unknown,
  platform?: ShowcasePlatform | null
): ShowcaseFor | null {
  if (typeof typed !== 'string') return null;
  const text = typed.trim();
  // A link has a scheme or a path, and an email an @ inside it; anything
  // else (maya.makes too) is a handle, so a website is pasted as https://.
  const bare =
    !/^[a-z][a-z0-9+.-]*:/i.test(text) &&
    !text.includes('/') &&
    !text.includes('@', 1);
  const on = platform ?? (bare ? 'instagram' : null);
  // A bare handle goes in with its @, so maya.makes isn't read as an address.
  const read = parseAccount(
    bare && on !== 'email' && on !== 'website'
      ? `@${text.replace(/^@/, '')}`
      : text,
    on
  );
  if (!read.ok) return null;
  const account = read.account;
  if (
    account.platform === 'instagram' &&
    !INSTAGRAM_HANDLE.test(account.handle)
  )
    return null;
  if (showcaseKey(account).length > KEY_MAX) return null;
  return { platform: account.platform, handle: account.handle };
}

/** As stored in sites.showcase_for: '<platform>:<handle>'. */
export const showcaseKey = ({ platform, handle }: ShowcaseFor) =>
  `${platform}:${handle}`;

/**
 * sites.showcase_for read back; null for an ordinary page. What was stored
 * was read by readShowcaseFor, so it is taken as it is, once its platform
 * is known and the handle has no spaces (and is a real Instagram name).
 */
export function parseShowcaseKey(key: string | null): ShowcaseFor | null {
  if (!key || key.length > KEY_MAX) return null;
  const at = key.indexOf(':');
  if (at < 1) return null;
  const platform = key.slice(0, at);
  const handle = key.slice(at + 1);
  if (!isLeadPlatform(platform) || !handle || /\s/.test(handle)) return null;
  if (platform === 'instagram' && !INSTAGRAM_HANDLE.test(handle)) return null;
  return { platform, handle };
}

/** The handle as people write it on its platform. */
function shownHandle({ platform, handle }: ShowcaseFor): string {
  if (platform === 'website' || platform === 'email') return handle;
  if (platform === 'linkedin') return handle.replace(/^(in|company)\//, '');
  if (platform === 'facebook' && handle.startsWith('id:'))
    return `profile ${handle.slice(3)}`;
  if (platform === 'youtube' && handle.includes('/')) return handle;
  return `@${handle}`;
}

/** "@maya", "maya.example.com": the account alone, as a link's card names it. */
export const showcaseHandle = (account: ShowcaseFor) => shownHandle(account);

/** "@maya on Instagram", "maya.example.com", for the banner and screens. */
export const showcaseName = (account: ShowcaseFor) =>
  account.platform === 'website' || account.platform === 'email'
    ? shownHandle(account)
    : `${shownHandle(account)} on ${PLATFORM_NAMES[account.platform]}`;

/** The account's public profile, linked from the staff screen. */
export const showcaseProfile = ({ platform, handle }: ShowcaseFor) =>
  accountUrl(platform, handle);

/**
 * Sections a showcase never shows, because each would speak or collect for
 * a creator who hasn't said yes: a form takes visitors' answers, Save
 * contact hands out contact details as theirs, a message button starts a
 * conversation in their name, and selling takes money. A locked link stays
 * out too: a copy would carry its code. The editor keeps
 * them in the draft; the share link leaves them out, and the staff screen
 * names them.
 */
const SELLING = new Set([
  'featured-pack',
  'pack-row',
  'lead-magnet',
  'tip-jar',
  'service-card',
  'pricing-table',
]);
const LEFT_OUT = new Set([
  'form-section',
  'save-contact',
  'message-card',
  'locked-link',
]);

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
  'locked-link': 'Locked link',
};

/** The names of the sections a showcase leaves out, once each, in order. */
export function leftOutNames(blocks: readonly { type: string }[]): string[] {
  const names = blocks
    .filter((block) => leftOutOfShowcase(block.type))
    .map((block) => LEFT_OUT_NAMES[block.type] ?? 'Store');
  return [...new Set(names)];
}

/** A share link's token: 32 random bytes as 64 letters and digits. */
export function newShareToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('');
}

/** Whether a string could be a share token, before any database read. */
export const isShareToken = (token: string) => /^[0-9a-z]{64}$/.test(token);

/**
 * The letters of a showcase link's short code (owner, 18 Dec 2026): small
 * letters and digits with no 0, 1, i, l or o, so a code read off a screen
 * can't be mistaken.
 */
const CODE_LETTERS = '23456789abcdefghjkmnpqrstuvwxyz';

/** How long a showcase link's code is: 12 of 31 letters, about 59 bits. */
export const SHARE_CODE_LENGTH = 12;

/**
 * A new showcase link's code (owner, 18 Dec 2026): the links were a long
 * string of digits that looked like spam in a direct message, so a link is
 * now the page's own name and this short code, as
 * /showcase/<name>/<code>. The code alone is what opens the page, and
 * about 59 random bits still can't be guessed.
 */
export function newShareCode(): string {
  let code = '';
  // 248 is 8 × 31: bytes from 248 up are dropped, so every letter is as
  // likely as any other.
  while (code.length < SHARE_CODE_LENGTH)
    for (const byte of crypto.getRandomValues(new Uint8Array(16)))
      if (byte < 248 && code.length < SHARE_CODE_LENGTH)
        code += CODE_LETTERS[byte % 31];
  return code;
}

/** Whether a string could be a showcase link's short code. */
export const isShareCode = (code: string) =>
  new RegExp(`^[${CODE_LETTERS}]{${SHARE_CODE_LENGTH}}$`).test(code);

/**
 * Whether a string could open a showcase: a short code, or a 64-letter
 * token from a link made before 18 Dec 2026, which still works.
 */
export const isShowcaseLinkToken = (token: string) =>
  isShareCode(token) || isShareToken(token);

/** A page's name on levuche.page, as it may stand in a showcase link. */
const PAGE_NAME = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/**
 * The path of a showcase link: the page's name on levuche.page, then the
 * code, so the creator sees their own name in it (owner, 18 Dec 2026).
 * The name is only for people: a visit is checked against the code alone,
 * and a link whose name is no longer the page's is sent on to the one that
 * is. With no name, the bare /showcase/<code>, which works too.
 */
export function showcaseLinkPath(
  token: string,
  handle?: string | null
): string {
  return handle && PAGE_NAME.test(handle)
    ? `/showcase/${handle}/${token}`
    : `/showcase/${token}`;
}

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
  /** The frame the page is drawn in, for screen readers. */
  frameTitle: 'The page',
  /**
   * The line and picture of a link's card in a chat where it names nobody:
   * an example, a link that doesn't work, and the notices. A showcase made
   * for someone has a card of its own (`made`, showcaseCardWords).
   */
  card: {
    line: 'A creator page made with Levuche.',
    picture: '/share/levuche.png',
    pictureAlt: 'Levuche: your link in bio, now a shop.',
  },
  /**
   * A showcase link's card in a chat, made for the creator it was sent to
   * (22 Dec 2026, in place of the 12 Dec rule that it name nobody): a
   * generic card read as an ad in a direct message. Their name and photo
   * are already on the page the link opens.
   */
  made: {
    /** "A page made for @maya.makes" */
    title: (handle: string) => `A page made for ${handle}`,
    /** "A page for Maya Makes, made by Levuche as a preview. …" */
    line: (name: string) =>
      `A page for ${name}, made by Levuche as a preview. Only people with this link can see it.`,
    pictureAlt: (name: string) => `The photo and name of ${name}`,
  },
  removed: {
    title: 'This page is gone',
    body: 'It was taken down at once, and Levuche won’t make another one for this account.',
  },
  /**
   * What the link itself says once its page was removed (26 Dec 2026): whose
   * page it was, and the way back. Never the page's photo, words or
   * pictures: whoever removed it expects those to be gone.
   */
  removedLink: {
    title: 'This page was removed',
    body: 'Levuche made it as a preview, and nobody can see it now.',
    madeFor: 'Made for',
    address: 'Its address',
    removedOn: 'Removed',
    ask: 'Changed your mind? Bring it back as it was, on this same link.',
    button: 'Bring it back',
    after:
      'It stays a preview: only people with this link will see it, and you can remove it again.',
    kept: 'Levuche keeps a hidden copy so it can come back.',
    keptLink: 'How to have it deleted',
    refused: {
      'not-team':
        'You’re signed in as the Levuche team, and the team didn’t remove this page: it may have been the creator. An admin can override that from Showcase pages, with a reason.',
      'do-not-contact': 'It can’t be brought back from this link.',
    },
  },
  /** Asked before anything is recorded (owner, 9 Dec 2026). */
  confirmRemove: {
    title: 'Remove this page?',
    body: 'It comes down at once, for everyone with this link. If you change your mind, this same link can bring it back.',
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
    title: 'This link doesn’t work any more',
    body: 'It may have been turned off or replaced. Ask whoever sent it for a new one.',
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

/** The words of a showcase link's card in a chat (SHOWCASE_WORDS.made). */
export interface ShowcaseCardWords {
  /** The creator's name on the page, or their handle where it has none. */
  name: string;
  title: string;
  line: string;
  pictureAlt: string;
}

/**
 * The card a showcase link shows in a chat, for the account it was made
 * for: their handle in the title, and the name on their page (or the
 * handle) in the line and the picture's description. Only that showcase's
 * own account and page are read, nothing from its lead.
 */
export function showcaseCardWords(
  account: ShowcaseFor,
  pageName: string | null
): ShowcaseCardWords {
  const handle = showcaseHandle(account);
  const name = pageName?.replace(/\s+/g, ' ').trim().slice(0, 60) || handle;
  return {
    name,
    title: SHOWCASE_WORDS.made.title(handle),
    line: SHOWCASE_WORDS.made.line(name),
    pictureAlt: SHOWCASE_WORDS.made.pictureAlt(name),
  };
}

/**
 * Where a showcase link's card picture is drawn: under the link's code,
 * which is what opens it, with a version that changes whenever what it's
 * drawn from does, so a chat app fetches the new one.
 */
export const showcaseCardPath = (token: string, version: string) =>
  `/showcase/${token}/card.png?v=${encodeURIComponent(version)}`;
