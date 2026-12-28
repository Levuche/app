// Fills in, for pages that sold before 26 Dec 2026, the two facts a row
// keeps since migration 0094: who sells on the page (`sites.seller_ref` and
// its row in `site_sellers`) and the day of its first order, paid or free
// (`sites.first_order_at`). Without that day a page that sold can still be
// deleted where WIND_DOWN is on, so run this before turning it on. Reads
// Buildbase's server API only. Run it from the workflow "Run a data script"
// (docs/DATABASE.md): dry unless told --write, and safe to run again.
//
//   node scripts/fill-sellers.mjs <production|dev> [--write]
import { dataScript } from './data-script.mjs';
import { StepFailed } from './quiet-wrangler.mjs';

/** What may stand between quotes in a statement: nothing else is written. */
const BUILDBASE_ID = /^[a-f0-9]{24}$/;
const SITE_ID = /^[\w-]{1,64}$/;

/** Pages changed by one call to the database. */
const AT_ONCE = 25;

const serverUrl = (
  process.env.BUILDBASE_SERVER_URL?.trim() ||
  'https://api.console.buildbase.app'
).replace(/\/+$/, '');
const token =
  process.env.BUILDBASE_SCRIPTS_TOKEN?.trim() ||
  process.env.BUILDBASE_API_TOKEN?.trim();

/** One list of Buildbase's server API. `step` says what it was for. */
async function ask(step, path, words) {
  let response;
  let body;
  try {
    response = await fetch(
      `${serverUrl}/api/v1/server/commerce/${path}?${new URLSearchParams(words)}`,
      {
        headers: {
          authorization: `Bearer ${token}`,
          accept: 'application/json',
        },
        signal: AbortSignal.timeout(30_000),
      }
    );
    body = await response.json().catch(() => null);
  } catch {
    throw new StepFailed(`couldn't ${step}: Buildbase didn't answer`);
  }
  if (!response.ok)
    throw new StepFailed(`couldn't ${step}: Buildbase said ${response.status}`);
  if (!Array.isArray(body?.docs))
    throw new StepFailed(`couldn't ${step}: Buildbase's answer isn't a list`);
  return body;
}

/** Every seller of this environment that is a page's workspace. */
async function allSellers() {
  const sellers = [];
  let after = null;
  do {
    const page = await ask('read the sellers', 'sellers', {
      ...(after ? { after } : {}),
    });
    sellers.push(...page.docs);
    // The same page twice would never end.
    after = page.next && page.next !== after ? page.next : null;
  } while (after);
  return sellers.filter(
    (one) => BUILDBASE_ID.test(one.id) && BUILDBASE_ID.test(one.workspaceId)
  );
}

/**
 * The moment of a workspace's first order that was paid or claimed, refunded
 * since or not; null without one. The list is by the day a checkout began,
 * and a later one can be paid first, so every page is read.
 */
async function firstOrder(workspaceId) {
  let first = null;
  for (let page = 1, last = 1; page <= last; page++) {
    const answer = await ask('read the orders', 'orders', {
      sellerType: 'workspace',
      sellerId: workspaceId,
      checkout: 'complete',
      page: String(page),
      limit: '100',
    });
    last = Number(answer.totalPages) || 1;
    for (const order of answer.docs) {
      // The filter is Buildbase's; checked here too, since another page's
      // order would keep this one for good.
      if (order.seller?.subject?.id !== workspaceId) continue;
      if (order.checkout !== 'complete') continue;
      const at = new Date(order.paidAt ?? order.createdAt);
      if (!Number.isNaN(at.getTime()) && (!first || at < first)) first = at;
    }
  }
  return first?.toISOString() ?? null;
}

/** What setSeller (src/lib/selling/switches.ts) writes, where nothing is. */
const sellerRows = (siteId, sellerId, from) => [
  `INSERT INTO site_sellers (seller_id, site_id, from_at)
   SELECT '${sellerId}', '${siteId}', '${from}' WHERE NOT EXISTS (
     SELECT 1 FROM site_sellers WHERE site_id = '${siteId}' AND to_at IS NULL)
   ON CONFLICT (seller_id) DO NOTHING`,
  `UPDATE sites SET seller_ref = '${sellerId}'
   WHERE id = '${siteId}' AND seller_ref IS NULL AND EXISTS (
     SELECT 1 FROM site_sellers WHERE seller_id = '${sellerId}'
     AND site_id = '${siteId}' AND to_at IS NULL)`,
];

/**
 * The day alone, unlike noteFirstOrder: that brings a deleted page back for
 * an order that came after, and these orders came before. A page its owner
 * deleted stays deleted, and from now on it isn't emptied.
 */
const firstOrderRow = (siteId, at) =>
  `UPDATE sites SET first_order_at = '${at}'
   WHERE id = '${siteId}' AND first_order_at IS NULL AND purged_at IS NULL`;

await dataScript('fill-sellers', async ({ query, write }) => {
  if (!token) throw new StepFailed('there is no key to ask Buildbase with');
  const readSites = () =>
    new Map(
      query(
        'read the pages',
        `SELECT s.id, s.workspace_id AS workspace, s.status,
         s.seller_ref AS seller, s.first_order_at AS first,
         s.purged_at AS purged, x.seller_id AS current FROM sites s
         LEFT JOIN site_sellers x ON x.site_id = s.id AND x.to_at IS NULL`
      ).map((site) => [site.workspace, site])
    );

  const sites = readSites();
  const sellers = await allSellers();
  const report = {
    sellers: sellers.length,
    /** Pages that get their seller, and those that get their first day. */
    seller: [],
    firstOrder: [],
    /** For a person to look at: these get no seller. */
    withoutPage: [],
    emptied: [],
    otherSeller: [],
  };
  const now = new Date().toISOString();
  const statements = [];

  for (const { id, workspaceId, status, firstActiveAt } of sellers) {
    const site = sites.get(workspaceId);
    if (!site || !SITE_ID.test(site.id)) {
      report.withoutPage.push(id);
      continue;
    }
    if (site.purged) {
      report.emptied.push({ site: site.id, seller: id });
      continue;
    }
    // A closed seller sells nowhere now, but what was bought still counts.
    if (status !== 'closed') {
      if ([site.seller, site.current].some((kept) => kept && kept !== id))
        report.otherSeller.push({ site: site.id, seller: id });
      else if (!site.seller || !site.current) {
        const since = new Date(firstActiveAt ?? now);
        const from = Number.isNaN(since.getTime()) ? now : since.toISOString();
        statements.push(sellerRows(site.id, id, from));
        report.seller.push({ site: site.id, seller: id, from });
        // A second seller of the same workspace is then for a person.
        site.seller = site.current = id;
      }
    }
    if (!site.first) {
      const at = await firstOrder(workspaceId);
      if (at) {
        statements.push([firstOrderRow(site.id, at)]);
        report.firstOrder.push({ site: site.id, at, page: site.status });
        site.first = at;
      }
    }
  }
  if (!write || !statements.length) return report;

  for (let from = 0; from < statements.length; from += AT_ONCE)
    query(
      'write the sellers and first orders',
      statements
        .slice(from, from + AT_ONCE)
        .flat()
        .join(';\n')
    );

  // Read back: what the database holds now, not what was sent to it.
  const kept = new Map(
    [...readSites().values()].map((site) => [site.id, site])
  );
  return {
    ...report,
    notKept: [
      ...report.seller.filter(({ site, seller }) => {
        const row = kept.get(site);
        return row?.seller !== seller || row?.current !== seller;
      }),
      ...report.firstOrder.filter(({ site }) => !kept.get(site)?.first),
    ],
  };
});
