import { getUser } from '@/lib/buildbase';
import { type LinkCardDetails, linkCardDetails } from '@/lib/link-card-details';
import { canFetchLink } from '@/lib/link-details';
import { playerDetails } from '@/lib/player-details';
import { linkReadsUsedUp } from '@/lib/rate-limit';
import { fromFirst } from '@/lib/site-action';
import { database, fileBucket, siteAction } from '@/lib/sites';

export type { LinkCardDetails };

export type LinkCardRead = { ok: LinkCardDetails } | { error: string };

/**
 * Reads the page a link card points to (#5), for the editor: see
 * linkCardDetails, which agents' read_link_card shares.
 *
 * The editor asks for this through POST /api/sites/[workspaceId]/link-card,
 * not a server action: Next.js runs a page's server actions one after
 * another, so a slow page here held up every save made after it.
 *
 * With `kind` 'player' it reads a player section's title and cover
 * instead (#255, player-details.ts), under the same checks and limit.
 */
export const readLinkCard = siteAction(
  'edit',
  // A read, not a save: it doesn't count toward the saves a minute.
  { workspace: fromFirst, refused: (error) => ({ error }), limited: false },
  async (
    { site },
    workspaceId: string,
    link: unknown,
    kind?: unknown
  ): Promise<LinkCardRead> => {
    if (typeof link !== 'string' || !canFetchLink(link))
      return { error: 'That link’s page can’t be read.' };
    const user = await getUser();
    if (!user) return { error: 'Sign in again to read that link’s page.' };
    if (await linkReadsUsedUp(user.id))
      return {
        error: 'Too many links read at once. Wait a minute and try again.',
      };

    const read = kind === 'player' ? playerDetails : linkCardDetails;
    const details = await read(await database(), await fileBucket(), {
      siteId: site.id,
      by: user.id,
      link,
    });
    return details
      ? { ok: details }
      : { error: 'That link’s page couldn’t be read.' };
  }
);
