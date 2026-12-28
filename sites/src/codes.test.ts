// Discount codes on the buy page (#263), against the stand-in Buildbase's
// own routes and a local D1: a code typed, applied, linked to, refused and
// paid with, for each kind of product. Every id, name, email, code and
// amount here is made up.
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
import { readBuyItem } from '../../src/lib/selling/buy.ts';
import { NONCE_FIELD } from '../../src/lib/selling/buy-nonce.ts';
import { newCallTimes } from '../../src/lib/selling/calls.ts';
import { fullCode, NO_END } from '../../src/lib/selling/codes.ts';
import { keepCodesUntil } from '../../src/lib/selling/codes-until.ts';
import { PACKAGE_FIELD } from '../../src/lib/selling/service-buy.ts';
import { serviceText } from '../../src/lib/selling/services.ts';
import { starterBlocks } from '../../src/lib/starter.ts';
import { migratedD1 } from '../../src/test/d1.ts';
import { groupedD1 } from '../../src/test/selling-groups.ts';
import { forgetBuyReads } from './buy.ts';
import { visitorNetwork } from './codes.ts';
import { type Renderer, serve, type SitesEnv } from './serve.ts';

const TOKEN = `${STAND_IN_ORG}:e2e-not-a-key`;
const dir = mkdtempSync(join(tmpdir(), 'levuche-codes-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let env: SitesEnv;
const buildbase = createSelling({ apiToken: TOKEN });
const realFetch = globalThis.fetch;
/** Buildbase doesn't answer a code check. */
let noCheck = false;
let checks = 0;

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  env = {
    DB: groupedD1(proxy.env.DB),
    BUILD_ID: 'test',
    SELLING: 'on',
    DISCOUNT_CODES: 'on',
    BUILDBASE_API_TOKEN: TOKEN,
    BUILDBASE_SERVER_URL: 'https://bb.test',
    CHECKOUT_HOSTS: 'localhost',
    BUY_ITEM_CACHE_SECONDS: '0',
  };
  await env.DB.prepare(
    `UPDATE ops_flags SET value = 1 WHERE name = 'selling'`
  ).run();
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/cart/coupon')) {
      checks += 1;
      if (noCheck) return Response.json({}, { status: 429 });
    }
    const answer = await buildbase.route(init?.method ?? 'GET', url.pathname, {
      headers: Object.fromEntries(new Headers(init?.headers)),
      query: url.searchParams,
      body: async () => JSON.parse(String(init?.body ?? '{}')),
    });
    return Response.json(answer?.body ?? {}, {
      status: answer?.status ?? 404,
      headers: answer?.headers,
    });
  }) as typeof fetch;
});

beforeEach(() => {
  noCheck = false;
  checks = 0;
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
    item: { typeKey: 'download', amount: 1000 },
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
        seatsPerSlot: 4,
        weekly: Object.fromEntries(
          ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => [
            day,
            [{ from: '09:00', to: '17:00' }],
          ])
        ),
      },
    },
  },
  service: {
    block: 'service-card',
    item: {
      typeKey: 'service',
      content: 'manual',
      service: { days: 7, tiers: [{ amount: 4000 }] },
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

const ask = async (method: string, path: string, body?: unknown) =>
  (await buildbase.route(method, path, {
    headers: {},
    query: new URLSearchParams(),
    body: async () => body,
  }))!;

/** A live page that sells one thing, with the codes given. */
async function sellingSite(
  kind: Kind,
  codes: Record<string, Record<string, unknown>> = {}
) {
  const handle = `code-${kind}-${crypto.randomUUID().slice(0, 8)}`;
  const workspaceId = `ws-${handle}`;
  const { block, item: given } = KINDS[kind];
  await ask('POST', '/e2e/seller', { workspaceId, state: 'ready' });
  const { id: itemId, item } = (
    await ask('POST', '/e2e/item', {
      workspaceId,
      title: 'A made-up thing',
      ...given,
    })
  ).body;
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
  const row = await env.DB.prepare(
    `SELECT b.id FROM blocks b JOIN pages p ON p.id = b.page_id
     WHERE p.site_id = ?1 AND b.type = ?2`
  )
    .bind(site.id, block)
    .first<{ id: string }>();
  assert.ok(row);
  const { service } = readBuyItem(item, variant.id)!.live;
  const pressId = crypto.randomUUID();
  const tip = kind === 'tip';
  await env.DB.batch([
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
      tip ? TIP.minimum : (price.amount ?? 0),
      given.typeKey,
      'a'.repeat(64),
      tip ? 'pwyw' : 'fixed',
      ...(tip ? [TIP.minimum, TIP.suggested, TIP.maximum] : [null, null, null]),
      kind === 'call' ? 30 : null,
      service ? serviceText(service) : null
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
  assert.ok(await store.publish(site.id, 'user-1', null, undefined, [pressId]));
  const coupons = `/api/v1/public/workspaces/${workspaceId}/coupons`;
  const ids: Record<string, string> = {};
  for (const [code, terms] of Object.entries(codes)) {
    const made = await ask('POST', coupons, {
      code: fullCode(site.id, code),
      kind: 'amount' in terms ? 'amount' : 'percent',
      ...terms,
    });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    ids[code] = made.body._id;
  }
  if (Object.keys(codes).length) await keepCodesUntil(env.DB, site.id, NO_END);
  return {
    at: `https://${handle}.levuche.page/buy/${row.id}`,
    itemId: itemId as string,
    siteId: site.id,
    variantId: variant.id as string,
    change: (code: string, terms: Record<string, unknown>) =>
      ask('PATCH', `${coupons}/${ids[code]}`, terms),
    used: async (code: string) =>
      (await ask('GET', `${coupons}/${ids[code]}`)).body.redeemed as number,
    /** The checkouts Buildbase started here. */
    orders: async () =>
      (
        (await ask('GET', '/e2e/calls')).body as {
          kind: string;
          workspaceId: string | null;
          orderId: string | null;
          asked: Record<string, unknown>;
        }[]
      ).filter(
        (one) =>
          one.kind === 'checkout' &&
          one.workspaceId === workspaceId &&
          one.orderId !== null
      ),
  };
}
type Site = Awaited<ReturnType<typeof sellingSite>>;

const visit = (url: string, init: RequestInit = {}, own: SitesEnv = env) => {
  const request = new Request(url, init);
  Object.defineProperty(request, 'cf', { value: { country: 'US' } });
  return serve(request, own, renderer);
};

interface View {
  state: string;
  nonce?: string;
  action: string;
  priceLine?: string;
  values?: Record<string, unknown>;
  invalid?: unknown;
  code?: { value: string; line?: string; problem?: string; seen?: number };
  call?: { pick?: { slots: { start: string }[] }; booking?: object };
}
const look = async (url: string, init?: RequestInit, own?: SitesEnv) =>
  (await (await visit(url, init, own)).json()) as View;

const press = (
  at: string,
  fields: Record<string, string>,
  headers: Record<string, string> = {},
  own?: SitesEnv
) =>
  visit(
    at,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: new URL(at).origin,
        'CF-Connecting-IP': '203.0.113.9',
        ...headers,
      },
      body: new URLSearchParams(fields).toString(),
    },
    own
  );

const ANA = { name: 'Ana', email: 'ana@example.com' };
const form = async (site: Site, more: Record<string, string> = {}) => ({
  ...ANA,
  [NONCE_FIELD]: (await look(site.at)).nonce!,
  ...more,
});
/** Pays or leaves the last order, as on the payment page. */
const finish = async (site: Site, paid: boolean) =>
  buildbase.finishCheckout((await site.orders()).at(-1)!.orderId!, paid);

test('a page with no code asks for none, and takes none it wasn’t given', async () => {
  const site = await sellingSite('download');
  assert.equal((await look(site.at)).code, undefined);
  const off: SitesEnv = { ...env, DISCOUNT_CODES: undefined };
  assert.equal(
    (await look(`${site.at}?code=SUMMER`, undefined, off)).code,
    undefined
  );
  // Tips and free things have no price for a code to come off.
  for (const kind of ['tip', 'free', 'deposit'] as const)
    assert.equal(
      (
        await look(
          (await sellingSite(kind, { SUMMER: { percentBps: 1000 } })).at
        )
      ).code,
      undefined,
      kind
    );
});

test('Apply shows the new price, and Continue pays it', async () => {
  const site = await sellingSite('download', { SUMMER: { percentBps: 2000 } });
  assert.deepEqual((await look(site.at)).code, { value: '' });
  // Nothing else on the form is checked yet.
  const applied = await press(site.at, {
    email: 'not yet',
    code: ' sum mer',
    code_check: '1',
  });
  assert.equal(applied.status, 200);
  const view = (await applied.json()) as View;
  assert.equal(view.invalid, undefined);
  assert.equal(view.values?.email, 'not yet');
  assert.equal(view.priceLine, '$8 with SUMMER');
  assert.deepEqual(view.code, {
    value: 'SUMMER',
    line: 'SUMMER takes $2 off. You pay $8 instead of $10.',
    seen: 800,
  });
  assert.equal((await site.orders()).length, 0);
  const paid = await press(site.at, {
    ...ANA,
    [NONCE_FIELD]: view.nonce!,
    code: 'SUMMER',
    code_seen: '800',
  });
  assert.equal(paid.status, 303);
  const [order] = await site.orders();
  assert.equal(order.asked.couponCode, fullCode(site.siteId, 'SUMMER'));
  assert.equal(order.asked.amount, 1000);
  assert.equal(buildbase.checkoutPage(order.orderId!)!.total, 800);
  assert.equal(await site.used('SUMMER'), 1);
});

test('a code typed and never applied counts too', async () => {
  const site = await sellingSite('download', {
    FIVE: { amount: 500, currency: 'usd', minSubtotal: 550 },
  });
  assert.equal(
    (await press(site.at, await form(site, { code: 'five' }))).status,
    303
  );
  const [order] = await site.orders();
  assert.equal(buildbase.checkoutPage(order.orderId!)!.total, 500);
});

test('a link brings its code, and the box can be emptied', async () => {
  const site = await sellingSite('download', { MAYA: { percentBps: 1000 } });
  const view = await look(`${site.at}?code=maya`);
  assert.equal(view.code?.seen, 900);
  assert.match(view.action, /\?code=MAYA$/);
  const emptied = (await (
    await press(`${site.at}?code=MAYA`, { code: '', code_check: '1' })
  ).json()) as View;
  assert.deepEqual(emptied.code, { value: '' });
  assert.equal(emptied.priceLine, '$10');
  assert.equal(
    (await press(`${site.at}?code=MAYA`, await form2(view, { code: '' })))
      .status,
    303
  );
  assert.equal((await site.orders())[0].asked.couponCode, undefined);
  // On a page with no code left, a link's is refused without asking.
  await keepCodesUntil(env.DB, site.siteId, null);
  forgetBuyReads();
  checks = 0;
  assert.match(
    (await look(`${site.at}?code=NOBODY`)).code!.problem!,
    /doesn’t work here/
  );
  assert.equal(checks, 0);
});

test('codes switched off after the form was drawn: the whole price first', async () => {
  const site = await sellingSite('download', { SUMMER: { percentBps: 1000 } });
  const fields = await form(site, { code: 'SUMMER', code_seen: '900' });
  const off = { ...env, DISCOUNT_CODES: undefined };
  const again = await press(site.at, fields, {}, off);
  assert.equal(again.status, 200);
  const view = (await again.json()) as View;
  assert.equal(view.priceLine, '$10');
  assert.equal(view.code, undefined);
  assert.equal(view.values?.name, 'Ana');
  assert.equal((await site.orders()).length, 0);
  assert.equal((await press(site.at, await form(site), {}, off)).status, 303);
});

test('the buyer holding a code’s last use can go back and pay', async () => {
  const site = await sellingSite('download', {
    LAST: { percentBps: 1000, maxRedemptions: 1 },
  });
  const fields = await form(site, { code: 'LAST' });
  const pressed = await press(site.at, fields);
  const cookie = pressed.headers
    .getSetCookie()
    .map((one) => one.split(';')[0])
    .join('; ');
  const back = await look(`${site.at}?back=1`, { headers: { Cookie: cookie } });
  assert.equal(back.code?.problem, undefined);
  assert.equal(back.code?.value, 'LAST');
  assert.equal((await press(site.at, fields)).status, 303);
  assert.equal((await site.orders()).length, 1);
  // Anybody else is told it's gone.
  const other = await press(site.at, {
    ...(await form(site, { code: 'LAST' })),
    email: 'bo@example.com',
  });
  assert.equal(other.status, 422);
  assert.match(((await other.json()) as View).code!.problem!, /is used up/);
});
const form2 = async (view: View, more: Record<string, string>) => ({
  ...ANA,
  [NONCE_FIELD]: view.nonce!,
  ...more,
});

test('a code that can’t be used says why, and nothing is bought', async () => {
  const past = '2020-01-01T00:00:00.000Z';
  const ahead = '2099-01-01T00:00:00.000Z';
  const site = await sellingSite('download', {
    OFFCODE: { percentBps: 1000, active: false },
    ENDED: { percentBps: 1000, endsAt: past },
    LATER: { percentBps: 1000, startsAt: ahead },
    BIG: { amount: 1000, currency: 'usd', minSubtotal: 1050 },
    ALMOST: { percentBps: 9900 },
  });
  for (const [code, says] of [
    ['NOPE', /doesn’t work here/],
    ['é!', /doesn’t work here/],
    ['OFFCODE', /doesn’t work here/],
    ['ENDED', /has ended/],
    ['LATER', /hasn’t started/],
    ['BIG', /takes too much off/],
    ['ALMOST', /takes too much off/],
  ] as const) {
    const answer = await press(site.at, await form(site, { code }));
    assert.equal(answer.status, 422, code);
    const view = (await answer.json()) as View;
    assert.match(view.code!.problem!, says, code);
    assert.equal(view.code!.value, code);
    assert.equal(view.values?.name, 'Ana');
    assert.equal(view.priceLine, '$10');
  }
  assert.equal((await site.orders()).length, 0);
});

test('another page’s code never works here', async () => {
  const theirs = await sellingSite('download', {
    SUMMER: { percentBps: 5000 },
  });
  const site = await sellingSite('download', { OTHER: { percentBps: 1000 } });
  for (const code of ['SUMMER', fullCode(theirs.siteId, 'SUMMER')])
    assert.match(
      (
        (await (
          await press(site.at, await form(site, { code }))
        ).json()) as View
      ).code!.problem!,
      /doesn’t work here/
    );
});

test('a price that went up since is shown before anything is paid', async () => {
  const site = await sellingSite('download', { SUMMER: { percentBps: 5000 } });
  await site.change('SUMMER', { percentBps: 1000 });
  const fields = await form(site, { code: 'SUMMER', code_seen: '500' });
  const again = await press(site.at, fields);
  assert.equal(again.status, 200);
  const view = (await again.json()) as View;
  assert.match(view.code!.line!, /^The price with your code is shown here/);
  assert.equal(view.code!.seen, 900);
  assert.equal((await site.orders()).length, 0);
  assert.equal(
    (await press(site.at, { ...fields, code_seen: '900' })).status,
    303
  );
});

test('one use for each buyer, held while they pay and given back if they don’t', async () => {
  const site = await sellingSite('download', {
    ONCE: { percentBps: 1000, perBuyerOnce: true, maxRedemptions: 2 },
  });
  const first = await form(site, { code: 'ONCE' });
  const pressed = await press(site.at, first);
  assert.equal(pressed.status, 303);
  // Back from the payment page: the form as it was, and still one order.
  const cookie = pressed.headers
    .getSetCookie()
    .map((one) => one.split(';')[0])
    .join('; ');
  const back = await look(`${site.at}?back=1`, { headers: { Cookie: cookie } });
  assert.equal(back.code?.value, 'ONCE');
  assert.equal(back.nonce, first[NONCE_FIELD]);
  assert.equal(
    (
      await press(site.at, {
        ...first,
        code: back.code!.value,
        code_seen: String(back.code!.seen),
      })
    ).status,
    303
  );
  assert.equal((await site.orders()).length, 1);
  // A new form while that one is open: Buildbase knows this buyer has it.
  const second = await press(site.at, await form(site, { code: 'ONCE' }));
  assert.equal(second.status, 422);
  assert.match(
    ((await second.json()) as View).code!.problem!,
    /used that code already/
  );
  await finish(site, false);
  assert.equal(await site.used('ONCE'), 0);
  assert.equal(
    (await press(site.at, await form(site, { code: 'ONCE' }))).status,
    303
  );
  await finish(site, true);
  assert.equal(
    (await press(site.at, await form(site, { code: 'ONCE' }))).status,
    422
  );
  // Somebody else has the second and last use, and then it's gone.
  const bo = { name: 'Bo', email: 'bo@example.com' };
  assert.equal(
    (await press(site.at, { ...(await form(site, { code: 'ONCE' })), ...bo }))
      .status,
    303
  );
  assert.match(
    (await look(`${site.at}?code=ONCE`)).code!.problem!,
    /is used up/
  );
});

test('when nobody can check it, the buyer goes on and checkout decides', async () => {
  const site = await sellingSite('download', { SUMMER: { percentBps: 1000 } });
  noCheck = true;
  const view = await look(`${site.at}?code=SUMMER`);
  assert.match(view.code!.line!, /can’t check this code right now/);
  assert.equal(
    (await press(site.at, await form(site, { code: 'SUMMER' }))).status,
    303
  );
  const [order] = await site.orders();
  assert.equal(buildbase.checkoutPage(order.orderId!)!.total, 900);
  const wrong = await press(site.at, await form(site, { code: 'NOPE' }));
  assert.equal(wrong.status, 422);
  assert.match(
    ((await wrong.json()) as View).code!.problem!,
    /doesn’t work here/
  );
});

test('one visitor can’t try codes without end', async () => {
  const site = await sellingSite('download', { SUMMER: { percentBps: 1000 } });
  const seen: string[] = [];
  const own: SitesEnv = {
    ...env,
    BUY_LIMITER: {
      limit: async ({ key }: { key: string }) => {
        seen.push(key);
        return { success: false };
      },
    },
  };
  const view = await look(
    `${site.at}?code=SUMMER`,
    { headers: { 'CF-Connecting-IP': '203.0.113.9' } },
    own
  );
  assert.match(view.code!.line!, /can’t check this code right now/);
  assert.equal(checks, 0);
  // All pages together, and a home's IPv6 addresses as one.
  assert.deepEqual(seen, ['code:203.0.113.9']);
  assert.equal(visitorNetwork('2001:DB8:1:02:aaaa::1'), '2001:db8:1:2');
  assert.equal(visitorNetwork('2001:db8::1'), '2001:db8:0:0');
  assert.equal(visitorNetwork('::1'), '0:0:0:0');
});

test('a call keeps its code through the times, for every place', async () => {
  const site = await sellingSite('call', { SUMMER: { percentBps: 2000 } });
  const times = await look(`${site.at}?code=SUMMER`);
  assert.equal(times.code, undefined);
  assert.match(times.action, /code=SUMMER/);
  const slot = times.call!.pick!.slots[0].start;
  const at = `${site.at}?code=SUMMER&slot=${encodeURIComponent(slot)}`;
  const view = await look(at);
  assert.equal(view.code?.seen, 2000);
  // Two places cost twice as much, said before it's paid.
  const fields = {
    ...(await form2(view, { code: 'SUMMER', code_seen: '2000' })),
    slot,
    quantity: '2',
  };
  const again = (await (await press(site.at, fields)).json()) as View;
  assert.equal(again.code?.seen, 4000);
  assert.equal(
    (await press(site.at, { ...fields, code_seen: '4000' })).status,
    303
  );
  const [order] = await site.orders();
  assert.equal(buildbase.checkoutPage(order.orderId!)!.total, 4000);
  // One typed on the form goes along to another time too.
  const typed = (await (
    await press(site.at, {
      ...fields,
      code: 'summer',
      code_check: '1',
    })
  ).json()) as View;
  assert.match(typed.action, /code=SUMMER/);
});

test('a service takes a code on the package picked', async () => {
  const site = await sellingSite('service', { SUMMER: { percentBps: 2500 } });
  const answer = await press(
    site.at,
    await form(site, { [PACKAGE_FIELD]: site.variantId, code: 'SUMMER' })
  );
  assert.equal(answer.status, 303);
  const [order] = await site.orders();
  assert.equal(buildbase.checkoutPage(order.orderId!)!.total, 3000);
});
