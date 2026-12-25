/*
 * The sections that show something the app reads from another site (#253):
 * a YouTube channel's newest videos, a blog's newest posts, a podcast's
 * newest episodes, a GitHub repository or a profile's best-known ones, a
 * person's year of contributions there, an npm package, and whether a Twitch
 * channel is live. The server reads them (live-read.ts) and keeps what it
 * read on the section, as `data` and `updatedAt` (blocks.ts LIVE_SETTINGS),
 * so a visitor's browser never asks those sites for it.
 *
 * What's kept is `{ of, via?, shown }`: `of` is the source it was read
 * from, in ui's one spelling (`sourceId`), so a section whose link has
 * changed since shows nothing until it's read again; `via` is where the
 * source was found (a channel's or a blog's feed), to go straight there
 * next time; `shown` is what ui draws, but with times as times, which
 * `drawnLive` writes out in the page's language.
 *
 * Plain checks that run anywhere: the editor, the server and the sites
 * Worker.
 */
import {
  channelOf,
  type ContributionData,
  isSafeHref,
  type LiveStatusData,
  type PackageData,
  type PodcastEpisode,
  type PostItem,
  type RepoData,
  sourceId,
  type SourceKind,
  type VideoItem,
} from '@levuche/ui';
import { isCount, KEPT_PICTURE, readAt } from './github-profile-data.ts';

/** A picture the app copied, and the address it came from, to use again. */
export interface KeptFrom {
  /** The picture's address on the other site. */
  from?: string;
}

/** A video, as kept: when it came out as a time. */
export type KeptVideo = Pick<VideoItem, 'title' | 'href'> &
  KeptFrom & { thumbnail?: string; at?: string };
/** A post, as kept. */
export type KeptPost = Pick<PostItem, 'title' | 'href' | 'excerpt'> &
  KeptFrom & { image?: string; at?: string };
/** A podcast episode, as kept: its length in whole seconds. */
export type KeptEpisode = Pick<
  PodcastEpisode,
  'title' | 'audioUrl' | 'href' | 'transcriptUrl'
> &
  KeptFrom & { image?: string; at?: string; seconds?: number };

/** What each section keeps. */
export interface LiveShown {
  'latest-videos': KeptVideo[];
  'latest-posts': KeptPost[];
  'podcast-episodes': KeptEpisode[];
  'repo-card': RepoData;
  'repo-list': RepoData[];
  'package-stats': PackageData;
  'contribution-graph': ContributionData;
  /** Without the viewers: a number from minutes ago would mislead. */
  'live-status': Pick<LiveStatusData, 'live' | 'channel' | 'url' | 'title'>;
}
export type LiveType = keyof LiveShown;

/** What the app keeps as a section's `data`. */
export interface LiveData<T extends LiveType = LiveType> {
  of: string;
  via?: string;
  shown: LiveShown[T];
}

/** Each section's link setting, what kind of link it is, and its words. */
interface LiveSection {
  /** The setting that holds the link it's read from. */
  setting: string;
  kind: SourceKind;
  /** How often a live page's is read again, in hours. */
  hours: number;
  /** What it misses until it's read, as "Fill in …" and the editor say it. */
  missing: string;
  /** Whose site it's read from, for "filled in from …". */
  site: string;
  /** The button that reads it. */
  button: string;
  /** What to do about it, when Publish finds it unread. */
  fix: string;
}

export const LIVE_SECTIONS: Readonly<Record<LiveType, LiveSection>> = {
  'latest-videos': {
    setting: 'channel',
    kind: 'channel',
    hours: 3,
    missing: 'The videos from YouTube',
    site: 'YouTube',
    button: 'Get the newest videos',
    fix: 'Choose Get the newest videos, so the section has something to show.',
  },
  'latest-posts': {
    setting: 'feed',
    kind: 'feed',
    hours: 3,
    missing: 'The posts from your blog',
    site: 'your blog',
    button: 'Get the newest posts',
    fix: 'Choose Get the newest posts, so the section has something to show.',
  },
  'podcast-episodes': {
    setting: 'feed',
    kind: 'feed',
    hours: 3,
    missing: 'The episodes from your podcast',
    site: 'your podcast',
    button: 'Get the newest episodes',
    fix: 'Choose Get the newest episodes, so the section has something to show.',
  },
  'repo-card': {
    setting: 'repo',
    kind: 'github-repo',
    hours: 12,
    missing: 'The repository from GitHub',
    site: 'GitHub',
    button: 'Read from GitHub',
    fix: 'Choose Read from GitHub, so the section has something to show.',
  },
  'repo-list': {
    setting: 'profile',
    kind: 'github-user',
    hours: 12,
    missing: 'The repositories from GitHub',
    site: 'GitHub',
    button: 'Read from GitHub',
    fix: 'Choose Read from GitHub, so the section has something to show.',
  },
  'package-stats': {
    setting: 'package',
    kind: 'npm-package',
    hours: 12,
    missing: 'The package from npm',
    site: 'npm',
    button: 'Read from npm',
    fix: 'Choose Read from npm, so the section has something to show.',
  },
  'contribution-graph': {
    setting: 'profile',
    kind: 'github-user',
    hours: 12,
    missing: 'The contributions from GitHub',
    site: 'GitHub',
    button: 'Read from GitHub',
    fix: 'Choose Read from GitHub, so the section has something to show.',
  },
  'live-status': {
    setting: 'channel',
    kind: 'channel',
    // Every run: a little under the 15 minutes between two (worker.ts).
    hours: 0.2,
    missing: 'Whether you’re live, from Twitch',
    site: 'Twitch',
    button: 'Check Twitch now',
    fix: 'Choose Check Twitch now, so the section has something to show.',
  },
};

export const LIVE_TYPES = Object.keys(LIVE_SECTIONS) as LiveType[];

export const isLiveType = (type: string): type is LiveType =>
  Object.prototype.hasOwnProperty.call(LIVE_SECTIONS, type);

/** The link a section is read from, as saved. */
export const liveLink = (type: LiveType, props: Record<string, unknown>) => {
  const link = props[LIVE_SECTIONS[type].setting];
  return typeof link === 'string' ? link.trim() : '';
};

/**
 * The source a section's link names, in one spelling, or null when the app
 * can't read it: a link that isn't one, a Twitch channel's videos, or
 * whether a YouTube channel is live, which only Google's key tells.
 */
export function liveSource(type: LiveType, link: string): string | null {
  if (type === 'latest-videos' && channelOf(link)?.service !== 'youtube')
    return null;
  if (type === 'live-status' && channelOf(link)?.service !== 'twitch')
    return null;
  return sourceId(LIVE_SECTIONS[type].kind, link);
}

/** The most items kept: as many as each section can show. */
export const MAX_ITEMS = {
  'latest-videos': 12,
  'latest-posts': 12,
  'podcast-episodes': 20,
  'repo-list': 6,
} as const;

/** The longest texts kept. */
export const MAX_ITEM_TITLE = 160;
export const MAX_EXCERPT = 200;
/** The longest address kept: a podcast's audio can be a chain of them. */
export const MAX_ADDRESS = 1000;
/** Weeks of downloads kept for a package's chart. */
export const MAX_WEEKS = 12;
/**
 * The longest a section's kept data can be, as JSON, so its own settings
 * still fit within MAX_PROPS_LENGTH (blocks.ts). Past it the oldest items
 * are left out.
 */
export const MAX_DATA_LENGTH = 14_000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const words = (value: unknown, max: number): string | undefined =>
  typeof value === 'string' && value.trim() && value.length <= max
    ? value
    : undefined;

/** A web address the page can open: http or https, and safe. */
export const webAddress = (value: unknown): string | undefined =>
  typeof value === 'string' &&
  value.length <= MAX_ADDRESS &&
  /^https?:\/\/\S+$/i.test(value) &&
  isSafeHref(value)
    ? value
    : undefined;

/** An address the page itself loads: https only. */
export const secureAddress = (value: unknown): string | undefined =>
  webAddress(value) && /^https:/i.test(value as string)
    ? (value as string)
    : undefined;

const kept = (value: unknown): string | undefined =>
  typeof value === 'string' && KEPT_PICTURE.test(value) ? value : undefined;

const time = (value: unknown) => readAt(value) ?? undefined;

/** `value` without its undefined parts, so what's kept is small. */
const tidy = <T extends object>(value: T): T =>
  Object.fromEntries(
    Object.entries(value).filter(([, part]) => part !== undefined)
  ) as T;

/** Each good item in a list, no two with the same key. */
function list<T>(
  value: unknown,
  max: number,
  read: (item: Record<string, unknown>) => T | null,
  key: (item: T) => string
): T[] | null {
  if (!Array.isArray(value)) return null;
  const items: T[] = [];
  const seen = new Set<string>();
  for (const one of value) {
    const item = isRecord(one) ? read(one) : null;
    if (!item || seen.has(key(item))) continue;
    seen.add(key(item));
    items.push(item);
    if (items.length === max) break;
  }
  return items.length ? items : null;
}

function video(item: Record<string, unknown>): KeptVideo | null {
  const title = words(item.title, MAX_ITEM_TITLE);
  const href = webAddress(item.href);
  if (!title || !href) return null;
  return tidy({
    title,
    href,
    thumbnail: kept(item.thumbnail),
    from: webAddress(item.from),
    at: time(item.at),
  });
}

function post(item: Record<string, unknown>): KeptPost | null {
  const title = words(item.title, MAX_ITEM_TITLE);
  const href = webAddress(item.href);
  if (!title || !href) return null;
  return tidy({
    title,
    href,
    excerpt: words(item.excerpt, MAX_EXCERPT),
    image: kept(item.image),
    from: webAddress(item.from),
    at: time(item.at),
  });
}

function episode(item: Record<string, unknown>): KeptEpisode | null {
  const title = words(item.title, MAX_ITEM_TITLE);
  const audioUrl = secureAddress(item.audioUrl);
  if (!title || !audioUrl) return null;
  return tidy({
    title,
    audioUrl,
    href: webAddress(item.href),
    transcriptUrl: webAddress(item.transcriptUrl),
    image: kept(item.image),
    from: webAddress(item.from),
    at: time(item.at),
    seconds:
      isCount(item.seconds) && item.seconds > 0 ? item.seconds : undefined,
  });
}

const COLOR = /^#[0-9a-f]{6}$/i;

function repo(item: Record<string, unknown>): RepoData | null {
  const name = words(item.name, 100);
  const owner = words(item.owner, 39);
  if (!name || !owner || !isCount(item.stars) || !isCount(item.forks))
    return null;
  return tidy({
    name,
    owner,
    description: words(item.description, 350),
    stars: item.stars,
    forks: item.forks,
    language: words(item.language, 60),
    languageColor:
      typeof item.languageColor === 'string' && COLOR.test(item.languageColor)
        ? item.languageColor
        : undefined,
    // Always the repository's own page, never an address it was sent.
    url: `https://github.com/${owner}/${name}`,
  });
}

function packageStats(value: unknown): PackageData | null {
  if (!isRecord(value)) return null;
  const name = sourceId('npm-package', value.name);
  const version = words(value.version, 100);
  if (!name || !version || !isCount(value.weeklyDownloads)) return null;
  const history = Array.isArray(value.history)
    ? value.history.filter(isCount).slice(-MAX_WEEKS)
    : [];
  return tidy({
    name,
    version,
    weeklyDownloads: value.weeklyDownloads,
    history: history.length > 1 ? history : undefined,
    url: `https://www.npmjs.com/package/${name}`,
  });
}

/** The most weeks a year touches: 52, and part of one at each end. */
export const MAX_YEAR_WEEKS = 54;

/**
 * A year of contributions, from its days alone: the total and the streaks
 * are counted here, so they always say what the squares show. The days are
 * a whole run, so only the first and the last week may be short.
 */
export function contributionYear(value: unknown): ContributionData | null {
  if (!Array.isArray(value) || !value.length || value.length > MAX_YEAR_WEEKS)
    return null;
  const weeks: number[][] = [];
  for (const [n, week] of value.entries()) {
    if (!Array.isArray(week) || !week.length || week.length > 7) return null;
    if (week.length < 7 && n > 0 && n < value.length - 1) return null;
    if (!week.every(isCount)) return null;
    weeks.push([...week]);
  }
  const days = weeks.flat();
  let longestStreak = 0;
  let run = 0;
  for (const count of days) {
    run = count > 0 ? run + 1 : 0;
    longestStreak = Math.max(longestStreak, run);
  }
  // A day that isn't over yet doesn't end a streak.
  let end = days.length;
  if (days[end - 1] === 0) end -= 1;
  let currentStreak = 0;
  while (end > 0 && days[end - 1]! > 0) {
    currentStreak += 1;
    end -= 1;
  }
  return {
    weeks,
    total: days.reduce((sum, count) => sum + count, 0),
    currentStreak,
    longestStreak,
  };
}

/** A Twitch channel's own page. */
const TWITCH_PAGE = /^https:\/\/www\.twitch\.tv\/[a-z0-9_]{1,25}$/;

function liveStatus(value: unknown): LiveShown['live-status'] | null {
  if (!isRecord(value) || typeof value.live !== 'boolean') return null;
  const channel = words(value.channel, 50);
  if (!channel || typeof value.url !== 'string' || !TWITCH_PAGE.test(value.url))
    return null;
  return tidy({
    live: value.live,
    channel,
    url: value.url,
    title: value.live ? words(value.title, MAX_ITEM_TITLE) : undefined,
  });
}

/** A channel that has stopped, or that nobody has checked for a while. */
export const offline = ({
  channel,
  url,
}: LiveShown['live-status']): LiveShown['live-status'] => ({
  live: false,
  channel,
  url,
});

/**
 * How long "live" is believed without another look. A page that says so
 * hours after the stream ended is worse than one that misses its start.
 */
export const LIVE_FOR_MS = 45 * 60_000;

/** What a section of `type` shows, checked part by part; null when nothing. */
export function liveShown<T extends LiveType>(
  type: T,
  value: unknown
): LiveShown[T] | null {
  const read = (): LiveShown[LiveType] | null => {
    switch (type as LiveType) {
      case 'latest-videos':
        return list(value, MAX_ITEMS['latest-videos'], video, (v) => v.href);
      case 'latest-posts':
        return list(value, MAX_ITEMS['latest-posts'], post, (p) => p.href);
      case 'podcast-episodes':
        return list(
          value,
          MAX_ITEMS['podcast-episodes'],
          episode,
          (e) => e.audioUrl
        );
      case 'repo-card':
        return isRecord(value) ? repo(value) : null;
      case 'repo-list':
        return list(value, MAX_ITEMS['repo-list'], repo, (r) => r.url);
      case 'package-stats':
        return packageStats(value);
      case 'contribution-graph':
        return isRecord(value) ? contributionYear(value.weeks) : null;
      case 'live-status':
        return liveStatus(value);
    }
  };
  return read() as LiveShown[T] | null;
}

/** A section's kept `data`, or null when it isn't one of its kind. */
export function liveData<T extends LiveType>(
  type: T,
  value: unknown
): LiveData<T> | null {
  if (!isRecord(value) || typeof value.of !== 'string' || !value.of)
    return null;
  const shown = liveShown(type, value.shown);
  if (!shown) return null;
  const via = webAddress(value.via);
  return { of: value.of, ...(via ? { via } : {}), shown };
}

/**
 * `data` short enough to keep (MAX_DATA_LENGTH): a list drops its oldest
 * items until it fits.
 */
export function fitted<T extends LiveType>(data: LiveData<T>): LiveData<T> {
  let fits = data;
  while (
    JSON.stringify(fits).length > MAX_DATA_LENGTH &&
    Array.isArray(fits.shown) &&
    fits.shown.length > 1
  )
    fits = { ...fits, shown: fits.shown.slice(0, -1) as LiveShown[T] };
  return fits;
}

/**
 * What a section shows from its kept details, only while they are its
 * link's now: a changed link shows nothing until it's read again.
 */
export function liveSectionShown(
  type: LiveType,
  props: Record<string, unknown>,
  now = Date.now()
): { data: LiveShown[LiveType]; updatedAt: string } | null {
  const source = liveSource(type, liveLink(type, props));
  const data = liveData(type, props.data);
  const updatedAt = readAt(props.updatedAt);
  if (!source || !data || !updatedAt || data.of !== source) return null;
  const old = now - Date.parse(updatedAt) > LIVE_FOR_MS;
  return {
    data:
      type === 'live-status' && old
        ? offline(data.shown as LiveShown['live-status'])
        : data.shown,
    updatedAt,
  };
}

/** English dates as "12 Nov 2026", which reads one way everywhere. */
const dateLocale = (language: string | undefined) =>
  !language || /^en$/i.test(language) ? 'en-GB' : language;

/** The day `at` falls on, in the page's language. */
export function shownDay(at: string, language?: string): string {
  const write = (locale: string) =>
    new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(at));
  try {
    return write(dateLocale(language));
  } catch {
    return write('en-GB');
  }
}

/** An episode's length in minutes, in the page's language: "42 min". */
export function shownLength(seconds: number, language?: string): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  const write = (locale: string) =>
    new Intl.NumberFormat(locale, {
      style: 'unit',
      unit: 'minute',
      unitDisplay: 'short',
    }).format(minutes);
  try {
    return write(dateLocale(language)).replace(/mins$/, 'min');
  } catch {
    return write('en-GB').replace(/mins$/, 'min');
  }
}

/**
 * A section's data as ui draws it, its times written in the page's
 * language. Everything else is drawn as kept.
 */
export function drawnLive(
  type: string,
  data: unknown,
  language?: string
): unknown {
  if (!Array.isArray(data)) return data;
  if (type === 'latest-videos')
    return (data as KeptVideo[]).map(
      ({ title, href, thumbnail, at }): VideoItem => ({
        title,
        href,
        thumbnail: thumbnail ?? null,
        ...(at ? { detail: shownDay(at, language) } : {}),
      })
    );
  if (type === 'latest-posts')
    return (data as KeptPost[]).map(
      ({ title, href, excerpt, image, at }): PostItem => ({
        title,
        href,
        ...(excerpt ? { excerpt } : {}),
        ...(image ? { image } : {}),
        ...(at ? { date: shownDay(at, language), dateTime: at } : {}),
      })
    );
  if (type === 'podcast-episodes')
    return (data as KeptEpisode[]).map(
      ({
        title,
        audioUrl,
        href,
        transcriptUrl,
        image,
        at,
        seconds,
      }): PodcastEpisode => {
        const detail = [
          at ? shownDay(at, language) : '',
          seconds ? shownLength(seconds, language) : '',
        ]
          .filter(Boolean)
          .join(' · ');
        return {
          title,
          audioUrl,
          ...(detail ? { detail } : {}),
          ...(href ? { href } : {}),
          ...(image ? { image } : {}),
          ...(transcriptUrl ? { transcriptUrl } : {}),
        };
      }
    );
  return data;
}
