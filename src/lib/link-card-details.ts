/*
 * What a link card can be filled in with, read from the page it points to
 * (#5): its title, description, preview picture and icon. The pictures are
 * copied into the site's own pictures, so the live page never loads from
 * the other site. Anything that can't be read is left out. The editor
 * (link-card.ts) and agents (read_link_card) both read links here; each
 * checks who may first.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { type FileBucket, fileUrl, keepPicture } from './files.ts';
import {
  type FetchOptions,
  fetchLinkPage,
  fetchLinkPicture,
  type LinkDetails,
  readLinkDetails,
} from './link-details.ts';
import { oembedDetails } from './oembed-details.ts';
import { MAX_PICTURE_BYTES } from './pictures.ts';
import { appUrl } from './site.ts';

export type LinkCardDetails = {
  title?: string;
  detail?: string;
  image?: string;
  imageAlt?: string;
  favicon?: string;
};

/**
 * What can be read about `link`, before anything is kept: the page's own
 * sharing tags, with its oEmbed answer (oembed-details.ts) filling in a
 * missing title, description or picture, or standing in for a page that
 * can't be read at all. Null when neither says anything.
 */
export async function readLinkCard(
  link: string,
  options: FetchOptions = {}
): Promise<LinkDetails | null> {
  const page = await fetchLinkPage(link, options);
  const read = page ? readLinkDetails(page.html, page.url) : {};
  if (!read.title || !read.image) {
    const more = await oembedDetails(link, read.oembed, options);
    // A page's own title beats its oEmbed one; its description too.
    read.title ??= more.title;
    read.detail ??= more.detail;
    if (!read.image && more.image) {
      read.image = more.image;
      delete read.imageAlt;
    }
  }
  delete read.oembed;
  return page || read.title || read.image ? read : null;
}

/**
 * The details of the page at `link` (already checked with canFetchLink),
 * with its pictures kept for `siteId`, or null when nothing can be read.
 */
export async function linkCardDetails(
  db: D1Database,
  bucket: FileBucket,
  {
    siteId,
    by,
    link,
    fetch,
  }: { siteId: string; by: string; link: string; fetch?: FetchOptions['fetch'] }
): Promise<LinkCardDetails | null> {
  const read = await readLinkCard(link, { fetch });
  if (!read) return null;
  const keep = async (address: string | undefined) => {
    if (!address) return undefined;
    const bytes = await fetchLinkPicture(address, MAX_PICTURE_BYTES, {
      fetch,
    });
    if (!bytes) return undefined;
    const kept = await keepPicture(db, bucket, { siteId, by, bytes });
    return 'file' in kept ? fileUrl(appUrl, kept.file.id) : undefined;
  };
  const [image, favicon] = await Promise.all([
    keep(read.image),
    keep(read.icon),
  ]);
  return {
    title: read.title,
    detail: read.detail,
    image,
    imageAlt: image ? read.imageAlt : undefined,
    favicon,
  };
}
