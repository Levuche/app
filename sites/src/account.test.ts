// Signing in as a buyer on a creator's page (#381), against a local D1 with
// the app's real migrations and a stand-in Buildbase (fetch is swapped).
// Every person, order and key here is made up.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import type { AccessView, AccountView } from '@/components/page-account-view';
import { starterBlocks } from '../../src/lib/starter.ts';
import { siteStore } from '../../src/lib/db.ts';
import {
  clearBuyerAccess,
  LINKS_AN_HOUR,
  sealAccess,
} from '../../src/lib/selling/buyer-access.ts';
import { migratedD1 } from '../../src/test/d1.ts';
import { type Renderer, serve, type SitesEnv } from './serve.ts';

const SECRET = 'a-made-up-secret-of-32-characters!';
const BUYER = 'fan@example.com';
const ORDER = 'a'.repeat(24);
const PROGRAM = 'c'.repeat(24);

const dir = mkdtempSync(join(tmpdir(), 'levuche-account-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let env: SitesEnv;
const realFetch = globalThis.fetch;

let calls: { url: URL; body: Record<string, unknown> | null }[] = [];
let answers = { orders: 200, affiliates: 200 };

const json = (status: number, value: unknown) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  env = {
    DB: proxy.env.DB,
    BUILD_ID: 'test',
    SELLING: 'on',
    OWNER_AFFILIATES: 'on',
    BUYER_ACCOUNTS: 'on',
    BUYER_ACCESS_SECRET: SECRET,
    BUILDBASE_API_TOKEN: 'org1:made-up',
    BUILDBASE_SERVER_URL: 'https://bb.test',
  };
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({
      url,
      body: init?.body ? JSON.parse(String(init.body)) : null,
    });
    assert.equal(
      new Headers(init?.headers).get('authorization'),
      'Bearer org1:made-up'
    );
    if (url.pathname === '/api/v1/server/emails/send') return json(200, {});
    const mine = url.searchParams.get('email') === BUYER;
    if (url.pathname === '/api/v1/server/commerce/buyers/orders')
      return json(answers.orders, {
        docs: mine
          ? [
              {
                _id: ORDER,
                token: 'tok_made_up',
                checkout: 'complete',
                paymentStatus: 'paid',
                paidAt: '2026-12-01T10:00:00Z',
                seller: {
                  subject: {
                    type: 'workspace',
                    id: url.searchParams.get('sellerId'),
                  },
                  displayName: 'Maya',
                },
                currency: 'USD',
                total: 500,
                refunded: 0,
                lines: [{ itemTitle: 'Wallpapers', typeKey: 'download' }],
              },
            ]
          : [],
        total: mine ? 1 : 0,
        page: 1,
        limit: 20,
      });
    if (url.pathname === '/api/v1/server/commerce/affiliates')
      return json(answers.affiliates, {
        docs: mine
          ? [
              {
                programId: url.searchParams.get('programId'),
                code: 'FAN10',
                status: 'active',
                totals: [
                  { currency: 'usd', pending: 100, approved: 0, paid: 0 },
                ],
              },
            ]
          : [],
      });
    throw new Error(`Not expected: ${url.pathname}`);
  }) as typeof fetch;
});

beforeEach(() => {
  calls = [];
  answers = { orders: 200, affiliates: 200 };
});

after(async () => {
  globalThis.fetch = realFetch;
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const renderer = {
  account: ({ view }: { view: unknown }) => JSON.stringify(view),
  missing: ({ why }: { why: string }) => `missing ${why}`,
  page: ({ account }: { account?: string | null }) =>
    `page account=${account ?? 'none'}`,
} as unknown as Renderer;

async function ask(
  url: string,
  init: RequestInit & { headers?: Record<string, string> } = {},
  settings: SitesEnv = env
) {
  const work: Promise<unknown>[] = [];
  const response = await serve(
    new Request(url, init),
    settings,
    renderer,
    undefined,
    (one) => work.push(one)
  );
  await Promise.all(work);
  return response;
}

const post = (
  url: string,
  fields: Record<string, string> = {},
  headers: Record<string, string> = {},
  settings: SitesEnv = env
) =>
  ask(
    url,
    {
      method: 'POST',
      body: new URLSearchParams(fields),
      headers: { Origin: new URL(url).origin, ...headers },
    },
    settings
  );

async function live(handle: string) {
  const store = siteStore(env.DB, { workspaceId: `ws-${handle}` });
  const site = await store.create(handle, starterBlocks(handle));
  assert.ok(site);
  assert.equal(await store.publish(site.id, 'user-1', null), 1);
  return { store, site, home: `https://${handle}.levuche.page` };
}

const emails = () =>
  calls.filter((one) => one.url.pathname.endsWith('/emails/send'));
const linkIn = (text: unknown) =>
  /https:\/\/\S+\/access\/[\w-]+/.exec(String(text))![0];

/** Signs in through the email, and gives the cookie to send back. */
async function signIn(home: string) {
  await post(`${home}/access`, { email: BUYER });
  const link = linkIn(emails().at(-1)!.body!.text);
  const done = await post(link);
  assert.equal(done.status, 303);
  return {
    link,
    cookie: done.headers.get('Set-Cookie')!.split(';')[0],
    done,
  };
}

const view = async <T>(response: Response) =>
  JSON.parse(await response.text()) as T;

test('a buyer signs in with the emailed link and sees what they bought', async () => {
  const { site, home } = await live('buyer-in');
  const form = await ask(`${home}/access`);
  assert.equal(form.status, 200);
  assert.equal((await view<AccessView>(form)).state, 'form');

  const { link, cookie, done } = await signIn(home);
  assert.ok(link.startsWith(`${home}/access/`));
  assert.equal(done.headers.get('Location'), '/account');
  assert.match(
    done.headers.get('Set-Cookie')!,
    /^__Host-levuche_buyer=[\w-]+; Path=\/; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax$/
  );

  const page = await ask(`${home}/account`, { headers: { Cookie: cookie } });
  assert.equal(page.status, 200);
  const shown = await view<AccountView>(page);
  assert.equal(shown.email, BUYER);
  assert.deepEqual(
    shown.bought?.bought.map(({ title, href }) => ({ title, href })),
    [
      {
        title: 'Wallpapers',
        href: `/order?order=${ORDER}&token=tok_made_up`,
      },
    ]
  );
  assert.deepEqual(shown.shares, []);
  // Asked for this page's own workspace, and nobody else's.
  const asked = calls.findLast((one) => one.url.pathname.endsWith('/orders'));
  assert.equal(asked!.url.searchParams.get('sellerId'), 'ws-buyer-in');

  // Never the email or a link in the database.
  const { results } = await env.DB.prepare(
    'SELECT * FROM buyer_access WHERE site_id = ?1'
  )
    .bind(site.id)
    .all();
  assert.ok(results.length);
  assert.ok(!JSON.stringify(results).includes('example.com'));
  assert.ok(!JSON.stringify(results).includes(link.split('/').at(-1)!));
});

test('nothing here is kept, indexed or passed on', async () => {
  const { home } = await live('buyer-headers');
  const { cookie } = await signIn(home);
  for (const response of [
    await ask(`${home}/access`),
    await ask(`${home}/account`),
    await ask(`${home}/account`, { headers: { Cookie: cookie } }),
  ]) {
    assert.match(response.headers.get('Cache-Control') ?? '', /no-store/);
    assert.match(response.headers.get('X-Robots-Tag') ?? '', /noindex/);
    assert.equal(response.headers.get('Referrer-Policy'), 'same-origin');
    assert.match(
      response.headers.get('Content-Security-Policy') ?? '',
      /form-action 'self'/
    );
  }
});

test('the answer never says whether the email bought here', async () => {
  const { home } = await live('buyer-quiet');
  const known = await post(`${home}/access`, { email: BUYER });
  assert.equal(emails().length, 1);
  const unknown = await post(`${home}/access`, { email: 'no@example.com' });
  assert.equal(emails().length, 1);
  assert.equal(known.status, unknown.status);
  assert.equal(
    (await known.text()).replaceAll(BUYER, 'x'),
    (await unknown.text()).replaceAll('no@example.com', 'x')
  );
  // Nor when Buildbase is down: nothing goes, and it reads the same.
  answers.orders = 500;
  assert.equal(
    (await post(`${home}/access`, { email: BUYER })).status,
    known.status
  );
  assert.equal(emails().length, 1);
});

test('the answer goes out before Buildbase is asked', async () => {
  const { home } = await live('buyer-fast');
  let work: Promise<unknown> | undefined;
  const response = await serve(
    new Request(`${home}/access`, {
      method: 'POST',
      body: new URLSearchParams({ email: BUYER }),
      headers: { Origin: home },
    }),
    env,
    renderer,
    undefined,
    (one) => {
      work = one;
    }
  );
  assert.equal(response.status, 200);
  assert.ok(work);
  assert.equal(emails().length, 0);
  await work;
  assert.equal(emails().length, 1);
});

test('a link works once, and only its Continue uses it', async () => {
  const { home } = await live('buyer-once');
  await post(`${home}/access`, { email: BUYER });
  const link = linkIn(emails()[0].body!.text);
  // A mail scanner opens it, twice, and it still works.
  for (let n = 0; n < 2; n++) {
    const landing = await view<AccessView>(await ask(link));
    assert.equal(landing.state, 'landing');
    assert.equal(landing.email, BUYER);
    assert.equal(landing.continueAction, new URL(link).pathname);
  }
  // Two presses at once: one gets in.
  const both = await Promise.all([post(link), post(link)]);
  assert.deepEqual(both.map(({ status }) => status).sort(), [303, 410]);
  assert.equal((await ask(link)).status, 410);
  const again = await post(link);
  assert.equal(again.status, 410);
  assert.equal(again.headers.get('Set-Cookie'), null);
});

test('an old, changed or borrowed link signs nobody in', async () => {
  const { site, home } = await live('buyer-bad');
  const other = await live('buyer-other');
  const hour = 60 * 60_000;
  const old = await sealAccess(
    SECRET,
    'link',
    site.id,
    BUYER,
    Date.now() - hour
  );
  const theirs = await sealAccess(SECRET, 'link', other.site.id, BUYER);
  const cookie = await sealAccess(SECRET, 'cookie', site.id, BUYER);
  for (const token of [old, theirs, cookie, 'a'.repeat(160)]) {
    const answer = await post(`${home}/access/${token}`);
    assert.equal(answer.status, 410);
    assert.equal(answer.headers.get('Set-Cookie'), null);
    assert.equal((await view<AccessView>(answer)).state, 'expired');
  }
});

test('one page’s sign-in opens no other page', async () => {
  const { home } = await live('buyer-here');
  const other = await live('buyer-there');
  const { cookie } = await signIn(home);
  const there = await ask(`${other.home}/account`, {
    headers: { Cookie: cookie },
  });
  assert.equal(there.status, 303);
  assert.equal(there.headers.get('Location'), '/access');
  // And an emailed link is no cookie.
  await post(`${home}/access`, { email: BUYER });
  const token = linkIn(emails().at(-1)!.body!.text).split('/').at(-1);
  const wrong = await ask(`${home}/account`, {
    headers: { Cookie: `__Host-levuche_buyer=${token}` },
  });
  assert.equal(wrong.status, 303);
});

test('signing out ends the cookie, even one copied before', async () => {
  const { home } = await live('buyer-out');
  const { cookie } = await signIn(home);
  const out = await post(`${home}/account/sign-out`, {}, { Cookie: cookie });
  assert.equal(out.status, 303);
  assert.match(out.headers.get('Set-Cookie')!, /Max-Age=0/);
  const back = await ask(`${home}/account`, { headers: { Cookie: cookie } });
  assert.equal(back.status, 303);
  assert.equal(back.headers.get('Location'), '/access');
});

test('another site can’t post here, and a bad email says so', async () => {
  const { home } = await live('buyer-origin');
  const evil = { Origin: 'https://evil.example' };
  assert.equal(
    (await post(`${home}/access`, { email: BUYER }, evil)).status,
    403
  );
  assert.equal((await post(`${home}/account/sign-out`, {}, evil)).status, 403);
  const bad = await post(`${home}/access`, { email: 'nope' });
  assert.equal(bad.status, 422);
  const shown = await view<AccessView>(bad);
  assert.equal(shown.invalid, true);
  assert.equal(shown.email, 'nope');
  assert.equal(calls.length, 0);
});

test('one address gets only a few links an hour, one visitor a few asks', async () => {
  const { home } = await live('buyer-limit');
  for (let n = 0; n < LINKS_AN_HOUR + 2; n++)
    assert.equal((await post(`${home}/access`, { email: BUYER })).status, 200);
  assert.equal(emails().length, LINKS_AN_HOUR);
  calls = [];
  const keys: string[] = [];
  const slow = await post(
    `${home}/access`,
    { email: BUYER },
    { 'CF-Connecting-IP': '203.0.113.9' },
    {
      ...env,
      ACCESS_LIMITER: {
        limit: async ({ key }) => {
          keys.push(key);
          return { success: false };
        },
      },
    }
  );
  assert.equal(slow.status, 429);
  assert.equal(calls.length, 0);
  assert.match(keys[0], /:203\.0\.113\.9$/);
  assert.ok(!keys[0].includes('example.com'));
});

test('a fan who bought nothing gets in, and sees their link and earnings', async () => {
  const { site, home } = await live('buyer-fan');
  await env.DB.prepare(
    'INSERT INTO owner_programs (program_id, site_id, is_open) VALUES (?1, ?2, 0)'
  )
    .bind(PROGRAM, site.id)
    .run();
  // Someone who only shares the page is told they sign in here too.
  const form = await view<AccessView>(await ask(`${home}/access`));
  assert.equal(form.sharing, true);
  const { cookie } = await signIn(home);
  const account = () => ask(`${home}/account`, { headers: { Cookie: cookie } });
  const shown = await view<AccountView>(await account());
  assert.deepEqual(shown.shares, [
    {
      programId: PROGRAM,
      code: 'FAN10',
      status: 'active',
      totals: [{ currency: 'usd', held: 100, ready: 0, paid: 0 }],
      link: `${home}/?ref=FAN10`,
      paidHref: `https://app.levuche.com/affiliates/join/${PROGRAM}`,
    },
  ]);
  // One that can't be read says so, and doesn't hide the other.
  answers.affiliates = 500;
  const half = await account();
  assert.equal(half.status, 200);
  assert.equal((await view<AccountView>(half)).shares, null);
  answers.orders = 500;
  const busy = await account();
  assert.equal(busy.status, 503);
  assert.equal((await view<AccountView>(busy)).bought, null);
  // With programs switched off here, nothing is said of them.
  const off = await ask(
    `${home}/account`,
    { headers: { Cookie: cookie } },
    { ...env, OWNER_AFFILIATES: undefined }
  );
  assert.deepEqual((await view<AccountView>(off)).shares, []);
});

test('a buyer keeps their account when the page is taken offline', async () => {
  const { site, home } = await live('buyer-paused');
  const { cookie } = await signIn(home);
  await env.DB.prepare("UPDATE sites SET status = 'paused' WHERE id = ?1")
    .bind(site.id)
    .run();
  const page = await ask(`${home}/account`, { headers: { Cookie: cookie } });
  assert.equal(page.status, 200);
});

test('switched off, the addresses are like any other', async () => {
  const { home } = await live('buyer-off');
  for (const off of [
    { ...env, BUYER_ACCOUNTS: undefined },
    { ...env, BUYER_ACCESS_SECRET: undefined },
    { ...env, BUILDBASE_API_TOKEN: undefined },
  ]) {
    assert.equal((await ask(`${home}/access`, {}, off)).status, 404);
    assert.equal((await ask(`${home}/account`, {}, off)).status, 404);
    assert.equal(
      (await post(`${home}/access`, { email: BUYER }, {}, off)).status,
      405
    );
  }
  assert.equal(calls.length, 0);
});

test('on the dev host the cookie and addresses keep to the page’s path', async () => {
  await live('buyer-dev');
  const dev = { ...env, SITES_PATH_HOST: 'sites-dev.levuche.com' };
  const home = 'https://sites-dev.levuche.com/buyer-dev';
  await post(`${home}/access`, { email: BUYER }, {}, dev);
  const link = linkIn(emails()[0].body!.text);
  assert.ok(link.startsWith(`${home}/access/`));
  const done = await post(link, {}, {}, dev);
  assert.equal(done.headers.get('Location'), '/buyer-dev/account');
  assert.match(
    done.headers.get('Set-Cookie')!,
    /^levuche_buyer=[\w-]+; Path=\/buyer-dev; /
  );
});

test('the nightly clean-up removes only what has ended', async () => {
  const { site, home } = await live('buyer-night');
  const { link } = await signIn(home);
  const count = async () =>
    (await env.DB.prepare(
      'SELECT COUNT(*) AS n FROM buyer_access WHERE site_id = ?1'
    )
      .bind(site.id)
      .first<{ n: number }>())!.n;
  assert.equal(await count(), 2);
  await clearBuyerAccess(env.DB);
  assert.equal(await count(), 2);
  assert.equal((await ask(link)).status, 410);
  await clearBuyerAccess(env.DB, Date.now() + 2 * 60 * 60_000);
  assert.equal(await count(), 0);
  // Its row is gone, and it is too old to open by then.
});
