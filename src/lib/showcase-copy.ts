/*
 * Making a page like a permanent showcase (owner, 9 Dec 2026): a permanent
 * showcase is an example the Levuche team keeps, linked from
 * levuche.com/showcases, and anyone may start their own page as an exact
 * copy of it, as they can from an example page (#171). Its share link
 * carries them to /new?showcase=<token>.
 *
 * The copy is its home page, and its other pages where a site may have
 * several (#6), as the share link shows them: their sections with
 * their words, links and settings, the pictures (copied into the new page,
 * so they stay when the showcase changes), its look, its frame and where
 * each section sits on each screen. The sections a showcase leaves out
 * (forms, Save contact, message buttons, selling) stay out of the copy too,
 * and so does the example's own "Make yours" band (#1107, make-yours.ts).
 *
 * The database and the bucket are passed in, so this runs in tests too.
 */
import type { D1Database } from '@cloudflare/workers-types';
import type { siteStore, SiteSnapshot } from './db.ts';
import { isClipType } from './clips.ts';
import {
  isFileId,
  keepClip,
  keepFont,
  keepPicture,
  type FileBucket,
} from './files.ts';
import { fileKey, fontKey } from './files.ts';
import { inTurns } from './in-turns.ts';
import type { PageFrame } from './page-layout.ts';
import type { pageStore } from './page-store.ts';
import { withoutMakeYours } from './make-yours.ts';
import { isShowcaseLinkToken, leftOutOfShowcase } from './showcase.ts';
import {
  permanentShowcaseByHandle,
  showcaseByToken,
  type SharedShowcase,
} from './showcase-store.ts';

/** At most this many pictures are copied at once. */
const AT_ONCE = 4;

/** The screens a page keeps an arrangement for. */
const SCREENS = ['phone', 'tablet', 'desktop'] as const;

/**
 * The permanent showcase behind a share link, to copy; null for any other
 * link, and for a showcase that isn't permanent (one made for a creator
 * who hasn't said yes is never copied).
 */
export async function copyableShowcase(
  db: D1Database,
  token: unknown,
  now = new Date()
): Promise<SharedShowcase | null> {
  if (typeof token !== 'string' || !token) return null;
  // A permanent showcase is also copied by its address (its badge on
  // levuche.page links /new?showcase=<handle>): it's public there anyway.
  const found = isShowcaseLinkToken(token)
    ? await showcaseByToken(db, token, now)
    : await permanentShowcaseByHandle(db, token);
  return found?.permanent ? found : null;
}

/** The showcase's home page as its share link shows it. */
export function showcaseHome(draft: SiteSnapshot) {
  return draft.pages.find((page) => page.path === '') ?? draft.pages[0];
}

/** The pages a copy adds beside Home, in menu order. */
export const otherPages = (draft: SiteSnapshot) =>
  draft.pages.filter((page) => page !== showcaseHome(draft));

/** The sections of a page of `draft` that a copy takes, in order. */
export function copiedBlocks(
  draft: SiteSnapshot,
  isSelling: (type: string) => boolean = () => false,
  page: SiteSnapshot['pages'][number] | undefined = showcaseHome(draft)
) {
  return (page?.blocks ?? [])
    .filter((block) => !leftOutOfShowcase(block.type) && !isSelling(block.type))
    .flatMap((block) => withoutMakeYours(block) ?? [])
    .map(withoutProduct);
}

/**
 * A Booking section (#369) sells once it has a product, and is a plain card
 * without one: a copy never carries another page's product.
 */
function withoutProduct<T extends { props: unknown }>(block: T): T {
  const props = block.props as Record<string, unknown> | null;
  if (typeof props !== 'object' || !props || !('sell' in props)) return block;
  const { sell: _sell, ...kept } = props;
  return { ...block, props: kept };
}

/** Every file id named anywhere in `value`, once each. */
function fileIds(value: unknown): string[] {
  const found = JSON.stringify(value).match(
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g
  );
  return [...new Set(found ?? [])].filter(isFileId);
}

/** `value` with every old id in `ids` swapped for its new one. */
function swapIds<T>(value: T, ids: Map<string, string>): T {
  if (ids.size === 0) return value;
  let json = JSON.stringify(value);
  for (const [from, to] of ids) json = json.replaceAll(from, to);
  return JSON.parse(json) as T;
}

async function bytesOf(bucket: FileBucket, key: string) {
  const object = await bucket.get(key);
  return object
    ? new Uint8Array(await new Response(object.body).arrayBuffer())
    : null;
}

/**
 * Copies the showcase's pictures, clips and fonts that `value` names into
 * the new site, each kept again as an upload would be, and answers old id →
 * new id. An example may show a picture or clip kept for another site of
 * whoever uploads its pictures (its team made one page from another), so
 * those are copied too; nobody else's are. One that can't be copied (gone,
 * or the new page is full) is left out of the map: the copy still names the
 * old one, and Publish asks for another (MISSING_PICTURE).
 */
async function copyFiles(
  db: D1Database,
  bucket: FileBucket,
  input: { fromSiteId: string; toSiteId: string; by: string; value: unknown }
): Promise<Map<string, string>> {
  const ids = fileIds(input.value);
  const swapped = new Map<string, string>();
  if (ids.length === 0) return swapped;
  const [pictures, fonts] = await db.batch<{ id: string; type?: string }>([
    db
      .prepare(
        `SELECT id, type FROM files
         WHERE id IN (SELECT value FROM json_each(?2))
         AND (site_id = ?1 OR uploaded_by IN
           (SELECT uploaded_by FROM files WHERE site_id = ?1))`
      )
      .bind(input.fromSiteId, JSON.stringify(ids)),
    db
      .prepare(
        `SELECT id FROM site_fonts WHERE site_id = ?1
         AND id IN (SELECT value FROM json_each(?2))`
      )
      .bind(input.fromSiteId, JSON.stringify(ids)),
  ]);
  const copyFile = async ({ id, type }: { id: string; type?: string }) => {
    const bytes = await bytesOf(bucket, fileKey(id));
    if (!bytes) return;
    // A clip for a video background (app#999) is kept as a clip.
    const keep = isClipType(type) ? keepClip : keepPicture;
    const kept = await keep(db, bucket, {
      siteId: input.toSiteId,
      by: input.by,
      bytes,
    });
    if ('file' in kept && kept.file) swapped.set(id, kept.file.id);
  };
  // Pictures a few at a time. Clips are larger, so they go one by one, and
  // so do fonts, whose number is checked before each is kept.
  const isClip = (file: { type?: string }) => isClipType(file.type);
  await inTurns(
    pictures.results.filter((file) => !isClip(file)),
    AT_ONCE,
    copyFile
  );
  await inTurns(pictures.results.filter(isClip), 1, copyFile);
  for (const { id } of fonts.results) {
    const bytes = await bytesOf(bucket, fontKey(id));
    if (!bytes) continue;
    const kept = await keepFont(db, bucket, {
      siteId: input.toSiteId,
      by: input.by,
      bytes,
    });
    if ('font' in kept) swapped.set(id, kept.font.id);
  }
  return swapped;
}

/**
 * Fills a new, empty site (made by `store.create(handle)`) with a copy of a
 * permanent showcase's home page: sections, pictures, look, frame and
 * arrangement. `pages` brings its other pages too, where the deploy sells
 * sites with several (sitePagesOn). `isSelling` is blocks.ts's isSellingBlock, passed in so the
 * tests needn't load the blocks.
 */
export async function copyShowcase(
  db: D1Database,
  bucket: FileBucket,
  store: ReturnType<typeof siteStore>,
  input: {
    source: Pick<SharedShowcase, 'siteId' | 'draft'>;
    siteId: string;
    by: string;
    /**
     * The page a visitor made on levuche.com from this example
     * (home-start.ts): copied in place of the example's own pages, with
     * nothing more left out.
     */
    made?: SiteSnapshot;
    isSelling?: (type: string) => boolean;
    /** Adds the example's other pages, by the workspace that has the copy. */
    pages?: ReturnType<typeof pageStore>;
  }
): Promise<void> {
  const { source, siteId, by, made } = input;
  const draft = made ?? source.draft;
  const from = showcaseHome(draft);
  if (!from) return;
  const others = (input.pages ? otherPages(draft) : []).map((page) => ({
    page,
    blocks: copiedBlocks(draft, input.isSelling, page),
  }));
  const blocks = made ? from.blocks : copiedBlocks(draft, input.isSelling);
  const files = await copyFiles(db, bucket, {
    fromSiteId: source.siteId,
    toSiteId: siteId,
    by,
    value: { blocks, others, theme: draft.theme },
  });

  const home = (await store.pages(siteId)).find((page) => page.isHome);
  if (!home) return;
  // Section ids change too, so the arrangement follows its sections.
  const sections = new Map<string, string>();
  for (const block of swapIds(blocks, files)) {
    const added = await store.addBlock(home.id, block.type, block.props);
    if (added) sections.set(block.id, added.id);
  }
  await store.setTheme(siteId, swapIds(draft.theme ?? {}, files));
  await arrange(store, from, home, sections);

  for (const { page, blocks } of others) {
    const { title, path, hidden = false } = page;
    const added = await input.pages!.add(
      siteId,
      { title, path },
      swapIds(blocks, files).map(({ type, props }) => ({
        type,
        props: props as Record<string, unknown>,
      }))
    );
    if (added === 'full') break;
    if (!added || added === 'taken') continue;
    // A new page starts hidden; the example's say whether they show.
    if (!hidden)
      await input.pages!.save(
        added.id,
        { title, path, hidden },
        { title, path, hidden: true }
      );
    const made = await store.blocks(added.id);
    await arrange(
      store,
      page,
      { id: added.id, frame: 'beside' },
      new Map(blocks.map((block, at) => [block.id, made[at].id]))
    );
  }
}

/** Gives a copied page the frame and arrangement of the one it's from. */
async function arrange(
  store: ReturnType<typeof siteStore>,
  from: SiteSnapshot['pages'][number],
  to: { id: string; frame: PageFrame },
  sections: ReadonlyMap<string, string>
) {
  const frame = from.frame as PageFrame;
  if (frame && frame !== to.frame) await store.setFrame(to.id, frame, to.frame);
  for (const screen of SCREENS) {
    const items = from.layouts?.[screen];
    if (!Array.isArray(items)) continue;
    const moved = (items as { i: string }[])
      .filter((item) => sections.has(item.i))
      .map((item) => ({ ...item, i: sections.get(item.i)! })) as {
      i: string;
      x: number;
      y: number;
      w: number;
      h: number;
    }[];
    if (moved.length > 0) await store.saveLayout(to.id, screen, moved);
  }
}
