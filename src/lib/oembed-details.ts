/*
 * A link card's fallback when the page itself says too little (#5): the
 * service's oEmbed answer, the preview many sites give for any of their
 * public posts. Some pages hide their sharing tags from servers (a 429 or
 * a login page, or tags too far down the page), but their oEmbed answer
 * still names the post's title, author and cover. Only public posts: the
 * services answer for those alone, and nothing here signs in.
 *
 * The addresses asked are the players' own (player-details.ts), a few
 * more services' that need no key, and any the page names in its head
 * (oEmbed discovery). Instagram and Facebook need a Meta app token and,
 * since November 2025, give no cover, so their pages are read instead.
 */
import { embedFor, youtubeId } from '@levuche/ui';
import {
  canFetchLink,
  type FetchOptions,
  fetchLinkJson,
  MAX_DETAIL,
  MAX_TITLE,
  plainText,
} from './link-details.ts';
import { OEMBED } from './player-details.ts';

/** What an oEmbed answer can add to a link card. */
export type OembedDetails = { title?: string; detail?: string; image?: string };

const ask = (base: string, link: string) =>
  `${base}${base.includes('?') ? '&' : '?'}url=${encodeURIComponent(link)}`;

const hostOf = (url: URL) => url.hostname.toLowerCase().replace(/^www\./, '');

/**
 * Services with an oEmbed answer open to all, beyond the players: a post
 * on X (its text and author, no picture), a Reddit post, a Pinterest pin,
 * a Flickr photo. Each by the host the link is on.
 */
const MORE: Record<string, (link: string) => string> = {
  'x.com': (link) =>
    ask('https://publish.twitter.com/oembed?omit_script=1&dnt=1', link),
  'twitter.com': (link) =>
    ask('https://publish.twitter.com/oembed?omit_script=1&dnt=1', link),
  'reddit.com': (link) => ask('https://www.reddit.com/oembed', link),
  'old.reddit.com': (link) => ask('https://www.reddit.com/oembed', link),
  'pinterest.com': (link) => ask('https://www.pinterest.com/oembed.json', link),
  'flickr.com': (link) =>
    ask('https://www.flickr.com/services/oembed?format=json', link),
};

/** Where to ask about `link`, from the services known here, or undefined. */
export function knownOembed(link: string): string | undefined {
  const embed = embedFor(link, { youtubeId });
  const player = embed ? OEMBED[embed.service] : undefined;
  if (player) return player(link);
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return undefined;
  }
  return MORE[hostOf(url)]?.(link);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const text = (value: unknown, max: number) =>
  typeof value === 'string' ? plainText(value, max) || undefined : undefined;

/**
 * What an oEmbed answer says, as a link card would show it: its title (or,
 * for a post with none, as on X, "<author> on <service>"), the post's own
 * words from its embed code, and its cover. Empty when it says nothing.
 */
export function readOembed(answer: unknown): OembedDetails {
  if (!isRecord(answer)) return {};
  const author = text(answer.author_name, MAX_TITLE);
  const service = text(answer.provider_name, 40);
  // A post's words: its embed code's first paragraph (X's blockquote).
  const html = typeof answer.html === 'string' ? answer.html : '';
  const words = /<p\b[^>]*>([\s\S]*?)<\/p\s*>/i.exec(html)?.[1];
  const said = words ? text(words, MAX_DETAIL) : undefined;
  const title =
    text(answer.title, MAX_TITLE) ??
    (author ? (service ? `${author} on ${service}` : author) : undefined);
  const image =
    typeof answer.thumbnail_url === 'string' &&
    canFetchLink(answer.thumbnail_url)
      ? answer.thumbnail_url
      : undefined;
  const details: OembedDetails = {};
  if (title) details.title = title;
  if (said && said !== title) details.detail = said;
  if (image) details.image = image;
  return details;
}

/**
 * The oEmbed answer for `link`: from the address its page named
 * (`discovered`), else a known service's. Empty when there's none, or it
 * can't be read.
 */
export async function oembedDetails(
  link: string,
  discovered?: string,
  options: FetchOptions = {}
): Promise<OembedDetails> {
  const where =
    discovered && canFetchLink(discovered) ? discovered : knownOembed(link);
  if (!where) return {};
  return readOembed(await fetchLinkJson(where, undefined, options));
}
