// Every order keeps where it came from (order_origins): bought on /buy with
// each kind of product, against the stand-in Buildbase's own routes and a
// local D1. Every id, name, email and amount here is made up.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';

import '../../src/test/load-ui.ts';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { createSelling, STAND_IN_ORG } from '../../e2e/stand-in-selling.mjs';
import { siteStore } from '../../src/lib/db.ts';
import type { PolicyKind } from '../../src/lib/policies.ts';
import { policyStore } from '../../src/lib/policy-store.ts';
import { readBuyItem } from '../../src/lib/selling/buy.ts';
import { newCallTimes } from '../../src/lib/selling/calls.ts';
import { BUYING_TERMS_VERSIONS } from '../../src/lib/selling/decisions.ts';
import { versionInEffect } from '../../src/lib/selling/current.ts';
import { orderMailFrom } from '../../src/lib/selling/mail-from.ts';
import { policyTextHash } from '../../src/lib/selling/order-origins.ts';
import {
  answerField,
  PACKAGE_FIELD,
} from '../../src/lib/selling/service-buy.ts';
import { serviceText } from '../../src/lib/selling/services.ts';
import { newNonce, NONCE_FIELD } from '../../src/lib/selling/buy-nonce.ts';
import { starterBlocks } from '../../src/lib/starter.ts';
import { migratedD1 } from '../../src/test/d1.ts';
import { groupedD1 } from '../../src/test/selling-groups.ts';
import { forgetBuyReads } from './buy.ts';
import { type Renderer, serve, type SitesEnv } from './serve.ts';

const API_TOKEN = `${STAND_IN_ORG}:e2e-not-a-key`;
const dir = mkdtempSync(join(tmpdir(), 'levuche-origins-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let env: SitesEnv;
let selling: ReturnType<typeof createSelling>;
const realFetch = globalThis.fetch;
/** The checkouts asked for, and an answer to give in place of a new order. */
let checkouts: Record<string, unknown>[] = [];
let again: unknown = null;

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  env = {
    DB: groupedD1(proxy.env.DB),
    BUILD_ID: 'test',
    SELLING: 'on',
    BUYER_EMAILS: 'on',
    BUILDBASE_API_TOKEN: API_TOKEN,
    BUILDBASE_SERVER_URL: 'https://bb.test',
    CHECKOUT_HOSTS: 'localhost',
    BUY_ITEM_CACHE_SECONDS: '0',
  };
  await env.DB.prepare(
    `UPDATE ops_flags SET value = 1 WHERE name = 'selling'`
  ).run();
  selling = createSelling({ apiToken: API_TOKEN, newer: true });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const body = JSON.parse(String(init?.body ?? '{}'));
    const checkout = url.pathname.endsWith('/checkout');
    if (checkout) {
      checkouts.push({ ...body });
      if (again) return Response.json(again);
    }
    const answer = await selling.route(init?.method ?? 'GET', url.pathname, {
      headers: Object.fromEntries(new Headers(init?.headers)),
      query: url.searchParams,
      body: async () => body,
    });
    return Response.json(answer?.body ?? {}, { status: answer?.status ?? 404 });
  }) as typeof fetch;
});

beforeEach(() => {
  checkouts = [];
  again = null;
  forgetBuyReads();
});

after(async () => {
  globalThis.fetch = realFetch;
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const renderer = {
  buy: ({ view }: { view: unknown }) => JSON.stringify(view),
  missing: ({ why }: { why: string }) => JSON.stringify({ missing: why }),
} as unknown as Renderer;

const TIP = { minimum: 300, suggested: 500, maximum: 5000 };

const KINDS = {
  download: {
    block: 'featured-pack',
    item: { typeKey: 'download', amount: 1200 },
  },
  tip: {
    block: 'tip-jar',
    item: { typeKey: 'tip', content: 'message', pwyw: TIP },
  },
  call: {
    block: 'booking-card',
    item: {
      typeKey: 'call',
      content: 'link',
      amount: 2500,
      booking: {
        ...newCallTimes('Europe/London'),
        weekly: Object.fromEntries(
          ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => [
            day,
            [{ from: '09:00', to: '17:00' }],
          ])
        ),
      },
    },
  },
  deposit: {
    block: 'service-card',
    item: {
      typeKey: 'service',
      content: 'manual',
      service: { days: 7, tiers: [{ amount: 4000, deposit: 5000 }] },
    },
  },
  free: {
    block: 'lead-magnet',
    item: { typeKey: 'free-download', amount: 0 },
  },
} as const;
type Kind = keyof typeof KINDS;

/**
 * A site in Hindi whose second page sells one thing, with its own Terms and
 * Refund policy, published once.
 */
async function sellingSite(handle: string, kind: Kind) {
  const workspaceId = `ws-${handle}`;
  const { block, item: given } = KINDS[kind];
  const ask = async (path: string, body: unknown) =>
    (await selling.route('POST', path, { body: async () => body }))!.body;
  await ask('/e2e/seller', { workspaceId, state: 'ready' });
  const { id: itemId, item } = await ask('/e2e/item', {
    workspaceId,
    title: 'A made-up thing',
    ...given,
  });
  const [variant] = item.variants;
  const [price] = variant.prices;
  const store = siteStore(env.DB, { workspaceId });
  const site = await store.create(handle, [
    ...starterBlocks(handle),
    {
      type: block,
      props: {
        title: 'A made-up thing',
        sell: { itemId, variantId: variant.id, priceId: price.id },
      },
    },
  ]);
  assert.ok(site);
  await store.setTheme(site.id, { language: 'hi' });
  const row = await env.DB.prepare(
    `SELECT b.id FROM blocks b JOIN pages p ON p.id = b.page_id
     WHERE p.site_id = ?1 AND b.type = ?2`
  )
    .bind(site.id, block)
    .first<{ id: string }>();
  assert.ok(row);
  const policies = policyStore(env.DB, { workspaceId });
  const made: Record<string, string> = {};
  for (const [kind, title] of [
    ['terms', 'Terms'],
    ['refund', 'Refund policy'],
  ] as [PolicyKind, string][]) {
    const one = await policies.create(site.id, kind, {
      title,
      description: 'Made up',
      slug: kind,
      body: `<p>${title} of ${handle}.</p>`,
    });
    assert.ok(one && typeof one === 'object');
    await policies.publish(site.id, one.id, { note: null, by: 'user-1' });
    made[kind] = one.id;
  }
  const { service } = readBuyItem(item, variant.id)!.live;
  const pressId = crypto.randomUUID();
  const pageId = `second-${handle}`;
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO pages (id, site_id, path, title, position)
       VALUES (?1, ?2, 'shop', 'Shop', 1)`
    ).bind(pageId, site.id),
    env.DB.prepare('UPDATE blocks SET page_id = ?2 WHERE id = ?1').bind(
      row.id,
      pageId
    ),
    env.DB.prepare(
      `INSERT INTO sale_confirmations (id, site_id, block_id, item_id,
       variant_id, price_id, amount, currency, type_key, fee_rule_hash,
       terms_version, user_id, price_mode, minimum, suggested, maximum,
       minutes, service)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'usd', ?8, ?9, 't1', 'user-1',
        ?10, ?11, ?12, ?13, ?14, ?15)`
    ).bind(
      pressId,
      site.id,
      row.id,
      itemId,
      variant.id,
      price.id,
      kind === 'tip' ? TIP.minimum : (price.amount ?? 0),
      given.typeKey,
      'a'.repeat(64),
      kind === 'tip' ? 'pwyw' : 'fixed',
      ...(kind === 'tip'
        ? [TIP.minimum, TIP.suggested, TIP.maximum]
        : [null, null, null]),
      kind === 'call' ? 30 : null,
      service ? serviceText(service) : null
    ),
    env.DB.prepare('UPDATE sites SET selling_allowed = 1 WHERE id = ?1').bind(
      site.id
    ),
  ]);
  const version = await store.publish(site.id, 'user-1', null, undefined, [
    pressId,
  ]);
  assert.ok(version);
  return {
    at: `https://${handle}.levuche.page/buy/${row.id}`,
    siteId: site.id,
    workspaceId,
    blockId: row.id,
    pageId,
    pressId,
    itemId: itemId as string,
    variantId: variant.id as string,
    sellerId: item.seller.id as string,
    service,
    made,
    version,
  };
}
type Selling = Awaited<ReturnType<typeof sellingSite>>;

const visit = (url: string, init: RequestInit, workerEnv: SitesEnv) => {
  const request = new Request(url, init);
  Object.defineProperty(request, 'cf', { value: { country: 'US' } });
  return serve(request, workerEnv, renderer);
};

const press = async (
  at: string,
  fields: Record<string, string> = {},
  workerEnv = env
) =>
  visit(
    at,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: new URL(at).origin,
        'CF-Connecting-IP': '203.0.113.9',
      },
      body: new URLSearchParams({
        [NONCE_FIELD]: await newNonce(API_TOKEN),
        name: 'Ana',
        email: 'ana@example.com',
        ...fields,
      }).toString(),
    },
    workerEnv
  );

/** What a buyer sends for each kind. */
async function fieldsFor(
  kind: Kind,
  site: Selling
): Promise<Record<string, string>> {
  if (kind === 'tip') return { amount: '5', 'q.message': 'Thank you!' };
  if (kind === 'call') {
    const view = (await (await visit(site.at, {}, env)).json()) as {
      call: { pick: { slots: { start: string }[] } };
    };
    return { slot: view.call.pick.slots[0].start };
  }
  if (kind === 'deposit')
    return {
      [PACKAGE_FIELD]: site.variantId,
      euConsent: 'yes',
      ...Object.fromEntries(
        site.service!.questions.map((one) => [answerField(one.key), 'A cat'])
      ),
    };
  return {};
}

const rows = async (table: string, siteId: string) =>
  (
    await env.DB.prepare(`SELECT * FROM ${table} WHERE site_id = ?1`)
      .bind(siteId)
      .all<Record<string, unknown>>()
  ).results;

const ordersOf = async (workspaceId: string) =>
  (
    (await selling.route('GET', '/e2e/calls', {
      query: new URLSearchParams({ workspaceId }),
    }))!.body as { kind: string; orderId: string | null }[]
  )
    .filter((one) => one.kind === 'checkout')
    .map((one) => one.orderId);

/** The errors logged while `run` runs. */
async function logged(run: () => Promise<void>) {
  const real = console.error;
  const lines: string[] = [];
  console.error = (...args: unknown[]) => void lines.push(args.join(' '));
  try {
    await run();
  } finally {
    console.error = real;
  }
  return lines;
}

for (const kind of Object.keys(KINDS) as Kind[])
  test(`an order of a ${kind} keeps its page, version, texts, language and seller`, async () => {
    const site = await sellingSite(`origin-${kind}`, kind);
    const answer = await press(site.at, await fieldsFor(kind, site));
    assert.equal(answer.status, 303);
    // The free one is answered by email, before any page of its order.
    if (kind === 'free')
      assert.equal(answer.headers.get('Location'), `${site.at}?claimed=1`);
    // Off until Buildbase takes it: it refuses a checkout with it today.
    assert.equal('metadata' in checkouts[0], false);
    const [orderId] = await ordersOf(site.workspaceId);
    const [row, ...more] = await rows('order_origins', site.siteId);
    assert.equal(more.length, 0);
    const { policies, created_at: at, ...rest } = row;
    const terms = versionInEffect(BUYING_TERMS_VERSIONS)!;
    assert.deepEqual(rest, {
      order_id: orderId,
      seller_id: site.sellerId,
      site_id: site.siteId,
      workspace_id: site.workspaceId,
      site_version: site.version,
      page_id: site.pageId,
      block_id: site.blockId,
      item_id: site.itemId,
      type_key: KINDS[kind].item.typeKey,
      confirmation_id: site.pressId,
      buyer_terms_version: terms.version,
      buyer_terms_hash: terms.textHash,
      locale: 'hi',
      source: 'buy',
    });
    assert.match(String(at), /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    const { results: versions } = await env.DB.prepare(
      `SELECT v.id, v.policy_id, v.title, v.body FROM policy_versions v
       JOIN policies p ON p.id = v.policy_id WHERE p.site_id = ?1`
    )
      .bind(site.siteId)
      .all<Record<'id' | 'policy_id' | 'title' | 'body', string>>();
    const shown = JSON.parse(String(policies)) as { kind: string }[];
    assert.deepEqual(shown.map((one) => one.kind).sort(), ['refund', 'terms']);
    for (const one of shown) {
      const text = versions.find((v) => v.policy_id === site.made[one.kind])!;
      assert.deepEqual(one, {
        kind: one.kind,
        policyId: site.made[one.kind],
        versionId: text.id,
        number: 1,
        hash: await policyTextHash(text),
      });
    }
    // Nothing of the buyer's, and the site now knows who sells on it.
    assert.doesNotMatch(JSON.stringify(row), /ana@|203\.0\.113/);
    const [kept] = (
      await env.DB.prepare(
        'SELECT seller_ref AS seller FROM sites WHERE id = ?1'
      )
        .bind(site.siteId)
        .all<{ seller: string }>()
    ).results;
    assert.equal(kept.seller, site.sellerId);
  });

test('a press sent twice makes one row, which stays as it was', async () => {
  const site = await sellingSite('origin-twice', 'download');
  const sale = {
    order: { _id: 'x'.repeat(64), seller: { id: site.sellerId } },
    url: 'http://localhost/item-checkout',
    token: 'made-up-token',
  };
  again = sale;
  const both = await Promise.all([press(site.at), press(site.at)]);
  assert.deepEqual(
    both.map((one) => one.status),
    [303, 303]
  );
  const [row, ...more] = await rows('order_origins', site.siteId);
  assert.equal(more.length, 0);
  assert.equal(row.order_id, 'x'.repeat(64));
  assert.equal((await press(site.at)).status, 303);
  assert.deepEqual(await rows('order_origins', site.siteId), [row]);
});

test('a row that can’t be written never stops the buyer, and the order still says it all', async () => {
  const site = await sellingSite('origin-down', 'tip');
  const DB = new Proxy(env.DB, {
    get(target, key) {
      const value = Reflect.get(target, key) as unknown;
      if (key === 'prepare')
        return (sql: string) => {
          if (/INTO (order_origins|buyer_consents|tip_messages)/.test(sql))
            throw new TypeError('down');
          return target.prepare(sql);
        };
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  const fields = { ...(await fieldsFor('tip', site)), newsConsent: 'yes' };
  const lines = await logged(async () => {
    const answer = await press(site.at, fields, {
      ...env,
      DB,
      ORDER_METADATA: 'on',
    });
    assert.equal(answer.status, 303);
    assert.match(answer.headers.get('Location') ?? '', /^https?:\/\/localhost/);
  });
  assert.equal(lines.length, 3);
  assert.equal(lines[0], "An order's origin was not kept (TypeError)");
  assert.ok(lines.every((line) => !/ana|Thank you/i.test(line)));
  assert.deepEqual(await rows('order_origins', site.siteId), []);
  assert.deepEqual(checkouts[0].metadata, {
    lv_site: site.siteId,
    lv_version: String(site.version),
    lv_page: site.pageId,
    lv_block: site.blockId,
    lv_press: site.pressId,
    lv_locale: 'hi',
    lv_terms: versionInEffect(BUYING_TERMS_VERSIONS)!.version,
    lv_news: '1',
  });
});

test('an order nobody can name the seller of is sold without a row', async () => {
  const site = await sellingSite('origin-nobody', 'download');
  again = {
    order: { _id: 'b'.repeat(24) },
    url: 'http://localhost/item-checkout',
    token: 'made-up-token',
  };
  // Neither the site, the order nor the item says who sells.
  const route = selling.route;
  selling.route = async (...given: Parameters<typeof route>) => {
    const answer = await route(...given);
    if (/\/public\/items\/[^/]+$/.test(given[1]) && answer?.body?.seller)
      return {
        ...answer,
        body: { ...answer.body, seller: { ...answer.body.seller, id: null } },
      };
    return answer;
  };
  try {
    const lines = await logged(async () => {
      assert.equal((await press(site.at)).status, 303);
    });
    assert.deepEqual(lines, ["An order's origin was not kept (Error)"]);
    assert.deepEqual(await rows('order_origins', site.siteId), []);
  } finally {
    selling.route = route;
  }
});

test('an order’s emails are the seller’s only where it is switched on', async () => {
  const site = await sellingSite('origin-mail', 'download');
  const legal = JSON.stringify({
    contact: { email: 'ana@example.com', address: '1 Test Street' },
  });
  for (const [setting, sent] of [
    [undefined, false],
    ['yes', false],
    ['on', true],
  ] as const) {
    checkouts = [];
    const answer = await press(
      site.at,
      {},
      { ...env, MAIL_FROM_SELLER: setting }
    );
    assert.equal(answer.status, 303);
    assert.equal('mailFrom' in checkouts[0], sent, String(setting));
  }
  const mail = checkouts[0].mailFrom as Record<string, string>;
  assert.match(mail.fromName, /^\S.* via Levuche$/);
  // This page was published with no contact email, so no reply address.
  assert.deepEqual(Object.keys(mail), ['fromName']);
  assert.deepEqual(orderMailFrom(' Ana ', JSON.parse(legal)), {
    fromName: 'Ana via Levuche',
    replyTo: 'ana@example.com',
  });
  assert.equal(orderMailFrom(' ', JSON.parse(legal)), null);
  assert.ok(orderMailFrom('A'.repeat(500), {})!.fromName.length <= 200);
});

test('metadata goes only where it is switched on, and says no yes that wasn’t given', async () => {
  const site = await sellingSite('origin-meta', 'download');
  for (const [setting, sent] of [
    [undefined, false],
    ['yes', false],
    ['on', true],
  ] as const) {
    checkouts = [];
    await press(site.at, {}, { ...env, ORDER_METADATA: setting });
    assert.equal('metadata' in checkouts[0], sent, String(setting));
  }
  const metadata = checkouts[0].metadata as Record<string, string>;
  assert.equal('lv_news' in metadata, false);
  // What Buildbase takes: ten short texts at most.
  assert.ok(Object.keys(metadata).length <= 10);
  for (const [key, value] of Object.entries(metadata)) {
    assert.match(key, /^[a-z][a-z0-9_]{0,39}$/);
    assert.ok(value.length > 0 && value.length <= 200, key);
  }
});
