/*
 * Which block a link pasted into the page editor becomes (#12). A YouTube
 * video becomes a video, a Spotify album a player, an Instagram profile a
 * social card, and any other web page a link.
 *
 * Every check is @levuche/ui's own: `isSafeHref` decides whether the text is
 * a link the page may use, the embed parsers (`embedFor` with `youtubeId`,
 * `calendarEmbed`, `ticketsFor`) decide which player takes it, and the
 * social profile helpers (`socialPlatformFromHref`, `cleanUsername`,
 * `socialProfileHref`) decide whose profile it is. So a site ui learns to
 * play is picked up here too, and the blocks check the same link again when
 * they draw it. The one list of sites kept here is of booking services
 * (`isBookingPage`, section-links.ts, #249), as ui frames any https page as
 * a booking page; and the one list of words is of a platform's own pages
 * (`NOT_A_PROFILE`), which ui's list doesn't all have yet.
 *
 * Plain data and functions, so they run in the editor and in tests.
 */
import {
  calendarEmbed,
  channelOf,
  cleanMessageTarget,
  cleanMessageText,
  cleanUsername,
  embedFor,
  feedAddress,
  isSafeHref,
  messageHref,
  readComponentLink,
  socialPlatformFromHref,
  socialProfileHref,
  SOCIAL_PLATFORM_INFO,
  TEXT_LIMITS,
  ticketsFor,
  youtubeId,
  type EmbedService,
  type MessageChannel,
  type SocialPlatform,
  githubRepo,
  githubUser,
  npmPackage,
} from '@levuche/ui';
import { isBookingPage } from './section-links.ts';
import {
  appOwnedSettings,
  blockPanel,
  isEditorBlock,
  savedProps,
  type EditorBlockType,
} from './blocks.ts';
import { cleanLink } from './clean-link.ts';

/** One block a pasted link can become, filled in with the link. */
export interface LinkChoice {
  type: EditorBlockType;
  /** The choice's name in the menu, as "YouTube card". */
  label: string;
  /** A line under it in the menu, saying what the block does. */
  hint: string;
  /** What the new block starts with. */
  props: Record<string, unknown>;
}

/** The longest text read as a link; longer is something else. */
const MAX_LINK_LENGTH = 2000;

/**
 * The text with "https://" put in front when it's an address typed without
 * it, as "instagram.com/riya" or "www.example.com": a host of letters,
 * digits, dots and hyphens ending in a name of letters (.com, .page), then
 * nothing or a path. Anything else is given back as it was.
 */
function withScheme(value: string): string {
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return value;
  const host = value.split(/[/?#]/, 1)[0];
  const labels = host.split('.');
  const plain = labels.every((label) =>
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)
  );
  return labels.length > 1 && plain && /^[a-z]{2,63}$/i.test(labels.at(-1)!)
    ? `https://${value}`
    : value;
}

/**
 * The link in pasted text, or null when the text isn't one link to a web
 * page: words around it, a relative address, or anything ui's `isSafeHref`
 * turns away (javascript:, hidden characters…). An address typed without
 * "https://" counts, and gets it.
 */
export function linkFromPaste(text: string): string | null {
  const typed = text.trim();
  if (!typed || typed.length > MAX_LINK_LENGTH || /\s/.test(typed)) return null;
  const value = withScheme(typed);
  if (!/^https?:\/\//i.test(value) || !isSafeHref(value)) return null;
  try {
    // A page on the web has a host with a dot in it.
    // Without the parts the app added to say who shared it (#290).
    return new URL(value).hostname.includes('.') ? cleanLink(value) : null;
  } catch {
    return null;
  }
}

/**
 * The sites whose component links the editor reads: Levuche's public
 * gallery (levuche.com/components) and its dev copy. A component link
 * there is a block and its settings, copied with the gallery's Copy link.
 */
export const COMPONENT_LINK_ORIGINS = [
  'https://levuche.com',
  'https://www.levuche.com',
  'https://dev.levuche.com',
] as const;

/**
 * The block a component link from the gallery adds, with the settings it
 * carries (only those the editor keeps; never a picture), or null when the
 * text isn't one, or names a section the editor doesn't offer yet.
 */
export function componentChoice(text: string): LinkChoice | null {
  const read = readComponentLink(text, COMPONENT_LINK_ORIGINS);
  if (!read || !isEditorBlock(read.id)) return null;
  const props = savedProps(read.id, read.settings) ?? {};
  // What the app reads itself (a GitHub profile's, #12) comes from the
  // source, never from a link anyone can write.
  for (const name of appOwnedSettings(read.id)) delete props[name];
  return {
    type: read.id,
    label: blockPanel(read.id)?.label ?? 'Section',
    hint: 'As shown in the Levuche gallery',
    props,
  };
}

/** The block that plays each service's links. */
const PLAYERS: Record<
  EmbedService,
  { type: EditorBlockType; label: string; hint: string }
> = {
  youtube: {
    type: 'youtube-video',
    label: 'Video',
    hint: 'Plays in your page',
  },
  spotify: {
    type: 'spotify-embed',
    label: 'Spotify player',
    hint: 'Plays in your page',
  },
  soundcloud: {
    type: 'soundcloud-embed',
    label: 'SoundCloud player',
    hint: 'Plays in your page',
  },
  applemusic: {
    type: 'apple-music-embed',
    label: 'Apple Music player',
    hint: 'Plays in your page',
  },
  deezer: {
    type: 'deezer-embed',
    label: 'Deezer player',
    hint: 'Plays in your page',
  },
  // ui 0.30.0 (#1245): an album, a song or a playlist. An artist's page
  // and a podcast have no player, so they stay a plain link.
  amazonmusic: {
    type: 'amazon-music-embed',
    label: 'Amazon Music player',
    hint: 'Plays in your page',
  },
  tiktok: {
    type: 'tiktok-video',
    label: 'TikTok video',
    hint: 'Plays in your page',
  },
  instagram: {
    type: 'instagram-post',
    label: 'Instagram post',
    hint: 'Shows in your page',
  },
  vimeo: { type: 'link-embed', label: 'Video', hint: 'Plays in your page' },
  loom: { type: 'link-embed', label: 'Video', hint: 'Plays in your page' },
  // ui 0.25.0: the any-link section plays these too (app#12).
  applepodcasts: {
    type: 'link-embed',
    label: 'Podcast player',
    hint: 'Plays in your page',
  },
  // Twitch's player needs the page's address, which a live page (no
  // script) can't fill in, so its button opens the video on Twitch there.
  twitch: {
    type: 'link-embed',
    label: 'Twitch video',
    hint: 'Opens on Twitch from your page',
  },
  x: { type: 'link-embed', label: 'Post from X', hint: 'Shows in your page' },
  threads: {
    type: 'link-embed',
    label: 'Threads post',
    hint: 'Shows in your page',
  },
};

/**
 * Where a YouTube link starts playing, in whole seconds, from its `t`
 * (`95`, `95s`, `1m35s`, `1h2m3s`) or an embed link's `start`, in the query
 * or after "#". Undefined when it has none, or starts at 0.
 */
export function youtubeStart(link: string): number | undefined {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return undefined;
  }
  const hash = new URLSearchParams(url.hash.slice(1));
  const value = [url.searchParams, hash]
    .flatMap((params) => [params.get('t'), params.get('start')])
    .find((one) => one !== null)
    ?.trim()
    .toLowerCase();
  if (!value) return undefined;
  let seconds: number;
  if (/^\d{1,6}s?$/.test(value)) seconds = parseInt(value, 10);
  else {
    const parts = /^(?:(\d{1,3})h)?(?:(\d{1,4})m)?(?:(\d{1,6})s)?$/.exec(value);
    if (!parts || !(parts[1] || parts[2] || parts[3])) return undefined;
    const [hours, minutes, secs] = parts.slice(1).map((n) => Number(n ?? 0));
    seconds = hours * 3600 + minutes * 60 + secs;
  }
  return seconds > 0 ? seconds : undefined;
}

/** The player for a link, or null when no player takes it. */
function playerFor(link: string): LinkChoice | null {
  const embed = embedFor(link, { youtubeId });
  if (!embed) return null;
  const { type, label, hint } = PLAYERS[embed.service];
  // The YouTube block keeps the whole link, plays a Short upright, and
  // starts where the link does (its `start`, which ui's player reads).
  if (embed.service === 'youtube') {
    const start = youtubeStart(link);
    return {
      type,
      label,
      hint,
      props: {
        video: link,
        ...(embed.shape === 'vertical' ? { vertical: true } : {}),
        ...(start ? { start } : {}),
      },
    };
  }
  return { type, label, hint, props: { url: link } };
}

/**
 * A platform's own pages, which a profile's address can look like
 * (x.com/home, instagram.com/explore, github.com/settings). ui's
 * `cleanUsername` turns away some itself (its own NOT_A_PROFILE: home,
 * explore, groups, profile.php…) but not all (settings, notifications,
 * messages…), so this list holds them all until ui's does, with
 * Telegram's own pages (joinchat, proxy, addstickers…) that a Message
 * button's username can look like too.
 * Lower case, compared with the handle read from the link. A handle that
 * ends in ".php" (home.php, story.php) is a page of the site's too.
 */
export const NOT_A_PROFILE = new Set([
  'about',
  'account',
  'accounts',
  'addemoji',
  'addstickers',
  'addtheme',
  'ads',
  'bookmarks',
  'business',
  'careers',
  'collections',
  'compose',
  'confirmphone',
  'dashboard',
  'developers',
  'direct',
  'directory',
  'download',
  'downloads',
  'enterprise',
  'events',
  'explore',
  'features',
  'feed',
  'friends',
  'gaming',
  'groups',
  'hashtag',
  'help',
  'home',
  'i',
  'ideas',
  'intent',
  'jobs',
  'joinchat',
  'legal',
  'login',
  'logout',
  'marketplace',
  'messages',
  'notifications',
  'pages',
  'pricing',
  'privacy',
  'proxy',
  'search',
  'setlanguage',
  'settings',
  'share',
  'sharer',
  'signup',
  'socks',
  'sponsors',
  'support',
  'terms',
  'topics',
  'tos',
  'trending',
  'videos',
  'watch',
]);

/**
 * The host a platform's profiles are compared on: without "www.", a
 * phone's "m." or "mobile.", a country's "fr." on LinkedIn and Pinterest,
 * and with the old name for the new (twitter.com is x.com, threads.com is
 * threads.net, as ui writes them). YouTube Music shows the same channels
 * as YouTube, and telegram.me the same names as t.me.
 */
function profileHost(url: URL): string {
  const SAME_SITE: Record<string, string> = {
    'twitter.com': 'x.com',
    'threads.com': 'threads.net',
    'music.youtube.com': 'youtube.com',
    'telegram.me': 't.me',
  };
  const host = url.hostname
    .toLowerCase()
    .replace(/\.$/, '')
    .replace(/^(?:www|m|mobile)\./, '')
    .replace(/^[a-z]{2}\.(linkedin\.com|pinterest\.com)$/, '$1');
  return SAME_SITE[host] ?? host;
}

/** An address as two addresses are compared: the host as above, no
 * trailing slash, in any case. */
function sameAddress(a: URL, b: URL) {
  const path = (url: URL) => url.pathname.replace(/\/+$/, '').toLowerCase();
  return profileHost(a) === profileHost(b) && path(a) === path(b);
}

/**
 * The tabs of a YouTube channel's page (youtube.com/@name/videos): the
 * channel's own page still, so read as its profile.
 */
const YOUTUBE_TABS = new Set([
  'about',
  'community',
  'featured',
  'playlists',
  'podcasts',
  'shorts',
  'streams',
  'videos',
]);

/** The address without a YouTube channel's tab at its end. */
function withoutChannelTab(url: URL): URL {
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length < 2 || !YOUTUBE_TABS.has(parts.at(-1)!.toLowerCase()))
    return url;
  const page = new URL(url);
  page.pathname = `/${parts.slice(0, -1).join('/')}`;
  return page;
}

/**
 * Medium's own sites under medium.com, which a writer's own address
 * (name.medium.com) looks like.
 */
const MEDIUM_SITES = new Set([
  'api',
  'blog',
  'cdn-images-1',
  'cdn-images-2',
  'email',
  'go',
  'link',
  'miro',
  'policy',
  'press',
  'status',
]);

/**
 * A Medium writer's own address, name.medium.com with no path, as the
 * profile medium.com/@name: ui reads only the second. Null for any other.
 */
function mediumProfile(
  url: URL
): { platform: SocialPlatform; handle: string } | null {
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  const name = /^([a-z0-9][a-z0-9-]{0,61}[a-z0-9]?)\.medium\.com$/.exec(
    host
  )?.[1];
  if (
    !name ||
    url.pathname.replace(/\/+$/, '') !== '' ||
    /^(?:www|m|mobile)$/.test(name) ||
    MEDIUM_SITES.has(name) ||
    NOT_A_PROFILE.has(name) ||
    !socialProfileHref('medium', name)
  )
    return null;
  return { platform: 'medium', handle: name };
}

/**
 * The social profile a link opens, when it's a profile's own address on one
 * of ui's platforms. ui reads the platform from the host
 * (`socialPlatformFromHref`, twitter.com as X, m. and country hosts too)
 * and the handle from the path (`cleanUsername`, which turns away a post, a
 * share page or a group); the handle mustn't be one of a platform's own
 * pages (`NOT_A_PROFILE`, or a .php page); and the platform's address for that handle
 * (`socialProfileHref`) has to be this same address, so a post, a search or
 * another site isn't taken for a profile. A YouTube channel's tab
 * (/videos, /shorts…) counts as the channel, and a Medium writer's own
 * name.medium.com as their profile.
 */
export function socialProfile(
  link: string
): { platform: SocialPlatform; handle: string } | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  const platform = socialPlatformFromHref(link);
  if (!platform) return null;
  if (platform === 'medium') {
    const writer = mediumProfile(url);
    if (writer) return writer;
  }
  const handle = cleanUsername(platform, link);
  if (
    !handle ||
    NOT_A_PROFILE.has(handle.toLowerCase()) ||
    /\.php$/i.test(handle)
  )
    return null;
  const profile = socialProfileHref(platform, handle);
  const page = platform === 'youtube' ? withoutChannelTab(url) : url;
  return profile && sameAddress(new URL(profile), page)
    ? { platform, handle }
    : null;
}

/**
 * The Message button a chat link opens (wa.me/<number>, t.me/<name>,
 * m.me/<name>): its channel, the number or name as ui's
 * `cleanMessageTarget` takes it, and the ready message from its `text`.
 * ui's own `messageHref` for that channel and name has to give this same
 * address back, so only a chat link counts. Null for any other link.
 */
export function messageLink(
  link: string
): { channel: MessageChannel; to: string; message?: string } | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length !== 1) return null;
  let name: string;
  try {
    name = decodeURIComponent(parts[0]);
  } catch {
    return null;
  }
  if (NOT_A_PROFILE.has(name.toLowerCase())) return null;
  const CHANNELS: readonly MessageChannel[] = [
    'whatsapp',
    'telegram',
    'messenger',
  ];
  for (const channel of CHANNELS) {
    const to = cleanMessageTarget(
      channel,
      channel === 'whatsapp' ? `+${name}` : name
    );
    const chat = to && messageHref({ channel, to });
    if (!to || !chat || !sameAddress(new URL(chat), url)) continue;
    const message = cleanMessageText(url.searchParams.get('text')).trim();
    return { channel, to, ...(message ? { message } : {}) };
  }
  return null;
}

/** The hosts of Google Maps: google.com and each country's, maps. too. */
const GOOGLE_HOST =
  /^(?:www\.|maps\.)?google\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/;

/** A latitude and longitude in range, or null. */
function coordinates(lat: string, lng: string) {
  const [y, x] = [Number(lat), Number(lng)];
  return Number.isFinite(y) &&
    Number.isFinite(x) &&
    Math.abs(y) <= 90 &&
    Math.abs(x) <= 180
    ? { lat: Number(y.toFixed(6)), lng: Number(x.toFixed(6)) }
    : null;
}

/** A place's name as a map link writes it, made plain, or undefined. */
function placeName(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  let name: string;
  try {
    name = decodeURIComponent(value.replace(/\+/g, ' '));
  } catch {
    return undefined;
  }
  name = name.replace(/\s+/g, ' ').trim();
  // A pin's coordinates aren't a name, nor is anything with hidden marks.
  if (!name || /[\u0000-\u001f\u007f]/.test(name)) return undefined;
  if (/^-?\d+(\.\d+)?,\s*-?\d+(\.\d+)?$/.test(name)) return undefined;
  return Array.from(name).slice(0, TEXT_LIMITS.name).join('');
}

/**
 * The place a Google Maps link shows, for a Map: a place's page
 * (google.com/maps/place/<name>/@<lat>,<lng>…), a search, or a short Share
 * link (maps.app.goo.gl/…, goo.gl/maps/…), with the place's name and pin
 * where the link has them (a short link has neither). Null for any other
 * link. ui has no map link reader yet, so this one is the app's until it
 * does.
 */
export function mapPlace(
  link: string
): { place?: string; lat?: number; lng?: number } | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  const parts = url.pathname.split('/').filter(Boolean);
  if (host === 'maps.app.goo.gl') return parts.length === 1 ? {} : null;
  if (host === 'goo.gl')
    return parts[0] === 'maps' && parts.length === 2 ? {} : null;
  if (!GOOGLE_HOST.test(host)) return null;
  const onMaps = host.startsWith('maps.') || parts[0] === 'maps';
  if (!onMaps) return null;
  const path = parts[0] === 'maps' ? parts.slice(1) : parts;
  // The pin itself (!3d…!4d…), else the map's middle (@lat,lng,zoom).
  const pin = /!3d(-?\d{1,3}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/.exec(
    url.pathname
  );
  const middle = path
    .map((part) => /^@(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/.exec(part))
    .find(Boolean);
  const at =
    (pin && coordinates(pin[1], pin[2])) ??
    (middle && coordinates(middle[1], middle[2])) ??
    null;
  const place =
    (path[0] === 'place' || path[0] === 'search'
      ? placeName(path[1])
      : undefined) ??
    placeName(url.searchParams.get('query') ?? url.searchParams.get('q'));
  return { ...(place ? { place } : {}), ...(at ?? {}) };
}

/**
 * A page of a service ui knows but can't frame, which a Link card shows
 * best (its own picture and title): a Luma event's own page (lu.ma/<name>),
 * whose address has no event id for the Tickets frame. (A YouTube playlist
 * was one too until ui 0.25.0's YouTube section played playlists.)
 */
function cardPage(link: string): boolean {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return false;
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  return (
    (host === 'lu.ma' || host === 'luma.com') &&
    url.pathname.replace(/\/+$/, '') !== ''
  );
}

/** A link's name in a list of links: the site, without "www.". */
export function linkTitle(link: string): string {
  try {
    return new URL(link).hostname.replace(/^www\./i, '');
  } catch {
    return link;
  }
}

/** A list of links holding just this one. */
const linkChoice = (link: string, title = linkTitle(link)): LinkChoice => ({
  type: 'link-list',
  label: 'Link',
  hint: 'A button in a list of links',
  props: { links: [{ label: title, href: link }] },
});

/** A card that shows the page's own picture and title. */
const linkCardChoice = (link: string): LinkChoice => ({
  type: 'link-card',
  label: 'Link card',
  hint: 'The page’s picture and title, filled in from the link',
  props: { href: link, title: linkTitle(link) },
});

/** A QR code that opens the link. */
const qrChoice = (link: string): LinkChoice => ({
  type: 'qr-code',
  label: 'QR code',
  hint: 'A code people scan to open the link',
  props: { value: link },
});

/** The words for each chat a Message button opens. */
const CHAT_NAMES: Partial<Record<MessageChannel, string>> = {
  whatsapp: 'WhatsApp',
  telegram: 'Telegram',
  messenger: 'Messenger',
};

/** A Message button for a chat link, or null when it isn't one. */
function messageChoice(link: string): LinkChoice | null {
  const chat = messageLink(link);
  if (!chat) return null;
  return {
    type: 'message-card',
    label: `Message on ${CHAT_NAMES[chat.channel] ?? 'chat'}`,
    hint: 'A button that opens a chat with you',
    props: { ...chat },
  };
}

/**
 * A GitHub profile's own page (github.com/name, not one of its
 * repositories): a GitHub profile section, which reads the profile's
 * followers, repositories and stars from GitHub once added (#12).
 */
function githubProfileChoice(link: string): LinkChoice | null {
  const login = githubUser(link);
  if (!login) return null;
  let path: string[];
  try {
    path = new URL(link).pathname.split('/').filter(Boolean);
  } catch {
    return null;
  }
  return path.length === 1
    ? {
        type: 'github-profile',
        label: 'GitHub profile',
        hint: 'Your followers, repos and stars, read from GitHub',
        props: { profile: link },
      }
    : null;
}

/** A link's path, or '' when it isn't a link. */
const pathOf = (link: string) => {
  try {
    return new URL(link).pathname;
  } catch {
    return '';
  }
};

/**
 * A page of someone's work that a live section reads (#253): a GitHub
 * repository's own page, an npm package, or a YouTube channel.
 */
function liveChoice(link: string): LinkChoice | null {
  const path = pathOf(link).split('/').filter(Boolean);
  if (path.length === 2 && githubRepo(link))
    return {
      type: 'repo-card',
      label: 'Repository',
      hint: 'Its stars, forks and language, read from GitHub',
      props: { repo: link },
    };
  if (npmPackage(link))
    return {
      type: 'package-stats',
      label: 'Package stats',
      hint: 'Its version and downloads, read from npm',
      props: { package: link },
    };
  if (channelOf(link)?.service === 'youtube')
    return {
      type: 'latest-videos',
      label: 'Latest videos',
      hint: 'Your newest videos, read from YouTube',
      props: { channel: link },
    };
  return null;
}

/** Whether a link is a feed by its own address: it ends in feed, rss or .xml. */
const looksLikeFeed = (link: string) => {
  const path = pathOf(link).replace(/\/+$/, '');
  return (
    feedAddress(link) !== null &&
    /(^|\/)(feed|rss|atom)$|\.(rss|atom|xml)$/i.test(path)
  );
};

/** A blog's posts, or a podcast's episodes, from their feed (#253). */
const feedChoices = (link: string): LinkChoice[] => [
  {
    type: 'latest-posts',
    label: 'Latest posts',
    hint: 'Its newest posts, read from this link',
    props: { feed: link },
  },
  {
    type: 'podcast-episodes',
    label: 'Podcast episodes',
    hint: 'Its newest episodes, read from this feed',
    props: { feed: link },
  },
];

/**
 * The blocks pasted text can become, the best first. Empty when it isn't a
 * link; one choice when only one block fits, which the editor adds straight
 * away; more when the creator should pick, which the editor offers in a
 * menu.
 *
 * - A video, song, playlist, post or recording that a player in ui takes:
 *   that player.
 * - A component link from Levuche's gallery: that section, as it was shown.
 * - A public calendar, or an event's ticket page: the calendar or tickets.
 * - A social profile: a card with a follow button, or a link (and for a
 *   Telegram name, a Message button too).
 * - A chat link (wa.me, t.me, m.me): a Message button first.
 * - A Google Maps place or Share link: a Map first, with the place's name
 *   and pin where the link has them.
 * - A GitHub profile's own page: a GitHub profile first, then its card.
 * - A YouTube channel or a Substack: its card, then its newest videos or
 *   posts (#253).
 * - A GitHub repository or an npm package: the section that reads it first
 *   (#253), and for a feed's address, a blog's posts or a podcast's episodes.
 * - A Luma event's own page: a Link card first.
 * - A booking service's page (Calendly, Cal.com and the like): a booking
 *   page first, then the choices of any other page.
 * - Any other web page: a link, a card that shows the page's own picture
 *   and title (read from the page once added, #5), a map's directions or a
 *   QR code, since ui can't tell those apart from the address alone. It
 *   isn't offered as a booking page, which would frame a page that isn't
 *   one (#249).
 */
export function linkChoices(text: string): LinkChoice[] {
  const link = linkFromPaste(text);
  if (!link) return [];

  const component = componentChoice(link);
  if (component) return [component];

  const player = playerFor(link);
  if (player) return [player];

  if (calendarEmbed(link))
    return [
      {
        type: 'calendar-embed',
        label: 'Calendar',
        hint: 'Your upcoming events',
        props: { src: link },
      },
    ];
  if (ticketsFor(link))
    return [
      {
        type: 'ticket-embed',
        label: 'Tickets',
        hint: 'The event, with a button to get tickets',
        props: { src: link },
      },
    ];

  const message = messageChoice(link);
  const profile = socialProfile(link);
  if (profile) {
    const { name } = SOCIAL_PLATFORM_INFO[profile.platform];
    const github = githubProfileChoice(link);
    // A channel's newest videos, or a Substack's newest posts (#253).
    const newest =
      profile.platform === 'substack' && feedAddress(link)
        ? feedChoices(link)[0]
        : liveChoice(link);
    return [
      ...(github ? [github] : []),
      {
        type: 'social-card',
        label: `${name} card`,
        hint: 'Your profile, with a follow button',
        props: {
          platform: profile.platform,
          handle: profile.handle,
          href: link,
        },
      },
      ...(newest ? [newest] : []),
      ...(message ? [message] : []),
      linkChoice(link, name),
    ];
  }
  if (message) return [message, linkChoice(link), qrChoice(link)];

  const place = mapPlace(link);
  if (place)
    return [
      {
        type: 'map-card',
        label: 'Map',
        hint: place.place
          ? 'This place, with this link for directions'
          : 'A place, with this link for directions',
        props: { ...place, directionsHref: link },
      },
      linkChoice(link),
      qrChoice(link),
    ];

  const read = liveChoice(link);
  const reads = read ? [read] : looksLikeFeed(link) ? feedChoices(link) : [];
  if (reads.length)
    return [...reads, linkCardChoice(link), linkChoice(link), qrChoice(link)];

  if (cardPage(link))
    return [linkCardChoice(link), linkChoice(link), qrChoice(link)];

  return [
    // Only a booking service's page, which is https (#249).
    ...(isBookingPage(link)
      ? [
          {
            type: 'booking-embed' as const,
            label: 'Booking page',
            hint: 'Opens your booking page in a pop-up',
            props: { src: link },
          },
        ]
      : []),
    linkChoice(link),
    linkCardChoice(link),
    {
      type: 'map-card',
      label: 'Map',
      hint: 'A place, with this link for directions',
      props: { directionsHref: link },
    },
    qrChoice(link),
  ];
}
