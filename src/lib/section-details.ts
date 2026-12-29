/*
 * What a section shows from its own site (blocks.ts READ_BLOCKS), read now:
 * a GitHub profile (#1014), and a channel's videos, a blog's posts, a
 * podcast's episodes, a repository, a profile's repositories, a package or
 * whether a Twitch channel is live (#253). The editor's button and a pasted
 * link read it through section-read.ts, an AI agent's add_section and
 * update_section through agent/link-fill.ts, so a section says the same
 * whichever way it was made.
 *
 * No Next.js here, so it runs in tests. Who may read, and how often, is the
 * caller's to check.
 */
import type { D1Database } from '@cloudflare/workers-types';
import type { FileBucket } from './files.ts';
import { type GitHubMiss, githubProfileDetails } from './github-profile.ts';
import type { GitHubProfileData } from './github-profile-data.ts';
import type { FetchOptions } from './link-details.ts';
import { missMessage, readLive } from './live-read.ts';
import {
  isLiveType,
  liveData,
  type LiveData,
  liveLink,
} from './live-sections.ts';
import { appUrl } from './site.ts';
import { twitchKey } from './twitch.ts';

/** What the editor says when a profile can't be read, by why. */
const MISSES: Record<GitHubMiss, string> = {
  'no-profile': 'GitHub has no profile by that name. Check the link.',
  limit:
    'GitHub is limiting how often profiles are read just now. Try again later.',
  unread:
    'GitHub didn’t answer with that profile. Check the link, or try again in a few minutes.',
};

/** What a section shows from its own site now, or what to say instead. */
export async function sectionDetails(
  type: string,
  props: Record<string, unknown>,
  at: {
    db: D1Database;
    bucket: FileBucket;
    siteId: string;
    by: string;
    /** A stand-in for the web, for tests only. */
    fetch?: FetchOptions['fetch'];
  }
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
  const read = await githubProfileDetails(at.db, at.bucket, {
    siteId: at.siteId,
    by: at.by,
    link: String(props.profile ?? ''),
    token,
    fetch: at.fetch,
  });
  return typeof read === 'string' ? { error: MISSES[read] } : { data: read };
}
