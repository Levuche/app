// Where a buyer's pages stand when the creator has a domain of their own:
// the order page, sign-in and "Your purchases" are on the page's
// levuche.page address, and old links to them go on there. Read against the
// stand-in Buildbase's own routes (e2e/stand-in-selling.mjs), with the app's
// real migrations. Every id, name, email, domain and amount is made up.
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
import { domainStore } from '../../src/lib/domain-store.ts';
import { newCallTimes } from '../../src/lib/selling/calls.ts';
import { newNonce, NONCE_FIELD } from '../../src/lib/selling/buy-nonce.ts';
import { starterBlocks } from '../../src/lib/starter.ts';
import { migratedD1 } from '../../src/test/d1.ts';
import { groupedD1 } from '../../src/test/selling-groups.ts';
import { forgetBuyReads } from './buy.ts';
import { failed, type Renderer, serve, type SitesEnv } from './serve.ts';

const API_TOKEN = `${STAND_IN_ORG}:e2e-not-a-key`;
const BUYER = 'ana@example.com';
const dir = mkdtempSync(join(tmpdir(), 'levuche-buyer-addresses-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let env: SitesEnv;
let selling: ReturnType<typeof createSelling>;
/** Every path asked of Buildbase, and the emails sent, in order. */
let asked: string[] = [];
let emails: { text: string; html: string }[] = [];
const realFetch = globalThis.fetch;

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  env = {
    DB: groupedD1(proxy.env.DB),
    BUILD_ID: 'test',
    SELLING: 'on',
    OWNER_AFFILIATES: 'on',
    BUYER_ACCOUNTS: 'on',
    BUYER_ACCESS_SECRET: 'a-made-up-secret-of-32-characters!',
    BUILDBASE_API_TOKEN: API_TOKEN,
    BUILDBASE_SERVER_URL: 'https://bb.test',
    CHECKOUT_HOSTS: 'localhost',
    BUY_ITEM_CACHE_SECONDS: '0',
  };
  await env.DB.prepare(
    `UPDATE ops_flags SET value = 1 WHERE name = 'selling'`
  ).run();
  selling = createSelling({ apiToken: API_TOKEN });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    asked.push(url.pathname);
    const json = (status: number, value: unknown) =>
      new Response(JSON.stringify(value), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });
    if (url.pathname === '/api/v1/server/emails/send') {
      emails.push(JSON.parse(String(init?.body)));
      return json(200, {});
    }
    // A fan of the page's own affiliate program.
    if (url.pathname === '/api/v1/server/commerce/affiliates')
      return json(200, {
        docs: [
          {
            programId: url.searchParams.get('programId'),
            code: 'FAN10',
            status: 'active',
            totals: [],
          },
        ],
      });
    const answer = await selling.route(init?.method ?? 'GET', url.pathname, {
      headers: Object.fromEntries(new Headers(init?.headers)),
      query: url.searchParams,
      body: async () => JSON.parse(String(init?.body ?? '{}')),
    });
    return json(answer?.status ?? 404, answer?.body ?? {});
  }) as typeof fetch;
});

beforeEach(() => {
  asked = [];
  emails = [];
  forgetBuyReads();
});

after(async () => {
  globalThis.fetch = realFetch;
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

/** Draws everything it was given, so a test can read all of it. */
const draw =
  (kind: string) => (input: object & { site?: { handle: string } | null }) =>
    `${kind} ${JSON.stringify({ ...input, snapshot: undefined })}`;
const renderer = {
  page: draw('page'),
  policy: draw('policy'),
  buy: draw('buy'),
  order: draw('order'),
  account: draw('account'),
  missing: draw('missing'),
} as unknown as Renderer;

const drawnBy = async <T = Record<string, unknown>>(response: Response) => {
  const text = await response.text();
  return JSON.parse(text.slice(text.indexOf(' ') + 1)) as T;
};

const HOURS = {
  ...newCallTimes('Europe/London'),
  weekly: Object.fromEntries(
    ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => [
      day,
      [{ from: '09:00', to: '17:00' }],
    ])
  ),
};

/** A live page that sells a call, with its own domain when one is named. */
async function sellingPage(
  handle: string,
  { amount = 2500, domain }: { amount?: number; domain?: string } = {}
) {
  const workspaceId = `ws-${handle}`;
  const tell = async (path: string, body: unknown) =>
    (await selling.route('POST', path, { body: async () => body }))!.body;
  await tell('/e2e/seller', { workspaceId, state: 'ready' });
  const { id: itemId, item } = await tell('/e2e/item', {
    workspaceId,
    title: 'A made-up call',
    typeKey: 'call',
    content: 'link',
    amount,
    booking: HOURS,
  });
  const [variant] = item.variants;
  const sell = {
    itemId,
    variantId: variant.id,
    priceId: variant.prices[0].id,
  };
  const store = siteStore(env.DB, { workspaceId });
  const site = await store.create(handle, [
    ...starterBlocks(handle),
    { type: 'booking-card', props: { title: 'Book me', sell } },
  ]);
  assert.ok(site);
  const row = await env.DB.prepare(
    `SELECT b.id FROM blocks b JOIN pages p ON p.id = b.page_id
     WHERE p.site_id = ?1 AND b.type = 'booking-card'`
  )
    .bind(site.id)
    .first<{ id: string }>();
  assert.ok(row);
  const confirmation = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO sale_confirmations (id, site_id, block_id, item_id,
       variant_id, price_id, amount, currency, type_key, fee_rule_hash,
       terms_version, user_id, minutes)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'usd', 'call', ?8, 't1',
       'user-1', 30)`
    ).bind(
      confirmation,
      site.id,
      row.id,
      itemId,
      sell.variantId,
      sell.priceId,
      amount,
      'a'.repeat(64)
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
  if (domain) {
    const domains = domainStore(env.DB, site.id);
    const year = new Date(Date.now() + 86_400_000 * 300).toISOString();
    assert.equal(await domains.connect(domain, 'c'.repeat(24), year), true);
    await domains.verified();
    await domains.cloudflare({
      id: `cf-${domain}`,
      status: 'active',
      sslStatus: 'active',
      problem: null,
    });
  }
  return {
    site,
    store,
    itemId: itemId as string,
    ours: `https://${handle}.levuche.page`,
    /** The address people see. */
    home: domain ? `https://${domain}` : `https://${handle}.levuche.page`,
    buyPath: `/buy/${row.id}`,
    checkouts: async () =>
      (
        (await selling.route('GET', '/e2e/calls', {
          query: new URLSearchParams({ workspaceId }),
        }))!.body as {
          kind: string;
          asked: Record<string, unknown>;
          orderId: string;
        }[]
      ).filter((one) => one.kind === 'checkout'),
  };
}

async function ask(
  address: string,
  init: RequestInit & { headers?: Record<string, string> } = {},
  settings: SitesEnv = env
) {
  const request = new Request(address, {
    redirect: 'manual',
    ...init,
    headers: { 'CF-Connecting-IP': '203.0.113.9', ...init.headers },
  });
  Object.defineProperty(request, 'cf', { value: { country: 'US' } });
  const work: Promise<unknown>[] = [];
  const response = await serve(request, settings, renderer, undefined, (one) =>
    work.push(one)
  );
  await Promise.all(work);
  return response;
}

const press = async (
  address: string,
  fields: Record<string, string> = {},
  headers: Record<string, string> = {},
  settings: SitesEnv = env
) =>
  ask(
    address,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: new URL(address).origin,
        ...headers,
      },
      body: new URLSearchParams({
        [NONCE_FIELD]: await newNonce(API_TOKEN),
        ...fields,
      }).toString(),
    },
    settings
  );

/** The last free time a buy page offers: still one to cancel. */
async function freeTime(address: string) {
  const { view } = await drawnBy<{
    view: { call: { pick: { slots: { start: string }[] } } };
  }>(await ask(address));
  return view.call.pick.slots.at(-1)!.start;
}

const book = async (address: string, settings: SitesEnv = env) =>
  press(
    address,
    { name: 'Ana', email: BUYER, slot: await freeTime(address) },
    {},
    settings
  );

/** A paid order of a page, opened by its own link. */
async function paidOrder(page: Awaited<ReturnType<typeof sellingPage>>) {
  assert.equal((await book(`${page.home}${page.buyPath}`)).status, 303);
  const { orderId } = (await page.checkouts()).at(-1)!;
  const back = new URL(selling.finishCheckout(orderId, true)!);
  return {
    back,
    orderId,
    query: new URLSearchParams({
      order: orderId,
      token: back.searchParams.get('token')!,
    }).toString(),
  };
}

const OPENS = /token=[^&"]+|\/access\/[0-9a-f]{40,}/;
/**
 * No address in an answer or an email that opens an order or signs in goes
 * anywhere but levuche.page. One with no host is read where it stands.
 */
async function onlyOurs(response: Response, at: string) {
  const said = [
    response.headers.get('Location') ?? '',
    ...((await response.clone().text()).match(/[^"\s<>]+/g) ?? []),
  ];
  for (const one of said) {
    if (!OPENS.test(one)) continue;
    const { hostname } = new URL(one.replaceAll('&amp;', '&'), at);
    assert.match(hostname, /(^|\.)levuche\.page$/, `${at}: ${one}`);
  }
}

const PATHS = [
  '/order',
  '/order/file',
  '/order/invoice',
  '/order/work',
  '/order/pay',
  '/order/move',
  '/order/cancel',
  '/access',
  `/access/${'ab'.repeat(60)}`,
  '/account',
  '/account/sign-out',
];

test('paying from a page with its own domain comes back to its levuche.page address', async () => {
  const page = await sellingPage('payhome', { domain: 'www.pay-home.example' });
  const { back, query, orderId } = await paidOrder(page);
  const [sent] = await page.checkouts();
  assert.equal(new URL(String(sent.asked.successUrl)).origin, page.ours);
  assert.equal(new URL(String(sent.asked.successUrl)).pathname, '/order');
  // The way back without paying is the page the buyer came from.
  assert.equal(new URL(String(sent.asked.cancelUrl)).origin, page.home);

  // It opens there, with the creator's own address on the way back.
  assert.equal(back.origin, page.ours);
  const opened = await ask(back.href);
  assert.equal(opened.status, 200);
  await onlyOurs(opened, back.href);
  const drawn = await drawnBy<{
    order: { id: string };
    url: string;
    pages: string;
    accountHref: string;
  }>(opened);
  assert.equal(drawn.order.id, orderId);
  assert.equal(drawn.url, `${page.ours}/order`);
  assert.equal(drawn.pages, page.home);
  assert.equal(drawn.accountHref, `${page.ours}/account`);

  // The creator's icon, which it shows, is there too.
  assert.equal(
    (await ask(`${page.ours}/icon-${'0'.repeat(16)}.png`)).status,
    404
  );

  // So does the receipt's link, which knows no page yet.
  const door = await ask(`https://levuche.page/order?${query}`);
  assert.equal(door.status, 303);
  assert.equal(door.headers.get('Location'), `${page.ours}/order?${query}`);
});

test('a free call from a page with its own domain ends on its levuche.page address, and the form may go there', async () => {
  const page = await sellingPage('freehome', {
    amount: 0,
    domain: 'www.free-home.example',
  });
  const form = await ask(`${page.home}${page.buyPath}`);
  assert.match(
    form.headers.get('Content-Security-Policy') ?? '',
    /form-action 'self' https:\/\/freehome\.levuche\.page http:\/\/localhost:\*;/
  );
  const done = await book(`${page.home}${page.buyPath}`);
  assert.equal(done.status, 303);
  const to = new URL(done.headers.get('Location')!);
  assert.equal(to.origin, page.ours);
  assert.equal(to.pathname, '/order');
  assert.ok(to.searchParams.get('tz'));
  assert.equal((await ask(to.href)).status, 200);
});

test('a page without its own domain pays, comes back and signs in as before', async () => {
  const page = await sellingPage('plainhome');
  const form = await ask(`${page.home}${page.buyPath}`);
  assert.match(
    form.headers.get('Content-Security-Policy') ?? '',
    /form-action 'self' http:\/\/localhost:\*;/
  );
  const { back } = await paidOrder(page);
  assert.equal(back.origin, page.home);
  const drawn = await drawnBy<{ pages: string }>(await ask(back.href));
  assert.equal(drawn.pages, page.home);
  assert.equal((await ask(`${page.home}/access`)).status, 200);
});

test('a buyer’s pages asked for at the creator’s domain go on to levuche.page, whatever state the page is in', async () => {
  const page = await sellingPage('oldlinks', {
    domain: 'www.old-links.example',
  });
  const { query } = await paidOrder(page);
  const goesOn = async (state: string) => {
    for (const path of PATHS)
      for (const method of ['GET', 'HEAD']) {
        const at = `${page.home}${path}?${query}&tz=Asia%2FKolkata`;
        const response = await ask(at, { method });
        const what = `${state} ${method} ${path}`;
        assert.equal(response.status, 302, what);
        assert.equal(
          response.headers.get('Location'),
          // A file is handed out from the order page alone, so its link opens that.
          `${page.ours}${/^\/order\/(file|invoice|work)$/.test(path) ? '/order' : path}?${query}&tz=Asia%2FKolkata`,
          what
        );
        assert.equal(response.headers.get('Cache-Control'), 'no-store', what);
        assert.equal(
          response.headers.get('Referrer-Policy'),
          'no-referrer',
          what
        );
        await onlyOurs(response, at);
      }
  };
  /** Every path answers at levuche.page itself, and none sends it away. */
  const opens = async (state: string) => {
    for (const path of PATHS) {
      const at = `${page.ours}${path}?${query}`;
      const response = await ask(at);
      const to = response.headers.get('Location');
      assert.ok(
        !to || new URL(to, at).origin !== page.home,
        `${state} ${path}`
      );
      await onlyOurs(response, at);
    }
    assert.equal((await ask(`${page.ours}/order?${query}`)).status, 200, state);
    assert.equal((await ask(`${page.ours}/access`)).status, 200, state);
  };
  await goesOn('live');
  await opens('live');
  await page.store.setOffline(page.site.id, true);
  await goesOn('offline');
  await opens('offline');
  await page.store.setOffline(page.site.id, false);

  // Its other pages still show at the domain, and only there.
  assert.equal((await ask(`${page.home}/`)).status, 200);
  assert.equal(
    (await ask(`${page.ours}/?ref=bio`)).headers.get('Location'),
    `${page.home}/?ref=bio`
  );

  // The year ended: the same, and never kept.
  await env.DB.prepare(
    `UPDATE site_domains SET paid_until = '2000-01-01T00:00:00.000Z' WHERE site_id = ?1`
  )
    .bind(page.site.id)
    .run();
  await goesOn('lapsed');
  await opens('lapsed');
  const other = await ask(`${page.home}/shop`);
  assert.equal(other.headers.get('Location'), `${page.ours}/shop`);
  assert.equal(other.headers.get('Cache-Control'), 'public, max-age=300');
});

test('a press at the creator’s domain does nothing and offers the levuche.page address', async () => {
  const page = await sellingPage('oldpress', {
    domain: 'www.old-press.example',
  });
  const { query, orderId } = await paidOrder(page);
  const said = async (path: string, fields: Record<string, string> = {}) => {
    asked = [];
    const at = `${page.home}${path}`;
    const response = await press(at, fields);
    assert.equal(response.status, 403, path);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(response.headers.get('Location'), null);
    assert.deepEqual(asked, [], path);
    await onlyOurs(response, at);
    const drawn = await drawnBy<{
      why: string;
      url: string;
      site: { base: string; path: string };
    }>(response);
    assert.equal(drawn.why, 'press-again');
    // The page's own address holds no link.
    assert.equal(drawn.site.base, page.ours);
    assert.equal(drawn.site.path, path.split(/[/?]/)[1]);
    return drawn.url;
  };
  for (const path of ['/order/move', '/order/cancel'])
    assert.equal(
      await said(`${path}?${query}`),
      `${page.ours}${path}?${query}`
    );
  // Pay the rest has its link in the form.
  assert.equal(
    await said('/order/pay', Object.fromEntries(new URLSearchParams(query))),
    `${page.ours}/order?${query}`
  );
  assert.equal(await said('/order/pay'), `${page.ours}/order`);
  for (const path of ['/access', `/access/${'ab'.repeat(60)}`])
    assert.equal(await said(path, { email: BUYER }), `${page.ours}${path}`);
  assert.equal(emails.length, 0);

  // And at the address it offers, the press works.
  const done = await press(`${page.ours}/order/cancel?${query}`);
  assert.equal(done.status, 303);
  const to = new URL(done.headers.get('Location')!);
  assert.equal(to.origin, page.ours);
  assert.equal(to.searchParams.get('order'), orderId);
});

test('signing in stands on levuche.page from the email to the purchases', async () => {
  const page = await sellingPage('signhome', {
    domain: 'www.sign-home.example',
  });
  await env.DB.prepare(
    `INSERT INTO owner_programs (program_id, site_id, is_open)
     VALUES (?1, ?2, 1)`
  )
    .bind('d'.repeat(24), page.site.id)
    .run();
  await paidOrder(page);
  // The footer of the creator's page leads straight there.
  assert.equal(
    (await drawnBy<{ account: string }>(await ask(`${page.home}/`))).account,
    `${page.ours}/account`
  );

  assert.equal(
    (await press(`${page.ours}/access`, { email: BUYER })).status,
    200
  );
  assert.equal(emails.length, 1);
  const link = /https:\/\/\S+\/access\/[0-9a-f]+/.exec(emails[0].text)![0];
  assert.ok(link.startsWith(`${page.ours}/access/`));
  assert.ok(!JSON.stringify(emails[0]).includes('sign-home.example'));

  await onlyOurs(await ask(link), link);
  const signed = await press(link);
  assert.equal(signed.status, 303);
  const cookie = signed.headers.get('Set-Cookie')!.split(';')[0];
  const at = `${page.ours}/account`;
  const account = await ask(at, { headers: { Cookie: cookie } });
  assert.equal(account.status, 200);
  await onlyOurs(account, at);
  const { view, pages } = await drawnBy<{
    pages: string;
    view: {
      bought: { bought: { href: string }[] };
      shares: { link: string }[];
    };
  }>(account);
  assert.equal(pages, page.home);
  const [bought] = view.bought.bought;
  assert.match(bought.href, /^\/order\?order=/);
  assert.equal((await ask(new URL(bought.href, at).href)).status, 200);
  // What a fan shares is the page, at the address people know.
  assert.ok(view.shares[0].link.startsWith(`${page.home}/?`));
});

test('a creator’s own page at one of these addresses stays with their pages', async () => {
  const page = await sellingPage('ownaccount', {
    domain: 'www.own-account.example',
  });
  // Made before the address was kept for buyers.
  const row = await env.DB.prepare(
    'SELECT snapshot FROM versions WHERE site_id = ?1'
  )
    .bind(page.site.id)
    .first<{ snapshot: string }>();
  const snapshot = JSON.parse(row!.snapshot);
  snapshot.pages.push({ ...snapshot.pages[0], path: 'account' });
  await env.DB.prepare('UPDATE versions SET snapshot = ?2 WHERE site_id = ?1')
    .bind(page.site.id, JSON.stringify(snapshot))
    .run();
  const shown = await ask(`${page.home}/account`);
  assert.equal(shown.status, 200);
  assert.match(await shown.text(), /^page /);
  assert.equal(
    (await ask(`${page.ours}/account`)).headers.get('Location'),
    `${page.home}/account`
  );
  // The others are the buyers' still.
  assert.equal((await ask(`${page.home}/access`)).status, 302);
});

test('on the dev host a buyer’s pages stand under the page’s own path', async () => {
  const page = await sellingPage('devhome', {
    amount: 0,
    domain: 'www.dev-home.example',
  });
  const dev = { ...env, SITES_PATH_HOST: 'sites-dev.levuche.com' };
  const ours = 'https://sites-dev.levuche.com/devhome';
  const old = await ask(`${page.home}/order?order=1&token=2`, {}, dev);
  assert.equal(old.headers.get('Location'), `${ours}/order?order=1&token=2`);
  const done = await book(`${page.home}${page.buyPath}`, dev);
  const to = new URL(done.headers.get('Location')!);
  assert.equal(`${to.origin}${to.pathname}`, `${ours}/order`);
  assert.equal((await ask(to.href, {}, dev)).status, 200);
});

test('an error page of a buyer’s address leads to the page’s home at a domain of its own', async () => {
  const drawn = async (address: string) =>
    (
      await drawnBy<{ url: string }>(
        await failed(new Request(address), env, renderer)
      )
    ).url;
  assert.equal(
    await drawn('https://www.any.example/order?order=1&token=2'),
    'https://www.any.example/'
  );
  for (const same of [
    'https://any.levuche.page/order?order=1&token=2',
    'https://www.any.example/shop?x=1',
  ])
    assert.equal(await drawn(same), same);
});
