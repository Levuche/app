/*
 * Pictures from other sites on live pages. A creator may give a picture as
 * any https address; a live page shows every picture from Levuche, as it
 * does YouTube's covers. So when a page is published, each picture setting
 * whose address is on another site gets a copy kept with the site's own
 * pictures (keepPicture), and the published version shows the copy: the
 * draft keeps the address the creator gave, and Discard changes puts it
 * back (liveAsDraft, unkeptPictures). A picture that can't be copied (its
 * site slow or down, too big, not a picture we read) is left out of the
 * live page, and Publish says so. The same as YouTube's covers
 * (video-covers.ts), and kept in kept_pictures for the next publish.
 *
 * keepLivePictures copies them for pages published before this, by hand
 * (src/app/api/staff/kept-pictures), but never takes a picture away: one
 * it can't copy stays on the live page as it was, is listed with why, and
 * is tried again by the next run. checkOutsidePictures says beforehand
 * which ones couldn't be copied, writing nothing.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { blockPanel } from './blocks.ts';
import type { SiteSnapshot } from './db.ts';
import {
  type FileBucket,
  fileUrl,
  keepPicture,
  pictureToKeep,
  storageUsed,
} from './files.ts';
import { inTurns } from './in-turns.ts';
import {
  type FetchOptions,
  type PictureFetchProblem,
  readLinkPicture,
} from './link-details.ts';
import { MAX_PICTURE_BYTES, SITE_STORAGE_BYTES } from './pictures.ts';
import { appUrl } from './site.ts';
import {
  type KeptPictures,
  keptSources,
  type LeftOutPictures,
  unkeptPictures,
} from './kept-copies.ts';

export { type KeptPictures, keptSources, unkeptPictures };
import { walk } from './sized-pictures.ts';

/** How long publishing waits for one picture. */
const PICTURE_MS = 5000;
/** At most this many pictures are fetched at once. */
const AT_ONCE = 4;
/** The most new copies one publish makes; the rest are left out. */
export const MAX_NEW_COPIES = 40;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A picture setting's address: a plain address or `{ src, ... }`. */
const addressOf = (value: unknown): string | null => {
  if (typeof value === 'string') return value.trim() || null;
  if (isRecord(value) && typeof value.src === 'string')
    return value.src.trim() || null;
  return null;
};

/**
 * Whether `src` is a picture on another site: an https address that isn't
 * this app's. Uploads, ready-made backgrounds and data: pictures aren't.
 */
export function isOutsidePicture(src: string, app: string = appUrl): boolean {
  if (!/^https:\/\/\S+$/i.test(src)) return false;
  const own = URL.parse(app)?.origin;
  return URL.parse(src)?.origin !== own;
}

/** `picture` with its address swapped by `to`, or null to leave it out. */
function swapped(
  picture: unknown,
  to: (src: string) => string | null
): unknown {
  const src = addressOf(picture);
  if (!src) return picture;
  const next = to(src);
  if (next === src) return picture;
  if (next === null) return typeof picture === 'string' ? '' : null;
  return typeof picture === 'string'
    ? next
    : { ...(picture as object), src: next };
}

/** The theme with its background pictures swapped by `to`. */
function swappedTheme(
  theme: Record<string, unknown>,
  to: (src: string) => string | null
): Record<string, unknown> {
  const background = theme.background;
  if (!isRecord(background)) return theme;
  if (background.type === 'image') {
    const src = swapped(background.src, to);
    if (src === background.src) return theme;
    return {
      ...theme,
      background: src ? { ...background, src } : undefined,
    };
  }
  if (background.type === 'layers' && Array.isArray(background.layers)) {
    let changed = false;
    const layers = background.layers.flatMap((layer) => {
      if (!isRecord(layer) || layer.type !== 'image') return [layer];
      const src = swapped(layer.src, to);
      if (src === layer.src) return [layer];
      changed = true;
      return src ? [{ ...layer, src }] : [];
    });
    return changed
      ? { ...theme, background: { ...background, layers } }
      : theme;
  }
  return theme;
}

/**
 * `snapshot` with every picture setting, and the page's background
 * pictures, swapped by `to`: its new address, the same, or null to leave
 * it out. Nothing else is touched, so a link to the same address stays.
 */
export function swapPictures(
  snapshot: SiteSnapshot,
  to: (src: string) => string | null
): SiteSnapshot {
  return {
    ...snapshot,
    theme: swappedTheme(snapshot.theme, to),
    pages: snapshot.pages.map((page) => ({
      ...page,
      blocks: page.blocks.map((block) => swappedBlock(block, to)),
    })),
  };
}

type Block = SiteSnapshot['pages'][number]['blocks'][number];

/** One section with its picture settings swapped by `to`. */
function swappedBlock(block: Block, to: (src: string) => string | null): Block {
  const panel = blockPanel(block.type);
  if (!panel || !isRecord(block.props)) return block;
  const props = walk(panel.settings, block.props, (picture) =>
    swapped(picture, to)
  );
  return props === block.props ? block : { ...block, props };
}

/** The pictures on other sites `snapshot` shows, each once. */
export function outsidePictures(
  snapshot: SiteSnapshot,
  app: string = appUrl
): string[] {
  const found = new Set<string>();
  swapPictures(snapshot, (src) => {
    if (isOutsidePicture(src, app)) found.add(src);
    return src;
  });
  return [...found];
}

/**
 * `snapshot` as it goes live: each picture on another site shows its copy
 * in `kept`, or is left out when it has none. A section or background
 * with a picture left out keeps its settings as the draft had them in
 * `leftOut`, so reading the version back as a draft (unkeptPictures) gives
 * the creator's address again: a picture that couldn't be copied is never
 * a change to discard.
 */
export function withKeptPictures(
  snapshot: SiteSnapshot,
  kept: KeptPictures,
  app: string = appUrl
): SiteSnapshot {
  let missed = false;
  const to = (src: string) => {
    if (!isOutsidePicture(src, app)) return src;
    const copy = kept[src];
    if (!copy) missed = true;
    return copy ?? null;
  };
  const blocks: Record<string, Record<string, unknown>> = {};
  const pages = snapshot.pages.map((page) => ({
    ...page,
    blocks: page.blocks.map((block) => {
      missed = false;
      const next = swappedBlock(block, to);
      if (missed) blocks[block.id] = block.props;
      return next;
    }),
  }));
  missed = false;
  const theme = swappedTheme(snapshot.theme, to);
  const leftOut: LeftOutPictures = {
    ...(Object.keys(blocks).length ? { blocks } : {}),
    ...(missed ? { background: snapshot.theme.background ?? null } : {}),
  };
  // A version from before keeps no older record: this one replaces it.
  const rest = { ...snapshot };
  delete rest.leftOut;
  return {
    ...rest,
    theme,
    pages,
    ...(Object.keys(leftOut).length ? { leftOut } : {}),
  };
}

/** A section, or the page's background, whose picture a version left out. */
export interface PictureLeftOut {
  /** The section to change, or null for the background. */
  blockId: string | null;
  /** The section's name in the editor. */
  label: string;
  /** The page it's on, when the site has several. */
  page?: { id: string; title: string };
}

/** Where `version`, as it went live, left out a picture it couldn't copy. */
export function picturesLeftOut(version: SiteSnapshot): PictureLeftOut[] {
  const { blocks = {}, background } = version.leftOut ?? {};
  const several = version.pages.length > 1;
  return [
    ...version.pages.flatMap((page) =>
      page.blocks
        .filter((block) => Object.hasOwn(blocks, block.id))
        .map((block) => ({
          blockId: block.id,
          label: blockPanel(block.type)?.label ?? block.type,
          ...(several ? { page: { id: page.id, title: page.title } } : {}),
        }))
    ),
    ...(background === undefined
      ? []
      : [{ blockId: null, label: 'Background' }]),
  ];
}

/** Why a picture on another site has no copy. */
export type PictureProblem =
  | PictureFetchProblem
  /** Not a JPEG, PNG or WebP (a GIF or an SVG, say). */
  | 'wrong-type'
  /** Wider or taller than a kept picture may be. */
  | 'too-large'
  /** Its bytes don't read as the picture they say they are. */
  | 'broken'
  /** The site has no room left for it. */
  | 'full'
  /** Past MAX_NEW_COPIES on this page: the next run tries it. */
  | 'later';

/** A picture on another site with no copy, and why. */
export interface LeftPicture {
  address: string;
  reason: PictureProblem;
  /** The error its site answered with, for `refused`. */
  status?: number;
}

/** The copies `siteId` already has of `wanted`, by address. */
async function copiesOf(db: D1Database, siteId: string, wanted: string[]) {
  // The join drops a copy that was swept since.
  const { results } = await db
    .prepare(
      `SELECT k.source, k.file_id AS file FROM kept_pictures k
       JOIN files f ON f.id = k.file_id AND f.site_id = k.site_id
       WHERE k.site_id = ?1 AND k.source IN (SELECT value FROM json_each(?2))`
    )
    .bind(siteId, JSON.stringify(wanted))
    .all<{ source: string; file: string }>();
  return new Map(results.map((row) => [row.source, row.file]));
}

/** The picture at `src`, read and checked as keepPicture would, or why not. */
async function readToKeep(
  src: string,
  fetch: FetchOptions['fetch']
): Promise<
  { bytes: Uint8Array; clean: number } | Omit<LeftPicture, 'address'>
> {
  const got = await readLinkPicture(src, MAX_PICTURE_BYTES, {
    fetch,
    timeoutMs: PICTURE_MS,
  }).catch(() => ({ problem: 'unreachable' as const }));
  if (!('bytes' in got))
    return {
      reason: got.problem,
      ...('status' in got && got.status ? { status: got.status } : {}),
    };
  const ready = pictureToKeep(got.bytes);
  if ('error' in ready) return { reason: ready.error };
  return { bytes: got.bytes, clean: ready.clean.length };
}

/**
 * A copy of each picture on another site that `snapshot` shows, for
 * store.publish and keepLivePictures: the copy an earlier publish kept,
 * while the site still has it, or a new one. What can't be fetched or
 * kept has none: `missed` counts it, and `left` says why for each.
 */
export async function keepOutsidePictures(
  db: D1Database,
  bucket: FileBucket,
  {
    siteId,
    by,
    snapshot,
    fetch,
    app = appUrl,
  }: {
    siteId: string;
    by: string;
    snapshot: SiteSnapshot;
    fetch?: FetchOptions['fetch'];
    app?: string;
  }
): Promise<{ kept: KeptPictures; missed: number; left: LeftPicture[] }> {
  const wanted = outsidePictures(snapshot, app);
  if (wanted.length === 0) return { kept: {}, missed: 0, left: [] };
  const files = await copiesOf(db, siteId, wanted);
  const fresh = wanted
    .filter((src) => !files.has(src))
    .slice(0, MAX_NEW_COPIES);
  const why = new Map<string, Omit<LeftPicture, 'address'>>();
  await inTurns(fresh, AT_ONCE, async (src) => {
    const read = await readToKeep(src, fetch);
    if (!('bytes' in read)) return void why.set(src, read);
    const kept = await keepPicture(db, bucket, {
      siteId,
      by,
      bytes: read.bytes,
    });
    if (!('file' in kept))
      return void why.set(src, { reason: kept.error as PictureProblem });
    await db
      .prepare(
        `INSERT INTO kept_pictures (site_id, source, file_id)
         VALUES (?1, ?2, ?3)
         ON CONFLICT (site_id, source) DO UPDATE SET
         file_id = excluded.file_id, created_at = excluded.created_at`
      )
      .bind(siteId, src, kept.file.id)
      .run();
    files.set(src, kept.file.id);
  });
  const kept = Object.fromEntries(
    wanted.flatMap((src) => {
      const file = files.get(src);
      return file ? [[src, fileUrl(app, file)]] : [];
    })
  );
  const left = wanted
    .filter((src) => !files.has(src))
    .map((address) => ({
      address,
      ...(why.get(address) ?? { reason: 'later' as const }),
    }));
  return { kept, missed: left.length, left };
}

/**
 * Which pictures on other sites that `snapshot` shows couldn't be copied
 * now, and why, writing nothing: each is fetched and read as
 * keepOutsidePictures would, against the room the site has left. One with
 * a copy already counts as copied. As there, at most MAX_NEW_COPIES are
 * fetched; the rest are `later`.
 */
export async function checkOutsidePictures(
  db: D1Database,
  {
    siteId,
    snapshot,
    fetch,
    app = appUrl,
  }: {
    siteId: string;
    snapshot: SiteSnapshot;
    fetch?: FetchOptions['fetch'];
    app?: string;
  }
): Promise<{ copyable: number; left: LeftPicture[] }> {
  const wanted = outsidePictures(snapshot, app);
  if (wanted.length === 0) return { copyable: 0, left: [] };
  const files = await copiesOf(db, siteId, wanted);
  const fresh = wanted
    .filter((src) => !files.has(src))
    .slice(0, MAX_NEW_COPIES);
  const read = new Map<string, Awaited<ReturnType<typeof readToKeep>>>();
  await inTurns(fresh, AT_ONCE, async (src) => {
    read.set(src, await readToKeep(src, fetch));
  });
  let room = SITE_STORAGE_BYTES - (await storageUsed(db, siteId));
  let copyable = files.size;
  const left: LeftPicture[] = [];
  // In the page's order, as a run would fill the site's room.
  for (const address of wanted) {
    if (files.has(address)) continue;
    const got = read.get(address);
    if (!got) left.push({ address, reason: 'later' });
    else if (!('bytes' in got)) left.push({ address, ...got });
    else if (got.clean > room) left.push({ address, reason: 'full' });
    else {
      room -= got.clean;
      copyable += 1;
    }
  }
  return { copyable, left };
}

/**
 * `snapshot` with each picture on another site that has a copy in `kept`
 * showing it, and every other picture just as it was: for pages published
 * before copying, which keep a picture that can't be copied rather than
 * lose it (publish leaves one out instead: withKeptPictures).
 */
export function withCopiesShown(
  snapshot: SiteSnapshot,
  kept: KeptPictures,
  app: string = appUrl
): SiteSnapshot {
  return swapPictures(snapshot, (src) =>
    isOutsidePicture(src, app) ? (kept[src] ?? src) : src
  );
}

/** What keepLivePictures did, or would do, for one site. */
export interface LiveSitePictures {
  siteId: string;
  version: number;
  /** Pictures on other sites its live version shows. */
  outside: number;
  /**
   * How many got a copy (a run), or could get one (a check); 0 when only
   * counting.
   */
  kept: number;
  /**
   * How many have no copy, and stay on the live page as they were (a run),
   * or would (a check); 0 when only counting.
   */
  missed: number;
  /** Each of those, with why. Empty when only counting. */
  left: LeftPicture[];
}

/**
 * For pages published before pictures were copied at publish: each live
 * site's live version, after `after` by id, `limit` sites at a time.
 *
 * - `mode: 'count'` (the default) reads only: how many pictures on other
 *   sites each shows, fetching and writing nothing.
 * - `mode: 'check'` fetches them and says which couldn't be copied, and
 *   why (checkOutsidePictures), writing nothing.
 * - `mode: 'run'` copies them and writes the live version over in place,
 *   the same version, showing each copy. A picture that can't be copied
 *   stays on the page as it was and is listed in `left`; a later run
 *   tries again only what is still on another site.
 *
 * Pages are kept by version and build in the sites Worker's cache, so a
 * page shows its copies from the next deploy.
 */
export async function keepLivePictures(
  db: D1Database,
  bucket: FileBucket,
  {
    by,
    after = '',
    limit = 10,
    mode = 'count',
    fetch,
    app = appUrl,
  }: {
    by: string;
    after?: string;
    limit?: number;
    mode?: 'count' | 'check' | 'run';
    fetch?: FetchOptions['fetch'];
    app?: string;
  }
): Promise<{ sites: LiveSitePictures[]; next: string | null }> {
  const { results } = await db
    .prepare(
      `SELECT s.id, s.live_version AS version, v.snapshot FROM sites s
       JOIN versions v ON v.site_id = s.id AND v.number = s.live_version
       WHERE s.live_version IS NOT NULL AND s.status != 'deleted' AND s.id > ?1
       ORDER BY s.id LIMIT ?2`
    )
    .bind(after, limit)
    .all<{ id: string; version: number; snapshot: string }>();
  const sites: LiveSitePictures[] = [];
  for (const row of results) {
    const snapshot = JSON.parse(row.snapshot) as SiteSnapshot;
    const outside = outsidePictures(snapshot, app).length;
    const done: LiveSitePictures = {
      siteId: row.id,
      version: row.version,
      outside,
      kept: 0,
      missed: 0,
      left: [],
    };
    if (mode === 'check' && outside > 0) {
      const { copyable, left } = await checkOutsidePictures(db, {
        siteId: row.id,
        snapshot,
        fetch,
        app,
      });
      done.kept = copyable;
      done.missed = left.length;
      done.left = left;
    }
    if (mode === 'run' && outside > 0) {
      const { kept, left } = await keepOutsidePictures(db, bucket, {
        siteId: row.id,
        by,
        snapshot,
        fetch,
        app,
      });
      if (Object.keys(kept).length > 0)
        await db
          .prepare(
            'UPDATE versions SET snapshot = ?3 WHERE site_id = ?1 AND number = ?2'
          )
          .bind(
            row.id,
            row.version,
            JSON.stringify(withCopiesShown(snapshot, kept, app))
          )
          .run();
      done.kept = Object.keys(kept).length;
      done.missed = left.length;
      done.left = left;
    }
    sites.push(done);
  }
  return {
    sites,
    next: results.length === limit ? results[results.length - 1].id : null,
  };
}
