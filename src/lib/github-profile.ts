/*
 * What a GitHub profile section shows (#1014): the profile's name, picture,
 * bio, followers, public repositories and the stars on them, read from
 * GitHub's public API on the server and kept on the section. A live page
 * draws what was kept; nothing loads from GitHub in a visitor's browser,
 * and the picture is copied into the site's own pictures. The creator
 * reads it again with "Read the profile again" in the section.
 *
 * The details belong to the app (`data` and `updatedAt`, ui's live props):
 * a save from the editor or an agent never sets them (blocks.ts,
 * `appOwnedSettings`), and they count only while they are the profile the
 * section's link names (`githubProfileShown`, github-profile-data.ts).
 */
import type { D1Database } from '@cloudflare/workers-types';
import { githubUser, type GitHubProfileData } from '@levuche/ui';
import { type FileBucket, fileUrl, keepPicture } from './files.ts';
import {
  type FetchOptions,
  fetchLinkJson,
  fetchLinkPicture,
} from './link-details.ts';
import {
  githubProfileUrl,
  isCount,
  MAX_BIO,
  MAX_NAME,
} from './github-profile-data.ts';
import { MAX_PICTURE_BYTES } from './pictures.ts';
import { appUrl } from './site.ts';

/** GitHub's public API. */
const API = 'https://api.github.com';

/**
 * Why a profile couldn't be read: GitHub has none by that name, GitHub is
 * limiting how often it answers (its limit for reads without a key is
 * small and shared), or no answer came.
 */
export type GitHubMiss = 'no-profile' | 'limit' | 'unread';

/** How to ask GitHub's API: an optional key (GITHUB_TOKEN), its version. */
export function githubHeaders(token?: string): Record<string, string> {
  const key = token?.trim();
  return {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    ...(key ? { Authorization: `Bearer ${key}` } : {}),
  };
}

/** The miss a refusal from GitHub's users API means. */
export function githubMiss(status: number | undefined): GitHubMiss {
  if (status === 404) return 'no-profile';
  if (status === 403 || status === 429) return 'limit';
  return 'unread';
}

/** The most of a user's answer read. */
const MAX_USER_BYTES = 64 * 1024;
/** The most of one page of repositories read (100 of them). */
const MAX_REPOS_BYTES = 2 * 1024 * 1024;
/** Pages of 100 repositories added up for stars; more leaves stars out. */
const MAX_REPO_PAGES = 3;

const text = (value: unknown, max: number) =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null;

/**
 * The profile as GitHub's users API answers it, or null when the answer
 * isn't one. Its picture is GitHub's address, not yet kept.
 */
export function readGitHubUser(json: unknown): GitHubProfileData | null {
  if (!json || typeof json !== 'object') return null;
  const user = json as Record<string, unknown>;
  const login = typeof user.login === 'string' ? user.login : '';
  if (githubUser(login) !== login.toLowerCase()) return null;
  if (!isCount(user.followers) || !isCount(user.public_repos)) return null;
  const avatar =
    typeof user.avatar_url === 'string' &&
    /^https:\/\/avatars\.githubusercontent\.com\//.test(user.avatar_url)
      ? user.avatar_url
      : null;
  return {
    login,
    name: text(user.name, MAX_NAME),
    avatarUrl: avatar,
    bio: text(user.bio, MAX_BIO),
    followers: user.followers,
    publicRepos: user.public_repos,
    url: githubProfileUrl(login),
  };
}

/**
 * The stars on one page of a user's own repositories, forks left out, and
 * how many repositories the page held; null when it isn't such a page.
 */
export function starsOnPage(
  json: unknown
): { stars: number; count: number } | null {
  if (!Array.isArray(json)) return null;
  let stars = 0;
  for (const repo of json) {
    if (!repo || typeof repo !== 'object') return null;
    const { fork, stargazers_count: count } = repo as Record<string, unknown>;
    if (!isCount(count)) return null;
    if (fork !== true) stars += count;
  }
  return { stars, count: json.length };
}

/**
 * The profile named `login`, read from GitHub now, with the stars on its
 * own public repositories when they fit in a few pages. Null when GitHub
 * doesn't answer with a profile (none by that name, or its limit reached).
 */
export async function readGitHubProfile(
  login: string,
  options: FetchOptions & { token?: string } = {}
): Promise<GitHubProfileData | null> {
  const name = githubUser(login);
  if (!name) return null;
  const { token, ...fetchOptions } = options;
  const at = {
    ...fetchOptions,
    httpsOnly: true,
    headers: githubHeaders(token),
  };
  const profile = readGitHubUser(
    await fetchLinkJson(`${API}/users/${name}`, MAX_USER_BYTES, at)
  );
  if (!profile) return null;
  if (profile.publicRepos > MAX_REPO_PAGES * 100) return profile;
  let stars = 0;
  for (let page = 1; page <= MAX_REPO_PAGES; page++) {
    const read = starsOnPage(
      await fetchLinkJson(
        `${API}/users/${name}/repos?type=owner&per_page=100&page=${page}`,
        MAX_REPOS_BYTES,
        at
      )
    );
    if (!read) return profile;
    stars += read.stars;
    if (read.count < 100) return { ...profile, stars };
  }
  return profile;
}

/**
 * The profile named by `link`, read from GitHub now, with its picture
 * kept for `siteId`; why not when the link names no profile or GitHub
 * can't be read. A picture that can't be kept is left out, and the section
 * shows the profile's initials. `token` is GitHub's key (GITHUB_TOKEN),
 * when the app has one, for GitHub's larger limit.
 */
export async function githubProfileDetails(
  db: D1Database,
  bucket: FileBucket,
  {
    siteId,
    by,
    link,
    fetch,
    token,
  }: {
    siteId: string;
    by: string;
    link: string;
    fetch?: FetchOptions['fetch'];
    token?: string;
  }
): Promise<GitHubProfileData | GitHubMiss> {
  const login = githubUser(link);
  if (!login) return 'no-profile';
  let refused: number | undefined;
  const read = await readGitHubProfile(login, {
    fetch,
    token,
    // The first refusal is the profile's own; a later one only drops stars.
    onRefused: (status) => void (refused ??= status),
  });
  if (!read) {
    // Only the status, so the Worker's logs show why (never the key).
    const answer = refused ?? 'no answer';
    const key = token?.trim() ? 'with' : 'without';
    console.warn(`GitHub profile not read: ${answer}, ${key} GITHUB_TOKEN`);
    return githubMiss(refused);
  }
  let avatarUrl: string | null = null;
  if (read.avatarUrl) {
    const bytes = await fetchLinkPicture(read.avatarUrl, MAX_PICTURE_BYTES, {
      fetch,
      httpsOnly: true,
    });
    if (bytes) {
      const kept = await keepPicture(db, bucket, { siteId, by, bytes });
      if ('file' in kept) avatarUrl = fileUrl(appUrl, kept.file.id);
    }
  }
  return { ...read, avatarUrl };
}
