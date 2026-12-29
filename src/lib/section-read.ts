import { getUser } from '@/lib/buildbase';
import { siteStore } from '@/lib/db';
import { PART } from '@/lib/draft-saves';
import type { GitHubProfileData } from '@/lib/github-profile-data';
import { isLiveType, type LiveData } from '@/lib/live-sections';
import { linkReadsUsedUp } from '@/lib/rate-limit';
import { savePart } from '@/lib/saved-part';
import { sectionDetails } from '@/lib/section-details';
import { fromFirst } from '@/lib/site-action';
import { database, fileBucket, siteAction } from '@/lib/sites';

export type SectionRead =
  | {
      ok: {
        /** What the section keeps now, as its `data`. */
        data: GitHubProfileData | LiveData;
        /** When it was read, as kept on the section. */
        updatedAt: string;
        /** The section's new saved time, for the editor's next save. */
        savedAt: string;
      };
    }
  | { error: string };

const GONE = 'This section is gone. Reload to see the latest.';

/**
 * Reads what a section shows from its own site (blocks.ts READ_BLOCKS): a
 * GitHub profile (#1014), and a channel's videos, a blog's posts, a
 * podcast's episodes, a repository, a profile's repositories, a package or
 * whether a Twitch channel is live (#253). It's kept on the section, for the editor's button and for a
 * pasted link. Only the app writes a section's details (blocks.ts
 * appOwnedSettings), so this is the one way the draft's change: as the
 * section's other saves, refused when it changed since `savedAt`. Anyone
 * who may edit the page (SITE_EDIT), within the link read limit.
 *
 * The editor asks for this through POST
 * /api/sites/[workspaceId]/read-section, not a server action: Next.js
 * runs a page's server actions one after another, so a slow site here
 * would hold up every save made after it (as link-card.ts).
 */
export const readSectionInto = siteAction(
  'edit',
  // A read, not a save: it doesn't count toward the saves a minute.
  { workspace: fromFirst, refused: (error) => ({ error }), limited: false },
  async (
    access,
    workspaceId: string,
    blockId: unknown,
    savedAt: unknown
  ): Promise<SectionRead> => {
    if (typeof blockId !== 'string' || typeof savedAt !== 'string')
      return { error: GONE };
    const db = await database();
    const store = siteStore(db, { workspaceId: access.site.workspaceId });
    const current = await store.block(blockId);
    if (
      !current ||
      (current.type !== 'github-profile' && !isLiveType(current.type))
    )
      return { error: GONE };
    const user = await getUser();
    if (!user) return { error: 'Sign in again to read that link.' };
    if (await linkReadsUsedUp(user.id))
      return {
        error: 'Too many links read at once. Wait a minute and try again.',
      };
    const read = await sectionDetails(current.type, current.props, {
      db,
      bucket: await fileBucket(),
      siteId: access.site.id,
      by: user.id,
    });
    if ('error' in read) return read;
    const { data } = read;
    const updatedAt = new Date().toISOString();
    const props = { ...current.props, data, updatedAt };
    const result = await savePart(access, PART.block(blockId), async (note) => {
      const done = await store.updateBlockIf(blockId, props, savedAt, note());
      return done.ok ? done.updatedAt : done.reason === 'changed' && 'changed';
    });
    return result.ok
      ? { ok: { data, updatedAt, savedAt: result.value } }
      : { error: result.changed ?? GONE };
  }
);
