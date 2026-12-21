/*
 * A cover picture and a title for a player section (#255), read when its
 * link is added. A live page runs no script and loads a player only once
 * a visitor presses play (ui 0.30.0, #1223), so until then a player shows
 * its cover: with none it's a plain box with a play button.
 *
 * The service's own oEmbed answer is asked first (a title and a picture,
 * made for this), then the link's page and its sharing tags. The picture
 * is copied into the site's own pictures (keepPicture), so a visitor never
 * loads it from the other site. A YouTube video gets its title only: its
 * cover is copied when the page is published (video-covers.ts), and the
 * draft keeps what the creator chose. Anything that can't be read is left
 * out; a player that can't play on the live page (link-rows.ts) is then
 * drawn there as a link row (page-blocks.tsx).
 */
import type { D1Database } from '@cloudflare/workers-types';
import { embedFor, type EmbedService, youtubeId } from '@levuche/ui';
import { type FileBucket, fileUrl, keepPicture } from './files.ts';
import {
  canFetchLink,
  fetchLinkJson,
  fetchLinkPage,
  fetchLinkPicture,
  type FetchOptions,
  MAX_TITLE,
  plainText,
  readLinkDetails,
} from './link-details.ts';
import { MAX_PICTURE_BYTES } from './pictures.ts';
import { appUrl } from './site.ts';

/** What a player section can be filled in with. */
export type PlayerDetails = { title?: string; image?: string };

const ask = (base: string, link: string) =>
  `${base}${base.includes('?') ? '&' : '?'}url=${encodeURIComponent(link)}`;

/**
 * Each service's public oEmbed address, which needs no key. Apple Music,
 * Deezer and Instagram have none open to all, so their page is read.
 */
export const OEMBED: Partial<Record<EmbedService, (link: string) => string>> = {
  youtube: (link) => ask('https://www.youtube.com/oembed?format=json', link),
  spotify: (link) => ask('https://open.spotify.com/oembed', link),
  soundcloud: (link) => ask('https://soundcloud.com/oembed?format=json', link),
  tiktok: (link) => ask('https://www.tiktok.com/oembed', link),
  vimeo: (link) => ask('https://vimeo.com/api/oembed.json', link),
  loom: (link) => ask('https://www.loom.com/v1/oembed', link),
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The title and picture address a player's link offers, before anything is
 * kept: from its service's oEmbed answer, then its page. Empty when neither
 * can be read, or the link isn't one a player plays.
 */
export async function readPlayer(
  link: string,
  options: FetchOptions = {}
): Promise<PlayerDetails> {
  const embed = embedFor(link, { youtubeId });
  if (!embed || !canFetchLink(link)) return {};
  let title: string | undefined;
  let image: string | undefined;
  const oembed = OEMBED[embed.service];
  if (oembed) {
    const answer = await fetchLinkJson(oembed(link), undefined, options);
    if (isRecord(answer)) {
      if (typeof answer.title === 'string')
        title = plainText(answer.title, MAX_TITLE) || undefined;
      if (
        typeof answer.thumbnail_url === 'string' &&
        canFetchLink(answer.thumbnail_url)
      )
        image = answer.thumbnail_url;
    }
  }
  if (!title || !image) {
    const page = await fetchLinkPage(link, options);
    if (page) {
      const read = readLinkDetails(page.html, page.url);
      title ??= read.title;
      image ??= read.image;
    }
  }
  // YouTube's cover is copied at publish, never into the draft.
  if (embed.service === 'youtube') image = undefined;
  const details: PlayerDetails = {};
  if (title) details.title = title;
  if (image) details.image = image;
  return details;
}

/**
 * The title and cover for the player at `link` (already checked with
 * canFetchLink), with the cover kept for `siteId`, or null when neither
 * can be had.
 */
export async function playerDetails(
  db: D1Database,
  bucket: FileBucket,
  {
    siteId,
    by,
    link,
    fetch,
  }: { siteId: string; by: string; link: string; fetch?: FetchOptions['fetch'] }
): Promise<PlayerDetails | null> {
  const read = await readPlayer(link, { fetch });
  let image: string | undefined;
  if (read.image) {
    const bytes = await fetchLinkPicture(read.image, MAX_PICTURE_BYTES, {
      fetch,
    });
    if (bytes) {
      const kept = await keepPicture(db, bucket, { siteId, by, bytes });
      if ('file' in kept) image = fileUrl(appUrl, kept.file.id);
    }
  }
  if (!read.title && !image) return null;
  return {
    ...(read.title ? { title: read.title } : {}),
    ...(image ? { image } : {}),
  };
}
