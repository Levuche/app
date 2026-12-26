// Buying a page or a section pack (buy-action.ts): an agent's call always
// waits for the creator, even with every other group on "allow"; only an
// admin, of a page not yet bought (or without that pack), can; the summary
// carries the price; `run` refuses for an agent and opens the checkout only
// for the creator; what the request keeps never holds the checkout
// address; and a page whose packs can't be read is refused (fail closed).
// Run with `npm test`.
import '../../test/load-ui.ts';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { IWorkspace, ScopedActions } from '@buildbase/sdk';
import { McpToolError } from '@buildbase/sdk/mcp';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from '../db.ts';
import type { Actor } from '../ops/access.ts';
import { pageStore } from '../page-store.ts';
import { migratedD1 } from '../../test/d1.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-buy-action-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

/** Not bought; the creator is its admin. */
const OWN = '3'.repeat(24);
/** Already bought. */
const BOUGHT = '4'.repeat(24);
/** Not bought; the creator is an editor there. */
const EDITING = '5'.repeat(24);
/** Has the Growth pack, read with strictAbsent. */
const GROWTH = '6'.repeat(24);
/** Buildbase sent no entitlement it composed: packs can't be read. */
const UNKNOWN = '7'.repeat(24);
/** Several pages in the draft (#6): not bought, and bought with one page. */
const SEVERAL = '8'.repeat(24);
const SEVERAL_BOUGHT = '9'.repeat(24);

const workspace = {
  get: async (id: string) =>
    ({
      _id: id,
      name: id,
      entitlement:
        id === UNKNOWN
          ? { features: {} }
          : {
              planSlug: null,
              standing: 'none',
              features: {
                site: id === BOUGHT || id === SEVERAL_BOUGHT,
                'pack-growth': id === GROWTH,
              },
            },
    }) as unknown as IWorkspace,
  permissions: async (id: string) => ({
    role: id === EDITING ? 'editor' : 'admin',
    isOwner: id !== EDITING,
    permissions: ['app:site:edit', 'app:site:publish'],
  }),
} as unknown as ScopedActions['workspace'];

const purchases: string[] = [];
const bought: string[] = [];
/** A made-up amount for the packs' stand-in offers, not a price. */
const MADE_UP = { amount: 4321, currency: 'usd' };
const addOns = {
  list: async () => ({
    offers: [
      {
        slug: 'page',
        purchasable: true,
        shape: 'lifetime',
        price: { amount: 900, currency: 'usd' },
        items: [{ itemSlug: 'site', itemKind: 'feature' }],
      },
      {
        slug: 'several-pages',
        purchasable: true,
        shape: 'lifetime',
        price: { amount: 2900, currency: 'usd' },
        items: ['site', 'pages'].map((itemSlug) => ({
          itemSlug,
          itemKind: 'feature',
        })),
      },
      ...['growth', 'media'].map((pack) => ({
        slug: `made-up-${pack}`,
        purchasable: true,
        shape: 'lifetime',
        price: MADE_UP,
        items: [{ itemSlug: `pack-${pack}`, itemKind: 'feature' }],
      })),
    ],
  }),
  purchase: async (
    workspaceId: string,
    { offerSlug }: { offerSlug: string }
  ) => {
    purchases.push(workspaceId);
    bought.push(offerSlug);
    return { kind: 'checkout', url: 'https://checkout.example.test/s/1' };
  },
} as unknown as ScopedActions['addOns'];

const mod = {} as {
  buy: typeof import('./buy-action.ts');
  requests: typeof import('./requests.ts');
};

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
  mod.buy = await import('./buy-action.ts');
  mod.requests = await import('./requests.ts');
  for (const [id, handle] of [
    [OWN, 'cleo'],
    [BOUGHT, 'cleopaid'],
    [EDITING, 'cleoedits'],
    [GROWTH, 'cleogrows'],
    [UNKNOWN, 'cleounknown'],
    [SEVERAL, 'cleoseveral'],
    [SEVERAL_BOUGHT, 'cleomore'],
  ] as const)
    assert.ok(await siteStore(db, { workspaceId: id }).create(handle));
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const ctx = () =>
  ({
    bb: { workspace, addOns },
    auth: {
      sessionId: 's1',
      userId: 'u1',
      scopes: ['sites:read', 'sites:billing'],
      claims: { client_id: 'c1' },
    },
    custom: { db },
  }) as never;

type Tool = { execute: (input: never, ctx: never) => unknown };
const buy = () => mod.buy.buyTool as unknown as Tool;
async function fails(input: unknown, code: string) {
  await assert.rejects(
    async () => buy().execute(input as never, ctx()),
    (error: unknown) => error instanceof McpToolError && error.code === code
  );
}

test('buying needs its own permission and always waits for the creator', async () => {
  assert.deepEqual(mod.buy.buyTool.requiredScopes, ['sites:billing']);
  const store = mod.requests.agentRequests(db);
  // Even a creator who allows everything else is asked about buying.
  for (const group of mod.requests.SETTABLE_GROUPS)
    await store.setMode('u1', group, 'allow');
  const answer = (await buy().execute(
    { site_id: OWN, request_key: 'buy-1' } as never,
    ctx()
  )) as Record<string, unknown>;
  assert.equal(answer.status, 'waiting_for_creator');
  assert.match(String(answer.summary), /cleo\.levuche\.page/);
  assert.match(String(answer.summary), /\$9, paid once/);
  assert.deepEqual(purchases, []);
  for (const group of mod.requests.SETTABLE_GROUPS)
    await store.setMode('u1', group, 'ask');
});

test('a site with several pages asks for their price, bought or not (#6)', async () => {
  for (const id of [SEVERAL, SEVERAL_BOUGHT]) {
    const site = (await siteStore(db, { workspaceId: id }).current())!;
    await pageStore(db, { workspaceId: id }).add(
      site.id,
      { title: 'Shop', path: 'shop' },
      []
    );
    const answer = (await buy().execute(
      { site_id: id, request_key: `buy-${id}` } as never,
      ctx()
    )) as Record<string, unknown>;
    assert.equal(answer.status, 'waiting_for_creator');
    assert.match(String(answer.summary), /with its 2 pages.*\$29, paid once/);
  }
});

test('only an admin, of a page not yet bought, can', async () => {
  await fails(
    { site_id: BOUGHT, request_key: 'buy-paid' },
    'nothing_to_change'
  );
  await fails({ site_id: EDITING, request_key: 'buy-editor' }, 'forbidden');
});

test('only the creator opens the checkout, and the request never keeps it', async () => {
  const agent: Actor = {
    userId: 'u1',
    via: 'agent',
    clientId: 'c1',
    workspace,
    addOns,
  };
  await assert.rejects(
    mod.buy.buySite.run(agent, { db }, { site_id: OWN }),
    (error: unknown) =>
      error instanceof McpToolError && error.code === 'forbidden'
  );
  assert.deepEqual(purchases, []);

  const creator: Actor = { userId: 'u1', via: 'dashboard', workspace, addOns };
  // From a place Levuche doesn't sell in, no checkout is opened.
  for (const run of [
    () => mod.buy.buySite.run(creator, { db, closed: true }, { site_id: OWN }),
    () =>
      mod.buy.buySectionPack.run(
        creator,
        { db, closed: true },
        { site_id: OWN, pack: 'growth' }
      ),
  ])
    await assert.rejects(
      run,
      (error: unknown) =>
        error instanceof McpToolError &&
        error.code === 'not_now' &&
        /country or region/.test(error.message)
    );
  assert.deepEqual(purchases, []);

  const outcome = await mod.buy.buySite.run(creator, { db }, { site_id: OWN });
  assert.equal(outcome.checkout_url, 'https://checkout.example.test/s/1');
  assert.deepEqual(purchases, [OWN]);
  assert.deepEqual(mod.buy.keptOutcome(outcome), { checkout_started: true });
});

const buyPack = () => mod.buy.buyPackTool as unknown as Tool;
async function packFails(input: unknown, code: string) {
  await assert.rejects(
    async () => buyPack().execute(input as never, ctx()),
    (error: unknown) => error instanceof McpToolError && error.code === code
  );
}

test('a section pack: its own permission, always asks, with the offer’s price', async () => {
  assert.deepEqual(mod.buy.buyPackTool.requiredScopes, ['sites:billing']);
  const store = mod.requests.agentRequests(db);
  for (const group of mod.requests.SETTABLE_GROUPS)
    await store.setMode('u1', group, 'allow');
  const answer = (await buyPack().execute(
    { site_id: OWN, pack: 'growth', request_key: 'pack-1' } as never,
    ctx()
  )) as Record<string, unknown>;
  assert.equal(answer.status, 'waiting_for_creator');
  const { formatPrice } = await import('../billing.ts');
  assert.match(String(answer.summary), /^Buy the Growth pack for /);
  assert.ok(
    String(answer.summary).includes(`${formatPrice(MADE_UP)} for this page`)
  );
  assert.ok(String(answer.summary).includes('cleo.levuche.page'));
  for (const group of mod.requests.SETTABLE_GROUPS)
    await store.setMode('u1', group, 'ask');
});

test('a section pack: only an admin, a pack the page hasn’t, and fail closed', async () => {
  await packFails(
    { site_id: GROWTH, pack: 'growth', request_key: 'pack-owned' },
    'nothing_to_change'
  );
  await packFails(
    { site_id: EDITING, pack: 'growth', request_key: 'pack-editor' },
    'forbidden'
  );
  await packFails(
    { site_id: UNKNOWN, pack: 'growth', request_key: 'pack-unknown' },
    'not_now'
  );
  // Media has an offer, but every section in it is free for now (#253).
  await packFails(
    { site_id: OWN, pack: 'media', request_key: 'pack-media' },
    'nothing_to_change'
  );
  // So is every section in Feeds, with no offer here either.
  await packFails(
    { site_id: OWN, pack: 'feeds', request_key: 'pack-feeds' },
    'nothing_to_change'
  );
  await packFails(
    { site_id: OWN, pack: 'core', request_key: 'pack-core' },
    'invalid_arguments'
  );
});

test('a section pack: only the creator opens its checkout', async () => {
  const before = purchases.length;
  const agent: Actor = {
    userId: 'u1',
    via: 'agent',
    clientId: 'c1',
    workspace,
    addOns,
  };
  await assert.rejects(
    mod.buy.buySectionPack.run(agent, { db }, { site_id: OWN, pack: 'growth' }),
    (error: unknown) =>
      error instanceof McpToolError && error.code === 'forbidden'
  );
  assert.equal(purchases.length, before);

  const creator: Actor = { userId: 'u1', via: 'dashboard', workspace, addOns };
  const outcome = await mod.buy.buySectionPack.run(
    creator,
    { db },
    { site_id: OWN, pack: 'growth' }
  );
  assert.equal(outcome.checkout_url, 'https://checkout.example.test/s/1');
  assert.equal(bought.at(-1), 'made-up-growth');
  assert.deepEqual(mod.buy.keptOutcome(outcome), {
    checkout_started: true,
    pack: 'growth',
  });
});
