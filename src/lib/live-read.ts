/*
 * Reading what a live section shows from its own site (#253), on the
 * server: a YouTube channel's feed, a blog's or a podcast's, GitHub's
 * public API and npm's, and Twitch's. A year of contributions needs a key,
 * GitHub's (GITHUB_TOKEN), which also allows many more reads of the rest,
 * and whether a channel is live needs Twitch's (twitch.ts). Pictures are
 * copied into the site's own pictures, so a live page loads none from
 * anywhere else; only an episode's audio plays from its own host, once a
 * visitor presses play.
 *
 * `readLive` is used by the editor ("Get the newest videos" and the like,
 * section-read.ts) and by the live page's refresh (live-refresh.ts).
 *
 * Plain functions with `fetch` passed in, so they run in either Worker and
 * in tests.
 */
import type { D1Database } from '@cloudflare/workers-types';
import type { PackageData, RepoData } from '@levuche/ui';
import {
  channelIdInPage,
  feedInPage,
  type FeedItem,
  readFeed,
} from './feeds.ts';
import { type FileBucket, fileUrl, keepPicture, keptFiles } from './files.ts';
import { isCount, KEPT_PICTURE } from './github-profile-data.ts';
import { githubHeaders } from './github-profile.ts';
import { inTurns } from './in-turns.ts';
import {
  type FetchOptions,
  fetchLinkJson,
  fetchLinkPicture,
  fetchLinkText,
  type LinkText,
  plainText,
} from './link-details.ts';
import {
  fitted,
  type KeptEpisode,
  type KeptPost,
  type KeptVideo,
  LIVE_SECTIONS,
  type LiveData,
  type LiveShown,
  liveShown,
  liveSource,
  type LiveType,
  MAX_ITEM_TITLE,
  MAX_ITEMS,
  MAX_WEEKS,
} from './live-sections.ts';
import {
  channelName,
  streamsOf,
  type TwitchKey,
  type TwitchMiss,
  type TwitchStream,
} from './twitch.ts';

/** Why a section's source couldn't be read. */
export type LiveMiss =
  /** The link isn't one the section can be read from. */
  | 'wrong-link'
  /** Its site has nothing by that name. */
  | 'not-found'
  /** A page was there, but no feed on it. */
  | 'no-feed'
  /** The feed, channel or profile has nothing to show. */
  | 'empty'
  /** The site limits how often it answers. */
  | 'limit'
  /** It answers only an app with a key, and this Worker has none. */
  | 'no-key'
  /** No answer, or one that isn't what was asked for. */
  | 'unread';

/** What a podcast section needs, for anyone who pasted another link. */
// words-ok: RSS. It’s what the button is called where they upload episodes.
const PODCAST_LINK =
  'Paste your podcast’s link from where you upload your episodes. It’s often called the RSS feed.';

/** What the editor says for each, by section. */
export function missMessage(type: LiveType, miss: LiveMiss): string {
  const later = 'Try again in a few minutes.';
  if (miss === 'limit')
    return type === 'package-stats'
      ? `npm is limiting how often it answers just now. ${later}`
      : serviceOf(type) === 'github' || type === 'live-status'
        ? `${LIVE_SECTIONS[type].site} is limiting how often it answers just now. Try again later.`
        : `That site is limiting how often it answers just now. ${later}`;
  if (miss === 'no-key')
    return `Levuche can’t read that from ${LIVE_SECTIONS[type].site} just now. Try again later.`;
  switch (type) {
    case 'latest-videos':
      return miss === 'wrong-link'
        ? 'Use a YouTube channel’s link, such as https://www.youtube.com/@name.'
        : miss === 'empty'
          ? 'That channel has no public videos yet.'
          : miss === 'not-found'
            ? 'YouTube has no channel at that link. Check it.'
            : `YouTube didn’t answer with that channel’s videos. Check the link, or ${later.toLowerCase()}`;
    case 'latest-posts':
      return miss === 'wrong-link'
        ? 'Use your blog’s link, starting with https://.'
        : miss === 'empty'
          ? 'That blog has no posts yet.'
          : miss === 'no-feed'
            ? 'We can’t find posts on that page. Paste your blog’s own link, or try it with /feed or /rss.xml on the end.'
            : miss === 'not-found'
              ? 'There’s nothing at that link. Check it.'
              : `That blog didn’t answer. Check the link, or ${later.toLowerCase()}`;
    case 'podcast-episodes':
      return miss === 'wrong-link'
        ? PODCAST_LINK
        : miss === 'empty'
          ? `That podcast has no episodes to play. ${PODCAST_LINK}`
          : miss === 'no-feed'
            ? `That page isn’t a podcast’s own link. ${PODCAST_LINK}`
            : miss === 'not-found'
              ? 'There’s nothing at that link. Check it.'
              : `That podcast didn’t answer. Check the link, or ${later.toLowerCase()}`;
    case 'repo-card':
      return miss === 'wrong-link'
        ? 'Use a repository’s link, such as https://github.com/name/repo.'
        : miss === 'not-found'
          ? 'GitHub has no public repository at that link. Check it.'
          : `GitHub didn’t answer with that repository. ${later}`;
    case 'repo-list':
      return miss === 'wrong-link'
        ? 'Use a GitHub profile’s link, such as https://github.com/name.'
        : miss === 'empty'
          ? 'That profile has no public repositories of its own yet.'
          : miss === 'not-found'
            ? 'GitHub has no profile by that name. Check the link.'
            : `GitHub didn’t answer with those repositories. ${later}`;
    case 'package-stats':
      return miss === 'wrong-link'
        ? 'Use a package’s link, such as https://www.npmjs.com/package/name.'
        : miss === 'not-found'
          ? 'npm has no package by that name. Check the link.'
          : `npm didn’t answer with that package. ${later}`;
    case 'contribution-graph':
      return miss === 'wrong-link'
        ? 'Use a GitHub profile’s link, such as https://github.com/name.'
        : miss === 'not-found'
          ? 'GitHub has no person by that name. An organisation has no contributions of its own, so use a person’s link.'
          : `GitHub didn’t answer with those contributions. ${later}`;
    case 'live-status':
      return miss === 'wrong-link'
        ? 'Use a Twitch channel’s link, such as https://www.twitch.tv/name.'
        : miss === 'not-found'
          ? 'Twitch has no channel at that link. Check it.'
          : `Twitch didn’t answer. ${later}`;
  }
}

/** How long one read of a source may take. */
const READ_MS = 8000;
/** The most of a feed read: its newest items come first. */
const MAX_FEED_BYTES = 2 * 1024 * 1024;
/** The most of a YouTube channel's page read, to find its id. */
const MAX_CHANNEL_BYTES = 2 * 1024 * 1024;
/** The most of an API's answer read. */
const MAX_API_BYTES = 2 * 1024 * 1024;
const MAX_REPO_BYTES = 128 * 1024;

/** The most of one item's picture copied, and how long it may take. */
export const MAX_ITEM_PICTURE = 2 * 1024 * 1024;
const PICTURE_MS = 4000;
const PICTURES_AT_ONCE = 4;

const FEED_TYPES =
  'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.9, text/html;q=0.5, */*;q=0.1';

/**
 * The services many pages' sections are read from. One that says it's had
 * enough of us says so for all of them, unlike a creator's own blog.
 */
export const SHARED_SERVICES = {
  'latest-videos': 'youtube',
  'repo-card': 'github',
  'repo-list': 'github',
  'contribution-graph': 'github',
  'package-stats': 'npm',
} as const satisfies Partial<Record<LiveType, string>>;
export type SharedService =
  (typeof SHARED_SERVICES)[keyof typeof SHARED_SERVICES];

/** The shared service a section of `type` is read from, if any. */
export const serviceOf = (type: LiveType): SharedService | undefined =>
  (SHARED_SERVICES as Partial<Record<LiveType, SharedService>>)[type];

interface Reading {
  fetch?: FetchOptions['fetch'];
  /** GitHub's key (GITHUB_TOKEN), when the Worker has one. */
  token?: string;
  /** Twitch's, when the Worker has one. */
  twitch?: TwitchKey;
  /** Who is live, when a run has asked for all its channels at once. */
  streams?: Map<string, TwitchStream> | TwitchMiss;
  /** Told when the site says we've used up our reads for now. */
  onLimit?: () => void;
}

/**
 * Whether a refusal says we've asked too often. GitHub also answers 403 for
 * one repository it has blocked, which says nothing about the others.
 */
const usedUp = (status: number, headers: Headers) =>
  status === 429 ||
  (status === 403 &&
    (headers.get('x-ratelimit-remaining') === '0' ||
      headers.has('retry-after')));

const missOf = (status: number | undefined): LiveMiss =>
  status === 404 || status === 410
    ? 'not-found'
    : status === 403 || status === 429
      ? 'limit'
      : 'unread';

/** The text at `link`, or why not. A site's 403 isn't told from no answer. */
async function text(
  link: string,
  { fetch, onLimit }: Reading,
  limit: number,
  accept: string,
  stopAt?: (text: string) => boolean
) {
  let status: number | undefined;
  const got = await fetchLinkText(
    link,
    { limit, accept, stopAt },
    {
      fetch,
      timeoutMs: READ_MS,
      onRefused: (code, headers) => {
        status = code;
        if (usedUp(code, headers)) onLimit?.();
      },
    }
  );
  if (got) return got;
  const miss = missOf(status);
  return miss === 'limit' && status === 403 ? 'unread' : miss;
}

type Found = { via: string; items: FeedItem[] } | LiveMiss;

/**
 * The items in what was read, or why not. A site that stopped partway gives
 * only the start of its feed: enough when that holds all a section keeps,
 * and otherwise no answer, so a page never loses posts to a slow blog.
 */
function itemsIn(
  { text, url, broken }: LinkText,
  enough: number
): FeedItem[] | 'unread' | null {
  const items = readFeed(text, url);
  return broken && (items?.length ?? 0) < enough ? 'unread' : items;
}

/** The feed at `link`, or the one the page there names. */
async function feedAt(
  link: string,
  how: Reading,
  enough: number
): Promise<Found> {
  const got = await text(link, how, MAX_FEED_BYTES, FEED_TYPES);
  if (typeof got === 'string') return got;
  const items = itemsIn(got, enough);
  if (items === 'unread') return items;
  if (items) return { via: link, items };
  const named = feedInPage(got.text, got.url);
  if (!named || named === link) return 'no-feed';
  const feed = await text(named, how, MAX_FEED_BYTES, FEED_TYPES);
  if (typeof feed === 'string') return feed;
  const inFeed = itemsIn(feed, enough);
  if (inFeed === 'unread') return inFeed;
  return inFeed ? { via: named, items: inFeed } : 'no-feed';
}

const channelFeed = (id: string) =>
  `https://www.youtube.com/feeds/videos.xml?channel_id=${id}`;

/** A YouTube channel's feed: at once for its id, by its page for a name. */
async function channelAt(
  source: string,
  how: Reading,
  enough: number
): Promise<Found> {
  const name = source.slice('youtube:'.length);
  if (!name.startsWith('@')) return feedAt(channelFeed(name), how, enough);
  const page = await text(
    `https://www.youtube.com/${encodeURI(name)}`,
    how,
    MAX_CHANNEL_BYTES,
    'text/html',
    (soFar) => channelIdInPage(soFar) !== null
  );
  if (typeof page === 'string') return page;
  const id = channelIdInPage(page.text);
  return id ? feedAt(channelFeed(id), how, enough) : 'unread';
}

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

/**
 * GitHub's own colours for the languages people use most (its public
 * linguist list); any other gets ui's plain dot.
 */
const LANGUAGE_COLORS: Readonly<Record<string, string>> = {
  Astro: '#ff5a03',
  C: '#555555',
  'C#': '#178600',
  'C++': '#f34b7d',
  CSS: '#663399',
  Clojure: '#db5855',
  Dart: '#00B4AB',
  Dockerfile: '#384d54',
  Elixir: '#6e4a7e',
  Go: '#00ADD8',
  HTML: '#e34c26',
  Haskell: '#5e5086',
  Java: '#b07219',
  JavaScript: '#f1e05a',
  'Jupyter Notebook': '#DA5B0B',
  Kotlin: '#A97BFF',
  Lua: '#000080',
  MDX: '#fcb32c',
  Nix: '#7e7eff',
  'Objective-C': '#438eff',
  PHP: '#4F5D95',
  Python: '#3572A5',
  R: '#198CE7',
  Ruby: '#701516',
  Rust: '#dea584',
  SCSS: '#c6538c',
  Scala: '#c22d40',
  Shell: '#89e051',
  Solidity: '#AA6746',
  Svelte: '#ff3e00',
  Swift: '#F05138',
  TypeScript: '#3178c6',
  Vue: '#41b883',
  Zig: '#ec915c',
};

/** A repository as GitHub's API answers it; null when it isn't one. */
export function readRepo(json: unknown): RepoData | null {
  const repo = record(json);
  const owner = record(repo?.owner);
  if (!repo || !owner || repo.private === true) return null;
  const language = typeof repo.language === 'string' ? repo.language : '';
  return liveShown('repo-card', {
    name: repo.name,
    owner: owner.login,
    description:
      typeof repo.description === 'string'
        ? plainText(repo.description, 200)
        : undefined,
    stars: repo.stargazers_count,
    forks: repo.forks_count,
    language,
    languageColor: LANGUAGE_COLORS[language],
  });
}

async function github(
  path: string,
  limit: number,
  how: Reading,
  /** Sent as JSON, for GraphQL. */
  body?: unknown
) {
  let status: number | undefined;
  const json = await fetchLinkJson(`https://api.github.com${path}`, limit, {
    fetch: how.fetch,
    timeoutMs: READ_MS,
    httpsOnly: true,
    headers: githubHeaders(how.token),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    onRefused: (code, headers) => {
      status = code;
      if (usedUp(code, headers)) how.onLimit?.();
    },
  });
  if (json !== null) return { json };
  // Only the status, so the Worker's logs show why (never the key).
  const key = how.token?.trim() ? 'with' : 'without';
  console.warn(
    `GitHub section not read: ${status ?? 'no answer'}, ${key} GITHUB_TOKEN`
  );
  return missOf(status);
}

/** Pages of 100 repositories looked through for the best-known ones. */
const MAX_REPO_PAGES = 3;

/**
 * A profile's best-known repositories: its own public ones with the most
 * stars, the newest work first among equals. GitHub tells which ones are
 * pinned only to an app with a key.
 */
async function topRepos(login: string, how: Reading) {
  const repos: { repo: RepoData; at: string }[] = [];
  for (let page = 1; page <= MAX_REPO_PAGES; page++) {
    const got = await github(
      `/users/${login}/repos?type=owner&sort=pushed&per_page=100&page=${page}`,
      MAX_API_BYTES,
      how
    );
    // All its pages or none: the best-known one may be on any of them.
    if (typeof got === 'string') return got;
    if (!Array.isArray(got.json)) return 'unread';
    for (const one of got.json as unknown[]) {
      const raw = record(one);
      const repo = raw?.fork === true ? null : readRepo(raw);
      if (repo) repos.push({ repo, at: String(raw?.pushed_at ?? '') });
    }
    if (got.json.length < 100) break;
  }
  if (!repos.length) return 'empty';
  return repos
    .sort((a, b) => b.repo.stars - a.repo.stars || b.at.localeCompare(a.at))
    .slice(0, MAX_ITEMS['repo-list'])
    .map((one) => one.repo);
}

/** Asks for a person's year of contributions, day by day, as a profile shows it. */
const CONTRIBUTIONS = `query($login: String!) {
  user(login: $login) {
    contributionsCollection {
      contributionCalendar { weeks { contributionDays { contributionCount } } }
    }
  }
}`;

/**
 * A person's year of contributions. GitHub gives it only through GraphQL,
 * which answers only with a key, says 200 for a name it hasn't got or a
 * limit reached, and tells which in `errors`.
 */
async function contributionsOf(login: string, how: Reading) {
  if (!how.token?.trim()) {
    console.warn('GitHub contributions not read: without GITHUB_TOKEN');
    return 'no-key';
  }
  const got = await github('/graphql', MAX_REPO_BYTES, how, {
    query: CONTRIBUTIONS,
    variables: { login },
  });
  if (typeof got === 'string') return got;
  const answer = record(got.json);
  const errors = Array.isArray(answer?.errors) ? answer.errors : [];
  const said = errors.map((error) => record(error)?.type);
  if (said.includes('RATE_LIMITED')) {
    how.onLimit?.();
    return 'limit';
  }
  if (said.includes('NOT_FOUND')) return 'not-found';
  const user = record(record(answer?.data)?.user);
  const calendar = record(
    record(user?.contributionsCollection)?.contributionCalendar
  );
  const weeks = Array.isArray(calendar?.weeks) ? calendar.weeks : [];
  return (
    liveShown('contribution-graph', {
      weeks: weeks.map((week) => {
        const days = record(week)?.contributionDays;
        return Array.isArray(days)
          ? days.map((day) => record(day)?.contributionCount)
          : null;
      }),
    }) ?? 'unread'
  );
}

/** Whether a Twitch channel is live now, and with what. */
async function statusOf(
  login: string,
  how: Reading,
  before: LiveData | null
): Promise<LiveShown['live-status'] | LiveMiss> {
  if (!how.twitch) {
    console.warn('Twitch not read: without TWITCH_CLIENT_ID and _SECRET');
    return 'no-key';
  }
  const asking = { key: how.twitch, fetch: how.fetch, timeoutMs: READ_MS };
  const missed = (miss: TwitchMiss) => {
    if (miss === 'limit') how.onLimit?.();
    return miss;
  };
  const streams = how.streams ?? (await streamsOf([login], asking));
  if (typeof streams === 'string') return missed(streams);
  const stream = streams.get(login);
  let channel =
    stream?.channel ??
    (before?.shown as LiveShown['live-status'] | undefined)?.channel;
  // Twitch says nothing of a channel that isn't on, or isn't there.
  if (!channel) {
    const named = await channelName(login, asking);
    if (typeof named === 'string') return missed(named);
    if (!named.name) return 'not-found';
    channel = named.name;
  }
  return (
    liveShown('live-status', {
      live: Boolean(stream),
      channel,
      url: `https://www.twitch.tv/${login}`,
      title: stream ? plainText(stream.title, MAX_ITEM_TITLE) : undefined,
    }) ?? 'unread'
  );
}

const DAY = 86_400_000;
const dayOf = (time: number) => new Date(time).toISOString().slice(0, 10);

/**
 * Whole weeks of downloads, oldest first, from npm's daily counts. npm
 * adds a day up a day or two late, so empty days at the end aren't counted.
 */
export function weeksOf(json: unknown): number[] {
  const days = record(json)?.downloads;
  if (!Array.isArray(days)) return [];
  const counts = days.map((day) => {
    const count = record(day)?.downloads;
    return isCount(count) ? count : 0;
  });
  for (let late = 0; late < 3 && counts.at(-1) === 0; late++) counts.pop();
  const weeks: number[] = [];
  for (let end = counts.length; end >= 7 && weeks.length < MAX_WEEKS; end -= 7)
    weeks.unshift(counts.slice(end - 7, end).reduce((a, b) => a + b, 0));
  return weeks;
}

/** An npm package's newest version and its downloads. */
async function npmPackageAt(
  name: string,
  how: Reading,
  now: number
): Promise<PackageData | LiveMiss> {
  let status: number | undefined;
  const options = {
    fetch: how.fetch,
    timeoutMs: READ_MS,
    httpsOnly: true,
    onRefused: (code: number, headers: Headers) => {
      if (usedUp(code, headers)) how.onLimit?.();
    },
  };
  const path = name.replace('/', '%2F');
  const from = dayOf(now - (MAX_WEEKS * 7 + 3) * DAY);
  const [latest, downloads] = await Promise.all([
    fetchLinkJson(`https://registry.npmjs.org/${path}/latest`, MAX_API_BYTES, {
      ...options,
      onRefused: (code, headers) => {
        status = code;
        options.onRefused(code, headers);
      },
    }),
    fetchLinkJson(
      `https://api.npmjs.org/downloads/range/${from}:${dayOf(now - DAY)}/${name}`,
      MAX_REPO_BYTES,
      options
    ),
  ]);
  const version = record(latest)?.version;
  if (typeof version !== 'string') return missOf(status);
  // Both or neither: a package with no downloads told would read as none.
  if (!record(downloads)) return 'unread';
  const history = weeksOf(downloads);
  return (
    liveShown('package-stats', {
      name,
      version,
      weeklyDownloads: history.at(-1) ?? 0,
      history,
    }) ?? 'unread'
  );
}

/** Copies pictures into a site's own, each address once. */
interface Pictures {
  db: D1Database;
  bucket: FileBucket;
  siteId: string;
  /** Who the copy is for, as `files` notes it. */
  by: string;
  appUrl: string;
  fetch?: FetchOptions['fetch'];
}

type Pictured = { from?: string; image?: string; thumbnail?: string };

/** The kept pictures of an earlier read, by the address each came from. */
function earlier(previous: LiveData | null): Map<string, string> {
  const found = new Map<string, string>();
  if (previous && Array.isArray(previous.shown))
    for (const item of previous.shown as Pictured[]) {
      const picture = item.image ?? item.thumbnail;
      if (item.from && picture) found.set(item.from, picture);
    }
  return found;
}

/**
 * `items` with each one's picture (`from`) copied into the site's own, as
 * its `setting`. A picture an earlier read copied is used again while the
 * site still has it; one that can't be copied is left out.
 */
async function withPictures<T extends Pictured>(
  items: T[],
  setting: 'image' | 'thumbnail',
  previous: LiveData | null,
  pictures: Pictures
): Promise<T[]> {
  const known = earlier(previous);
  const idOf = (picture: string) => picture.slice(-36);
  const still = await keptFiles(
    pictures.db,
    pictures.siteId,
    [...known.values()].filter((one) => KEPT_PICTURE.test(one)).map(idOf)
  );
  const copies = new Map(
    [...known].filter(([, picture]) => still.has(idOf(picture)))
  );
  const wanted = [
    ...new Set(items.flatMap(({ from }) => (from ? [from] : []))),
  ].filter((from) => !copies.has(from));
  await inTurns(wanted, PICTURES_AT_ONCE, async (from) => {
    const bytes = await fetchLinkPicture(from, MAX_ITEM_PICTURE, {
      fetch: pictures.fetch,
      timeoutMs: PICTURE_MS,
      httpsOnly: true,
    });
    if (!bytes) return;
    const done = await keepPicture(pictures.db, pictures.bucket, {
      siteId: pictures.siteId,
      by: pictures.by,
      bytes,
    });
    if ('file' in done)
      copies.set(from, fileUrl(pictures.appUrl, done.file.id));
  });
  return items.map((item) => {
    const picture = item.from ? copies.get(item.from) : undefined;
    return picture ? { ...item, [setting]: picture } : item;
  });
}

/** The items a feed gives a section, before their pictures are copied. */
function itemsFrom(type: LiveType, items: FeedItem[]) {
  switch (type) {
    case 'latest-videos':
      return items.map(({ title, href, at, picture }): Partial<KeptVideo> => ({
        title,
        href,
        at,
        from: picture,
      }));
    case 'latest-posts':
      return items.map(
        ({ title, href, at, picture, excerpt }): Partial<KeptPost> => ({
          title,
          href,
          at,
          excerpt,
          from: picture,
        })
      );
    default:
      return items.map(({ picture, ...item }): Partial<KeptEpisode> => ({
        title: item.title,
        audioUrl: item.audioUrl,
        href: item.href,
        at: item.at,
        seconds: item.seconds,
        transcriptUrl: item.transcriptUrl,
        from: picture,
      }));
  }
}

/**
 * What a section of `type` shows from its `link` now, ready to keep, or why
 * it couldn't be read. `previous` is what it showed before, whose pictures
 * and feed address are used again when its source is the same.
 */
export async function readLive(
  type: LiveType,
  link: string,
  {
    previous = null,
    now = Date.now(),
    token,
    twitch,
    streams,
    onLimit,
    ...pictures
  }: Pictures &
    Omit<Reading, 'fetch'> & { previous?: LiveData | null; now?: number }
): Promise<LiveData | LiveMiss> {
  const of = liveSource(type, link);
  if (!of) return 'wrong-link';
  const how: Reading = {
    fetch: pictures.fetch,
    token,
    twitch,
    streams,
    onLimit,
  };
  const before = previous?.of === of ? previous : null;
  switch (type) {
    case 'repo-card': {
      const got = await github(`/repos/${of}`, MAX_REPO_BYTES, how);
      if (typeof got === 'string') return got;
      const shown = readRepo(got.json);
      return shown ? { of, shown } : 'unread';
    }
    case 'repo-list': {
      const shown = await topRepos(of, how);
      return typeof shown === 'string' ? shown : { of, shown };
    }
    case 'contribution-graph': {
      const shown = await contributionsOf(of, how);
      return typeof shown === 'string' ? shown : { of, shown };
    }
    case 'live-status': {
      const login = of.slice('twitch:'.length);
      const shown = await statusOf(login, how, before);
      return typeof shown === 'string' ? shown : { of, shown };
    }
    case 'package-stats': {
      const shown = await npmPackageAt(of, how, now);
      return typeof shown === 'string' ? shown : { of, shown };
    }
  }
  // The feed found last time first; when it's gone, look for it again. A
  // site that says it's asked too often isn't asked for anything else.
  const enough = MAX_ITEMS[type];
  let found: Found = before?.via
    ? await feedAt(before.via, how, enough)
    : 'unread';
  if (typeof found === 'string' && found !== 'limit')
    found =
      type === 'latest-videos'
        ? await channelAt(of, how, enough)
        : await feedAt(of, how, enough);
  if (typeof found === 'string') return found;
  const items = liveShown(type, itemsFrom(type, found.items));
  if (!items) return 'empty';
  // Only what fits is kept, so no picture is copied for the rest.
  const { shown } = fitted({ of, via: found.via, shown: items });
  const pictured = await withPictures(
    shown as Pictured[],
    type === 'latest-videos' ? 'thumbnail' : 'image',
    before,
    pictures
  );
  // Checked once more, which also puts each item's parts in one order: a
  // read that brought nothing new is then the same text (live-refresh.ts).
  return fitted({
    of,
    via: found.via,
    shown: liveShown(type, pictured) ?? items,
  });
}
