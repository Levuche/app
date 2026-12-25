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

/** Every selling table, those a later migration adds included. */
export const SELLING_TABLES: readonly string[] = [
  'order_origins',
  'buyer_consents',
  'selling_events',
  'tip_messages',
  'service_orders',
  'order_answers',
  'service_mails',
  'buyer_emails',
  'buyer_email_recipients',
  'buyer_email_stops',
  'seller_email_stops',
  'notices',
  'site_closings',
  'live_checks',
  'job_state',
  'course_progress',
];
