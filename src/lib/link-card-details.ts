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
  fetchLinkPage,
  fetchLinkPicture,
  readLinkDetails,
} from './link-details.ts';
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
 * The details of the page at `link` (already checked with canFetchLink),
 * with its pictures kept for `siteId`, or null when the page can't be read.
 */
export async function linkCardDetails(
  db: D1Database,
  bucket: FileBucket,
  { siteId, by, link }: { siteId: string; by: string; link: string }
): Promise<LinkCardDetails | null> {
  const page = await fetchLinkPage(link);
  if (!page) return null;
  const read = readLinkDetails(page.html, page.url);
  const keep = async (address: string | undefined) => {
    if (!address) return undefined;
    const bytes = await fetchLinkPicture(address, MAX_PICTURE_BYTES);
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
