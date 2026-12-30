// Where an order came from (order-origins.ts) and the words a buyer ticked
// (consent-texts.ts), against a local D1 with the real migrations. Run with
// `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { migratedD1 } from '../../test/d1.ts';
import { addSellerColumn } from '../../test/seller-column.ts';
import { groupedD1 } from '../../test/selling-groups.ts';
import { siteStore } from '../db.ts';
import { NEWS_WORDING_VERSION } from './buyer-news.ts';
import { cardText, newsText } from './consent-texts.ts';
import { sellingDb } from './db.ts';
import { BUYING_TERMS_VERSIONS } from './decisions.ts';
import {
  type OrderOrigin,
  originMetadata,
  originOf,
  policyTextHash,
  recordOrderOrigin,
} from './order-origins.ts';
import { recordBuyerConsent } from './records.ts';
import { legalTextHash } from './seller-terms-text.ts';
import { CARD_WORDING_VERSION } from './service-buy.ts';
import type { ServiceTerms } from './services.ts';
import { setSeller } from './switches.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-order-origins-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let env: { DB: D1Database };
let siteId = '';

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  env = { DB: groupedD1(proxy.env.DB) };
  const site = await siteStore(env.DB, { workspaceId: 'ws-origin' }).create(
    'origin'
  );
  assert.ok(site);
  siteId = site.id;
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const given = () => ({
  siteId,
  version: 3,
  blockId: 'b2',
  itemId: 'i'.repeat(64),
  typeKey: 'download',
  pressId: 'press-1',
  policies: [],
  snapshot: {
    theme: { language: 'pt-BR' },
    pages: [
      { id: 'one', blocks: [{ id: 'b1' }] },
      { id: 'two', blocks: [{ id: 'b2' }] },
    ],
  } as never,
});

const originRow = (orderId: string) =>
  sellingDb(env)
    .prepare('SELECT * FROM order_origins WHERE order_id = ?1')
    .bind(orderId)
    .first<Record<string, unknown>>();

test('an origin names the page that holds the section, and the terms of that day', () => {
  const on = (day: string) => originOf(given(), new Date(day));
  assert.equal(on('2026-12-20').pageId, 'two');
  assert.equal(on('2026-12-20').locale, 'pt-BR');
  assert.equal(on('2026-12-20').terms?.version, '1.1');
  assert.equal(on('2026-12-25').terms?.version, '1.2');
  assert.equal(on('2026-12-26').terms?.version, '1.3');
  assert.equal(on('2026-12-27').terms?.version, '1.4');
  assert.equal(on('2026-12-30').terms?.version, '1.5');
  assert.equal(on('2026-01-01').terms, null);
  // Before the first version nothing is claimed.
  assert.equal('lv_terms' in originMetadata(on('2026-01-01'), null), false);
  for (const one of BUYING_TERMS_VERSIONS)
    assert.match(one.textHash, /^[0-9a-f]{64}$/);
});

test('a policy’s hash follows the one recipe', async () => {
  assert.equal(
    await policyTextHash({ title: 'Refunds', body: 'Ask within 14 days.' }),
    '99ae8a76dff2e3fd408d1f1979cb623c79d03154191841ee88658a597cb21403'
  );
});

test('an origin is written whole or not at all, once, and never changes', async () => {
  const origin: OrderOrigin = originOf(given(), new Date('2026-12-25'));
  const keep = (
    orderId: string,
    more: Partial<OrderOrigin> = {},
    sellerId: string | null = 's'.repeat(64)
  ) =>
    recordOrderOrigin(env, {
      orderId,
      sellerId,
      origin: { ...origin, ...more },
    });
  const both = await Promise.all([keep('o1'), keep('o1', { version: 4 })]);
  assert.deepEqual([...both].sort(), [false, true]);
  await assert.rejects(keep('o2', {}, null), /no seller/);
  await assert.rejects(keep('o2', { terms: null }), /terms/);
  await assert.rejects(keep('o2', { siteId: 'nobody' }), /no site/);
  // Ids from outside have no fixed shape, but a length.
  await assert.rejects(keep('o'.repeat(65)));
  await assert.rejects(keep(''));
  assert.equal(await originRow('o2'), null);
  assert.equal(await keep('o'.repeat(64)), true);
  for (const sql of [
    `UPDATE order_origins SET source = 'repair'`,
    'DELETE FROM order_origins',
  ])
    await assert.rejects(sellingDb(env).prepare(sql).run(), /insert-only/);
});

test('two sellers of one site: each order names the one who sold it', async () => {
  const origin = originOf(given(), new Date('2026-12-25'));
  await setSeller(env.DB, siteId, 'seller-old');
  await recordOrderOrigin(env, {
    orderId: 'p1',
    sellerId: 'seller-old',
    origin,
  });
  await setSeller(env.DB, siteId, 'seller-new');
  await recordOrderOrigin(env, {
    orderId: 'p2',
    sellerId: 'seller-new',
    origin,
  });
  assert.equal((await originRow('p1'))?.seller_id, 'seller-old');
  assert.equal((await originRow('p2'))?.seller_id, 'seller-new');
});

const service = (tiers: [amount: number, depositBps?: number][]) =>
  ({
    days: 7,
    questions: [],
    tiers: tiers.map(([amount, depositBps], at) => ({
      variantId: `v${at}`,
      priceId: `p${at}`,
      name: `Package ${at}`,
      amount,
      ...(depositBps ? { depositBps } : {}),
    })),
  }) as unknown as ServiceTerms;

test('changed words of a box need a new version', async () => {
  // Raise the version beside the words when one of these changes.
  assert.deepEqual(
    [NEWS_WORDING_VERSION, newsText()],
    ['1', 'Email me news from {seller}. I can stop it any time.']
  );
  assert.deepEqual(
    [
      CARD_WORDING_VERSION,
      cardText(service([[4000, 5000]])),
      cardText(service([[4000, 5000], [9000]])),
      cardText(
        service([
          [4000, 5000],
          [9000, 5000],
        ])
      ),
    ],
    [
      '1',
      'I agree that my card is kept and charged the last {later}, once, when {seller} says my order is ready.',
      'If my package takes a deposit, I agree that my card is kept and charged the rest of the price, once, when {seller} says my order is ready.',
      'I agree that my card is kept and charged the rest of the price, once, when {seller} says my order is ready.',
    ]
  );
  assert.throws(() => cardText(service([[4000]])));
});

test('a yes keeps the hash of its words once there is a place for it', async () => {
  const yes = (orderId: string) =>
    recordBuyerConsent(env, {
      orderId,
      siteId,
      sellerId: 'seller-new',
      blockId: 'b2',
      itemId: 'i1',
      kind: 'seller-news',
      wordingVersion: '1',
      text: newsText(),
    });
  const row = (orderId: string) =>
    sellingDb(env)
      .prepare('SELECT * FROM buyer_consents WHERE order_id = ?1')
      .bind(orderId)
      .first<Record<string, unknown>>();
  assert.equal(await yes('y1'), true);
  assert.equal('text_hash' in (await row('y1'))!, false);
  await addSellerColumn(sellingDb(env));
  assert.equal(await yes('y2'), true);
  assert.equal(await yes('y2'), false);
  const kept = await row('y2');
  assert.equal(kept?.text_hash, await legalTextHash(newsText()));
  assert.equal(kept?.seller_id, 'seller-new');
});
