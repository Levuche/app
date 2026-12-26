// Every row of a sale names its seller: the stores and the nightly fill,
// against a local D1 as it is today and with the column a later migration
// adds. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from '../../src/lib/db.ts';
import { buyerEmailStore } from '../../src/lib/selling/buyer-email-store.ts';
import {
  hasSellerColumn,
  SELLER_ROWS,
  sellingDb,
} from '../../src/lib/selling/db.ts';
import { recordBuyerConsent } from '../../src/lib/selling/records.ts';
import { sellerForRow } from '../../src/lib/selling/seller-rows.ts';
import { serviceOrderStore } from '../../src/lib/selling/service-orders.ts';
import { setSeller } from '../../src/lib/selling/switches.ts';
import { tipMessageStore } from '../../src/lib/selling/tips.ts';
import { migratedD1 } from '../../src/test/d1.ts';
import { addSellerColumn } from '../../src/test/seller-column.ts';
import { groupedD1 } from '../../src/test/selling-groups.ts';
import { fillSellerIds } from './fill-seller-ids.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-seller-rows-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let env: { DB: D1Database };
let selling: D1Database;
let made = 0;

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  env = { DB: groupedD1(proxy.env.DB) };
  selling = sellingDb(env);
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

async function newSite(name: string) {
  const site = await siteStore(env.DB, { workspaceId: `ws-${name}` }).create(
    name
  );
  assert.ok(site);
  return site.id;
}

const orderId = () => (made += 1).toString(16).padStart(24, '0');

/** One row of each kind for a site, as the buy page and the app write them. */
async function writeAll(siteId: string, sellerId: string | null) {
  const order = orderId();
  await recordBuyerConsent(env, {
    orderId: order,
    siteId,
    sellerId,
    blockId: 'b1',
    itemId: orderId(),
    kind: 'seller-news',
    wordingVersion: '1',
    text: 'Yes, please.',
  });
  await tipMessageStore(selling).save(siteId, order, 'Thank you!', sellerId);
  await serviceOrderStore(selling).start({
    siteId,
    sellerId,
    orderId: order,
    blockId: 'b1',
    title: 'A made-up portrait',
    package: null,
    deliveryDays: 7,
    orderToken: 'made-up-order-token',
    answers: [{ key: 'brief', question: 'What?', answer: 'A cat' }],
  });
  const queued = await buyerEmailStore(selling, siteId).queue({
    sentBy: 'u1',
    sellerId,
    seller: 'Test seller',
    email: { subject: 'News', body: 'Hello' },
    itemId: null,
    audience: 'everyone',
    people: [{ orderId: order, yesAt: '2026-12-01', itemIds: [] }],
  });
  assert.ok('id' in queued);
}

const rowsOf = async (table: string, siteId: string) =>
  (
    await selling
      .prepare(`SELECT * FROM ${table} WHERE site_id = ?1`)
      .bind(siteId)
      .all<Record<string, unknown>>()
  ).results;

// One test after another: the column comes in the middle, as it will.
let today = '';
let twice = '';
let nobody = '';

test('without the column the stores write as before and the night does nothing', async () => {
  today = await newSite('today');
  await setSeller(env.DB, today, 'seller-today');
  await writeAll(today, 'seller-today');
  twice = await newSite('twice');
  await setSeller(env.DB, twice, 'seller-first');
  await setSeller(env.DB, twice, 'seller-second');
  await writeAll(twice, null);
  nobody = await newSite('nobody');
  await writeAll(nobody, null);
  for (const table of SELLER_ROWS) {
    const rows = await rowsOf(table, today);
    assert.equal(rows.length, 1, table);
    assert.equal('seller_id' in rows[0], false, table);
  }
  assert.equal(await hasSellerColumn(selling), false);
  assert.equal(await sellerForRow(env, today, 'seller-today'), null);
  assert.deepEqual(await fillSellerIds(env), {
    off: 'no-column',
    filled: 0,
    unsure: [],
  });
});

test('the night fills what one seller sold, once, and leaves the rest', async () => {
  await addSellerColumn(selling);
  const old = await rowsOf('buyer_consents', today);
  const fill = await fillSellerIds(env);
  assert.equal(fill.failed, undefined);
  assert.equal(fill.filled, SELLER_ROWS.length);
  assert.deepEqual([...fill.unsure].sort(), [nobody, twice].sort());
  for (const table of SELLER_ROWS) {
    assert.equal((await rowsOf(table, today))[0].seller_id, 'seller-today');
    assert.equal((await rowsOf(table, twice))[0].seller_id, null);
  }
  // Nothing else of a buyer's yes moved.
  assert.deepEqual(await rowsOf('buyer_consents', today), [
    { ...old[0], seller_id: 'seller-today' },
  ]);
  assert.equal((await fillSellerIds(env)).filled, 0);
});

test('with the column every new row names its seller, or isn’t written', async () => {
  const site = await newSite('then');
  await writeAll(site, 'x'.repeat(64));
  for (const table of SELLER_ROWS)
    assert.equal(
      (await rowsOf(table, site))[0].seller_id,
      'x'.repeat(64),
      table
    );
  const unsold = await newSite('unsold');
  const order = orderId();
  await assert.rejects(
    recordBuyerConsent(env, {
      orderId: order,
      siteId: unsold,
      sellerId: null,
      blockId: 'b1',
      itemId: order,
      kind: 'seller-news',
      wordingVersion: '1',
      text: 'Yes, please.',
    }),
    /no seller/
  );
  await assert.rejects(
    tipMessageStore(selling).save(unsold, order, 'Hi', null),
    /no seller/
  );
  for (const table of SELLER_ROWS)
    assert.deepEqual(await rowsOf(table, unsold), [], table);
});

test('two sellers of one site: each row names the one who sold it', async () => {
  const site = await newSite('handed-over');
  await setSeller(env.DB, site, 'seller-old');
  await writeAll(site, await sellerForRow(env, site));
  await setSeller(env.DB, site, 'seller-new');
  await tipMessageStore(selling).save(
    site,
    orderId(),
    'For the new one',
    await sellerForRow(env, site)
  );
  assert.deepEqual(
    (await rowsOf('tip_messages', site)).map((row) => row.seller_id).sort(),
    ['seller-new', 'seller-old']
  );
});

test('a site with no seller kept takes the one Buildbase answered, once', async () => {
  const site = await newSite('answered');
  const ref = async () =>
    (
      await env.DB.prepare('SELECT seller_ref AS ref FROM sites WHERE id = ?1')
        .bind(site)
        .first<{ ref: string | null }>()
    )?.ref;
  // Nobody knows, or what came isn't an id.
  assert.equal(await sellerForRow(env, site), null);
  assert.equal(await sellerForRow(env, site, 'x'.repeat(65)), null);
  assert.equal(await sellerForRow(env, site, 42), null);
  assert.equal(await ref(), null);
  assert.equal(
    await sellerForRow(env, site, 'seller-answered'),
    'seller-answered'
  );
  assert.equal(await ref(), 'seller-answered');
  // The one kept wins from then on.
  assert.equal(await sellerForRow(env, site, 'another'), 'seller-answered');
});

test('a database that can’t be read stops neither a sale nor the night', async () => {
  const down = {
    DB: {
      prepare() {
        throw new TypeError('down');
      },
    } as unknown as D1Database,
  };
  assert.equal(await sellerForRow(down, 'site', 'seller-1'), 'seller-1');
  assert.equal(await sellerForRow(down, 'site'), null);
  assert.deepEqual(await fillSellerIds(down), {
    filled: 0,
    unsure: [],
    failed: 'TypeError',
  });
});
