/*
 * The lesson player's own part of levuche.page (docs/COURSES.md, "The
 * player"): play.levuche.page, or /play on the one host of dev. Nothing here
 * reads or sets a cookie. Who somebody is comes from a sealed pass in the
 * address, which the lesson's page made. No React here, so it's tested on
 * its own.
 */
import { cuesToVtt, readCues } from '../../src/lib/courses/captions.ts';
import { CAPTION_LANGUAGES } from '../../src/lib/courses/caption-languages.ts';
import type { CourseBucket } from '../../src/lib/courses/file-check.ts';
import { answerOf } from '../../src/lib/courses/file-links.ts';
import { type CourseKey, courseKeys } from '../../src/lib/courses/keys.ts';
import { orTryAgain } from '../../src/lib/courses/learning-db.ts';
import { trackText } from '../../src/lib/courses/lesson-text.ts';
import {
  courseFileKey,
  type Media,
  type Track,
} from '../../src/lib/courses/media-store.ts';
import {
  PLAYER_NAME,
  sitePlayerBase,
} from '../../src/lib/courses/player/address.ts';
import {
  type Film,
  type FilmEnv,
  filmFor,
  type PlayKey,
} from '../../src/lib/courses/player/film.ts';
import { type Pass, seal, unseal } from '../../src/lib/courses/player/pass.ts';
import {
  type Heard,
  readSaid,
  saw,
  started,
} from '../../src/lib/courses/player/watching.ts';
import { videoHost } from '../../src/lib/courses/video/settings.ts';
import {
  PLAYER_PAGES,
  type PlayerPage,
  pageWords,
} from '../../src/lib/player-copy.ts';
import type { RateLimit } from './forms.ts';
import { DEFAULT_DOMAIN, handleBase, type SitesConfig } from './locate.ts';
import { loggable } from './log.ts';
import type { FilmData, FilmLinks } from './player/data.ts';
import { SECURITY_HEADERS } from './visitor.ts';

/** One built file (sites/build-player.mjs); its name has its hash in it. */
export interface PlayerFile {
  name: string;
  text: string;
}
export interface PlayerFiles {
  script: PlayerFile;
  style: PlayerFile;
  hls: PlayerFile;
  worker: PlayerFile;
}

export interface PlayEnv extends SitesConfig, FilmEnv {
  APP_URL?: string;
  FILES?: unknown;
  /** One learner, or one visitor of one page (sites/wrangler.jsonc). */
  PLAY_LIMITER?: RateLimit;
  MUX_TOKEN_ID?: string;
  MUX_TOKEN_SECRET?: string;
  MUX_SIGNING_KEY_ID?: string;
  MUX_SIGNING_KEY?: string;
  /** Tests on this computer only (video/settings.ts). */
  MUX_STAND_IN?: string;
}

/** An open page goes on so long; the team's, which nobody can ask again, less. */
const KEY_HOURS = 24;
const TEAM_KEY_HOURS = 12;
/** A sound file's address. Renewed like a video's. */
const SOUND_HOURS = 5;
/** Captions are read when the film starts, or when they're first turned on. */
const WORDS_HOURS = KEY_HOURS;
const MAX_BODY = 24_000;

/** The path under the player's own address, or null when it isn't there. */
export function playerPath(url: URL, env: SitesConfig): string | null {
  const host = url.hostname.toLowerCase();
  if (env.SITES_PATH_HOST && host === env.SITES_PATH_HOST.toLowerCase()) {
    const [, rest] = /^\/play(?:\/(.*))?$/.exec(url.pathname) ?? [];
    return /^\/play(\/|$)/.test(url.pathname) ? (rest ?? '') : null;
  }
  return host ===
    `${PLAYER_NAME}.${(env.SITES_DOMAIN || DEFAULT_DOMAIN).toLowerCase()}`
    ? url.pathname.slice(1)
    : null;
}

interface SoundFile {
  id: string;
  kind: Media['kind'];
  mime: string | null;
  name: string;
}

interface Asked {
  request: Request;
  env: PlayEnv;
  url: URL;
  base: string;
  files: PlayerFiles;
  keys: readonly CourseKey[] | null;
  now: Date;
}

export async function servePlayer(
  request: Request,
  env: PlayEnv,
  files: PlayerFiles,
  path: string,
  now = new Date()
): Promise<Response> {
  const url = new URL(request.url);
  const asked: Asked = {
    ...{ request, env, url, files, now },
    base: sitePlayerBase(env, url),
    keys: courseKeys({ ...env }),
  };
  const [what, rest = ''] = path.split(/\/(.*)/s);
  const reads = request.method === 'GET' || request.method === 'HEAD';
  try {
    if (request.method === 'POST' && !rest)
      switch (what) {
        case 'start':
        case 'saw':
        case 'renew':
          return await told(asked, what);
      }
    if (!reads) return plain(405, { Allow: 'GET, HEAD' });
    const file = rest ? null : builtFile(what, files);
    if (file) return file;
    if (what === 'robots.txt')
      return plain(200, {}, 'User-agent: *\nDisallow: /\n');
    if (what === 'v') return await page(asked, rest);
    if (what === 'words') return await words(asked, rest);
    if (what === 'sound') return await sound(asked, rest);
    return plain(404);
  } catch (error) {
    console.error('The lesson player failed', loggable(error));
    return what === 'v'
      ? refusal(asked, 'later', null)
      : json({ why: 'later' }, 503);
  }
}

/* ------------------------------------------------------- how it's sent */

const COMMON: Record<string, string> = {
  'Strict-Transport-Security': SECURITY_HEADERS['Strict-Transport-Security'],
  'X-Content-Type-Options': 'nosniff',
  // The video's host must not learn which page or lesson it's for.
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-site',
  'X-Robots-Tag': 'noindex, nofollow',
  'Cache-Control': 'no-store',
};
const NOTHING = "default-src 'none'; frame-ancestors 'none'";

const plain = (
  status: number,
  more: Record<string, string> = {},
  text: string | null = null
) =>
  new Response(text, {
    status,
    headers: {
      ...COMMON,
      'Content-Security-Policy': NOTHING,
      'Content-Type': 'text/plain; charset=utf-8',
      ...more,
    },
  });

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...COMMON,
      'Content-Security-Policy': NOTHING,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });

/** A built file. One of another build gets this build's, and isn't kept. */
function builtFile(name: string, files: PlayerFiles): Response | null {
  const shape = (one: string) => one.replace(/-[0-9a-f]+\./, '.');
  const file = Object.values(files).find(
    (one: PlayerFile) => shape(one.name) === shape(name) && name !== shape(name)
  ) as PlayerFile | undefined;
  if (!file) return null;
  return plain(
    200,
    {
      'Content-Type': name.endsWith('.css')
        ? 'text/css; charset=utf-8'
        : 'text/javascript; charset=utf-8',
      'Cache-Control':
        file.name === name ? 'public, max-age=31536000, immutable' : 'no-store',
    },
    file.text
  );
}

/** Who may put the player in a frame, and nothing else may. */
const ownPages = ({ env, url }: Asked) =>
  env.SITES_PATH_HOST
    ? url.origin
    : `https://*.${env.SITES_DOMAIN || DEFAULT_DOMAIN}`;

/**
 * The page's rules: our own files by their exact address, the video's host,
 * and only the page this film is for around it.
 */
export function playerPolicy({
  base,
  files,
  frames,
  origins,
}: {
  base: string;
  files: PlayerFiles;
  /** The one origin that may show it in a frame. */
  frames: string;
  /** Null for a page that plays nothing. */
  origins: { films: string; pictures: string } | null;
}): string {
  const film = origins
    ? [
        `script-src ${base}/${files.script.name} ${base}/${files.hls.name}`,
        `worker-src ${base}/${files.worker.name}`,
        `connect-src ${base}/ ${origins.films}`,
        `media-src ${base}/ blob: ${origins.films}`,
        `img-src ${origins.pictures}`,
      ]
    : [];
  return [
    "default-src 'none'",
    ...film,
    `style-src ${base}/${files.style.name}`,
    "base-uri 'none'",
    "form-action 'none'",
    `frame-ancestors ${frames}`,
  ].join('; ');
}

const escape = (text: string) =>
  text.replace(/[<>&"']/g, (one) => `&#${one.charCodeAt(0)};`);

const html = (
  { request, base, files }: Asked,
  {
    status,
    title,
    theme,
    policy,
    script,
    body,
  }: {
    status: number;
    title: string;
    theme: string;
    policy: string;
    script: boolean;
    body: string;
  }
) =>
  new Response(
    request.method === 'HEAD'
      ? null
      : `<!doctype html><html lang="en" data-theme="${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${escape(title)}</title><link rel="stylesheet" href="${base}/${files.style.name}">${script ? `<script src="${base}/${files.script.name}" defer></script>` : ''}</head><body>${body}</body></html>`,
    {
      status,
      headers: {
        ...COMMON,
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': policy,
        'Permissions-Policy': `${SECURITY_HEADERS['Permissions-Policy']}, autoplay=(self), fullscreen=(self), picture-in-picture=(self)`,
      },
    }
  );

const PAGE_STATUS: Record<PlayerPage, number> = {
  'not-here': 404,
  shut: 403,
  again: 410,
  'not-framed': 403,
  later: 503,
  slow: 429,
};

/** A plain page in place of the film: why, and the way back. */
function refusal(
  asked: Asked,
  why: PlayerPage,
  found: { pass: Pass; lesson: string | null; frames: string } | null
): Response {
  const again = why === 'later' || why === 'slow';
  const lesson = found?.lesson;
  const link = again
    ? `<a class="press" href="${escape(asked.url.href)}">${PLAYER_PAGES.retry}</a>`
    : lesson && why !== 'not-here'
      ? `<a class="press" href="${escape(lesson)}" target="_top">${PLAYER_PAGES.lesson}</a>`
      : '';
  return html(asked, {
    status: PAGE_STATUS[why],
    title: found?.pass.title || 'Levuche',
    theme: found?.pass.theme ?? 'auto',
    script: false,
    policy: playerPolicy({
      ...asked,
      frames: found?.frames ?? ownPages(asked),
      origins: null,
    }),
    body: `<main class="say"><p>${escape(pageWords(why, found?.pass.sound ?? false))}</p>${link}</main>`,
  });
}

/* ------------------------------------------------------------ the page */

/** The creator's page this film is for, by its address of now. */
async function aroundOf({ env, url }: Asked, pass: Pass) {
  if (pass.who.t === 'team') {
    const app = new URL(env.APP_URL || 'https://app.levuche.com').origin;
    return { frames: app, home: null, lesson: null };
  }
  const row = await env.DB.prepare(
    `SELECT handle FROM handles WHERE site_id = ?1 AND kind = 'site' LIMIT 1`
  )
    .bind(pass.siteId)
    .first<{ handle: string }>();
  if (!row) return null;
  const home = env.SITES_PATH_HOST
    ? `${url.origin}/${row.handle}`
    : handleBase(row.handle, env);
  const inside = `${pass.course}/${pass.item}`;
  return {
    frames: new URL(home).origin,
    home,
    lesson:
      pass.who.t === 'learner'
        ? `${home}/account/course/${inside}`
        : `${home}/preview/${inside}`,
  };
}

/** Too many at once from one learner, or one visitor of one page. */
async function tooMany({ request, env }: Asked, pass: Pass): Promise<boolean> {
  if (!env.PLAY_LIMITER) return false;
  const who =
    pass.who.t === 'learner'
      ? pass.who.enrolment
      : `${pass.siteId}:${request.headers.get('CF-Connecting-IP') ?? ''}`;
  // A limiter that fails stops nobody.
  const answer = await env.PLAY_LIMITER.limit({ key: `play:${who}` }).catch(
    () => null
  );
  return answer?.success === false;
}

async function page(asked: Asked, text: string): Promise<Response> {
  const { request, env, keys, now, base, files } = asked;
  if (!keys) return refusal(asked, 'not-here', null);
  const opened = await unseal<Pass>(keys, 'open', text, now);
  if (!opened.ok && opened.why === 'wrong')
    return refusal(asked, 'not-here', null);
  const pass = opened.data;
  const around = await aroundOf(asked, pass);
  if (!around) return refusal(asked, 'not-here', null);
  const found = { pass, ...around };
  if (!opened.ok) return refusal(asked, 'again', found);
  // An address that was copied out of a lesson opens nothing by itself.
  if (request.headers.get('Sec-Fetch-Dest') === 'document')
    return refusal(asked, 'not-framed', found);
  if (await tooMany(asked, pass)) return refusal(asked, 'slow', found);
  const look = await filmFor(env, pass, now);
  if (!look.ok) return refusal(asked, look.why, found);
  const { film } = look;
  const links = await linksOf(asked, keys, film.media);
  if (!links) return refusal(asked, 'not-here', found);
  const isSound = film.media.kind === 'audio';
  const data: FilmData = {
    key: await sealKey(asked, keys, film.key),
    learner: film.key.learner !== null,
    sound: isSound,
    title: pass.title,
    length: film.media.seconds,
    startAt: film.startAt,
    holdAt: film.holdAt,
    done: film.done,
    links,
    ...(await wordsOf(asked, keys, film)),
    next:
      pass.next && around.home
        ? { title: pass.next.title, href: `${around.home}${pass.next.path}` }
        : null,
    lesson: around.lesson,
    parent: around.frames,
    tag: await tagOf(film.key),
    accent: pass.accent,
    language: pass.language,
    hls: `${base}/${files.hls.name}`,
    worker: `${base}/${files.worker.name}`,
  };
  return html(asked, {
    status: 200,
    title: pass.title || 'Levuche',
    theme: pass.theme,
    script: true,
    policy: playerPolicy({
      base,
      files,
      frames: around.frames,
      origins: hostOf(env)?.origins ?? { films: '', pictures: "'none'" },
    }),
    body: `<main data-film="${escape(JSON.stringify(data))}"><noscript><p class="say">${escape(pageWords('no-script', isSound))}</p></noscript></main>`,
  });
}

const hostOf = (env: PlayEnv) =>
  videoHost({
    MUX_TOKEN_ID: env.MUX_TOKEN_ID,
    MUX_TOKEN_SECRET: env.MUX_TOKEN_SECRET,
    MUX_SIGNING_KEY_ID: env.MUX_SIGNING_KEY_ID,
    MUX_SIGNING_KEY: env.MUX_SIGNING_KEY,
    MUX_STAND_IN: env.MUX_STAND_IN,
  });

/** Where the film plays from for the next hours. Null: nowhere yet. */
async function linksOf(
  { env, base, now }: Asked,
  keys: readonly CourseKey[],
  media: Media
): Promise<FilmLinks | null> {
  if (media.kind === 'audio') {
    if (!env.FILES || media.store !== 'r2') return null;
    const file: SoundFile = {
      id: media.id,
      kind: media.kind,
      mime: media.mime,
      name: media.fileName,
    };
    const seconds = SOUND_HOURS * 3600;
    return {
      stream: `${base}/sound/${await seal(keys, 'sound', file, { now, seconds })}`,
      poster: null,
      left: seconds,
    };
  }
  const host = hostOf(env);
  if (!host || host.name !== media.store || !media.playbackKey) return null;
  const { stream, poster, until } = await host.watch(media.playbackKey, media);
  return {
    stream,
    poster,
    left: Math.round((Date.parse(until) - Date.now()) / 1000),
  };
}

const sealKey = (
  { now }: Asked,
  keys: readonly CourseKey[],
  key: PlayKey
): Promise<string> =>
  seal(keys, 'play', key, {
    now,
    seconds: (key.pass.who.t === 'team' ? TEAM_KEY_HOURS : KEY_HOURS) * 3600,
  });

/** The film's captions and chapters. Without the bucket it plays with none. */
async function wordsOf(
  { env, base, now }: Asked,
  keys: readonly CourseKey[],
  { tracks }: Film
): Promise<Pick<FilmData, 'tracks' | 'chapters'>> {
  const bucket = env.FILES as Pick<CourseBucket, 'get'> | undefined;
  if (!bucket) return { tracks: [], chapters: [] };
  const captions = tracks.filter((one) => one.kind === 'captions');
  const chapters = tracks.find((one) => one.kind === 'chapters');
  const file =
    chapters && (await trackText(bucket, chapters).catch(() => null));
  return {
    tracks: await Promise.all(
      captions.map(async (one) => ({
        src: `${base}/words/${await seal(keys, 'words', { storeKey: one.storeKey }, { now, seconds: WORDS_HOURS * 3600 })}`,
        language: one.language,
        name:
          CAPTION_LANGUAGES.find(
            ({ code }) => code === one.language.split('-')[0]
          )?.name ?? one.language,
        automatic: one.source === 'automatic' && one.checkedAt === null,
      }))
    ),
    chapters: (readCues(file ?? '') ?? []).map(({ start, text }) => ({
      at: start,
      title: text.replace(/\n/g, ' '),
    })),
  };
}

/** A name for this film and this learner that says nothing of either. */
async function tagOf({ pass, learner }: PlayKey): Promise<string> {
  const text = `${learner?.enrolment ?? pass.who.t}:${pass.item}:${pass.media}`;
  const hash = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  );
  return Array.from(hash.slice(0, 8), (one) =>
    one.toString(16).padStart(2, '0')
  ).join('');
}

/* -------------------------------------------------- captions and sound */

async function words({ env, keys, now }: Asked, text: string) {
  const opened =
    keys && (await unseal<Pick<Track, 'storeKey'>>(keys, 'words', text, now));
  if (!opened?.ok || !env.FILES) return plain(404);
  const file = await trackText(
    env.FILES as Pick<CourseBucket, 'get'>,
    opened.data
  );
  const cues = readCues(file ?? '');
  if (!cues) return plain(404);
  return plain(
    200,
    {
      'Content-Type': 'text/vtt; charset=utf-8',
      'Cache-Control': 'private, max-age=3600',
    },
    cuesToVtt(cues)
  );
}

/** The part of a file a browser asks for; null when there is no such part. */
export function partOf(
  header: string | null,
  size: number
): { offset: number; length: number; part: boolean } | null {
  const whole = { offset: 0, length: size, part: false };
  if (!header) return whole;
  const [, from = '', to = ''] =
    /^bytes=(\d*)-(\d*)$/.exec(header.trim()) ?? [];
  // Several parts, or nothing we know: all of it, as the rules allow.
  if (!from && !to) return whole;
  if (!from) {
    const length = Math.min(Number(to), size);
    return length ? { offset: size - length, length, part: true } : null;
  }
  const offset = Number(from);
  const end = Math.min(to ? Number(to) : size - 1, size - 1);
  return offset < size && end >= offset
    ? { offset, length: end - offset + 1, part: true }
    : null;
}

async function sound({ request, env, keys, now }: Asked, text: string) {
  const opened = keys && (await unseal<SoundFile>(keys, 'sound', text, now));
  if (!opened?.ok || !env.FILES)
    return plain(opened?.ok === false && opened.why === 'old' ? 403 : 404);
  const { id, kind, mime, name } = opened.data;
  const bucket = env.FILES as Pick<CourseBucket, 'get'> & {
    head?(key: string): Promise<{ size: number } | null>;
  };
  const key = courseFileKey(id);
  const known =
    (await bucket.head?.(key)) ??
    (await bucket.get(key, { range: { offset: 0, length: 1 } }));
  if (!known) return plain(404);
  const part = partOf(request.headers.get('Range'), known.size);
  if (!part) return plain(416, { 'Content-Range': `bytes */${known.size}` });
  const { offset, length } = part;
  const body =
    request.method === 'HEAD'
      ? null
      : (await bucket.get(key, { range: { offset, length } }))?.body;
  if (body === undefined) return plain(404);
  const { type, disposition } = answerOf({ kind, mime, fileName: name });
  return new Response(body, {
    status: part.part ? 206 : 200,
    headers: {
      ...COMMON,
      'Content-Security-Policy': NOTHING,
      'Content-Type': type,
      'Content-Disposition': disposition,
      'Content-Length': String(length),
      'Accept-Ranges': 'bytes',
      ...(part.part && {
        'Content-Range': `bytes ${offset}-${offset + length - 1}/${known.size}`,
      }),
    },
  });
}

/* ------------------------------------------------- what the page says */

async function told(
  asked: Asked,
  what: 'start' | 'saw' | 'renew'
): Promise<Response> {
  const { request, env, keys, now, url } = asked;
  if (request.headers.get('Origin') !== url.origin)
    return json({ why: 'shut' }, 403);
  const text = await request.text();
  let body: Record<string, unknown> | null = null;
  try {
    if (text.length <= MAX_BODY) body = JSON.parse(text);
  } catch {
    // Not one of ours: refused below.
  }
  if (!body || typeof body !== 'object' || !keys)
    return json({ why: 'bad' }, 400);
  const opened = await unseal<PlayKey>(keys, 'play', body.key, now);
  if (!opened.ok)
    return opened.why === 'old'
      ? json({ why: 'again' }, 410)
      : json({ why: 'shut' }, 403);
  const key = opened.data;
  if (await tooMany(asked, key.pass)) return json({ why: 'slow' }, 429);

  if (what === 'renew') {
    const look = await filmFor(env, key.pass, now);
    if (!look.ok)
      return look.why === 'again'
        ? json({ why: 'again' }, 410)
        : json({ why: look.why }, 403);
    const links = await linksOf(asked, keys, look.film.media);
    if (!links) return json({ why: 'later' }, 503);
    // The team's role can't be asked here, so its key doesn't grow older.
    const fresh =
      key.pass.who.t === 'team'
        ? (body.key as string)
        : await sealKey(asked, keys, look.film.key);
    return json({ key: fresh, links });
  }

  const said = readSaid(body);
  if (!said) return json({ why: 'bad' }, 400);
  const heard = await orTryAgain<Heard | null>(() =>
    what === 'start'
      ? started(env, key, said, { now, since: opened.madeAt })
      : saw(env, key, said, now)
  );
  if (!heard.ok) return json({ why: 'later' }, 503);
  // No such pass any more, or not this player's place.
  if (!heard.value) return json({ why: 'again' }, what === 'start' ? 410 : 409);
  const { session, goOn, done } = heard.value;
  return json({ session, goOn, done });
}
