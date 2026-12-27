// Buying a page (buy-action.ts): an agent's call always waits for the
// creator, even with every other group on "allow"; only an admin, of a page
// not yet bought, can; the summary carries the price; `run` refuses for an
// agent and opens the checkout only for the creator; and what the request
// keeps never holds the checkout address. Run with `npm test`.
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
/** Several pages in the draft (#6): not bought, and bought with one page. */
const SEVERAL = '8'.repeat(24);
const SEVERAL_BOUGHT = '9'.repeat(24);

const workspace = {
  get: async (id: string) =>
    ({
      _id: id,
      name: id,
      entitlement: {
        planSlug: null,
        standing: 'none',
        features: { site: id === BOUGHT || id === SEVERAL_BOUGHT },
      },
    }) as unknown as IWorkspace,
  permissions: async (id: string) => ({
    role: id === EDITING ? 'editor' : 'admin',
    isOwner: id !== EDITING,
    permissions: ['app:site:edit', 'app:site:publish'],
  }),
} as unknown as ScopedActions['workspace'];

const purchases: string[] = [];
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
    ],
  }),
  purchase: async (workspaceId: string) => {
    purchases.push(workspaceId);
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
