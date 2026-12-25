/*
 * What a link card shows, read from the page it links to (#5): the page's
 * title, its description, its preview picture and its icon, the way apps
 * fill in a card when a link is pasted.
 *
 * The server fetches the page, never the visitor's browser, and only pages
 * on the open web: an address with a name (no bare IP), on the usual ports,
 * not this machine or a private network's names. Each redirect is checked
 * the same way. Only the start of the page is read, for a few seconds, and
 * the pictures it names are copied to the site's own pictures, so the live
 * page never loads from the other site.
 *
 * Plain functions with `fetch` passed in, so they run in the Worker and in
 * tests.
 */

/** What a link card can be filled in with. Pictures are absolute addresses. */
export interface LinkDetails {
  title?: string;
  detail?: string;
  image?: string;
  imageAlt?: string;
  icon?: string;
  /** The page's own oEmbed address, when its head names one. */
  oembed?: string;
}

/** The longest title and line kept, so a card never holds a paragraph. */
export const MAX_TITLE = 100;
export const MAX_DETAIL = 200;

/** How much of a page is read: its head is nearly always well within. */
export const MAX_PAGE_BYTES = 512 * 1024;
/** How long the page, or a picture, may take. */
export const FETCH_MS = 5000;
/** Redirects followed before giving up. */
const MAX_REDIRECTS = 4;

type Fetch = typeof fetch;

export interface FetchOptions {
  /** The fetch to use; tests pass their own. */
  fetch?: Fetch;
  timeoutMs?: number;
  /** Only https, on the first address and every redirect (#787). */
  httpsOnly?: boolean;
  /**
   * More headers, as a key for an API. Sent only to the first address's
   * own host, never to a redirect elsewhere.
   */
  headers?: Record<string, string>;
  /** Sent with a POST, as to GraphQL. A redirect is then never followed. */
  body?: string;
  /** Told the status and headers of a refusal, as 403 or 404. */
  onRefused?: (status: number, headers: Headers) => void;
}

/** Host names that never lead to a public page. */
const PRIVATE_NAMES =
  /(^|\.)(localhost|local|internal|intranet|lan|home|corp|test|invalid|example|onion|home\.arpa)$/i;

/**
 * Whether the server may fetch this address: http or https, a host name
 * with a dot that isn't an IP address or a private network's name, the
 * usual port, and no user name or password in it.
 */
export function canFetchLink(link: string): boolean {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
  if (url.username || url.password) return false;
  if (url.port && url.port !== '80' && url.port !== '443') return false;
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!host.includes('.')) return false;
  // An IPv6 address keeps its brackets; an IPv4 one is all digits and dots.
  if (host.startsWith('[') || /^[\d.]+$/.test(host)) return false;
  // Hex or octal forms of an address (0x7f.1) aren't names either.
  if (/^(0x[\da-f]+|\d+)(\.(0x[\da-f]+|\d+))*$/i.test(host)) return false;
  return !PRIVATE_NAMES.test(host);
}

/** An address's host, or '' when it isn't one. */
function hostOf(link: string): string {
  try {
    return new URL(link).host.toLowerCase();
  } catch {
    return '';
  }
}

/**
 * Fetches `link` by hand, one redirect at a time, so each address it is
 * sent to is checked before it's asked for. The answer, with the address it
 * came from, or null.
 */
async function fetchChecked(
  link: string,
  accept: string,
  options: FetchOptions
): Promise<{ response: Response; url: string } | null> {
  const run = options.fetch ?? fetch;
  const host = hostOf(link);
  let url = link;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (!canFetchLink(url)) return null;
    if (options.httpsOnly && !/^https:/i.test(url)) return null;
    let response: Response;
    try {
      response = await run(url, {
        redirect: 'manual',
        ...(options.body !== undefined
          ? { method: 'POST', body: options.body }
          : {}),
        headers: {
          Accept: accept,
          // A plain name, so sites can tell what is asking.
          'User-Agent': 'Mozilla/5.0 (compatible; LevucheLinkCard/1.0)',
          ...(options.headers && hostOf(url) === host ? options.headers : {}),
        },
        signal: AbortSignal.timeout(options.timeoutMs ?? FETCH_MS),
      });
    } catch {
      return null;
    }
    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get('location');
      await response.body?.cancel().catch(() => {});
      // What's sent goes to the address it was meant for, and no other.
      if (!next || options.body !== undefined) return null;
      try {
        url = new URL(next, url).toString();
      } catch {
        return null;
      }
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      options.onRefused?.(response.status, response.headers);
      return null;
    }
    return { response, url };
  }
  return null;
}

/**
 * Up to `limit` bytes of a body, or null when it holds more and `whole`.
 * `onBroken` is told when the body stopped before its end (the site hung
 * up, or took too long), with what came before that still answered.
 */
export async function readUpTo(
  response: Response,
  limit: number,
  whole: boolean,
  stopAt?: (text: string) => boolean,
  onBroken?: () => void
): Promise<Uint8Array | null> {
  const declared = Number(response.headers.get('content-length') ?? 0);
  if (whole && declared > limit) {
    await response.body?.cancel().catch(() => {});
    return null;
  }
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  const parts: Uint8Array[] = [];
  let size = 0;
  const decoder = stopAt ? new TextDecoder() : null;
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.length > limit) {
        if (whole) {
          await reader.cancel().catch(() => {});
          return null;
        }
        parts.push(value.subarray(0, limit - size));
        size = limit;
        await reader.cancel().catch(() => {});
        break;
      }
      parts.push(value);
      size += value.length;
      if (decoder && stopAt) {
        text += decoder.decode(value, { stream: true });
        if (stopAt(text)) {
          await reader.cancel().catch(() => {});
          break;
        }
      }
    }
  } catch {
    if (whole) return null;
    onBroken?.();
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.length;
  }
  return bytes;
}

/**
 * The start of the page at `link`, up to the end of its head, with the
 * address it was finally read from. Null when it can't be fetched or isn't
 * a web page.
 */
export async function fetchLinkPage(
  link: string,
  options: FetchOptions = {}
): Promise<{ html: string; url: string } | null> {
  const got = await fetchChecked(
    link,
    'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
    options
  );
  if (!got) return null;
  const type = got.response.headers.get('content-type') ?? '';
  if (!/text\/html|application\/xhtml\+xml/i.test(type)) {
    await got.response.body?.cancel().catch(() => {});
    return null;
  }
  const bytes = await readUpTo(got.response, MAX_PAGE_BYTES, false, (text) =>
    /<\/head\s*>|<body[\s>]/i.test(text)
  );
  if (!bytes) return null;
  return { html: new TextDecoder().decode(bytes), url: got.url };
}

/**
 * The bytes of the picture at `link`, when it's a picture no bigger than
 * `limit`. The caller still reads the bytes to see what they are.
 */
export async function fetchLinkPicture(
  link: string,
  limit: number,
  options: FetchOptions = {}
): Promise<Uint8Array | null> {
  const got = await readLinkPicture(link, limit, options);
  return 'bytes' in got ? got.bytes : null;
}

/** Why a picture at an address couldn't be read (readLinkPicture). */
export type PictureFetchProblem =
  /** Its site answered with an error, as 404 or 403 (`status`). */
  | 'refused'
  /** No answer in time, no answer at all, or an address never fetched. */
  | 'unreachable'
  /** An answer that isn't a picture, or an empty one. */
  | 'not-a-picture'
  /** More than the limit, as its site said. */
  | 'too-big'
  /** Its answer broke off, or ran past the limit without saying its size. */
  | 'cut-off';

/**
 * fetchLinkPicture, saying why when it gets nothing: for a caller that
 * tells someone which pictures it couldn't read (kept-pictures.ts).
 */
export async function readLinkPicture(
  link: string,
  limit: number,
  options: FetchOptions = {}
): Promise<
  { bytes: Uint8Array } | { problem: PictureFetchProblem; status?: number }
> {
  let status: number | undefined;
  const got = await fetchChecked(link, 'image/*', {
    ...options,
    onRefused: (code, headers) => {
      status = code;
      options.onRefused?.(code, headers);
    },
  });
  if (!got)
    return status ? { problem: 'refused', status } : { problem: 'unreachable' };
  const type = got.response.headers.get('content-type') ?? '';
  if (!/^image\//i.test(type)) {
    await got.response.body?.cancel().catch(() => {});
    return { problem: 'not-a-picture' };
  }
  const declared = Number(got.response.headers.get('content-length') ?? 0);
  const bytes = await readUpTo(got.response, limit, true);
  if (bytes === null)
    return { problem: declared > limit ? 'too-big' : 'cut-off' };
  return bytes.length > 0 ? { bytes } : { problem: 'not-a-picture' };
}

/** A file fetched for a download product (#787). */
export interface LinkFile {
  bytes: Uint8Array;
  /** The type its server gave, without parameters, lowercase. */
  contentType: string;
  /** The address it came from, after redirects. */
  url: string;
}

/**
 * The file at a public https address, when it is no bigger than `limit`:
 * https on every redirect too, each address checked (canFetchLink) before
 * it's asked for. Null when it can't be read or is bigger. The caller
 * checks what kind of file it is.
 */
export async function fetchLinkFile(
  link: string,
  limit: number,
  options: FetchOptions = {}
): Promise<LinkFile | 'too-big' | null> {
  const got = await fetchChecked(link, '*/*', { ...options, httpsOnly: true });
  if (!got) return null;
  const contentType = (got.response.headers.get('content-type') ?? '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  const declared = Number(got.response.headers.get('content-length') ?? 0);
  if (declared > limit) {
    await got.response.body?.cancel().catch(() => {});
    return 'too-big';
  }
  const bytes = await readUpTo(got.response, limit, true);
  if (!bytes) return 'too-big';
  return bytes.length > 0 ? { bytes, contentType, url: got.url } : null;
}

/** The most of an oEmbed answer read: a title, a picture and a few names. */
export const MAX_JSON_BYTES = 64 * 1024;

/**
 * The JSON at `link`, such as a service's oEmbed answer about a link, or
 * null when it can't be fetched, isn't JSON or is over `limit` bytes.
 */
export async function fetchLinkJson(
  link: string,
  limit = MAX_JSON_BYTES,
  options: FetchOptions = {}
): Promise<unknown> {
  const got = await fetchChecked(link, 'application/json', options);
  if (!got) return null;
  const type = got.response.headers.get('content-type') ?? '';
  if (!/json|javascript/i.test(type)) {
    await got.response.body?.cancel().catch(() => {});
    return null;
  }
  const bytes = await readUpTo(got.response, limit, true);
  if (!bytes) return null;
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch {
    return null;
  }
}

/** A text answer: a feed, or a web page read past its head. */
export interface LinkText {
  text: string;
  /** Its type as the server gave it, without parameters, lower case. */
  type: string;
  /** The address it came from, after redirects. */
  url: string;
  /** The site stopped before the end, or took too long: only the start. */
  broken?: true;
}

/** The text of `bytes`, in the characters its server or its XML names. */
function decoded(bytes: Uint8Array, contentType: string): string {
  const start = new TextDecoder('latin1').decode(bytes.subarray(0, 200));
  const named =
    /charset\s*=\s*["']?([\w-]+)/i.exec(contentType)?.[1] ??
    /<\?xml[^>]*\sencoding\s*=\s*["']([\w-]+)["']/i.exec(start)?.[1];
  try {
    return new TextDecoder(named ?? 'utf-8').decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

/**
 * The start of the text at a public https address, up to `limit` bytes or
 * until `stopAt` says it has enough: for a feed, whose newest items come
 * first, however long it is. Null when it can't be read or isn't text.
 */
export async function fetchLinkText(
  link: string,
  {
    limit,
    accept,
    stopAt,
  }: { limit: number; accept: string; stopAt?: (text: string) => boolean },
  options: FetchOptions = {}
): Promise<LinkText | null> {
  const got = await fetchChecked(link, accept, { ...options, httpsOnly: true });
  if (!got) return null;
  const header = got.response.headers.get('content-type') ?? '';
  const type = header.split(';')[0].trim().toLowerCase();
  if (/^(image|audio|video|font)\//.test(type)) {
    await got.response.body?.cancel().catch(() => {});
    return null;
  }
  let broken = false;
  const bytes = await readUpTo(
    got.response,
    limit,
    false,
    stopAt,
    () => void (broken = true)
  );
  return bytes?.length
    ? {
        text: decoded(bytes, header),
        type,
        url: got.url,
        ...(broken ? { broken } : {}),
      }
    : null;
}

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  middot: '·',
  bull: '•',
};

/** Text from HTML: entities decoded, hidden characters out, spaces tidied. */
export function plainText(html: string, max: number): string {
  const decoded = html.replace(
    /&(#x[\da-f]+|#\d+|[a-z]+);/gi,
    (entity, code: string) => {
      if (code[0] === '#') {
        const n =
          code[1] === 'x' || code[1] === 'X'
            ? parseInt(code.slice(2), 16)
            : parseInt(code.slice(1), 10);
        return Number.isFinite(n) && n > 0 && n <= 0x10ffff
          ? String.fromCodePoint(n)
          : '';
      }
      return NAMED[code.toLowerCase()] ?? entity;
    }
  );
  const text = decoded
    .replace(/<[^>]*>/g, ' ')
    // Control, direction and zero-width characters can hide or reorder text.
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return shortened(text, max);
}

/** Text of at most `max` characters, cut at a word with an ellipsis. */
export function shortened(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** A tag's attributes, by lower-case name. */
export function attributes(tag: string): Map<string, string> {
  const found = new Map<string, string>();
  const pattern = /([^\s"'<>/=]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  for (const match of tag.matchAll(pattern)) {
    const name = match[1].toLowerCase();
    if (!found.has(name))
      found.set(name, match[3] ?? match[4] ?? match[5] ?? '');
  }
  return found;
}

/** An address from the page, made absolute; only http and https. */
function absolute(value: string | undefined, base: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(plainText(value, 2000), base);
    return url.protocol === 'https:' || url.protocol === 'http:'
      ? url.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

/** Picture types a site can keep, guessed from an icon's type or address. */
const KEEPABLE_ICON = /\.(png|jpe?g|webp)(\?|#|$)/i;

/**
 * What a page says about itself, from its head: the sharing tags (Open
 * Graph, then Twitter's), then its title, description and icons. `pageUrl`
 * is where the page was read, for addresses written relative to it.
 */
export function readLinkDetails(html: string, pageUrl: string): LinkDetails {
  const end = html.search(/<\/head\s*>|<body[\s>]/i);
  const head = end >= 0 ? html.slice(0, end) : html;
  // Comments and scripts can hold tags that aren't the page's own.
  const tags = head.replace(
    /<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script\s*>|<style\b[\s\S]*?<\/style\s*>/gi,
    ''
  );

  const meta = new Map<string, string>();
  for (const [tag] of tags.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attributes(tag);
    const key = (a.get('property') ?? a.get('name') ?? '').toLowerCase();
    const content = a.get('content');
    if (key && content !== undefined && !meta.has(key)) meta.set(key, content);
  }
  const first = (...keys: string[]) =>
    keys.map((key) => meta.get(key)).find((value) => value?.trim());

  const titleTag = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(tags)?.[1];
  const title = plainText(
    first('og:title', 'twitter:title') ?? titleTag ?? '',
    MAX_TITLE
  );
  const detail = plainText(
    first('og:description', 'twitter:description', 'description') ?? '',
    MAX_DETAIL
  );
  const image = absolute(
    first(
      'og:image:secure_url',
      'og:image',
      'og:image:url',
      'twitter:image',
      'twitter:image:src'
    ),
    pageUrl
  );
  const imageAlt = plainText(
    first('og:image:alt', 'twitter:image:alt') ?? '',
    MAX_DETAIL
  );

  // The icon: a touch icon first (a PNG, and large), then a PNG, JPEG or
  // WebP icon. An .ico or SVG icon can't be kept, so the card goes without.
  let touch: string | undefined;
  let icon: string | undefined;
  let oembed: string | undefined;
  for (const [tag] of tags.matchAll(/<link\b[^>]*>/gi)) {
    const a = attributes(tag);
    const rel = (a.get('rel') ?? '').toLowerCase().split(/\s+/);
    const href = absolute(a.get('href'), pageUrl);
    if (!href) continue;
    const type = (a.get('type') ?? '').toLowerCase();
    // oEmbed discovery: the page says where its own preview answer is.
    if (rel.includes('alternate') && type === 'application/json+oembed') {
      oembed ??= href;
      continue;
    }
    const keepable =
      /^image\/(png|jpeg|webp)$/.test(type) ||
      (!type && KEEPABLE_ICON.test(new URL(href).pathname));
    if (
      !touch &&
      (rel.includes('apple-touch-icon') ||
        rel.includes('apple-touch-icon-precomposed')) &&
      (keepable || !type)
    )
      touch = href;
    else if (!icon && rel.includes('icon') && keepable) icon = href;
  }

  const details: LinkDetails = {};
  if (title) details.title = title;
  if (detail && detail !== title) details.detail = detail;
  if (image) details.image = image;
  if (image && imageAlt) details.imageAlt = imageAlt;
  const chosen = touch ?? icon;
  if (chosen) details.icon = chosen;
  if (oembed) details.oembed = oembed;
  return details;
}

/**
 * A link card's settings with what was read from the page filled in, only
 * where the creator hasn't put anything of their own: a field that is
 * empty, or a title still holding `placeholderTitle` (the site's name the
 * card started with). Null when nothing changes.
 */
export function fillLinkCard(
  props: Record<string, unknown>,
  read: {
    title?: string;
    detail?: string;
    image?: string;
    imageAlt?: string;
    favicon?: string;
  },
  placeholderTitle: string
): Record<string, unknown> | null {
  const empty = (name: string) => {
    const value = props[name];
    return typeof value !== 'string' || value.trim() === '';
  };
  const next = { ...props };
  let changed = false;
  const set = (name: string, value: string | undefined) => {
    if (!value) return;
    next[name] = value;
    changed = true;
  };
  if (
    read.title &&
    (empty('title') ||
      (typeof props.title === 'string' &&
        props.title.trim() === placeholderTitle))
  )
    set('title', read.title);
  if (empty('detail')) set('detail', read.detail);
  if (empty('image')) {
    set('image', read.image);
    if (read.image && empty('imageAlt')) set('imageAlt', read.imageAlt);
  }
  if (empty('favicon')) set('favicon', read.favicon);
  return changed ? next : null;
}

/**
 * A link card's settings with what its page says now (#5), for "Read the
 * page again": the title, line, picture and icon the page gives replace the
 * card's, and whatever the page leaves out stays as it was. A new picture
 * drops the old picture's description unless the page gives one. Null when
 * nothing changes.
 */
export function refreshLinkCard(
  props: Record<string, unknown>,
  read: {
    title?: string;
    detail?: string;
    image?: string;
    imageAlt?: string;
    favicon?: string;
  }
): Record<string, unknown> | null {
  const next = { ...props };
  for (const name of ['title', 'detail', 'favicon'] as const)
    if (read[name]) next[name] = read[name];
  if (read.image && read.image !== props.image) {
    next.image = read.image;
    if (read.imageAlt) next.imageAlt = read.imageAlt;
    else delete next.imageAlt;
  } else if (read.image && read.imageAlt) next.imageAlt = read.imageAlt;
  const same = (Object.keys({ ...props, ...next }) as string[]).every(
    (name) => props[name] === next[name]
  );
  return same ? null : next;
}

/**
 * A player section's settings with its cover and title filled in (#255),
 * read when its link was added: each only where the section has none yet,
 * so nothing the creator typed or picked is replaced. Null when nothing
 * changes.
 */
export function fillPlayer(
  props: Record<string, unknown>,
  read: { title?: string; image?: string }
): Record<string, unknown> | null {
  const empty = (name: string) => {
    const value = props[name];
    return typeof value !== 'string' || value.trim() === '';
  };
  const next = { ...props };
  let changed = false;
  if (read.title && empty('title')) {
    next.title = read.title;
    changed = true;
  }
  if (read.image && empty('poster')) {
    next.poster = read.image;
    changed = true;
  }
  return changed ? next : null;
}
