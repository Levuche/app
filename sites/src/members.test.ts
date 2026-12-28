// The members area (#383) and a member's own membership (#384), against a
// local D1 with the app's real migrations and a stand-in Buildbase (fetch is
// swapped). Every person, order, price and key here is made up.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import '../../src/test/load-ui.ts';
import type { AccessView, AccountView } from '@/components/page-account-view';
import type {
  MembershipView,
  MembersView,
} from '@/components/page-members-view';
import { siteStore, type SiteSnapshot } from '../../src/lib/db.ts';
import { sealAccess } from '../../src/lib/selling/buyer-access.ts';
import {
  membershipText,
  type MembershipTerms,
} from '../../src/lib/selling/memberships.ts';
import { starterBlocks } from '../../src/lib/starter.ts';
import { migratedD1 } from '../../src/test/d1.ts';
import { groupedD1 } from '../../src/test/selling-groups.ts';
import { listedSites, type Renderer, serve, type SitesEnv } from './serve.ts';

const SECRET = 'a-made-up-secret-of-32-characters!';
const FAN = 'fan@example.com';
const ITEM = 'b'.repeat(24);
const TERMS: MembershipTerms = {
  trialDays: 0,
  tiers: [
    {
      id: 't1',
      name: 'Fan',
      perks: ['Posts'],
      month: { variantId: 'v1', priceId: 'p1', amount: 500 },
      year: { variantId: 'v2', priceId: 'p2', amount: 5000 },
    },
    {
      id: 't2',
      name: 'Friend',
      perks: ['Posts', 'Calls'],
      month: { variantId: 'v3', priceId: 'p3', amount: 1500 },
    },
  ],
};

/** One order of a membership in the stand-in, by its buyer's email. */
interface Held {
  id: string;
  email: string;
  workspaceId: string;
  access: 'available' | 'expired' | 'revoked';
  /** What the access is to; the seller's own workspace when left out. */
  resourceId?: string;
  sub: Record<string, unknown>;
}

const dir = mkdtempSync(join(tmpdir(), 'levuche-members-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let env: SitesEnv;
const realFetch = globalThis.fetch;
let held: Held[] = [];
let down: 'orders' | 'order' | 'change' | null = null;
let dueNow = 734;
let changes: { path: string; body: unknown }[] = [];

const json = (status: number, value: unknown) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const subOf = (n: number) => String(n).repeat(24);
/** A member's order, as Buildbase keeps it. */
const hold = (
  workspaceId: string,
  more: Partial<Omit<Held, 'sub'>> & { sub?: Record<string, unknown> } = {}
): Held => {
  const n = held.length + 1;
  const one: Held = {
    id: `${String(n).padStart(23, '0')}a`,
    email: FAN,
    workspaceId,
    access: 'available',
    ...more,
    sub: {
      _id: subOf(n),
      itemId: ITEM,
      itemTitle: 'The club',
      variantId: 'v1',
      currency: 'usd',
      amount: 500,
      nextPeriodAmount: 500,
      status: 'active',
      cancelAtPeriodEnd: false,
      currentPeriodEnd: '2027-01-28T10:00:00.000Z',
      trialEnd: null,
      endsAt: null,
      endedAt: null,
      latestInvoiceUrl: null,
      pendingChange: null,
      ...more.sub,
    },
  };
  held.push(one);
  return one;
};

const orderOf = (one: Held) => ({
  _id: one.id,
  checkout: 'complete',
  paymentStatus: 'paid',
  paidAt: '2026-12-28T10:00:00Z',
  seller: {
    subject: { type: 'workspace', id: one.workspaceId },
    displayName: 'Maya',
  },
  currency: 'usd',
  total: 500,
  refunded: 0,
  lines: [{ itemId: ITEM, itemTitle: 'The club', typeKey: 'membership' }],
});

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  env = {
    DB: groupedD1(proxy.env.DB),
    BUILD_ID: 'test',
    SELLING: 'on',
    BUYER_ACCOUNTS: 'on',
    BUYER_ACCESS_SECRET: SECRET,
    BUILDBASE_API_TOKEN: 'org1:made-up',
    BUILDBASE_SERVER_URL: 'https://bb.test',
  };
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const sent = new Headers(init?.headers);
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    if (url.pathname === '/api/v1/server/commerce/buyers/orders') {
      assert.equal(sent.get('authorization'), 'Bearer org1:made-up');
      if (down === 'orders') return json(500, {});
      const docs = held
        .filter(
          (one) =>
            one.email === url.searchParams.get('email') &&
            one.workspaceId === url.searchParams.get('sellerId')
        )
        .map((one) => ({ ...orderOf(one), token: `token_${one.id}` }));
      return json(200, {
        success: true,
        data: { docs, total: docs.length, page: 1, limit: 100 },
      });
    }
    const guest = /^\/api\/v1\/guest\/org1\/orders\/(\w+)$/.exec(url.pathname);
    if (guest) {
      if (down === 'order') return json(503, {});
      // The order's own token opens it; the org key never goes with it.
      assert.equal(sent.get('authorization'), null);
      const one = held.find(({ id }) => id === guest[1]);
      if (!one || sent.get('x-order-token') !== `token_${one.id}`)
        return json(404, {});
      const given = one.access === 'available';
      const holding = (kind: string, more: object) => ({
        _id: `${kind}`,
        kind,
        state: one.access,
        ...more,
      });
      return json(200, {
        success: true,
        data: {
          order: orderOf(one),
          holdings: [
            holding('access', {
              resource: {
                type: 'levuche_members',
                id: one.resourceId ?? one.workspaceId,
              },
            }),
            holding('message', {
              content: given
                ? { text: 'Welcome in!\n\nhttps://chat.example/join' }
                : null,
            }),
          ],
          subscription: one.sub,
        },
      });
    }
    const path =
      /^\/api\/v1\/server\/commerce\/subscriptions\/(\d+)\/([\w-]+)$/.exec(
        url.pathname
      );
    if (path) {
      assert.equal(sent.get('authorization'), 'Bearer org1:made-up');
      const one = held.find(({ sub }) => sub._id === path[1])!;
      if (path[2] === 'change-preview')
        return json(200, {
          success: true,
          data: {
            to: { variantId: url.searchParams.get('variantId'), amount: 1500 },
            currency: 'usd',
            dueNow,
            effectiveAt: null,
          },
        });
      assert.ok(sent.get('idempotency-key'));
      if (down === 'change') return json(422, {});
      changes.push({ path: path[2], body });
      if (path[2] === 'cancel') one.sub.cancelAtPeriodEnd = true;
      if (path[2] === 'resume') one.sub.cancelAtPeriodEnd = false;
      if (path[2] === 'change') {
        one.sub.variantId = body.variantId;
        one.sub.pendingChange = null;
      }
      return json(200, { success: true, data: one.sub });
    }
    throw new Error(`Not expected: ${url.pathname}`);
  }) as typeof fetch;
});

beforeEach(() => {
  held = [];
  down = null;
  dueNow = 734;
  changes = [];
});

after(async () => {
  globalThis.fetch = realFetch;
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

/** Answers with what it was given, so nothing drawn is missed. */
const renderer = {
  account: ({ view }: { view: unknown }) => JSON.stringify(view),
  missing: ({ why }: { why: string }) => `missing ${why}`,
  page: ({ page, snapshot }: { page: unknown; snapshot: SiteSnapshot }) =>
    JSON.stringify({ page, snapshot }),
  share: async () => new ArrayBuffer(1),
} as unknown as Renderer;

const ask = (url: string, init: RequestInit = {}, settings: SitesEnv = env) =>
  serve(new Request(url, init), settings, renderer);
const view = async <T>(response: Response) =>
  JSON.parse(await response.text()) as T;

const SECTIONS = {
  everyone: 'Words for everyone',
  all: 'Words for all members',
  friend: 'Words for friends',
  gone: 'Words for a tier nobody has',
};

/** A live page with members-only sections and a membership put on sale. */
async function live(handle: string, sold: MembershipTerms[] = [TERMS]) {
  const workspaceId = `ws-${handle}`;
  const store = siteStore(env.DB, { workspaceId });
  const site = await store.create(handle, starterBlocks(handle));
  assert.ok(site);
  const [home] = await store.pages(site.id);
  for (const [who, text] of Object.entries(SECTIONS))
    assert.ok(
      await store.addBlock(home.id, 'text-block', {
        text,
        ...{
          everyone: {},
          all: { membersOnly: 'all' },
          friend: { membersOnly: 't2' },
          gone: { membersOnly: 't9' },
        }[who],
      })
    );
  for (const [n, terms] of sold.entries())
    await env.DB.prepare(
      `INSERT INTO sale_confirmations (id, site_id, block_id, item_id,
         variant_id, price_id, amount, currency, type_key, fee_rule_hash,
         terms_version, user_id, membership, confirmed_at)
       VALUES (?1, ?2, 'b1', ?3, 'v1', 'p1', 500, 'usd', 'membership', ?4,
         't1', 'user-1', ?5, ?6)`
    )
      .bind(
        `${handle}-${n}`,
        site.id,
        ITEM,
        'a'.repeat(64),
        membershipText(terms),
        `2026-12-2${n}T10:00:00.000Z`
      )
      .run();
  assert.equal(await store.publish(site.id, 'user-1', null), 1);
  const base = `https://${handle}.levuche.page`;
  const cookie = `__Host-levuche_buyer=${await sealAccess(SECRET, 'cookie', site.id, FAN)}`;
  const signed = { headers: { Cookie: cookie } };
  return {
    store,
    site,
    workspaceId,
    home: base,
    cookie,
    members: async () =>
      view<MembersView>(await ask(`${base}/members`, signed)),
    membership: async (id: string, more = '') =>
      view<MembershipView>(
        await ask(`${base}/account/membership?order=${id}${more}`, signed)
      ),
    press: (fields: Record<string, string>, headers = {}) =>
      ask(`${base}/account/membership`, {
        method: 'POST',
        body: new URLSearchParams(fields),
        headers: { Origin: base, Cookie: cookie, ...headers },
      }),
  };
}

const words = (shown: MembersView) =>
  shown.view === 'members' && shown.state === 'open'
    ? shown.sections.map((one) => one.props.text)
    : null;

test('a visitor is never sent a members-only section, anywhere on the page', async () => {
  const { store, site, home } = await live('mem-public');
  const kept = Object.entries(SECTIONS).filter(([who]) => who !== 'everyone');
  const looks = [
    await ask(`${home}/`),
    await ask(`${home}/members`),
    await ask(`${home}/sitemap.xml`),
    await ask(`${home}/?form=none`, {
      method: 'POST',
      body: new URLSearchParams({ q0: 'x' }),
      headers: { Origin: home },
    }),
  ];
  for (const look of looks) {
    const text = await look.text();
    for (const [, said] of kept) assert.ok(!text.includes(said), look.url);
  }
  assert.ok((await (await ask(`${home}/`)).text()).includes(SECTIONS.everyone));
  // Nor on a private preview link, which anyone may be sent.
  const link = await store.makePreviewLink(site.id, { days: 1, by: 'user-1' });
  assert.ok(link);
  const shown = await ask(
    `https://levuche.page/preview/mem-public/${link.code}`
  );
  assert.equal(shown.status, 200);
  const text = await shown.text();
  assert.ok(text.includes(SECTIONS.everyone));
  for (const [, said] of kept) assert.ok(!text.includes(said));
  assert.ok(Array.isArray(await listedSites(env.DB)));
});

test('the members area says who it’s for, with ways in, until signed in', async () => {
  const { home } = await live('mem-closed');
  const page = await ask(`${home}/members`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('Cache-Control') ?? '', /no-store/);
  assert.match(page.headers.get('X-Robots-Tag') ?? '', /noindex/);
  const shown = await view<MembersView>(page);
  assert.deepEqual(shown, {
    view: 'members',
    state: 'closed',
    joinHref: `${home}/`,
    accountHref: null,
    signInHref: '/access?to=members',
    email: null,
  });
  // Signing in from there comes back to it.
  const form = await view<AccessView>(await ask(`${home}/access?to=members`));
  assert.deepEqual(form.fields, { to: 'members' });
});

test('a member sees what their tier opens, and no more', async () => {
  const { workspaceId, members } = await live('mem-tiers');
  const fan = hold(workspaceId);
  const shown = await members();
  assert.deepEqual(words(shown), [SECTIONS.all]);
  assert.ok(shown.state === 'open');
  assert.equal(shown.tier, 'Fan');
  assert.deepEqual(shown.welcome, ['Welcome in!']);
  assert.equal(shown.community, 'https://chat.example/join');
  assert.equal(shown.manageHref, `/account/membership?order=${fan.id}`);
  // The yearly price of a tier is the same tier.
  fan.sub.variantId = 'v2';
  assert.deepEqual(words(await members()), [SECTIONS.all]);
  fan.sub.variantId = 'v3';
  assert.deepEqual(words(await members()), [SECTIONS.all, SECTIONS.friend]);
  // A variant this page never sold is a member of no tier.
  fan.sub.variantId = 'v9';
  assert.deepEqual(words(await members()), [SECTIONS.all]);
});

test('only access Buildbase gives now, to this page, opens it', async () => {
  const { workspaceId, members } = await live('mem-access');
  // Someone else's, another page's, and one for another page's area.
  hold(workspaceId, { email: 'other@example.com' });
  hold('ws-another');
  hold(workspaceId, { resourceId: 'ws-another' });
  hold(workspaceId, { access: 'revoked' });
  hold(workspaceId, {
    access: 'expired',
    sub: { status: 'ended', endedAt: '2026-12-01T00:00:00.000Z' },
  });
  assert.equal((await members()).state, 'closed');
  // A failed payment's days of grace, and a cancelled period still paid for.
  const one = hold(workspaceId, { sub: { status: 'past_due' } });
  assert.equal((await members()).state, 'open');
  Object.assign(one.sub, { status: 'active', cancelAtPeriodEnd: true });
  assert.equal((await members()).state, 'open');
});

test('when Buildbase can’t say, nobody is told they aren’t a member', async () => {
  const { workspaceId, home, cookie } = await live('mem-busy');
  hold(workspaceId);
  for (const what of ['orders', 'order'] as const) {
    down = what;
    const page = await ask(`${home}/members`, { headers: { Cookie: cookie } });
    assert.equal(page.status, 503);
    assert.equal((await view<MembersView>(page)).state, 'busy');
  }
});

test('a member of a tier the creator changed or took away keeps their place', async () => {
  // First sold with a Friend tier at 15; now Fan costs 20 and Friend is gone.
  const now: MembershipTerms = {
    trialDays: 0,
    tiers: [
      {
        ...TERMS.tiers[0],
        name: 'Supporter',
        month: { variantId: 'v1', priceId: 'p9', amount: 2000 },
        year: undefined,
      },
    ],
  };
  const { workspaceId, members, membership } = await live('mem-old', [
    TERMS,
    now,
  ]);
  const one = hold(workspaceId, { sub: { variantId: 'v3', amount: 1500 } });
  const shown = await members();
  assert.deepEqual(words(shown), [SECTIONS.all, SECTIONS.friend]);
  assert.ok(shown.state === 'open');
  assert.equal(shown.tier, 'Friend');
  // They may move only to what is sold now.
  const page = await membership(one.id);
  assert.ok(page.state === 'shown');
  assert.deepEqual(
    page.moves.map(({ name, amount }) => ({ name, amount })),
    [{ name: 'Supporter', amount: 2000 }]
  );
});

test('a member cancels, and keeps it after all', async () => {
  const { workspaceId, membership, press } = await live('mem-cancel');
  const { id, sub } = hold(workspaceId);
  const first = await membership(id);
  assert.ok(first.state === 'shown');
  assert.equal(first.tier, 'Fan');
  assert.equal(first.period, 'month');
  assert.deepEqual(first.member.nextCharge, {
    amount: 500,
    date: '2027-01-28',
  });
  const done = await press({ do: 'cancel', order: id });
  assert.equal(done.status, 303);
  assert.equal(
    done.headers.get('Location'),
    `/account/membership?order=${id}&done=cancelled`
  );
  // Always at the end of what they paid for, whatever is sent.
  assert.deepEqual(changes, [
    { path: 'cancel', body: { mode: 'at_period_end' } },
  ]);
  const ending = await membership(id, '&done=cancelled');
  assert.ok(ending.state === 'shown');
  assert.equal(ending.member.status, 'ending');
  assert.equal(ending.member.endsOn, '2027-01-28');
  assert.equal(ending.done, 'cancelled');
  // That it's kept no longer holds, whatever an old address says.
  const old = await membership(id, '&done=kept');
  assert.ok(old.state === 'shown');
  assert.equal(old.done, null);
  assert.deepEqual(ending.moves, []);
  // A second press changes nothing more.
  await press({ do: 'cancel', order: id });
  assert.equal(changes.length, 1);
  await press({ do: 'keep', order: id });
  assert.equal(sub.cancelAtPeriodEnd, false);
});

test('someone whose card is refused leaves at once, with nothing more to pay', async () => {
  const { workspaceId, press } = await live('mem-refused');
  const { id } = hold(workspaceId, { sub: { status: 'past_due' } });
  const done = await press({ do: 'cancel', order: id });
  assert.equal(
    done.headers.get('Location'),
    `/account/membership?order=${id}&done=over`
  );
  assert.deepEqual(changes, [{ path: 'cancel', body: { mode: 'now' } }]);
});

test('a move shows what it costs first, and charges no more than that', async () => {
  const { workspaceId, membership, press } = await live('mem-move');
  const { id, sub } = hold(workspaceId);
  const shown = await view<MembershipView>(
    await press({ do: 'move', order: id, plan: 'v3' })
  );
  assert.ok(shown.state === 'shown');
  assert.equal(shown.preview?.dueNow, 734);
  assert.equal(shown.preview?.name, 'Friend');
  assert.equal(changes.length, 0);
  // It went up since: they see it again before anything is charged.
  dueNow = 900;
  const again = await view<MembershipView>(
    await press({ do: 'confirm', order: id, plan: 'v3', agreed: '734' })
  );
  assert.ok(again.state === 'shown');
  assert.equal(again.preview?.changed, true);
  assert.equal(changes.length, 0);
  // A little less, as the period runs on, goes ahead.
  dueNow = 733;
  const done = await press({
    do: 'confirm',
    order: id,
    plan: 'v3',
    agreed: '734',
  });
  assert.match(done.headers.get('Location')!, /done=moved$/);
  assert.equal(sub.variantId, 'v3');
  // To a tier for years, or one that isn't sold: nothing.
  for (const plan of ['v2', 'v9', ''])
    await press({ do: 'confirm', order: id, plan, agreed: '99999' });
  assert.equal(changes.length, 1);
  // A move that waits is taken back before another.
  sub.pendingChange = {
    to: { variantId: 'v1', amount: 700 },
    effectiveAt: '2027-01-28T10:00:00.000Z',
  };
  const waits = await membership(id);
  assert.ok(waits.state === 'shown');
  assert.deepEqual(waits.movesTo, { name: 'Fan', date: '2027-01-28' });
  assert.equal(waits.member.nextCharge?.amount, 700);
  assert.deepEqual(waits.moves, []);
  await press({ do: 'stay', order: id });
  assert.deepEqual(changes.at(-1), {
    path: 'change',
    body: { variantId: 'v3' },
  });
});

test('nobody changes a membership that isn’t theirs', async () => {
  const { workspaceId, home, press, membership } = await live('mem-theirs');
  const theirs = hold(workspaceId, { email: 'other@example.com' });
  const elsewhere = hold('ws-another');
  const mine = hold(workspaceId);
  for (const { id } of [theirs, elsewhere]) {
    const done = await press({ do: 'cancel', order: id });
    assert.equal(done.headers.get('Location'), '/account');
  }
  // By its subscription's id, from another site, or signed out.
  await press({ do: 'cancel', order: String(theirs.sub._id) });
  const evil = await press(
    { do: 'cancel', order: mine.id },
    { Origin: 'https://evil.example' }
  );
  assert.equal(evil.status, 403);
  const out = await press({ do: 'cancel', order: mine.id }, { Cookie: '' });
  assert.equal(out.headers.get('Location'), '/access');
  assert.equal(changes.length, 0);
  // One refused, and one that got no answer, say so.
  down = 'change';
  const refused = await press({ do: 'cancel', order: mine.id });
  assert.match(refused.headers.get('Location')!, /done=failed$/);
  const shown = await membership(mine.id, '&done=<b>');
  assert.ok(shown.state === 'shown');
  assert.equal(shown.done, null);
  assert.equal((await ask(`${home}/members`, { method: 'POST' })).status, 405);
});

test('it stays open while the page is paused, and isn’t there without a membership', async () => {
  const { workspaceId, site, members, home, cookie } = await live('mem-paused');
  hold(workspaceId);
  await env.DB.prepare("UPDATE sites SET status = 'paused' WHERE id = ?1")
    .bind(site.id)
    .run();
  assert.deepEqual(words(await members()), [SECTIONS.all]);
  const account = await view<AccountView>(
    await ask(`${home}/account`, { headers: { Cookie: cookie } })
  );
  assert.equal(
    account.bought?.bought[0].href,
    `/account/membership?order=${held[0].id}`
  );
  const plain = await live('mem-none', []);
  assert.equal((await ask(`${plain.home}/members`)).status, 404);
});
