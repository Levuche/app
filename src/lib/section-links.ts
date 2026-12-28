/*
 * Each section's own rule for its link (#249). blocks.ts only checks that a
 * link is safe to open; each section's real rule is ui's parser, which runs
 * when the page is drawn and quietly turns a link it can't use into an
 * empty slot (a YouTube section, a booking page), a plain link where a
 * player should be, or a button that opens nothing (Message card). Here the
 * same parsers run first, so the editor (under the box, once it's left),
 * Publish ("Needs a fix") and AI agents (settingsProblems) say what's wrong
 * in plain words.
 *
 * Plain functions over ui's own parsers, so they run in the editor, on the
 * server and in tests, and a link ui learns to play passes here too.
 */
import {
  amazonMusicEmbed,
  appleMusicEmbed,
  calendarEmbed,
  isPrivateCalendarAddress,
  cleanMessageTarget,
  deezerEmbed,
  embedFor,
  instagramEmbed,
  isMessageChannel,
  isSafeHref,
  OUTSIDE_SERVICES,
  soundcloudEmbed,
  spotifyEmbed,
  ticketsFor,
  tiktokEmbed,
  youtubeId,
  youtubePlaylistId,
  type Embed,
  type EmbedService,
  type MessageChannel,
  type SocialPlatform,
} from '@levuche/ui';
import {
  isLiveType,
  LIVE_SECTIONS,
  LIVE_TYPES,
  liveSource,
  type LiveType,
} from './live-sections.ts';

/** What to paste in a live section whose link isn't the kind it reads (#253). */
const LIVE_LINKS: Readonly<Record<LiveType, string>> = {
  'latest-videos':
    'Videos come from a YouTube channel. Paste its link, such as https://www.youtube.com/@name.',
  'latest-posts':
    'Posts come from a blog. Paste its link, starting with https://.',
  // words-ok: RSS. It’s what the button is called where they upload episodes.
  'podcast-episodes':
    'Paste your podcast’s own link, from where you upload your episodes. It’s often called the RSS feed, and starts with https://.',
  'repo-card':
    'That isn’t a GitHub repository. Paste its link, such as https://github.com/name/repo.',
  'repo-list':
    'That isn’t a GitHub profile. Paste its link, such as https://github.com/name.',
  'package-stats':
    'That isn’t an npm package. Paste its link, such as https://www.npmjs.com/package/name.',
  'contribution-graph':
    'That isn’t a GitHub profile. Paste its link, such as https://github.com/name.',
  'live-status':
    'Whether you’re live comes from a Twitch channel. Paste its link, such as https://www.twitch.tv/name.',
};

/** The host of a link, lower case and without "www.", or null. */
function hostOf(link: string): string | null {
  try {
    return new URL(link.trim()).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

const isHost = (host: string | null, ...names: string[]) =>
  host !== null &&
  names.some((name) => host === name || host.endsWith(`.${name}`));

/**
 * The apps' Share buttons give short links that only lead to the full one
 * (resolved on paste by share-links.ts). A player needs the full link.
 */
export const SHORT_SHARE_HOSTS: Readonly<Record<string, EmbedService>> = {
  'spotify.link': 'spotify',
  'spoti.fi': 'spotify',
  'on.soundcloud.com': 'soundcloud',
  'vm.tiktok.com': 'tiktok',
  'vt.tiktok.com': 'tiktok',
  'deezer.page.link': 'deezer',
  'link.deezer.com': 'deezer',
};

/** The service whose short Share link this is, or null. */
export function shortShareService(link: string): EmbedService | null {
  const host = hostOf(link);
  if (!host) return null;
  // TikTok's Share also gives www.tiktok.com/t/<code>.
  if (host === 'tiktok.com' && /^\/t\/[^/]+/.test(safePath(link)))
    return 'tiktok';
  return SHORT_SHARE_HOSTS[host] ?? null;
}

/**
 * The apps' short Share links for a profile, which only lead to it:
 * Pinterest's pin.it/<code> and Facebook's facebook.com/share/<code> (a
 * post's, a reel's or a video's Share link, /share/p/…, /share/r/…,
 * /share/v/…, never leads to a profile). share-links.ts opens them on paste
 * for the profile's own address, which a Social card needs.
 */
export function shortProfileService(link: string): SocialPlatform | null {
  const host = hostOf(link);
  const path = safePath(link);
  if (host === 'pin.it' && /^\/[A-Za-z0-9]{4,20}\/?$/.test(path))
    return 'pinterest';
  if (
    (host === 'facebook.com' || host === 'm.facebook.com') &&
    /^\/share\/[A-Za-z0-9]{4,30}\/?$/.test(path)
  )
    return 'facebook';
  return null;
}

function safePath(link: string) {
  try {
    return new URL(link.trim()).pathname;
  } catch {
    return '';
  }
}

const serviceName = (service: EmbedService) =>
  OUTSIDE_SERVICES[service]?.name ?? service;

/** "a Spotify link", "an Instagram link". */
const aName = (service: EmbedService) => {
  const name = serviceName(service);
  return `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;
};

/** Each player section: its service, its parser and what a link should be. */
const PLAYERS: Record<
  string,
  {
    service: EmbedService;
    plays: (link: string) => Embed | null;
    use: string;
    /** A profile's path on the service, which a Social card shows. */
    profile?: RegExp;
  }
> = {
  'spotify-embed': {
    service: 'spotify',
    plays: spotifyEmbed,
    use: 'Use a song, album, playlist or podcast link from open.spotify.com.',
  },
  'soundcloud-embed': {
    service: 'soundcloud',
    plays: (link) => soundcloudEmbed(link),
    use: 'Use a track or playlist link from soundcloud.com.',
  },
  'apple-music-embed': {
    service: 'applemusic',
    plays: appleMusicEmbed,
    use: 'Use a song, album or playlist link from music.apple.com.',
  },
  'deezer-embed': {
    service: 'deezer',
    plays: deezerEmbed,
    use: 'Use a track, album or playlist link from deezer.com.',
  },
  // An artist's page and a podcast have no player, so they stay a link.
  'amazon-music-embed': {
    service: 'amazonmusic',
    plays: amazonMusicEmbed,
    use: 'Use a song, album or playlist link from music.amazon.com or its site for your country.',
  },
  'tiktok-video': {
    service: 'tiktok',
    plays: tiktokEmbed,
    use: 'Use one video’s link, as tiktok.com/@name/video/…',
    profile: /^\/@[^/]+\/?$/,
  },
  'instagram-post': {
    service: 'instagram',
    plays: instagramEmbed,
    use: 'Use one post’s or reel’s link, as instagram.com/p/… or /reel/…',
    profile: /^\/(?!(p|reels?|tv|stories|explore)\/)[\w.]+\/?$/,
  },
};

/** Another service's player that would take this link, or null. */
function otherPlayer(link: string, own: EmbedService): EmbedService | null {
  const embed = embedFor(link, { youtubeId });
  return embed && embed.service !== own ? embed.service : null;
}

const wrongService = (found: EmbedService, own: EmbedService) =>
  `That’s a ${serviceName(found)} link, not ${serviceName(own)}. Paste it on the page to add its own player.`;

const shortLink = (own: EmbedService) =>
  `That’s a short Share link, which can’t play here. Paste it on the page, or open it and copy the full ${serviceName(own)} link.`;

/** What's wrong with a YouTube section's video link, or null. */
function youtubeProblem(link: string): string | null {
  // ui 0.25.0 plays a playlist's own link from its first video.
  if (youtubeId(link) || youtubePlaylistId(link)) return null;
  const host = hostOf(link);
  if (isHost(host, 'youtube.com', 'youtu.be')) {
    const path = safePath(link);
    if (/^\/(@|channel\/|c\/|user\/)/.test(path))
      return 'That’s a YouTube channel, not a video. For a channel, use a Social card.';
    if (path.startsWith('/playlist') || /[?&]list=/.test(link))
      return 'That YouTube list can’t play here. Use a public playlist’s link, or one video’s.';
  }
  const other = otherPlayer(link, 'youtube');
  if (other) return wrongService(other, 'youtube');
  return 'That isn’t a YouTube video link. Copy it from the video’s Share button.';
}

/** What's wrong with a player section's link, or null when it plays. */
function playerProblem(type: string, link: string): string | null {
  const player = PLAYERS[type];
  if (!player || player.plays(link)) return null;
  const short = shortShareService(link);
  if (short === player.service) return shortLink(player.service);
  const other = otherPlayer(link, player.service);
  if (other) return wrongService(other, player.service);
  if (
    player.profile &&
    isHost(hostOf(link), `${player.service}.com`) &&
    player.profile.test(safePath(link))
  )
    return `That’s ${aName(player.service)} profile. For a profile, use a Social card. ${player.use}`;
  return `That isn’t ${aName(player.service)} link that plays here. ${player.use}`;
}

const isHttps = (link: string) =>
  isSafeHref(link) && /^https:\/\//i.test(link.trim());

/** The words for a message target that doesn't fit its channel. */
function messageTargetProblem(channel: MessageChannel, to: string) {
  const shown = `“${to.trim().slice(0, 60)}”`;
  switch (channel) {
    case 'whatsapp':
    case 'sms':
      return `${shown} isn’t a phone number. Use its digits, with + and the country code, such as +44 20 7946 0000.`;
    case 'telegram':
      return `${shown} isn’t a Telegram username. Use 5 to 32 letters, digits or _, or a phone number starting with +.`;
    case 'messenger':
      return `${shown} isn’t a Messenger username. Use the name in your m.me link: 5 to 50 letters, digits or dots.`;
    case 'email':
      return `${shown} isn’t an email address. Use one such as name@example.com.`;
  }
}

/**
 * What's wrong with one setting of a section, by its section's own rule,
 * or null: when it fits, when the section has no rule for it, or when it's
 * empty or not a safe link (blocks.ts already says so). `props` are the
 * section's settings, for a rule that depends on another (the Message
 * card's channel).
 */
export function sectionFieldProblem(
  type: string,
  props: Record<string, unknown>,
  name: string,
  value: unknown
): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const link = value.trim();
  if (type === 'message-card') {
    if (name !== 'to' || !isMessageChannel(props.channel)) return null;
    return cleanMessageTarget(props.channel, link)
      ? null
      : messageTargetProblem(props.channel, link);
  }
  // A secret iCal address shows every event to anyone: ui draws nothing
  // for it (0.13.0), and nobody should publish it anyway.
  if (
    type === 'calendar-embed' &&
    name === 'src' &&
    isPrivateCalendarAddress(link)
  )
    return 'This is your calendar’s secret address. Use its public address instead.';
  if (!isSafeHref(link)) return null;
  if (isLiveType(type) && name === LIVE_SECTIONS[type].setting)
    return liveSource(type, link) ? null : LIVE_LINKS[type];
  if (type === 'youtube-video' && name === 'video') return youtubeProblem(link);
  if (name === 'url' && type in PLAYERS) return playerProblem(type, link);
  if (type === 'calendar-embed' && name === 'src')
    return calendarEmbed(link) || isHttps(link)
      ? null
      : 'A calendar shows only from an https:// link, such as your Google Calendar’s public address.';
  if (type === 'ticket-embed' && name === 'src')
    return ticketsFor(link) || isHttps(link)
      ? null
      : 'Tickets show only from an https:// link to the event’s page.';
  if (type === 'booking-embed' && name === 'src')
    return isHttps(link)
      ? null
      : 'A booking page shows only from an https:// link to it.';
  return null;
}

/** The settings each section's rule covers. */
const RULED: Readonly<Record<string, string>> = {
  'youtube-video': 'video',
  'calendar-embed': 'src',
  'ticket-embed': 'src',
  'booking-embed': 'src',
  'message-card': 'to',
  ...Object.fromEntries(
    LIVE_TYPES.map((type) => [type, LIVE_SECTIONS[type].setting])
  ),
  ...Object.fromEntries(Object.keys(PLAYERS).map((type) => [type, 'url'])),
};

/**
 * The settings a section's rule reads: the link first, then any other it
 * depends on (the Message card's channel). Empty when it has no rule.
 */
export function sectionRuledSettings(type: string): readonly string[] {
  const name = RULED[type];
  if (!name) return [];
  return type === 'message-card' ? [name, 'channel'] : [name];
}

/** Every problem a section's own rule finds in its settings. */
export function sectionLinkProblems(type: string, props: unknown): string[] {
  const name = RULED[type];
  if (!name || typeof props !== 'object' || props === null) return [];
  const settings = props as Record<string, unknown>;
  const problem = sectionFieldProblem(type, settings, name, settings[name]);
  return problem ? [problem] : [];
}

/**
 * Hosts of the booking services creators use, for paste-a-link (#249): a
 * booking page is offered only for a link to one of them, as any other
 * page framed as a booking page (a blog post) would be wrong. A path
 * narrows a host that also has other pages.
 */
const BOOKING_PAGES: readonly { host: string; path?: RegExp }[] = [
  { host: 'calendly.com' },
  { host: 'cal.com' },
  { host: 'cal.eu' },
  { host: 'acuityscheduling.com' },
  { host: 'as.me' },
  { host: 'setmore.com' },
  { host: 'youcanbook.me' },
  { host: 'simplybook.me' },
  { host: 'simplybook.it' },
  { host: 'tidycal.com' },
  { host: 'savvycal.com' },
  { host: 'zcal.co' },
  { host: 'koalendar.com' },
  { host: 'picktime.com' },
  { host: 'appointlet.com' },
  { host: 'oncehub.com' },
  { host: 'zohobookings.com' },
  { host: 'zohobookings.in' },
  { host: 'topmate.io' },
  { host: 'superpeer.com' },
  { host: 'booksy.com' },
  { host: 'fresha.com' },
  { host: 'vagaro.com' },
  { host: 'book.squareup.com' },
  { host: 'squareup.com', path: /^\/appointments\// },
  { host: 'meetings.hubspot.com' },
  { host: 'meetings-eu1.hubspot.com' },
  { host: 'calendar.app.google' },
  { host: 'calendar.google.com', path: /^\/calendar\/appointments\// },
  {
    host: 'outlook.office365.com',
    path: /^\/(book|owa\/calendar\/.+\/bookings)\//,
  },
  { host: 'outlook.office.com', path: /^\/(book|bookwithme)\// },
  { host: 'doodle.com', path: /^\/(bp|mm)\// },
];

/** Whether a link is a page on a booking service creators use. */
export function isBookingPage(link: string): boolean {
  if (!isHttps(link)) return false;
  const host = hostOf(link);
  const path = safePath(link);
  return BOOKING_PAGES.some(
    (page) => isHost(host, page.host) && (!page.path || page.path.test(path))
  );
}
