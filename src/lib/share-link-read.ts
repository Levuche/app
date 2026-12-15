import { getUser } from '@/lib/buildbase';
import { linkReadsUsedUp } from '@/lib/rate-limit';
import { shortProfileService, shortShareService } from '@/lib/section-links';
import { openShareLink } from '@/lib/share-links';
import { fromFirst } from '@/lib/site-action';
import { siteAction } from '@/lib/sites';

export type ShareLinkRead = { ok: string } | { error: string };

/**
 * Opens a short Share link pasted in the editor (#249): see openShareLink.
 * The editor asks through POST /api/sites/[workspaceId]/share-link, as it
 * reads a link card's page (link-card.ts), so a slow service holds up no
 * save. It counts toward the same limit as reading a link card's page.
 */
export const readShareLink = siteAction(
  'edit',
  // A read, not a save: it doesn't count toward the saves a minute.
  { workspace: fromFirst, refused: (error) => ({ error }), limited: false },
  async (
    _access,
    _workspaceId: string,
    link: unknown
  ): Promise<ShareLinkRead> => {
    if (
      typeof link !== 'string' ||
      !(shortShareService(link) || shortProfileService(link))
    )
      return { error: 'That isn’t a Share link that can be opened here.' };
    const user = await getUser();
    if (!user) return { error: 'Sign in again to open that link.' };
    if (await linkReadsUsedUp(user.id))
      return {
        error: 'Too many links read at once. Wait a minute and try again.',
      };
    const full = await openShareLink(link);
    return full
      ? { ok: full }
      : { error: 'That Share link couldn’t be opened here.' };
  }
);
