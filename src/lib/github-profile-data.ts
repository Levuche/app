/*
 * A GitHub profile section's kept details (#1014), as plain checks that run
 * anywhere: the editor, the server and the sites Worker. Reading them from
 * GitHub is github-profile.ts, on the server.
 */
import { githubUser, type GitHubProfileData } from '@levuche/ui';

export type { GitHubProfileData };

/** The longest name and bio kept, as GitHub's own limits. */
export const MAX_NAME = 255;
export const MAX_BIO = 160;

export const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

/** The profile's address on GitHub, from its name. */
export const githubProfileUrl = (login: string) =>
  `https://github.com/${login}`;

/** A picture kept in a site's own pictures (files.ts `fileUrl`). */
export const KEPT_PICTURE =
  /^https?:\/\/[a-z0-9.-]+(?::\d+)?\/files\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * The kept profile in `value` (a section's `data`), or null when it isn't
 * one: the shape ui draws, its address GitHub's page for its name, and its
 * picture one kept in the site's own pictures.
 */
export function githubProfileData(value: unknown): GitHubProfileData | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  const login = typeof data.login === 'string' ? data.login : '';
  if (!login || githubUser(login) !== login.toLowerCase()) return null;
  if (!isCount(data.followers) || !isCount(data.publicRepos)) return null;
  if (data.stars !== undefined && !isCount(data.stars)) return null;
  if (data.url !== githubProfileUrl(login)) return null;
  const avatar = data.avatarUrl;
  if (
    avatar !== undefined &&
    avatar !== null &&
    !(typeof avatar === 'string' && KEPT_PICTURE.test(avatar))
  )
    return null;
  const name = data.name ?? null;
  const bio = data.bio ?? null;
  if (name !== null && typeof name !== 'string') return null;
  if (bio !== null && typeof bio !== 'string') return null;
  return {
    login,
    name: name === null ? null : name.slice(0, MAX_NAME),
    avatarUrl: typeof avatar === 'string' ? avatar : null,
    bio: bio === null ? null : bio.slice(0, MAX_BIO),
    followers: data.followers,
    publicRepos: data.publicRepos,
    ...(data.stars !== undefined ? { stars: data.stars as number } : {}),
    url: data.url,
  };
}

/** When the kept profile was read, or null when `value` isn't a time. */
export function readAt(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

/**
 * What a GitHub profile section shows from its kept details: the profile
 * and when it was read, only while it is the profile its link names now.
 * A changed link shows nothing until the profile is read again.
 */
export function githubProfileShown(
  props: Record<string, unknown>
): { data: GitHubProfileData; updatedAt: string } | null {
  const login = githubUser(String(props.profile ?? ''));
  const data = githubProfileData(props.data);
  const updatedAt = readAt(props.updatedAt);
  return login && data && updatedAt && data.login.toLowerCase() === login
    ? { data, updatedAt }
    : null;
}
