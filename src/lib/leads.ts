/*
 * The Levuche team's lead dashboard (owner's plan, 10 Dec 2026): every
 * creator the team researches, builds a showcase for and messages is one
 * lead, with its social accounts, its status and its history. Staff only
 * (isStaff): no creator role reaches a lead.
 *
 * Plain functions with no Next.js or database, so they're tested alone;
 * the database side is lead-store.ts.
 */

/** The platforms a lead's account can be on. */
export const LEAD_PLATFORMS = [
  'instagram',
  'youtube',
  'tiktok',
  'facebook',
  'x',
  'linkedin',
  'threads',
  'website',
  'email',
] as const;
export type LeadPlatform = (typeof LEAD_PLATFORMS)[number];

export const PLATFORM_NAMES: Record<LeadPlatform, string> = {
  instagram: 'Instagram',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  facebook: 'Facebook',
  x: 'X',
  linkedin: 'LinkedIn',
  threads: 'Threads',
  website: 'Website',
  email: 'Email',
};

export function isLeadPlatform(value: unknown): value is LeadPlatform {
  return (
    typeof value === 'string' &&
    (LEAD_PLATFORMS as readonly string[]).includes(value)
  );
}

/** Every status a lead can have, in the order the work goes. */
export const LEAD_STATUSES = [
  'researched',
  'qualified',
  'page_created',
  'page_ready',
  'showcase_ready',
  'messaged',
  'replied',
  'claimed',
  'rejected',
  'on_hold',
  'not_reachable',
  'declined',
  'expired',
  'do_not_contact',
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const STATUS_NAMES: Record<LeadStatus, string> = {
  researched: 'Researched',
  qualified: 'Qualified',
  page_created: 'Page created',
  page_ready: 'Page ready',
  showcase_ready: 'Showcase ready',
  messaged: 'Messaged',
  replied: 'Replied',
  claimed: 'Claimed',
  rejected: 'Rejected',
  on_hold: 'On hold',
  not_reachable: 'Not reachable',
  declined: 'Declined',
  expired: 'Expired',
  do_not_contact: 'Do not contact',
};

export function isLeadStatus(value: unknown): value is LeadStatus {
  return (
    typeof value === 'string' &&
    (LEAD_STATUSES as readonly string[]).includes(value)
  );
}

/**
 * Only a person sets these (plan, section 3): an AI agent is refused them.
 * Replied and declined read the creator's answer, and do not contact is a
 * promise to the creator, so they stay a team member's call. Messaged left
 * this list on 21 Dec 2026 (owner's decision): an agent that sent the DM
 * through Levuche's connector marks it, saying where it went.
 */
export const PERSON_ONLY: readonly LeadStatus[] = [
  'replied',
  'declined',
  'do_not_contact',
];

/**
 * An agent's move to one of these needs a note: for messaged, where the DM
 * went (the platform and the account it was sent from), so the lead's
 * history shows it. A person may add one but needn't.
 */
export const AGENT_NEEDS_NOTE: readonly LeadStatus[] = ['messaged'];

/** These come from the showcase record, never typed by hand or by an agent. */
export const SYSTEM_ONLY: readonly LeadStatus[] = ['claimed', 'expired'];

/** A move to one of these needs a reason. */
export const NEEDS_REASON: readonly LeadStatus[] = [
  'rejected',
  'on_hold',
  'do_not_contact',
];

/** The shortest reason a status takes. */
export const REASON_MIN = 3;

/** The statuses that count as work in progress, for leaving on_hold. */
const WORK: LeadStatus[] = [
  'researched',
  'qualified',
  'page_created',
  'page_ready',
  'showcase_ready',
];

/**
 * Where a lead can go from each status. do_not_contact can be set from
 * anywhere; leaving it is for an admin only (B10). claimed and expired are
 * listed so the showcase sync can set them, but no person or agent can.
 */
const MOVES: Record<LeadStatus, LeadStatus[]> = {
  researched: ['qualified', 'rejected', 'on_hold', 'not_reachable'],
  qualified: ['page_created', 'rejected', 'on_hold', 'not_reachable'],
  page_created: ['page_ready', 'rejected', 'on_hold', 'not_reachable'],
  page_ready: ['showcase_ready', 'rejected', 'on_hold', 'not_reachable'],
  showcase_ready: [
    'messaged',
    'on_hold',
    'not_reachable',
    'claimed',
    'expired',
  ],
  messaged: ['replied', 'declined', 'on_hold', 'claimed', 'expired'],
  replied: ['declined', 'on_hold', 'claimed', 'expired'],
  claimed: [],
  rejected: ['researched'],
  on_hold: [...WORK, 'rejected', 'not_reachable'],
  not_reachable: ['researched', 'on_hold', 'rejected'],
  declined: ['on_hold'],
  expired: ['showcase_ready', 'on_hold', 'rejected'],
  do_not_contact: ['researched', 'on_hold', 'rejected'],
};

/** Who is changing a lead. */
export interface LeadActor {
  /** The Buildbase user id of the team member (an agent acts for one). */
  userId: string;
  /** system: Levuche itself, setting claimed and expired from a showcase. */
  via: 'person' | 'agent' | 'system';
  /** The AI client's id, when via is agent. */
  clientId?: string | null;
  /** A staff admin (isStaffAdmin): the only one who can lift do_not_contact. */
  admin?: boolean;
  /** Their name, for the team's Slack post (team-slack.ts); never stored. */
  name?: string | null;
}

/** The statuses this actor may move a lead to from `from`. */
export function allowedMoves(from: LeadStatus, actor: LeadActor): LeadStatus[] {
  if (from === 'do_not_contact' && !actor.admin) return [];
  const next = [...MOVES[from]];
  if (from !== 'do_not_contact') next.push('do_not_contact');
  return next.filter(
    (to) =>
      !SYSTEM_ONLY.includes(to) &&
      !(actor.via === 'agent' && PERSON_ONLY.includes(to))
  );
}

/**
 * Why a move can't be made, in words for the team, or null when it can.
 * The reason is the trimmed reason the actor gave, if any.
 */
export function moveProblem(
  from: LeadStatus,
  to: LeadStatus,
  actor: LeadActor,
  reason?: string | null
): string | null {
  if (SYSTEM_ONLY.includes(to))
    return `${STATUS_NAMES[to]} comes from the showcase itself and can't be set by hand.`;
  if (actor.via === 'agent' && PERSON_ONLY.includes(to))
    return `Only a team member can set ${STATUS_NAMES[to]}, by hand.`;
  if (from === 'do_not_contact' && !actor.admin)
    return 'Only an admin can take a lead off Do not contact.';
  if (from === to) return `This lead is already ${STATUS_NAMES[to]}.`;
  if (!allowedMoves(from, actor).includes(to))
    return `A lead can't go from ${STATUS_NAMES[from]} to ${STATUS_NAMES[to]}.`;
  const needsReason = NEEDS_REASON.includes(to) || from === 'do_not_contact';
  if (needsReason && (reason ?? '').trim().length < REASON_MIN)
    return from === 'do_not_contact'
      ? 'Say why this lead can be contacted again.'
      : `Say why the lead is ${STATUS_NAMES[to]}.`;
  if (
    actor.via === 'agent' &&
    AGENT_NEEDS_NOTE.includes(to) &&
    (reason ?? '').trim().length < REASON_MIN
  )
    return 'Say where the message went: the platform and the account it was sent from.';
  return null;
}

/** Text limits, the same as the database's checks. */
export const LIMITS = {
  name: 120,
  niche: 120,
  language: 60,
  country: 60,
  notes: 2000,
  reason: 500,
  source: 120,
  brief: 2000,
} as const;

/**
 * Text as typed, trimmed, without control characters (newlines kept where
 * `lines`), or null when nothing is left. Too long is a problem for the
 * caller to report, so it is returned whole.
 */
export function cleanText(value: unknown, lines = false): string | null {
  if (typeof value !== 'string') return null;
  const strip = lines
    ? /[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]/g
    : /[\u0000-\u001f\u007f]/g;
  const text = value
    .replace(/\r\n?/g, '\n')
    .replace(strip, lines ? '' : ' ')
    .trim();
  return text ? text : null;
}

/** A yyyy-mm-dd date that is a real day, or null. */
export function cleanDate(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return null;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
    ? value
    : null;
}

export const PRIORITIES = ['low', 'medium', 'high'] as const;
export type LeadPriority = (typeof PRIORITIES)[number];
export function isPriority(value: unknown): value is LeadPriority {
  return (
    typeof value === 'string' &&
    (PRIORITIES as readonly string[]).includes(value)
  );
}

/** One social account, normalized. */
export interface ParsedAccount {
  platform: LeadPlatform;
  /** Lower case, no @, no slash or query: the unique key with platform. */
  handle: string;
  /** The canonical profile address (https), or mailto: for an email. */
  url: string;
}

export type ParseAccount =
  { ok: true; account: ParsedAccount } | { ok: false; problem: string };

/** Hosts that belong to each platform, without www. or m. */
const HOSTS: Partial<Record<LeadPlatform, string[]>> = {
  instagram: ['instagram.com', 'instagr.am'],
  youtube: ['youtube.com', 'youtu.be'],
  tiktok: ['tiktok.com'],
  facebook: ['facebook.com', 'fb.com'],
  x: ['x.com', 'twitter.com'],
  linkedin: ['linkedin.com'],
  threads: ['threads.net', 'threads.com'],
};

/** The platform a host belongs to, or 'website'. */
function platformOfHost(host: string): LeadPlatform {
  for (const [platform, hosts] of Object.entries(HOSTS))
    if (hosts!.some((h) => host === h || host.endsWith(`.${h}`)))
      return platform as LeadPlatform;
  return 'website';
}

/** First path parts that are pages, not accounts. */
const NOT_ACCOUNTS: Partial<Record<LeadPlatform, string[]>> = {
  instagram: ['p', 'reel', 'reels', 'explore', 'stories', 'accounts', 'tv'],
  x: ['home', 'i', 'search', 'explore', 'intent', 'share'],
  facebook: ['groups', 'watch', 'events', 'share', 'sharer', 'login'],
};

const SHAPES: Partial<Record<LeadPlatform, RegExp>> = {
  instagram: /^[a-z0-9._]{1,30}$/,
  threads: /^[a-z0-9._]{1,30}$/,
  tiktok: /^[a-z0-9._]{2,24}$/,
  x: /^[a-z0-9_]{1,15}$/,
  facebook: /^[a-z0-9.-]{2,80}$/,
};

const EMAIL = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

function urlOf(platform: LeadPlatform, handle: string, raw?: string): string {
  switch (platform) {
    case 'instagram':
      return `https://www.instagram.com/${handle}/`;
    case 'threads':
      return `https://www.threads.net/@${handle}`;
    case 'tiktok':
      return `https://www.tiktok.com/@${handle}`;
    case 'x':
      return `https://x.com/${handle}`;
    case 'facebook':
      return handle.startsWith('id:')
        ? `https://www.facebook.com/profile.php?id=${handle.slice(3)}`
        : `https://www.facebook.com/${handle}`;
    case 'linkedin':
      return `https://www.linkedin.com/${handle}/`;
    case 'youtube':
      // A channel id is case sensitive: keep it as typed in the address.
      return `https://www.youtube.com/${raw ?? (handle.includes('/') ? handle : `@${handle}`)}`;
    case 'website':
      return `https://${handle}`;
    case 'email':
      return `mailto:${handle}`;
  }
}

/** An account's public address from its stored handle (showcases use it). */
export const accountUrl = (platform: LeadPlatform, handle: string) =>
  urlOf(platform, handle);

const bad = (problem: string): ParseAccount => ({ ok: false, problem });

/**
 * Reads an account from a URL or a handle as typed or pasted, for the
 * platform picked (or the one the URL shows, when none is picked). Every
 * way of typing one account comes out the same (A4): capitals, a leading
 * @, a trailing slash, a query such as ?igsh=, m. or www. hosts. A URL on
 * another platform than the one picked is refused (A7), as is any address
 * that isn't http(s) (A8).
 */
export function parseAccount(
  input: unknown,
  picked?: LeadPlatform | null
): ParseAccount {
  if (typeof input !== 'string') return bad('Add a link or a handle.');
  let text = input.trim();
  if (!text) return bad('Add a link or a handle.');
  if (text.length > 500) return bad('That link is too long.');

  if (/^mailto:/i.test(text)) text = text.slice(7);
  if (picked === 'email' || (!picked && EMAIL.test(text.toLowerCase()))) {
    const email = text.toLowerCase();
    if (!EMAIL.test(email) || email.length > 200)
      return bad('That doesn’t look like an email address.');
    return {
      ok: true,
      account: { platform: 'email', handle: email, url: urlOf('email', email) },
    };
  }

  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(text)?.[1]?.toLowerCase();
  const looksLikeUrl =
    scheme !== undefined ||
    /^(www\.|m\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$)/i.test(text);
  if (!looksLikeUrl) {
    if (!picked) return bad('Pick the platform, or paste the profile link.');
    if (picked === 'website') return bad('Paste the website’s address.');
    return handleFor(picked, text.replace(/^@/, ''));
  }
  if (scheme && scheme !== 'http' && scheme !== 'https')
    return bad('Only web addresses (https://) can be saved.');

  let url: URL;
  try {
    url = new URL(scheme ? text : `https://${text}`);
  } catch {
    return bad('That link doesn’t work as an address.');
  }
  if (url.username || url.password)
    return bad('That link doesn’t work as an address.');
  const host = url.hostname.toLowerCase().replace(/^(www|m|mobile)\./, '');
  const platform = platformOfHost(host);
  if (picked && picked !== platform)
    return bad(
      platform === 'website'
        ? `That isn’t a ${PLATFORM_NAMES[picked]} link.`
        : `That is a ${PLATFORM_NAMES[platform]} link, not ${PLATFORM_NAMES[picked]}.`
    );
  const parts = url.pathname
    .split('/')
    .filter(Boolean)
    .map(decodeURIComponentSafe);

  if (platform === 'website') {
    if (!host.includes('.'))
      return bad('That link doesn’t work as an address.');
    const path = parts.join('/').toLowerCase();
    const handle = path ? `${host}/${path}` : host;
    if (handle.length > 200) return bad('That link is too long.');
    return {
      ok: true,
      account: { platform, handle, url: urlOf(platform, handle) },
    };
  }
  if (platform === 'youtube') return youtubeFrom(host, parts);
  if (platform === 'linkedin') {
    const [kind, slug] = parts;
    if ((kind === 'in' || kind === 'company') && slug)
      return handleFor('linkedin', `${kind}/${slug}`);
    return bad('Paste the LinkedIn profile link (linkedin.com/in/…).');
  }
  if (platform === 'facebook' && parts[0] === 'profile.php') {
    const id = url.searchParams.get('id');
    if (id && /^\d{1,30}$/.test(id))
      return {
        ok: true,
        account: {
          platform,
          handle: `id:${id}`,
          url: urlOf(platform, `id:${id}`),
        },
      };
    return bad('Paste the Facebook profile link.');
  }
  let first = parts[0] ?? '';
  if (platform === 'tiktok' || platform === 'threads') {
    if (!first.startsWith('@'))
      return bad(
        `Paste the ${PLATFORM_NAMES[platform]} profile link (…/@name).`
      );
  }
  first = first.replace(/^@/, '');
  if (!first || NOT_ACCOUNTS[platform]?.includes(first.toLowerCase()))
    return bad(
      `Paste the ${PLATFORM_NAMES[platform]} profile link, not a post.`
    );
  return handleFor(platform, first);
}

function decodeURIComponentSafe(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

function handleFor(platform: LeadPlatform, typed: string): ParseAccount {
  const handle = typed
    .trim()
    .replace(/^@/, '')
    .replace(/\/+$/, '')
    .toLowerCase();
  if (platform === 'youtube')
    return youtubeFrom('youtube.com', handle.split('/'));
  if (platform === 'linkedin') {
    const slug =
      handle.startsWith('in/') || handle.startsWith('company/')
        ? handle
        : `in/${handle}`;
    if (!/^(in|company)\/[a-z0-9\-_%.]{2,100}$/.test(slug))
      return bad('That doesn’t look like a LinkedIn profile.');
    return {
      ok: true,
      account: { platform, handle: slug, url: urlOf(platform, slug) },
    };
  }
  if (platform === 'website') return bad('Paste the website’s address.');
  const shape = SHAPES[platform];
  if (shape && !shape.test(handle))
    return bad(`That doesn’t look like a ${PLATFORM_NAMES[platform]} handle.`);
  return {
    ok: true,
    account: { platform, handle, url: urlOf(platform, handle) },
  };
}

/**
 * YouTube has three kinds of address for one channel: /@handle, /c/name
 * (and /user/name), and /channel/UC… Each is kept in its own form, so the
 * same form typed differently is caught; telling that a /c/ name and an
 * @handle are one channel needs the channel looked up (plan A5), which
 * is left for when the team adds the other form to the lead.
 */
function youtubeFrom(host: string, parts: string[]): ParseAccount {
  const bare = bad('Paste the YouTube channel link (youtube.com/@…).');
  if (host === 'youtu.be') return bare;
  const [first, second] = parts;
  if (!first) return bare;
  if (first.startsWith('@')) {
    const name = first.slice(1).toLowerCase();
    if (!/^[a-z0-9._-]{3,30}$/.test(name))
      return bad('That doesn’t look like a YouTube handle.');
    return {
      ok: true,
      account: {
        platform: 'youtube',
        handle: name,
        url: urlOf('youtube', name),
      },
    };
  }
  if (first === 'channel' && second && /^UC[A-Za-z0-9_-]{22}$/i.test(second))
    return {
      ok: true,
      account: {
        platform: 'youtube',
        handle: `channel/${second.toLowerCase()}`,
        url: urlOf(
          'youtube',
          `channel/${second.toLowerCase()}`,
          `channel/${second}`
        ),
      },
    };
  if (
    (first === 'c' || first === 'user') &&
    second &&
    /^[A-Za-z0-9._-]{1,100}$/.test(second)
  ) {
    const handle = `${first}/${second.toLowerCase()}`;
    return {
      ok: true,
      account: { platform: 'youtube', handle, url: urlOf('youtube', handle) },
    };
  }
  if (
    parts.length === 1 &&
    /^[a-z0-9._-]{3,30}$/i.test(first) &&
    !['watch', 'shorts', 'results', 'playlist', 'feed'].includes(
      first.toLowerCase()
    )
  ) {
    const name = first.toLowerCase();
    return {
      ok: true,
      account: {
        platform: 'youtube',
        handle: name,
        url: urlOf('youtube', name),
      },
    };
  }
  return bare;
}

/** A follower count as typed (1,200 or 12.5k or 1.2M), or null. */
export function parseFollowers(value: unknown): number | null | 'bad' {
  if (typeof value === 'number')
    return Number.isInteger(value) && value >= 0 && value < 1e10
      ? value
      : 'bad';
  if (typeof value !== 'string' || !value.trim()) return null;
  const m = /^(\d+(?:\.\d+)?)\s*([km])?$/i.exec(value.trim().replace(/,/g, ''));
  if (!m) return 'bad';
  const n =
    Number(m[1]) * (m[2] ? (m[2].toLowerCase() === 'k' ? 1e3 : 1e6) : 1);
  return Number.isFinite(n) && n < 1e10 ? Math.round(n) : 'bad';
}

/** A count in short words: 12.4K, 1.2M. */
export function shortCount(n: number | null | undefined): string {
  if (n == null) return '—';
  if (n < 1000) return String(n);
  if (n < 1e6)
    return `${(n / 1e3).toFixed(n < 1e4 ? 1 : 0).replace(/\.0$/, '')}K`;
  return `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
}
