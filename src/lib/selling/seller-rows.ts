/*
 * Whose sale a row is about: every row an order leaves names its seller, as
 * a site can have another one some day. Relative imports only: the app and
 * the sites Worker both ask.
 */
import { hasSellerColumn, sellingDb, type SellingEnv } from './db.ts';
import { keepSellerRef } from './switches.ts';

/** A seller's id as Buildbase answered it: text of 1 to 64 characters. */
const idOf = (value: unknown): string | null =>
  typeof value === 'string' && value.length > 0 && value.length <= 64
    ? value
    : null;

/**
 * Whose sale it is on this site: the seller the site keeps, else the one
 * Buildbase just `answered` with, which the site then keeps too. Null when
 * nobody knows. Never throws: the store refuses a row without a seller, and
 * its caller already says what a lost row means.
 */
export async function sellerOf(
  env: SellingEnv,
  siteId: string,
  answered?: unknown
): Promise<string | null> {
  const given = idOf(answered);
  try {
    const site = await env.DB.prepare(
      'SELECT seller_ref AS seller FROM sites WHERE id = ?1'
    )
      .bind(siteId)
      .first<{ seller: string | null }>();
    if (site?.seller) return site.seller;
    if (given) await keepSellerRef(env.DB, siteId, given);
    return given;
  } catch (error) {
    console.error(
      `A row's seller could not be read (${error instanceof Error ? error.name : 'unknown'})`
    );
    return given;
  }
}

/**
 * The seller for a new row of this site (sellerOf). Null, with nothing
 * asked or kept, while the tables have no place for it.
 */
export async function sellerForRow(
  env: SellingEnv,
  siteId: string,
  answered?: unknown
): Promise<string | null> {
  try {
    if (!(await hasSellerColumn(sellingDb(env)))) return null;
  } catch {
    // Its own read below says what is wrong.
  }
  return sellerOf(env, siteId, answered);
}
