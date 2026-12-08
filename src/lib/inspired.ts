import type { PageSnapshot, SiteSnapshot } from './db.ts';
import { readDesign, type PageDesign } from './design.ts';
import { isHandle } from './handle.ts';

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
export function inspiredName(home: Pick<PageSnapshot, 'blocks'>, handle: string) {
  const header = home.blocks.find((block) => block.type === 'creator-header');
  const name = header?.props.name;
  return typeof name === 'string' && name.trim() ? name.trim() : `@${handle}`;
}

/** Parts of a design that are the creator's own, not their look. */
const OWN = ['language', 'fonts', 'customCss'] as const;

/**
 * The look a new page takes from another page's saved design: its colours,
 * fonts, cards, corners, buttons, hover, sizes and background. What is that
 * creator's own stays behind: the page's language, fonts they uploaded,
 * their own CSS, and any photo of theirs in the background.
 */
export function inspiredLook(theme: unknown): PageDesign {
  const design: PageDesign = { ...readDesign(theme) };
  for (const key of OWN) delete design[key];
  const background = design.background;
  if (background?.type === 'image') delete design.background;
  else if (background?.type === 'layers') {
    const layers = background.layers.filter((layer) => layer.type !== 'image');
    if (layers.length) design.background = { ...background, layers };
    else delete design.background;
  }
  return design;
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
  const snapshot = JSON.parse(row.snapshot) as SiteSnapshot;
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
