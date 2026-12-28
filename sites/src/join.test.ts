// Joining a membership on /buy (#382), against a local D1 with the app's
// real migrations and stand-ins for Buildbase and the renderer. Every
// name, address and price here is made up. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import '../../src/test/load-ui.ts';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from '../../src/lib/db.ts';
import { newNonce, NONCE_FIELD } from '../../src/lib/selling/buy-nonce.ts';
import {
  membershipText,
  type MembershipTerms,
} from '../../src/lib/selling/memberships.ts';
import { seenOf } from '../../src/lib/selling/membership-buy.ts';
import { starterBlocks } from '../../src/lib/starter.ts';
import { migratedD1 } from '../../src/test/d1.ts';
import { groupedD1 } from '../../src/test/selling-groups.ts';
import type { BuyView } from './buy.ts';
import { type Renderer, serve, type SitesEnv } from './serve.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-join-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let env: SitesEnv;

const ITEM_ID = '64b0000000000000000000b1';
/** Each checkout makes an order of its own. */
const orderId = () => (0xf00 + ++made).toString(16).padStart(24, '0');
let made = 0;
const price = (n: number, amount: number) => ({
  variantId: `v${n}`,
  priceId: `p${n}`,
  amount,
});
const TERMS: MembershipTerms = {
  trialDays: 7,
  tiers: [
    {
      id: 'fan',
      name: 'Fan',
      perks: ['A post a week'],
      month: price(1, 500),
      year: price(2, 5000),
    },
    { id: 'friend', name: 'Friend', perks: [], month: price(3, 1500) },
  ],
};
const ONE: MembershipTerms = {
  trialDays: 0,
  tiers: [{ id: 'fan', name: 'Fan', perks: [], month: price(1, 500) }],
};

/** What Buildbase has: the item's terms, and this email's memberships. */
let selling: MembershipTerms;
let had: { status: string; trialDays?: number; more?: object }[];
let ordersStatus: number;
let checkouts: Record<string, unknown>[];
const real = globalThis.fetch;

const variantsOf = (terms: MembershipTerms) =>
  terms.tiers.flatMap((tier) =>
    (['month', 'year'] as const).flatMap((period) => {
      const one = tier[period];
      return one
        ? [
            {
              id: one.variantId,
              optionValues: { tier: tier.id, period },
              terms: tier.perks.join('\n'),
              prices: [
                {
                  id: one.priceId,
                  mode: 'fixed',
                  amount: one.amount,
                  currency: 'usd',
                  recurring: {
                    interval: period,
                    intervalCount: 1,
                    ...(terms.trialDays ? { trialDays: terms.trialDays } : {}),
                  },
                },
              ],
            },
          ]
        : [];
    })
  );

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  env = {
    DB: groupedD1(proxy.env.DB),
    BUILD_ID: 'test',
    SELLING: 'on',
    BUILDBASE_API_TOKEN: 'org1:secret',
    BUILDBASE_SERVER_URL: 'https://bb.test',
    CHECKOUT_HOSTS: 'checkout.stripe.com',
    BUY_ITEM_CACHE_SECONDS: '0',
    MEMBERSHIP_EXTRAS: 'on',
    BUYER_ACCOUNTS: 'on',
    BUYER_ACCESS_SECRET: 'a-made-up-secret-of-32-characters!',
  };
  await env.DB.prepare(
    `UPDATE ops_flags SET value = 1 WHERE name = 'selling'`
  ).run();
});
after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  selling = TERMS;
  had = [];
  ordersStatus = 200;
  checkouts = [];
  env.MEMBERSHIP_EXTRAS = 'on';
  env.BUYER_ACCOUNTS = 'on';
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const json = (status: number, value: unknown) =>
      Response.json(value, { status });
    if (url.pathname.endsWith('/token/exchange'))
      return json(200, { sessionId: 's1', expiresIn: 3600 });
    if (url.pathname.endsWith('/checkout')) {
      checkouts.push(JSON.parse(String(init?.body)));
      return json(200, {
        order: { _id: orderId() },
        url: 'https://checkout.stripe.com/c/pay/cs_test_1',
        token: 'made-up-order-token',
      });
    }
    if (url.pathname === `/api/v1/public/items/${ITEM_ID}`)
      return json(200, {
        _id: ITEM_ID,
        title: 'Fan club',
        typeKey: 'membership',
        status: 'published',
        seller: {
          subject: { type: 'workspace', id: 'ws' },
          displayName: 'Sam',
        },
        options: [
          {
            id: 'tier',
            values: selling.tiers.map(({ id, name }) => ({ id, label: name })),
          },
        ],
        variants: variantsOf(selling),
      });
    const seller = { subject: { type: 'workspace', id: 'ws' } };
    const orderOf = (n: number) => (0xa0 + n).toString(16).padStart(24, '0');
    if (url.pathname.endsWith('/buyers/orders'))
      return json(ordersStatus, {
        docs: had.map((_, n) => ({
          _id: orderOf(n),
          token: 'made-up-token',
          seller,
          lines: [{ typeKey: 'membership' }],
        })),
        total: had.length,
        page: 1,
        limit: 100,
      });
    const n = had.findIndex((_, i) => url.pathname.endsWith(orderOf(i)));
    if (n < 0) return json(404, {});
    const { status, trialDays, more } = had[n];
    return json(200, {
      order: { _id: orderOf(n), seller },
      holdings: [],
      subscription: {
        _id: (0xb0 + n).toString(16).padStart(24, '0'),
        itemId: ITEM_ID,
        variantId: 'v1',
        currency: 'usd',
        amount: 500,
        status,
        recurring: { interval: 'month', ...(trialDays ? { trialDays } : {}) },
        ...more,
      },
    });
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = real;
});

const renderer = {
  buy: ({ view }: { view: unknown }) => JSON.stringify(view),
  page: ({ sales }: { sales?: unknown }) => JSON.stringify({ sales }),
  missing: ({ why }: { why: string }) => JSON.stringify({ missing: why }),
} as unknown as Renderer;

async function live(handle: string, terms = TERMS) {
  selling = terms;
  const sell = { itemId: ITEM_ID, variantId: 'v1', priceId: 'p1' };
  const store = siteStore(env.DB, { workspaceId: `ws-${handle}` });
  const site = await store.create(handle, [
    ...starterBlocks(handle),
    { type: 'pricing-table', props: { sell } },
  ]);
  assert.ok(site);
  const row = await env.DB.prepare(
    `SELECT b.id FROM blocks b JOIN pages p ON p.id = b.page_id
     WHERE p.site_id = ?1 AND b.type = 'pricing-table'`
  )
    .bind(site.id)
    .first<{ id: string }>();
  assert.ok(row);
  const confirmation = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO sale_confirmations (id, site_id, block_id, item_id,
       variant_id, price_id, amount, currency, type_key, fee_rule_hash,
       terms_version, user_id, membership)
       VALUES (?1, ?2, ?3, ?4, 'v1', 'p1', 500, 'usd', 'membership',
       ?5, 't1', 'user-1', ?6)`
    ).bind(
      confirmation,
      site.id,
      row.id,
      ITEM_ID,
      'a'.repeat(64),
      membershipText(terms)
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
  return {
    siteId: site.id,
    at: `https://${handle}.levuche.page/buy/${row.id}`,
  };
}

const visit = (address: string, init: RequestInit = {}) => {
  const request = new Request(address, init);
  Object.defineProperty(request, 'cf', { value: { country: 'US' } });
  return serve(request, env, renderer);
};
const BUYER = { name: 'Asha', email: 'asha@example.com', euConsent: 'yes' };
const press = async (address: string, fields: Record<string, string>) =>
  visit(address, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Origin: new URL(address).origin,
      'CF-Connecting-IP': '203.0.113.9',
    },
    body: new URLSearchParams({
      [NONCE_FIELD]: await newNonce('org1:secret'),
      // What the form was drawn with.
      'terms-seen': seenOf(selling, 'usd', fields['no-trial'] === 'yes'),
      ...fields,
    }).toString(),
  });
const view = async (response: Response) =>
  JSON.parse(await response.text()) as BuyView;
const yeses = async (siteId: string) =>
  (
    await env.DB.prepare(
      `SELECT kind, wording_version AS version, order_id AS orderId
       FROM buyer_consents WHERE site_id = ?1`
    )
      .bind(siteId)
      .all()
  ).results.map((one) => ({ ...one }));

test('the live page has every tier the press confirmed', async () => {
  const { at } = await live('join-live');
  const answer = await visit(new URL('/', at).href);
  const { sales } = JSON.parse(await answer.text());
  const blockId = at.split('/').at(-1)!;
  assert.deepEqual(sales[blockId].membership, TERMS);
  assert.equal(sales[blockId].buyHref, `/buy/${blockId}`);
});

test('the page asks which tier and how often, and says how it renews', async () => {
  const { at } = await live('join-page');
  const page = await view(await visit(`${at}?plan=v2`));
  assert.equal(page.state, 'open');
  assert.equal(page.priceLine, 'From $5 a month');
  assert.deepEqual(page.membership?.choices?.options, [
    { value: 'v1', name: 'Fan, by the month', price: '$5 a month' },
    { value: 'v2', name: 'Fan, by the year', price: '$50 a year' },
    { value: 'v3', name: 'Friend, by the month', price: '$15 a month' },
  ]);
  // The plan its Join link was on.
  assert.equal(page.membership.choices.selected, 'v2');
  assert.match(page.membership.line, /nothing today.*after 7 free days/);
  assert.match(page.membership.line, /Cancel any time/);
  assert.match(page.membership.agree, /^I agree to pay Sam the price I pick/);
  // A plan that isn't sold is no plan.
  const other = await view(await visit(`${at}?plan=v9`));
  assert.equal(other.membership?.choices?.selected, undefined);
});

test('with one tier there is nothing to pick, and the box says its price', async () => {
  const { at } = await live('join-one', ONE);
  const page = await view(await visit(at));
  assert.equal(page.membership?.choices, undefined);
  assert.equal(
    page.membership?.agree,
    'I agree to pay Sam $5 a month, plus any tax, until I cancel. My card is charged each time.'
  );
  assert.equal((await press(at, BUYER)).status, 303);
  assert.equal(checkouts[0].variantId, 'v1');
});

test('nothing starts without a plan and their yes', async () => {
  const { at, siteId } = await live('join-yes');
  const answer = await press(at, { name: 'Asha', email: 'asha@example.com' });
  assert.equal(answer.status, 422);
  assert.deepEqual((await view(answer)).invalid?.membership, {
    variant: true,
    agree: true,
  });
  assert.equal(checkouts.length, 0);
  assert.deepEqual(await yeses(siteId), []);
});

test('joining asks Buildbase for the plan picked, and keeps their yes', async () => {
  const { at, siteId } = await live('join-press');
  const sent = await press(at, {
    ...BUYER,
    variant: 'v2',
    // Never read from the form.
    amount: '1',
    priceId: 'cheap',
    trialDays: '30',
  });
  assert.equal(sent.status, 303);
  assert.equal(
    sent.headers.get('Location'),
    'https://checkout.stripe.com/c/pay/cs_test_1'
  );
  const [asked] = checkouts;
  assert.equal(asked.variantId, 'v2');
  assert.equal(asked.priceId, 'p2');
  assert.equal(asked.amount, 5000);
  assert.equal(asked.quantity, 1);
  assert.equal('skipTrial' in asked, false);
  assert.deepEqual(await yeses(siteId), [
    {
      kind: 'renews',
      version: '1',
      orderId: (0xf00 + made).toString(16).padStart(24, '0'),
    },
  ]);
});

test('a member doesn’t join twice; someone who left can come back', async () => {
  const { at } = await live('join-twice', ONE);
  for (const status of ['active', 'trialing', 'past_due']) {
    had = [{ status: 'ended' }, { status }];
    const answer = await press(at, BUYER);
    assert.equal(answer.status, 409, status);
    assert.equal((await view(answer)).state, 'already-member');
  }
  // Cancelled, with time left: they keep it from their purchases instead.
  had = [{ status: 'active', more: { cancelAtPeriodEnd: true } }];
  assert.equal((await press(at, BUYER)).status, 409);
  assert.equal(checkouts.length, 0);
  had = [{ status: 'ended' }];
  assert.equal((await press(at, BUYER)).status, 303);
});

test('nobody joins while Buildbase can’t say what they have', async () => {
  const { at } = await live('join-busy');
  ordersStatus = 503;
  const answer = await press(at, { ...BUYER, variant: 'v1' });
  assert.equal(answer.status, 503);
  assert.equal((await view(answer)).state, 'busy');
  assert.equal(checkouts.length, 0);
});

test('one free trial for each person, and they read it before they pay', async () => {
  const { at } = await live('join-trial');
  had = [{ status: 'ended', trialDays: 7 }];
  const first = await press(at, { ...BUYER, variant: 'v1' });
  assert.equal(first.status, 200);
  const page = await view(first);
  assert.equal(page.state, 'open');
  assert.equal(page.membership?.noTrial, true);
  assert.equal(page.membership?.choices?.selected, 'v1');
  assert.match(
    page.membership.line,
    /had your free trial here\. You pay today/
  );
  assert.doesNotMatch(page.membership.agree, /free/);
  assert.equal(checkouts.length, 0);
  // Their yes to paying today, as that form posts it.
  const again = { ...BUYER, variant: 'v1', 'no-trial': 'yes' };
  assert.equal((await press(at, again)).status, 303);
  assert.equal(checkouts[0].skipTrial, true);
  // Another email with that form still has its trial, and reads so first.
  had = [];
  const other = await press(at, again);
  assert.equal(other.status, 200);
  assert.equal((await view(other)).membership?.noTrial, undefined);
  assert.equal(checkouts.length, 1);
  // Until Buildbase takes it, nobody is told they pay today and then isn't
  // charged.
  env.MEMBERSHIP_EXTRAS = undefined;
  had = [{ status: 'ended', trialDays: 7 }];
  assert.equal((await press(at, { ...BUYER, variant: 'v1' })).status, 303);
  assert.equal('skipTrial' in checkouts[1], false);
});

test('a form ticked for another price or trial starts nothing', async () => {
  const { at, siteId } = await live('join-seen');
  for (const seen of [
    seenOf({ ...TERMS, trialDays: 30 }, 'usd'),
    seenOf(TERMS, 'eur'),
    '',
  ]) {
    const answer = await press(at, {
      ...BUYER,
      variant: 'v2',
      'terms-seen': seen,
    });
    assert.equal(answer.status, 422);
    const page = await view(answer);
    assert.equal(page.state, 'open');
    assert.match(page.membership!.line, /^The price or the free trial changed/);
    assert.equal(page.membership!.choices?.selected, 'v2');
  }
  assert.equal(checkouts.length, 0);
  assert.deepEqual(await yeses(siteId), []);
});

test('nobody joins where they couldn’t sign in to cancel', async () => {
  const { at } = await live('join-no-accounts');
  env.BUYER_ACCOUNTS = undefined;
  assert.equal((await view(await visit(at))).state, 'not-taking-orders');
  const answer = await press(at, { ...BUYER, variant: 'v1' });
  assert.equal((await view(answer)).state, 'not-taking-orders');
  assert.equal(checkouts.length, 0);
});

test('a tier or trial changed since the press isn’t sold', async () => {
  const { at } = await live('join-changed');
  selling = { ...TERMS, trialDays: 3 };
  assert.equal((await view(await visit(at))).state, 'not-on-sale');
  const answer = await press(at, { ...BUYER, variant: 'v1' });
  assert.equal((await view(answer)).state, 'not-on-sale');
  assert.equal(checkouts.length, 0);
});
