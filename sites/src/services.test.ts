// Custom work on a live page (#348), against a local D1 with the app's real
// migrations and a stand-in renderer that answers with what it was given.
// Every price and name here is made up. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import '../../src/test/load-ui.ts';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from '../../src/lib/db.ts';
import {
  serviceText,
  type ServiceTerms,
} from '../../src/lib/selling/services.ts';
import { starterBlocks } from '../../src/lib/starter.ts';
import { migratedD1 } from '../../src/test/d1.ts';
import { type Renderer, serve, type SitesEnv } from './serve.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-services-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let env: SitesEnv;

const ITEM_ID = '64b0000000000000000000a1';
const TERMS: ServiceTerms = {
  days: 7,
  tiers: [
    {
      variantId: 'small',
      priceId: 'p1',
      name: 'Small',
      amount: 4000,
      depositBps: 5000,
    },
    {
      variantId: 'large',
      priceId: 'p2',
      name: 'Large',
      amount: 9000,
      depositBps: 5000,
    },
  ],
  questions: [
    {
      key: 'brief',
      label: 'What do you need?',
      kind: 'longText',
      required: true,
    },
  ],
};

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  env = {
    DB: proxy.env.DB,
    BUILD_ID: 'test',
    SELLING: 'on',
    BUILDBASE_API_TOKEN: 'org1:secret',
    BUILDBASE_SERVER_URL: 'https://bb.test',
    CHECKOUT_HOSTS: 'checkout.stripe.com',
    BUY_ITEM_CACHE_SECONDS: '0',
  };
  await env.DB.prepare(
    `UPDATE ops_flags SET value = 1 WHERE name = 'selling'`
  ).run();
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

/** What a page was drawn with, as JSON. */
const renderer = {
  page: ({ sales }: { sales?: unknown }) => JSON.stringify({ sales }),
  buy: ({ view }: { view: unknown }) => JSON.stringify(view),
  missing: ({ why }: { why: string }) => JSON.stringify({ missing: why }),
} as unknown as Renderer;

/** A live page with a Service on sale at `terms`. */
async function serviceSite(handle: string, terms = TERMS) {
  const store = siteStore(env.DB, { workspaceId: `ws-${handle}` });
  const site = await store.create(handle, [
    ...starterBlocks(handle),
    {
      type: 'service-card',
      props: {
        title: 'A made-up portrait',
        sell: { itemId: ITEM_ID, variantId: 'small', priceId: 'p1' },
      },
    },
  ]);
  assert.ok(site);
  const row = await env.DB.prepare(
    `SELECT b.id FROM blocks b JOIN pages p ON p.id = b.page_id
     WHERE p.site_id = ?1 AND b.type = 'service-card'`
  )
    .bind(site.id)
    .first<{ id: string }>();
  assert.ok(row);
  const confirmation = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO sale_confirmations (id, site_id, block_id, item_id,
       variant_id, price_id, amount, currency, type_key, fee_rule_hash,
       terms_version, user_id, service)
       VALUES (?1, ?2, ?3, ?4, 'small', 'p1', 4000, 'usd', 'service',
       ?5, 't1', 'user-1', ?6)`
    ).bind(
      confirmation,
      site.id,
      row.id,
      ITEM_ID,
      'a'.repeat(64),
      serviceText(terms)
    ),
    env.DB.prepare(
      'UPDATE sites SET selling_allowed = 1, legal = ?2 WHERE id = ?1'
    ).bind(
      site.id,
      JSON.stringify({
        terms: 'https://sam.example/terms',
        refund: 'https://sam.example/refund',
      })
    ),
  ]);
  assert.equal(
    await store.publish(site.id, 'user-1', null, undefined, [confirmation]),
    1
  );
  return { site, blockId: row.id };
}

const drawn = async (response: Response) =>
  JSON.parse(await response.text()) as Record<string, unknown>;

test('the live page draws a service as its press confirmed it', async () => {
  const { blockId } = await serviceSite('service-live');
  const page = await drawn(
    await serve(
      new Request('https://service-live.levuche.page/'),
      env,
      renderer
    )
  );
  assert.deepEqual((page.sales as Record<string, unknown>)[blockId], {
    amount: 4000,
    currency: 'usd',
    buyHref: `/buy/${blockId}`,
    service: TERMS,
  });
});
