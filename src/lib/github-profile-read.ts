import { getUser } from '@/lib/buildbase';
import { siteStore } from '@/lib/db';
import { PART } from '@/lib/draft-saves';
import { githubProfileDetails } from '@/lib/github-profile';
import type { GitHubProfileData } from '@/lib/github-profile-data';
import { linkReadsUsedUp } from '@/lib/rate-limit';
import { savePart } from '@/lib/saved-part';
import { fromFirst } from '@/lib/site-action';
import { database, fileBucket, siteAction } from '@/lib/sites';

export type GitHubProfileRead =
  | {
      ok: {
        data: GitHubProfileData;
        /** When it was read, as kept on the section. */
        updatedAt: string;
        /** The section's new saved time, for the editor's next save. */
        savedAt: string;
      };
    }
  | { error: string };

const GONE = 'This section is gone. Reload to see the latest.';

/**
 * Reads the GitHub profile a GitHub profile section links to (#1014) and
 * keeps it on the section, for the editor's "Read the profile again" and
 * a pasted GitHub link. Only the app writes a section's details
 * (blocks.ts appOwnedSettings), so this is the one way they change: as
 * the section's other saves, refused when it changed since `savedAt`.
 * Anyone who may edit the page (SITE_EDIT), within the link read limit.
 *
 * The editor asks for this through POST
 * /api/sites/[workspaceId]/github-profile, not a server action: Next.js
 * runs a page's server actions one after another, so a slow GitHub here
 * would hold up every save made after it (as link-card.ts).
 */
export const readGitHubProfileInto = siteAction(
  'edit',
  // A read, not a save: it doesn't count toward the saves a minute.
  { workspace: fromFirst, refused: (error) => ({ error }), limited: false },
  async (
    access,
    workspaceId: string,
    blockId: unknown,
    savedAt: unknown
  ): Promise<GitHubProfileRead> => {
    if (typeof blockId !== 'string' || typeof savedAt !== 'string')
      return { error: GONE };
    const store = siteStore(await database(), {
      workspaceId: access.site.workspaceId,
    });
    const page = await store.blockPage(blockId);
    const current = page
      ? (await store.blocks(page)).find((b) => b.id === blockId)
      : undefined;
    if (!current || current.type !== 'github-profile') return { error: GONE };
    const link = String(current.props.profile ?? '');
    const user = await getUser();
    if (!user) return { error: 'Sign in again to read that profile.' };
    if (await linkReadsUsedUp(user.id))
      return {
        error: 'Too many links read at once. Wait a minute and try again.',
      };
    const data = await githubProfileDetails(
      await database(),
      await fileBucket(),
      { siteId: access.site.id, by: user.id, link }
    );
    if (!data)
      return {
        error:
          'GitHub didn’t answer with that profile. Check the link, or try again in a few minutes.',
      };
    const updatedAt = new Date().toISOString();
    const props = { ...current.props, data, updatedAt };
    const result = await savePart(access, PART.block(blockId), async () => {
      const done = await store.updateBlockIf(blockId, props, savedAt);
      return done.ok ? done.updatedAt : done.reason === 'changed' && 'changed';
    });
    return result.ok
      ? { ok: { data, updatedAt, savedAt: result.value } }
      : { error: result.changed ?? GONE };
  }
);
