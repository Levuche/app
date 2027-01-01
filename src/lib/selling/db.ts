/*
 * The one door to the tables that grow with orders. They live in the app's one D1 database
 * today and may get one of their own when it grows large, so no statement
 * and no batch names one of them together with a table of pages
 * (docs/DATABASE.md, "Two groups of tables"); selling-db.test.ts reads
 * every SQL text for it. No imports with code in them:
 * the app, the sites Worker and the tests' stand-ins share it.
 */

import type { D1Database } from '@cloudflare/workers-types';

/** What holds both groups' databases: a Worker's env, or `databases()`. */
export interface SellingEnv {
  DB: D1Database;
}

/**
 * The database the selling tables are in. All code reaches them through
 * here, and calls what it answers `selling`.
 */
export const sellingDb = (env: SellingEnv): D1Database => env.DB;

/**
 * Every selling table, those a later migration adds included. Who learns
 * what in a course is in a database of its own (LEARNING_TABLES,
 * ../courses/learning-db.ts).
 */
export const SELLING_TABLES: readonly string[] = [
  'order_origins',
  'buyer_consents',
  'selling_events',
  'tip_messages',
  'service_orders',
  'order_answers',
  'service_mails',
  'member_notices',
  'buyer_emails',
  'buyer_email_recipients',
  'buyer_email_stops',
  'checkout_reminders',
  'buyer_erasures',
  'seller_email_stops',
  'notices',
  'site_closings',
  'live_checks',
  'job_state',
];

/** The columns of buyer_consents, by database, as last read. */
const consentColumns = new WeakMap<D1Database, ReadonlySet<string>>();

/** Whether buyer_consents has a column yet: asked until it does, then kept. */
async function consentsHave(selling: D1Database, column: string) {
  if (consentColumns.get(selling)?.has(column)) return true;
  const { results } = await selling
    .prepare('PRAGMA table_info(buyer_consents)')
    .all<{ name: string }>();
  const columns = new Set(results.map((one) => one.name));
  consentColumns.set(selling, columns);
  return columns.has(column);
}

/**
 * Whether the rows of a sale have a `seller_id` yet: a migration adds it to
 * all of SELLER_ROWS at once, while the Workers go on running.
 */
export const hasSellerColumn = (selling: D1Database): Promise<boolean> =>
  consentsHave(selling, 'seller_id');

/** Whether a buyer's yes has a place for the hash of its words yet. */
export const hasConsentText = (selling: D1Database): Promise<boolean> =>
  consentsHave(selling, 'text_hash');

/** The tables whose rows name the seller, once the column is there. */
export const SELLER_ROWS = [
  'buyer_consents',
  'tip_messages',
  'service_orders',
  'order_answers',
  'buyer_emails',
  'buyer_email_recipients',
] as const;

/**
 * The seller's part of an INSERT into one of SELLER_ROWS, `at` being the
 * number of its value: nothing while the column isn't there. Throws when it
 * is and no seller is given: a row nobody answers for is never written.
 */
export async function sellerPart(
  selling: D1Database,
  sellerId: string | null,
  at: number
): Promise<{ column: string; value: string; bind: string[] }> {
  if (!(await hasSellerColumn(selling)))
    return { column: '', value: '', bind: [] };
  if (!sellerId) throw new Error('A row of a sale has no seller');
  return { column: ', seller_id', value: `, ?${at}`, bind: [sellerId] };
}
