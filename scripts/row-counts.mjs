// How many rows the selling tables hold, and whether each knows its seller:
// read before and after a migration that touches them. Only reads. Run it
// from the workflow "Run a data script" (docs/DATABASE.md).
//
//   node scripts/row-counts.mjs <production|dev>
import { dataScript } from './data-script.mjs';

/** Every table with rows of sales, orders or what buyers agreed to. */
const COUNTED = [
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
  'buyer_erasures',
];

/** Those whose rows name their seller once a migration gives them the column. */
const WITH_SELLER = [
  'buyer_consents',
  'tip_messages',
  'service_orders',
  'order_answers',
  'buyer_emails',
  'buyer_email_recipients',
];

/** Pages and sellers that don't name each other. */
const DISAGREE = `SELECT (SELECT COUNT(*) FROM sites s WHERE s.seller_ref IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM site_sellers x WHERE x.site_id = s.id
      AND x.seller_id = s.seller_ref AND x.to_at IS NULL))
  + (SELECT COUNT(*) FROM site_sellers x WHERE x.to_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM sites s WHERE s.id = x.site_id
      AND s.seller_ref = x.seller_id)) AS wrong`;

const counts = (tables, where = '') =>
  `SELECT ${tables
    .map((table) => `(SELECT COUNT(*) FROM ${table}${where}) AS ${table}`)
    .join(', ')}`;

await dataScript('row-counts', ({ query }) => {
  // The two databases get a migration on different days, so ask only for
  // what this one has. The report says null for what isn't there yet.
  const made = new Map(
    query(
      'read the list of tables',
      "SELECT name, sql FROM sqlite_master WHERE type = 'table'"
    ).map(({ name, sql }) => [name, sql])
  );
  const here = COUNTED.filter((table) => made.has(table));
  const named = WITH_SELLER.filter((table) =>
    /\bseller_id\b/.test(made.get(table) ?? '')
  );
  const row = (step, sql) => query(step, sql)[0];
  const rows = here.length ? row('count the rows', counts(here)) : {};
  return {
    rows: Object.fromEntries(
      COUNTED.map((table) => [table, rows[table] ?? null])
    ),
    withoutSeller: named.length
      ? row(
          'count the rows without a seller',
          counts(named, ' WHERE seller_id IS NULL')
        )
      : null,
    sellersThatDisagree: made.has('site_sellers')
      ? row('compare pages and sellers', DISAGREE).wrong
      : null,
  };
});
