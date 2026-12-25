/*
 * The selling tables as a later migration leaves them: each row of a sale
 * has a place for its seller, and a buyer's yes also for the hash of its
 * words; that row, otherwise insert-only, takes the seller it was missing. For tests of code that must work with
 * the tables of today and of then.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { SELLER_ROWS } from '../lib/selling/db.ts';

export async function addSellerColumn(selling: D1Database): Promise<void> {
  const { results } = await selling
    .prepare(
      `SELECT name FROM sqlite_master WHERE type = 'trigger'
       AND tbl_name = 'buyer_consents' AND sql LIKE '%BEFORE UPDATE%'`
    )
    .all<{ name: string }>();
  await selling.batch([
    ...results.map(({ name }) => selling.prepare(`DROP TRIGGER ${name}`)),
    ...SELLER_ROWS.map((table) =>
      selling.prepare(
        `ALTER TABLE ${table} ADD COLUMN seller_id TEXT CHECK (
           seller_id IS NULL OR length(seller_id) BETWEEN 1 AND 64)`
      )
    ),
    selling.prepare(
      `ALTER TABLE buyer_consents ADD COLUMN text_hash TEXT CHECK (
         text_hash IS NULL OR (
           length(text_hash) = 64 AND text_hash NOT GLOB '*[^0-9a-f]*'))`
    ),
    selling.prepare(
      `CREATE TRIGGER buyer_consents_no_update BEFORE UPDATE ON buyer_consents
       WHEN NOT (OLD.seller_id IS NULL AND NEW.seller_id IS NOT NULL
         AND NEW.id IS OLD.id AND NEW.order_id IS OLD.order_id
         AND NEW.site_id IS OLD.site_id AND NEW.kind IS OLD.kind)
       BEGIN SELECT RAISE(ABORT, 'buyer_consents are insert-only'); END`
    ),
  ]);
}
