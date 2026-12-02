import { getUser } from '@/lib/buildbase';
import { fileUrl, keepPicture } from '@/lib/files';
import {
  canFetchLink,
  fetchLinkPage,
  fetchLinkPicture,
  readLinkDetails,
} from '@/lib/link-details';
import { MAX_PICTURE_BYTES } from '@/lib/pictures';
import { linkReadsUsedUp } from '@/lib/rate-limit';
import { appUrl } from '@/lib/site';
import { database, fileBucket, getSite, SITE_EDIT } from '@/lib/sites';

/** What a link card can be filled in with, read from its page (#5). */
export type LinkCardDetails = {
  title?: string;
  detail?: string;
  image?: string;
  imageAlt?: string;
  favicon?: string;
};

export type LinkCardRead = { ok: LinkCardDetails } | { error: string };

/**
 * Reads the page a link card points to (#5): its title, description,
 * preview picture and icon. The pictures are copied into the site's own
 * pictures, so the live page never loads from the other site. Anything that
 * can't be read is left out; the card keeps what the creator gave it.
 *
 * The editor asks for this through POST /api/sites/[workspaceId]/link-card,
 * not a server action: Next.js runs a page's server actions one after
 * another, so a slow page here held up every save made after it.
 */
export async function readLinkCard(
  workspaceId: string,
  link: unknown
): Promise<LinkCardRead> {
  const { site, can } = await getSite(workspaceId);
  if (!can(SITE_EDIT))
    return { error: 'You can look at this page, but not change it.' };
  if (typeof link !== 'string' || !canFetchLink(link))
    return { error: 'That link’s page can’t be read.' };
  const user = await getUser();
  if (!user) return { error: 'Sign in again to read that link’s page.' };
  if (await linkReadsUsedUp(user.id))
    return {
      error: 'Too many links read at once. Wait a minute and try again.',
    };

  const page = await fetchLinkPage(link);
  if (!page) return { error: 'That link’s page couldn’t be read.' };
  const read = readLinkDetails(page.html, page.url);

  const db = await database();
  const bucket = await fileBucket();
  const keep = async (address: string | undefined) => {
    if (!address) return undefined;
    const bytes = await fetchLinkPicture(address, MAX_PICTURE_BYTES);
    if (!bytes) return undefined;
    const kept = await keepPicture(db, bucket, {
      siteId: site.id,
      by: user.id,
      bytes,
    });
    return 'file' in kept ? fileUrl(appUrl, kept.file.id) : undefined;
  };
  const [image, favicon] = await Promise.all([
    keep(read.image),
    keep(read.icon),
  ]);
  return {
    ok: {
      title: read.title,
      detail: read.detail,
      image,
      imageAlt: image ? read.imageAlt : undefined,
      favicon,
    },
  };
}
