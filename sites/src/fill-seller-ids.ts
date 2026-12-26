// The nightly look (worker.ts) for rows of a sale that don't name their
// seller: the Workers of before wrote some while the column was being added
// (docs/DATABASE.md, "Two groups of tables"). A site that only ever had one
// seller says whose they are. Any other is left alone and logged by its id,
// for the team to look at. Does nothing while the column isn't there; never
// throws, and safe to run again.
import {
  hasSellerColumn,
  SELLER_ROWS,
  sellingDb,
  type SellingEnv,
} from '../../src/lib/selling/db.ts';

/** Sites filled in one night: the rest wait for the next. */
const EACH_NIGHT = 100;

export interface SellerFill {
  off?: 'no-column';
  failed?: string;
  /** Rows that now name their seller. */
  filled: number;
  /** Sites whose seller can't be told from what is kept. */
  unsure: string[];
}

export async function fillSellerIds(env: SellingEnv): Promise<SellerFill> {
  const fill: SellerFill = { filled: 0, unsure: [] };
  const selling = sellingDb(env);
  try {
    if (!(await hasSellerColumn(selling))) return { off: 'no-column', ...fill };
    // Which tables have such rows, by site.
    const tablesOf = new Map<string, string[]>();
    for (const table of SELLER_ROWS) {
      const { results } = await selling
        .prepare(
          `SELECT DISTINCT site_id AS siteId FROM "${table}"
           WHERE seller_id IS NULL`
        )
        .all<{ siteId: string }>();
      for (const { siteId } of results)
        tablesOf.set(siteId, [...(tablesOf.get(siteId) ?? []), table]);
    }
    if (!tablesOf.size) return fill;
    const { results: known } = await env.DB.prepare(
      `SELECT site_id AS siteId, min(seller_id) AS sellerId
       FROM site_sellers WHERE site_id IN (SELECT value FROM json_each(?1))
       GROUP BY site_id HAVING COUNT(*) = 1`
    )
      .bind(JSON.stringify([...tablesOf.keys()]))
      .all<{ siteId: string; sellerId: string }>();
    const sure = new Set(known.map((one) => one.siteId));
    fill.unsure = [...tablesOf.keys()].filter((id) => !sure.has(id));
    for (const { siteId, sellerId } of known.slice(0, EACH_NIGHT)) {
      const done = await selling.batch(
        tablesOf.get(siteId)!.map((table) =>
          selling
            .prepare(
              `UPDATE ${table} SET seller_id = ?1
               WHERE site_id = ?2 AND seller_id IS NULL`
            )
            .bind(sellerId, siteId)
        )
      );
      for (const { meta } of done) fill.filled += meta.changes;
    }
    return fill;
  } catch (error) {
    return {
      ...fill,
      failed: error instanceof Error ? error.name : 'unknown',
    };
  }
}
