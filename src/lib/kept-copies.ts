/*
 * The copies of pictures from other sites a site keeps (kept-pictures.ts),
 * read back for the store: which address each copy came from, and a live
 * version as the draft held it. Apart from kept-pictures.ts, which reads
 * the sections' settings, so the store needs nothing of the section list.
 */
import type { D1Database } from '@cloudflare/workers-types';
import type { SiteSnapshot } from './db.ts';
import { fileUrl } from './files.ts';
import { appUrl } from './site.ts';

/** Each address given, and the address of its copy. */
export type KeptPictures = Readonly<Record<string, string>>;

/** Each copy this site keeps, by its address: the address it came from. */
export async function keptSources(
  db: D1Database,
  siteId: string,
  app: string = appUrl
): Promise<Map<string, string>> {
  const { results } = await db
    .prepare(
      'SELECT source, file_id AS file FROM kept_pictures WHERE site_id = ?1'
    )
    .bind(siteId)
    .all<{ source: string; file: string }>();
  return new Map(results.map((row) => [fileUrl(app, row.file), row.source]));
}

/** `value` with every string that is a key of `copies` swapped for its value. */
function unkept(value: unknown, copies: ReadonlyMap<string, string>): unknown {
  if (typeof value === 'string') return copies.get(value) ?? value;
  if (Array.isArray(value)) {
    const items = value.map((item) => unkept(item, copies));
    return items.some((item, at) => item !== value[at]) ? items : value;
  }
  if (typeof value === 'object' && value !== null) {
    let changed = false;
    const next: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      next[key] = unkept(item, copies);
      if (next[key] !== item) changed = true;
    }
    return changed ? next : value;
  }
  return value;
}

/**
 * A live version's snapshot as the draft held it: each copy back to the
 * address the creator gave. `copies` is each copy's address and its source.
 * A copy's address is its own file's, put there only by publishing, so it
 * goes back wherever it is.
 */
export function unkeptPictures(
  snapshot: SiteSnapshot,
  copies: ReadonlyMap<string, string>
): SiteSnapshot {
  if (copies.size === 0) return snapshot;
  return unkept(snapshot, copies) as SiteSnapshot;
}
