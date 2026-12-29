// The live page group (live-actions.ts) through the Ask or Allow gate
// (held.ts) and the confirm side (confirm.ts), against a local D1 with the
// real migrations: by default a call only files a request with a confirm
// link and changes nothing; with "allow" it runs at once; the same key never
// runs twice; a page not bought can't go live; only admins take a page
// offline; and the confirm side sees what changed since the agent asked.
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
import { pageStore } from '../page-store.ts';
import type { Actor } from '../ops/access.ts';
import { KEPT_VERSIONS } from '../versions-kept.ts';
import { migratedD1 } from '../../test/d1.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-live-actions-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

/** Bought, and the creator is its admin. */
const PAID = 'a'.repeat(24);
/** Not bought. */
const UNPAID = 'b'.repeat(24);
/** Bought, and the creator is an editor there. */
const EDITING = 'c'.repeat(24);

const workspace = {
  get: async (id: string) =>
    ({
      _id: id,
      name: id,
      entitlement: { features: { site: id !== UNPAID } },
    }) as unknown as IWorkspace,
  permissions: async (id: string) => ({
    role: id === EDITING ? 'editor' : 'admin',
    isOwner: id !== EDITING,
    permissions: ['app:site:edit', 'app:site:publish'],
  }),
} as unknown as ScopedActions['workspace'];

const mod = {} as {
  held: typeof import('./held.ts');
  live: typeof import('./live-actions.ts');
  confirm: typeof import('./confirm.ts');
  requests: typeof import('./requests.ts');
};

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
  mod.held = await import('./held.ts');
  mod.live = await import('./live-actions.ts');
  mod.confirm = await import('./confirm.ts');
  mod.requests = await import('./requests.ts');
  for (const [id, handle] of [
    [PAID, 'maya'],
    [UNPAID, 'mayafree'],
    [EDITING, 'mayaedits'],
  ] as const) {
    const store = siteStore(db, { workspaceId: id });
    const site = await store.create(handle);
    assert.ok(site);
    const home = (await store.pages(site.id)).find((page) => page.isHome)!;
    assert.ok(await store.addBlock(home.id, 'text-block', { text: 'Hi' }));
    assert.equal(await store.publish(site.id, 'u1', 'First'), 1);
    // A draft change, so there is something to publish.
    assert.ok(await store.setTagLinks(site.id, false));
  }
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const ctx = (clientId = 'c1') =>
  ({
    bb: { workspace } as unknown as ScopedActions,
    auth: {
      sessionId: 's1',
      userId: 'u1',
      scopes: ['sites:read', 'sites:live'],
      claims: { client_id: clientId },
    },
    custom: { db },
  }) as never;

type Tool = { execute: (input: never, ctx: never) => unknown };
const toolOf = (name: string) =>
  mod.live.liveTools.find((tool) => tool.name === name) as unknown as Tool;
const call = async (name: string, input: unknown, clientId?: string) =>
  (await toolOf(name).execute(input as never, ctx(clientId))) as Record<
    string,
    unknown
  >;
async function fails(name: string, input: unknown, code: string) {
  await assert.rejects(
    async () => toolOf(name).execute(input as never, ctx()),
    (error: unknown) => error instanceof McpToolError && error.code === code
  );
}

const live = async (id: string) =>
  (await siteStore(db, { workspaceId: id }).current())!;

test('each tool needs its group’s permission and a request key', () => {
  for (const tool of mod.live.liveTools) {
    assert.deepEqual(tool.requiredScopes, ['sites:live']);
    const schema = tool.inputSchema as {
      required: string[];
      additionalProperties: boolean;
    };
    assert.ok(schema.required.includes('request_key'));
    assert.equal(schema.additionalProperties, false);
  }
});

test('by default publishing only asks, with a confirm link, and the same key asks once', async () => {
  const before = await live(PAID);
  const answer = await call('publish_draft', {
    site_id: PAID,
    request_key: 'pub-1',
  });
  assert.equal(answer.status, 'waiting_for_creator');
  assert.match(String(answer.confirm_url), /\/agents\/requests\/[0-9a-f]{32}$/);
  assert.match(String(answer.summary), /maya\.levuche\.page/);
  assert.equal((await live(PAID)).liveVersion, before.liveVersion);
  const again = await call('publish_draft', {
    site_id: PAID,
    request_key: 'pub-1',
  });
  assert.equal(again.request_id, answer.request_id);
  // Another agent can't read it.
  const getRequest = mod.held.getRequest as unknown as Tool;
  await assert.rejects(
    async () =>
      getRequest.execute({ request_id: answer.request_id } as never, ctx('c2')),
    (error: unknown) =>
      error instanceof McpToolError && error.code === 'not_found'
  );
  const seen = (await getRequest.execute(
    { request_id: answer.request_id } as never,
    ctx()
  )) as Record<string, unknown>;
  assert.equal(seen.status, 'waiting_for_creator');

  // A publish asked for without a note keeps note: null, and the creator's
  // side prepares it again from those kept arguments.
  const request = (await mod.requests
    .agentRequests(db)
    .get(String(answer.request_id), 'u1'))!;
  assert.equal(request.args.note, null);
  const fresh = await mod.confirm.freshRequest(
    request,
    { userId: 'u1', via: 'dashboard', workspace },
    { db }
  );
  assert.ok(fresh.ok, fresh.ok ? '' : fresh.message);
});

test('a page not bought can’t go live, and bad arguments are refused', async () => {
  await fails(
    'publish_draft',
    { site_id: UNPAID, request_key: 'pub-unpaid' },
    'needs_buying'
  );
  await fails(
    'publish_draft',
    { site_id: PAID, request_key: 'has spaces' },
    'invalid_arguments'
  );
  await fails(
    'publish_draft',
    { site_id: PAID, request_key: 'k', extra: true },
    'invalid_arguments'
  );
  // Bought with one page, a draft with several waits for them (#6).
  const site = (await siteStore(db, { workspaceId: PAID }).current())!;
  const pages = pageStore(db, { workspaceId: PAID });
  const shop = await pages.add(site.id, { title: 'Shop', path: 'shop' }, []);
  assert.ok(shop && typeof shop === 'object');
  await fails(
    'publish_draft',
    { site_id: PAID, request_key: 'pub-pages' },
    'needs_buying'
  );
  assert.ok(await pages.setRemoved(shop.id, true));
  await fails(
    'rollback_version',
    { site_id: PAID, number: 9, request_key: 'rb-none' },
    'not_found'
  );
  // Only admins take a page offline.
  await fails(
    'set_offline',
    { site_id: EDITING, offline: true, request_key: 'off-editor' },
    'forbidden'
  );
});

test('an editor’s agent publishes the page, but can’t take it offline (#441)', async () => {
  const store = mod.requests.agentRequests(db);
  await store.setMode('u1', 'live', 'allow');
  try {
    const answer = await call('publish_draft', {
      site_id: EDITING,
      note: 'From the editor’s agent',
      request_key: 'pub-editor',
    });
    assert.equal(answer.status, 'done');
    assert.equal((await live(EDITING)).liveVersion, 2);
    // Publishing is the editor's; taking the page offline isn't, even
    // with "allow".
    await fails(
      'set_offline',
      { site_id: EDITING, offline: true, request_key: 'off-editor-allow' },
      'forbidden'
    );
    assert.equal((await live(EDITING)).status, 'live');
  } finally {
    await store.setMode('u1', 'live', 'ask');
  }
});

test('the team hears of a step that ran, once, and of none that waits', async () => {
  const store = mod.requests.agentRequests(db);
  const told: unknown[][] = [];
  const heard = {
    ...(ctx() as object),
    custom: { db, tellTeam: (...args: unknown[]) => told.push(args) },
  } as never;
  const offline = (value: boolean, key: string) =>
    toolOf('set_offline').execute(
      { site_id: PAID, offline: value, request_key: key } as never,
      heard
    );
  await offline(true, 'told-ask');
  assert.equal(told.length, 0);
  await store.setMode('u1', 'live', 'allow');
  try {
    await offline(true, 'told-off');
    // The same key again: nothing runs, so nobody hears it twice.
    await offline(true, 'told-off');
    await offline(false, 'told-on');
    assert.deepEqual(told, [
      ['s1', { workspaceId: PAID, by: 'u1', notice: { kind: 'offline' } }],
      ['s1', { workspaceId: PAID, by: 'u1', notice: { kind: 'online' } }],
    ]);
  } finally {
    await store.setMode('u1', 'live', 'ask');
  }
});

test('with "allow" it happens at once, once, and is kept as the record', async () => {
  const store = mod.requests.agentRequests(db);
  await store.setMode('u1', 'live', 'allow');
  try {
    const answer = await call('publish_draft', {
      site_id: PAID,
      note: 'Spring',
      request_key: 'pub-allow',
    });
    assert.equal(answer.status, 'done');
    const outcome = answer.outcome as { live_version: number };
    assert.equal(outcome.live_version, 2);
    assert.equal((await live(PAID)).liveVersion, 2);
    const versions = await siteStore(db, { workspaceId: PAID }).versions(
      (await live(PAID)).id
    );
    assert.equal(versions[0].note, 'Spring (by an AI assistant)');
    // The same key answers with what happened; nothing runs again.
    const again = await call('publish_draft', {
      site_id: PAID,
      note: 'Spring',
      request_key: 'pub-allow',
    });
    assert.equal(again.status, 'done');
    assert.equal((await live(PAID)).liveVersion, 2);
    // Nothing left to publish now.
    await fails(
      'publish_draft',
      { site_id: PAID, request_key: 'pub-allow-2' },
      'nothing_to_publish'
    );

    const back = await call('rollback_version', {
      site_id: PAID,
      number: 1,
      request_key: 'rb-allow',
    });
    assert.equal(back.status, 'done');
    assert.equal((await live(PAID)).liveVersion, 1);

    const hidden = await call('set_hidden_from_search', {
      site_id: PAID,
      hidden: true,
      request_key: 'hide-allow',
    });
    assert.equal(hidden.status, 'done');
    assert.equal((await live(PAID)).hideFromSearch, true);

    const off = await call('set_offline', {
      site_id: PAID,
      offline: true,
      request_key: 'off-allow',
    });
    assert.equal(off.status, 'done');
    assert.equal((await live(PAID)).status, 'offline');
    await call('set_offline', {
      site_id: PAID,
      offline: false,
      request_key: 'on-allow',
    });
    assert.equal((await live(PAID)).status, 'live');

    // A version with several pages comes back only when they're bought (#6).
    await call('set_offline', {
      site_id: PAID,
      offline: true,
      request_key: 'off-several',
    });
    const site = await live(PAID);
    const pagesOf = (change: string) =>
      db
        .prepare(
          `UPDATE versions SET snapshot = ${change}
           WHERE site_id = ?1 AND number = ?2`
        )
        .bind(site.id, site.liveVersion)
        .run();
    await pagesOf(
      `json_insert(snapshot, '$.pages[#]', json_extract(snapshot, '$.pages[0]'))`
    );
    await fails(
      'set_offline',
      { site_id: PAID, offline: false, request_key: 'on-several' },
      'needs_buying'
    );
    assert.equal((await live(PAID)).status, 'offline');
    await pagesOf(`json_remove(snapshot, '$.pages[1]')`);
    await call('set_offline', {
      site_id: PAID,
      offline: false,
      request_key: 'on-one',
    });
    assert.equal((await live(PAID)).status, 'live');

    const kept = await store.recent('u1');
    assert.ok(
      kept.some((r) => r.requestKey === 'pub-allow' && r.status === 'done')
    );
  } finally {
    await store.setMode('u1', 'live', 'ask');
  }
});

test('the creator’s side prepares again, sees what changed, and runs it', async () => {
  const store = mod.requests.agentRequests(db);
  const asked = await call('rollback_version', {
    site_id: PAID,
    number: 2,
    request_key: 'rb-confirm',
  });
  assert.equal(asked.status, 'waiting_for_creator');
  const request = (await store.get(String(asked.request_id), 'u1'))!;
  const actor: Actor = { userId: 'u1', via: 'dashboard', workspace };
  const first = await mod.confirm.freshRequest(request, actor, { db });
  assert.ok(first.ok);
  assert.deepEqual(first.changed, []);

  // The creator hides the page meanwhile: not part of a rollback's basis,
  // so nothing it rests on changed. A publish elsewhere would be.
  const site = await live(PAID);
  await siteStore(db, { workspaceId: PAID }).setTagLinks(site.id, true);
  await siteStore(db, { workspaceId: PAID }).publish(site.id, 'u1', null);
  const second = await mod.confirm.freshRequest(request, actor, { db });
  assert.ok(second.ok);
  assert.deepEqual(second.changed, ['The live version changed.']);
  assert.notEqual(second.seen, first.seen);

  // Confirm: claim once, then run as the creator.
  assert.equal(await store.claim(request.id, 'u1'), true);
  assert.equal(await store.claim(request.id, 'u1'), false);
  const action = (await import('./held-actions.ts')).HELD_ACTIONS.get(
    request.tool
  )!;
  const outcome = await action.run(actor, { db }, second.prepared.args);
  assert.deepEqual(outcome, {
    live_version: 2,
    address: 'https://maya.levuche.page',
  });
  assert.equal((await live(PAID)).liveVersion, 2);
});

test('a version older than the last ten can’t go live again (#1201)', async () => {
  const store = siteStore(db, { workspaceId: PAID });
  const site = await live(PAID);
  for (let i = 0; i < KEPT_VERSIONS; i++)
    assert.ok(await store.publish(site.id, 'u1', null));
  const versions = await store.versions(site.id);
  assert.equal(versions.find((v) => v.number === 1)?.canGoBack, false);
  assert.equal(versions[0].canGoBack, true);
  await fails(
    'rollback_version',
    { site_id: PAID, number: 1, request_key: 'rb-too-old' },
    'not_now'
  );
});
