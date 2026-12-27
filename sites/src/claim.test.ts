// Free claims on /buy (#365): a Free download section on sale, its claim
// page, and the guards before Buildbase's free claim: the hidden field,
// our per-address limit, the short per-email limit (a hash of the email,
// never the email), a fresh read of the item, and what a claim answers
// (the owner's FREE_CLAIM_DELIVERY, email only for now). Read against a
// stand-in Buildbase (fetch is swapped while each test runs). Every id,
// name and email here is made up.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';

import '../../src/test/load-ui.ts';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from '../../src/lib/db.ts';
import { HONEYPOT_FIELD } from '../../src/lib/selling/buy.ts';
import { newNonce, NONCE_FIELD } from '../../src/lib/selling/buy-nonce.ts';
import { FREE_CLAIM_DELIVERY } from '../../src/lib/selling/decisions.ts';
import { starterBlocks } from '../../src/lib/starter.ts';
import { forgetBuyReads } from './buy.ts';
import type { RateLimit } from './forms.ts';
import { type Renderer, serve, type SitesEnv } from './serve.ts';
import { migratedD1 } from '../../src/test/d1.ts';
import { groupedD1 } from '../../src/test/selling-groups.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-claims-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let env: SitesEnv;

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  env = { DB: groupedD1(proxy.env.DB), BUILD_ID: 'test' };
  await killSwitch(true);
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

/** Draws a buy page as its view, and anything else as its kind. */
const renderer = {
  buy: ({ site, view }) => `buy ${site.handle} ${JSON.stringify(view)}`,
  page: ({ site, page, sales }) =>
    `page ${site.handle}/${page.path} sales=${JSON.stringify(sales ?? {})}`,
  missing: ({ why }) => `missing ${why}`,
} as Partial<Renderer> as Renderer;

const ITEM_ID = '0000000000000000000000f1';

const killSwitch = (on: boolean) =>
  env.DB.prepare(`UPDATE ops_flags SET value = ?1 WHERE name = 'selling'`)
    .bind(on ? 1 : 0)
    .run();

/**
 * A page with a Free download on sale: its Put on sale press kept as a
 * fixed price of 0, as sale_confirmations keeps a free claim.
 */
async function freeSite(handle: string) {
  const store = siteStore(env.DB, { workspaceId: `ws-${handle}` });
  const site = await store.create(handle, [
    ...starterBlocks(handle),
    {
      type: 'lead-magnet',
      props: {
        title: 'A made-up checklist',
        sell: { itemId: ITEM_ID, variantId: 'default', priceId: 'free' },
      },
    },
  ]);
  assert.ok(site);
  const row = await env.DB.prepare(
    `SELECT b.id FROM blocks b JOIN pages p ON p.id = b.page_id
     WHERE p.site_id = ?1 AND b.type = 'lead-magnet'`
  )
    .bind(site.id)
    .first<{ id: string }>();
  assert.ok(row);
  const confirmation = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO sale_confirmations (id, site_id, block_id, item_id,
       variant_id, price_id, amount, currency, type_key, fee_rule_hash,
       terms_version, user_id)
       VALUES (?1, ?2, ?3, ?4, 'default', 'free', 0, 'usd', 'download',
       ?5, 't1', 'user-1')`
    ).bind(confirmation, site.id, row.id, ITEM_ID, 'a'.repeat(64)),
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
  return { blockId: row.id, siteId: site.id };
}

/** Buildbase as the claim page asks it: what it answers, and every call. */
function standInBuildbase() {
  const calls: { path: string; body: unknown }[] = [];
  const now = {
    /** The item's price: free, or what the creator changed it to. */
    price: { id: 'free', currency: 'usd', mode: 'free' } as Record<
      string,
      unknown
    >,
    buyerCountries: [] as string[],
    checkout: (): { status: number; body: unknown } => ({
      status: 200,
      body: {
        order: { _id: 'o1', checkout: 'complete', paymentStatus: 'paid' },
        url: null,
        token: 'tok-made-up',
      },
    }),
  };
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ path: url.pathname, body });
    const json = (status: number, value: unknown) =>
      new Response(JSON.stringify(value), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });
    if (url.pathname === '/api/v1/public/token/exchange')
      return json(200, { sessionId: 's1', expiresIn: 3600 });
    if (url.pathname === `/api/v1/public/items/${ITEM_ID}`)
      return json(200, {
        _id: ITEM_ID,
        title: 'A made-up checklist',
        typeKey: 'download',
        status: 'published',
        seller: {
          subject: { type: 'workspace', id: 'ws' },
          displayName: 'Sam',
        },
        buyerCountries: now.buyerCountries,
        variants: [
          { id: 'default', prices: [now.price], stock: { mode: 'unlimited' } },
        ],
      });
    if (
      url.pathname === `/api/v1/server/commerce/guest/items/${ITEM_ID}/checkout`
    ) {
      const answer = now.checkout();
      return json(answer.status, answer.body);
    }
    return json(404, { code: 'NOT_FOUND' });
  }) as typeof fetch;
  return {
    calls,
    now,
    checkouts: () => calls.filter((one) => one.path.endsWith('/checkout')),
    itemReads: () => calls.filter((one) => one.path.includes('/items/')),
    restore: () => {
      globalThis.fetch = real;
      forgetBuyReads();
    },
  };
}

/** A limiter that lets `most` through per key, and keeps every key asked. */
function countingLimiter(most: number): RateLimit & { keys: string[] } {
  const counts = new Map<string, number>();
  const keys: string[] = [];
  return {
    keys,
    limit: async ({ key }: { key: string }) => {
      keys.push(key);
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return { success: count <= most };
    },
  };
}

const claimEnv = (extra: Partial<SitesEnv> = {}): SitesEnv => ({
  ...env,
  SELLING: 'on',
  BUILDBASE_API_TOKEN: 'org1:secret',
  BUILDBASE_SERVER_URL: 'https://bb.test',
  CHECKOUT_HOSTS: 'checkout.stripe.com',
  BUY_ITEM_CACHE_SECONDS: '60',
  ...extra,
});

function visit(url: string, init: RequestInit = {}, country = 'US') {
  const request = new Request(url, init);
  Object.defineProperty(request, 'cf', { value: { country } });
  return request;
}

const claim = async (
  at: string,
  fields: Record<string, string>,
  claimsEnv: SitesEnv,
  ip = '203.0.113.9',
  country = 'US'
) =>
  serve(
    visit(
      at,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Origin: new URL(at).origin,
          'CF-Connecting-IP': ip,
        },
        body: new URLSearchParams({
          [NONCE_FIELD]: await newNonce('org1:secret'),
          ...fields,
        }).toString(),
      },
      country
    ),
    claimsEnv,
    renderer
  );

const viewOf = async (response: Response) => {
  const text = await response.text();
  assert.match(text, /^buy /);
  return JSON.parse(text.replace(/^buy \S+ /, '')) as {
    state: string;
    claim?: { honeypot: string };
    price: { amount: number } | null;
    priceLine?: string;
    amount?: unknown;
    action: string;
  };
};

test('the claim page: Free, no amount box, the hidden field, never kept', async () => {
  const { blockId } = await freeSite('claimpage');
  const bb = standInBuildbase();
  try {
    const at = `https://claimpage.levuche.page/buy/${blockId}`;
    const response = await serve(visit(at), claimEnv(), renderer);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    const view = await viewOf(response);
    assert.equal(view.state, 'open');
    assert.deepEqual(view.claim, { honeypot: HONEYPOT_FIELD });
    assert.equal(view.priceLine, 'Free');
    assert.equal(view.price?.amount, 0);
    assert.equal(view.amount, undefined);
    assert.equal(bb.checkouts().length, 0);

    // Never the box for the seller's emails (#279), even where buyers get
    // it: nothing proves the email typed here is the claimer's.
    const asked = await viewOf(
      await serve(visit(at), claimEnv({ BUYER_EMAILS: 'on' }), renderer)
    );
    assert.equal('news' in asked, false);

    // The live page draws the section with its claim page's address.
    const live = await serve(
      visit('https://claimpage.levuche.page/'),
      claimEnv(),
      renderer
    );
    assert.match(await live.text(), new RegExp(`"buyHref":"/buy/${blockId}"`));
  } finally {
    bb.restore();
  }
});

test('a claim with the hidden field filled reads as done, and nothing is counted or sent', async () => {
  const { blockId } = await freeSite('claimbot');
  const bb = standInBuildbase();
  const perAddress = countingLimiter(10);
  const perEmail = countingLimiter(2);
  try {
    const at = `https://claimbot.levuche.page/buy/${blockId}`;
    const response = await claim(
      at,
      { name: 'Bot', email: 'bot@example.com', [HONEYPOT_FIELD]: 'spam' },
      claimEnv({ BUY_LIMITER: perAddress, CLAIM_LIMITER: perEmail })
    );
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('Location'), `${at}?claimed=1`);
    assert.equal(bb.checkouts().length, 0);
    assert.deepEqual(perAddress.keys, []);
    assert.deepEqual(perEmail.keys, []);
  } finally {
    bb.restore();
  }
});

test('a claim answers "Check your email", never the token, and sends no amount', async () => {
  assert.equal(FREE_CLAIM_DELIVERY, 'email');
  const { blockId } = await freeSite('claimmail');
  const bb = standInBuildbase();
  try {
    const at = `https://claimmail.levuche.page/buy/${blockId}`;
    const response = await claim(
      at,
      { name: 'Ana', email: 'ana@example.com' },
      claimEnv()
    );
    assert.equal(response.status, 303);
    const location = response.headers.get('Location') ?? '';
    assert.equal(location, `${at}?claimed=1`);
    assert.doesNotMatch(location, /tok-made-up|o1/);
    // A free order is the site's first order too, though it goes by email.
    const noted = await env.DB.prepare(
      `SELECT first_order_at AS at FROM sites
       WHERE id = (SELECT site_id FROM handles WHERE handle = 'claimmail')`
    ).first<{ at: string | null }>();
    assert.ok(noted?.at);
    const [started] = bb.checkouts();
    assert.ok(started);
    const sent = started.body as Record<string, unknown>;
    assert.equal(sent.priceId, 'free');
    assert.equal('amount' in sent, false);

    // The page it lands on asks Buildbase nothing and holds no token.
    const before = bb.calls.length;
    const landed = await serve(visit(location), claimEnv(), renderer);
    assert.equal(landed.status, 200);
    const text = await landed.text();
    assert.doesNotMatch(text, /tok-made-up|ana@example\.com/);
    const view = JSON.parse(text.replace(/^buy \S+ /, '')) as {
      state: string;
      seller: string;
    };
    assert.equal(view.state, 'check-email');
    // Sold by the seller, as the claim form says (#1280), from the item
    // the claim just read: no new read.
    assert.equal(view.seller, 'Sam');
    assert.equal(bb.calls.length, before);
  } finally {
    bb.restore();
  }
});

test('on a local Worker, right away goes straight to the order page', async () => {
  const { blockId } = await freeSite('claimnow');
  const bb = standInBuildbase();
  try {
    const at = `http://localhost:8787/claimnow/buy/${blockId}`;
    const local = claimEnv({
      SITES_PATH_HOST: 'localhost',
      TEST_CLAIM_DELIVERY: 'right-away',
    });
    const response = await claim(
      at,
      { name: 'Ana', email: 'ana@example.com' },
      local
    );
    assert.equal(response.status, 303);
    const order = new URL(response.headers.get('Location') ?? '');
    assert.equal(order.pathname, '/claimnow/order');
    assert.equal(order.searchParams.get('order'), 'o1');
    assert.equal(order.searchParams.get('token'), 'tok-made-up');

    // A deployed Worker never reads the test setting.
    const deployed = await claim(
      `https://claimnow.levuche.page/buy/${blockId}`,
      { name: 'Ana', email: 'ana2@example.com' },
      claimEnv({ TEST_CLAIM_DELIVERY: 'right-away' })
    );
    assert.equal(
      deployed.headers.get('Location'),
      `https://claimnow.levuche.page/buy/${blockId}?claimed=1`
    );
  } finally {
    bb.restore();
  }
});

test('quick claims from one address answer busy before Buildbase is called', async () => {
  const { blockId } = await freeSite('claimquick');
  const bb = standInBuildbase();
  const perAddress = countingLimiter(10);
  try {
    const at = `https://claimquick.levuche.page/buy/${blockId}`;
    const env = claimEnv({ BUY_LIMITER: perAddress });
    const statuses: number[] = [];
    for (let at_ = 0; at_ < 12; at_ += 1)
      statuses.push(
        (
          await claim(
            at,
            { name: 'Ana', email: `ana${at_}@example.com` },
            env,
            '198.51.100.7'
          )
        ).status
      );
    assert.deepEqual(statuses, [...Array(10).fill(303), 429, 429]);
    // The two over our limit never reached Buildbase's checkout.
    assert.equal(bb.checkouts().length, 10);
    // Counted per page and address.
    assert.ok(perAddress.keys.every((key) => key.endsWith(':198.51.100.7')));
    // Another address still claims.
    assert.equal(
      (
        await claim(
          at,
          { name: 'Bo', email: 'bo@example.com' },
          env,
          '198.51.100.8'
        )
      ).status,
      303
    );
  } finally {
    bb.restore();
  }
});

test('one email claiming again within minutes is told so, keyed by a hash only', async () => {
  const { blockId } = await freeSite('claimonce');
  const bb = standInBuildbase();
  const perEmail = countingLimiter(2);
  try {
    const at = `https://claimonce.levuche.page/buy/${blockId}`;
    const env = claimEnv({ CLAIM_LIMITER: perEmail });
    const as = (email: string, ip: string) =>
      claim(at, { name: 'Ana', email }, env, ip);
    assert.equal((await as('Ana@Example.com', '198.51.100.1')).status, 303);
    assert.equal((await as('ana@example.com', '198.51.100.2')).status, 303);
    // The third, from yet another address, is stopped before Buildbase.
    const third = await as(' ana@example.com ', '198.51.100.3');
    assert.equal(third.status, 429);
    assert.equal((await viewOf(third)).state, 'claimed-already');
    assert.equal(bb.checkouts().length, 2);
    // The limiter saw a hash, never the email, and one key for all three.
    assert.equal(new Set(perEmail.keys).size, 1);
    // Keyed by page, section and hash: one Free download doesn't count
    // against another on the same page.
    assert.match(perEmail.keys[0], /^[^:]+:[^:]+:[0-9a-f]{64}$/);
    assert.ok(perEmail.keys[0].includes(`:${blockId}:`));
    assert.doesNotMatch(perEmail.keys.join(' '), /ana|example/i);
  } finally {
    bb.restore();
  }
});

test('a second claim Buildbase refuses says it was claimed already', async () => {
  const { blockId } = await freeSite('claimtwice');
  const bb = standInBuildbase();
  bb.now.checkout = () => ({
    status: 422,
    body: {
      code: 'CHECKOUT_REFUSED',
      problems: [{ path: 'variantId', code: 'buyer_limit_reached' }],
    },
  });
  try {
    const at = `https://claimtwice.levuche.page/buy/${blockId}`;
    const response = await claim(
      at,
      { name: 'Ana', email: 'ana@example.com' },
      claimEnv()
    );
    assert.equal(response.status, 409);
    assert.equal((await viewOf(response)).state, 'claimed-already');
  } finally {
    bb.restore();
  }
});

test('a claim reads the item afresh, only after the form and the limits pass', async () => {
  const { blockId } = await freeSite('claimfresh');
  const bb = standInBuildbase();
  try {
    const at = `https://claimfresh.levuche.page/buy/${blockId}`;
    // The page is read once (and kept for a minute).
    await serve(visit(at), claimEnv(), renderer);
    const reads = bb.itemReads().length;
    // A form with problems reads nothing new and sends nothing.
    const bad = await claim(at, { name: '', email: 'nope' }, claimEnv());
    assert.equal(bad.status, 422);
    assert.equal(bb.itemReads().length, reads);
    assert.equal(bb.checkouts().length, 0);
    // The creator changed the price since: the fresh read catches it, and
    // no claim starts.
    bb.now.price = { id: 'p2', currency: 'usd', mode: 'fixed', amount: 500 };
    const changed = await claim(
      at,
      { name: 'Ana', email: 'ana@example.com' },
      claimEnv()
    );
    assert.equal(bb.itemReads().length, reads + 1);
    assert.equal((await viewOf(changed)).state, 'not-on-sale');
    assert.equal(bb.checkouts().length, 0);
  } finally {
    bb.restore();
  }
});

test('a free item limited to some countries is never claimed', async () => {
  const { blockId } = await freeSite('claimwhere');
  const bb = standInBuildbase();
  bb.now.buyerCountries = ['US'];
  try {
    const at = `https://claimwhere.levuche.page/buy/${blockId}`;
    const view = await viewOf(await serve(visit(at), claimEnv(), renderer));
    assert.equal(view.state, 'not-on-sale');
    const pressed = await claim(
      at,
      { name: 'Ana', email: 'ana@example.com' },
      claimEnv()
    );
    assert.equal((await viewOf(pressed)).state, 'not-on-sale');
    assert.equal(bb.checkouts().length, 0);
  } finally {
    bb.restore();
  }
});

test('each switch off stops claims, and Buildbase is never asked to claim', async () => {
  const { blockId, siteId } = await freeSite('claimoff');
  const bb = standInBuildbase();
  const at = `https://claimoff.levuche.page/buy/${blockId}`;
  const states = async (claimsEnv: SitesEnv) => {
    const view = await viewOf(await serve(visit(at), claimsEnv, renderer));
    const pressed = await viewOf(
      await claim(at, { name: 'Ana', email: 'ana@example.com' }, claimsEnv)
    );
    return [view.state, pressed.state];
  };
  try {
    // The deploy's switch.
    assert.deepEqual(await states(claimEnv({ SELLING: undefined })), [
      'not-taking-orders',
      'not-taking-orders',
    ]);
    // The kill switch.
    await killSwitch(false);
    assert.deepEqual(await states(claimEnv()), [
      'not-taking-orders',
      'not-taking-orders',
    ]);
    await killSwitch(true);
    // The page's own place in the pilot.
    await env.DB.prepare('UPDATE sites SET selling_allowed = 0 WHERE id = ?1')
      .bind(siteId)
      .run();
    assert.deepEqual(await states(claimEnv()), [
      'not-taking-orders',
      'not-taking-orders',
    ]);
    assert.equal(bb.checkouts().length, 0);
  } finally {
    await killSwitch(true);
    bb.restore();
  }
});

test('a claim from another site, or with Buildbase failing, claims nothing', async () => {
  const { blockId } = await freeSite('claimfails');
  const bb = standInBuildbase();
  const at = `https://claimfails.levuche.page/buy/${blockId}`;
  try {
    // Another site's form: refused before Buildbase is asked.
    const foreign = await serve(
      visit(at, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Origin: 'https://elsewhere.example',
          'CF-Connecting-IP': '203.0.113.20',
        },
        body: new URLSearchParams({
          name: 'Ana',
          email: 'ana@example.com',
        }).toString(),
      }),
      claimEnv(),
      renderer
    );
    assert.equal(foreign.status, 403);
    assert.equal(bb.checkouts().length, 0);

    // Buildbase's errors show the busy state with Try again: never "Check
    // your email" or the order page.
    for (const [status, code, state] of [
      [500, null, 'busy'],
      [502, null, 'busy'],
      [429, 'GUEST_CHECKOUT_LIMITED', 'busy'],
    ] as const) {
      bb.now.checkout = () => ({ status, body: code ? { code } : {} });
      const response = await claim(
        at,
        { name: 'Ana', email: `ana${status}@example.com` },
        claimEnv(),
        `203.0.113.${status % 200}`
      );
      assert.notEqual(response.status, 303, `${status}`);
      assert.equal((await viewOf(response)).state, state, `${status}`);
    }

    // Buildbase answering a payment page (the price turned paid since the
    // read): "Get it free" never leads to paying.
    bb.now.checkout = () => ({
      status: 200,
      body: {
        order: { _id: 'o9' },
        url: 'https://checkout.stripe.com/c/pay/cs_test_claim',
        token: 'tok-made-up',
      },
    });
    const paid = await claim(
      at,
      { name: 'Ana', email: 'ana-paid@example.com' },
      claimEnv(),
      '203.0.113.77'
    );
    assert.equal(paid.status, 409);
    assert.equal(paid.headers.get('Location'), null);
    assert.equal((await viewOf(paid)).state, 'not-on-sale');
  } finally {
    bb.restore();
  }
});

test('a free download is given everywhere but the closed places', async () => {
  const { blockId } = await freeSite('claimabroad');
  const bb = standInBuildbase();
  try {
    const at = `https://claimabroad.levuche.page/buy/${blockId}`;
    for (const [country, state] of [
      ['IN', 'open'],
      ['BR', 'open'],
      ['MX', 'open'],
      ['DE', 'open'],
      ['GB', 'open'],
      ['CU', 'not-sold-here'],
      ['IR', 'not-sold-here'],
      ['KP', 'not-sold-here'],
      ['SY', 'not-sold-here'],
      ['RU', 'not-sold-here'],
      ['BY', 'not-sold-here'],
      ['XX', 'not-sold-here'],
    ]) {
      const view = await viewOf(
        await serve(visit(at, {}, country), claimEnv(), renderer)
      );
      assert.equal(view.state, state, country);
    }
    // The press checks the country again.
    const fields = { name: 'Ana', email: 'ana@example.com' };
    const given = await claim(at, fields, claimEnv(), '203.0.113.9', 'DE');
    assert.equal(given.status, 303);
    assert.equal(bb.checkouts().length, 1);
    const kept = await claim(at, fields, claimEnv(), '203.0.113.9', 'CU');
    assert.equal((await viewOf(kept)).state, 'not-sold-here');
    assert.equal(bb.checkouts().length, 1);
  } finally {
    bb.restore();
  }
});
