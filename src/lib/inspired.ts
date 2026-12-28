import type { D1Database } from '@cloudflare/workers-types';
import type { PageSnapshot, SiteSnapshot } from './db.ts';
import { isHandle } from './handle.ts';
import { publicSnapshot } from './selling/members-only.ts';

/*
 * Starting a page from another creator's look (#8): the "Get your own page"
 * badge on a live page links to /new?like=<handle>. A visitor who isn't
 * signed in sees the public "Inspired by @handle" screen first
 * (src/app/like/[handle], reached by a rewrite in next.config.ts); once
 * signed in, Make a page offers to start with that page's look, and the new
 * page remembers which page it came from (sites.inspired_by).
 *
 * Only a live page's published version is ever read: the same things anyone
 * sees at its address. Its words, pictures and links are never copied.
 */

/** The handle a `like` from the address names, or undefined. */
export function likeFrom(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const handle = value.trim().toLowerCase();
  return isHandle(handle) ? handle : undefined;
}

/** A page's name, as its profile shows it, or its handle. */
export function inspiredName(
  home: Pick<PageSnapshot, 'blocks'>,
  handle: string
) {
  const header = home.blocks.find((block) => block.type === 'creator-header');
  const name = header?.props.name;
  return typeof name === 'string' && name.trim() ? name.trim() : `@${handle}`;
}

/** A live page another creator can start from. */
export interface InspiredSource {
  siteId: string;
  handle: string;
  name: string;
  /** The live version's saved design, as published. */
  theme: SiteSnapshot['theme'];
  /** The live version's home page. */
  home: PageSnapshot;
}

/**
 * The live page at `handle`, read from its published version, or null when
 * there's none: a free, held or reserved address, or a page that's offline,
 * paused, deleted or not published yet.
 */
export async function inspiredSource(
  db: D1Database,
  handle: string
): Promise<InspiredSource | null> {
  const like = likeFrom(handle);
  if (!like) return null;
  const row = await db
    .prepare(
      `SELECT s.id, v.snapshot FROM handles h
       JOIN sites s ON s.id = h.site_id
       JOIN versions v ON v.site_id = s.id AND v.number = s.live_version
       WHERE h.handle = ?1 AND h.kind = 'site' AND s.status = 'live'`
    )
    .bind(like)
    .first<{ id: string; snapshot: string }>();
  if (!row) return null;
  // Another creator's page as its visitors see it: nothing for members.
  const snapshot = publicSnapshot(JSON.parse(row.snapshot) as SiteSnapshot);
  const home =
    snapshot.pages.find((page) => page.path === '') ?? snapshot.pages[0];
  if (!home) return null;
  return {
    siteId: row.id,
    handle: like,
    name: inspiredName(home, like),
    theme: snapshot.theme,
    home,
  };
}

/** What the link's address carries on to Make a page: campaign tags, ref. */
const CARRIED = /^(utm_[a-z]+|ref)$/;

/**
 * Where the public screen sends someone once they're signed in: Make a page,
 * with the page's `name` they typed, the page it came from (`like`, with
 * `look=fresh` when they'd rather not take its look), and the link's campaign tags and affiliate
 * `ref` from `search`, so analytics see the whole way from the badge.
 */
export function newPageAddress(
  search: string,
  {
    name,
    like,
    fresh = false,
  }: { name?: string; like?: string | null; fresh?: boolean }
): string {
  const from = new URLSearchParams(search);
  const to = new URLSearchParams();
  for (const [key, value] of from)
    if (CARRIED.test(key) && value) to.set(key, value);
  const handle = likeFrom(like);
  if (handle) to.set('like', handle);
  if (handle && fresh) to.set('look', 'fresh');
  const typed = name?.trim().slice(0, 60);
  if (typed) to.set('name', typed);
  const query = to.toString();
  return query ? `/new?${query}` : '/new';
}

/** How a page from `like=` starts: with that page's look, or fresh. */
export type InspiredStartKind = 'look' | 'fresh';

export const inspiredStartFrom = (value: unknown): InspiredStartKind =>
  value === 'fresh' ? 'fresh' : 'look';
