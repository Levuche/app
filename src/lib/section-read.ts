import { getUser } from '@/lib/buildbase';
import { siteStore } from '@/lib/db';
import { PART } from '@/lib/draft-saves';
import type { FileBucket } from '@/lib/files';
import { type GitHubMiss, githubProfileDetails } from '@/lib/github-profile';
import type { GitHubProfileData } from '@/lib/github-profile-data';
import { missMessage, readLive } from '@/lib/live-read';
import {
  isLiveType,
  liveData,
  type LiveData,
  liveLink,
} from '@/lib/live-sections';
import { linkReadsUsedUp } from '@/lib/rate-limit';
import { savePart } from '@/lib/saved-part';
import { appUrl } from '@/lib/site';
import { fromFirst } from '@/lib/site-action';
import { database, fileBucket, siteAction } from '@/lib/sites';
import { twitchKey } from '@/lib/twitch';
import type { D1Database } from '@cloudflare/workers-types';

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

/** What the editor says when a profile can't be read, by why. */
const MISSES: Record<GitHubMiss, string> = {
  'no-profile': 'GitHub has no profile by that name. Check the link.',
  limit:
    'GitHub is limiting how often profiles are read just now. Try again later.',
  unread:
    'GitHub didn’t answer with that profile. Check the link, or try again in a few minutes.',
};

/** What a section shows from its own site now, or what to say instead. */
async function detailsOf(
  type: string,
  props: Record<string, unknown>,
  at: { db: D1Database; bucket: FileBucket; siteId: string; by: string }
): Promise<{ data: GitHubProfileData | LiveData } | { error: string }> {
  const token = process.env.GITHUB_TOKEN;
  if (isLiveType(type)) {
    const read = await readLive(type, liveLink(type, props), {
      ...at,
      appUrl,
      token,
      twitch: twitchKey(process.env),
      previous: liveData(type, props.data),
    });
    return typeof read === 'string'
      ? { error: missMessage(type, read) }
      : { data: read };
  }
  const { db, bucket, siteId, by } = at;
  const read = await githubProfileDetails(db, bucket, {
    siteId,
    by,
    link: String(props.profile ?? ''),
    token,
  });
  return typeof read === 'string' ? { error: MISSES[read] } : { data: read };
}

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
    const read = await detailsOf(current.type, current.props, {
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
