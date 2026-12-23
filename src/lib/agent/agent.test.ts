// The agent side of the app (docs/AGENTS.md) against a local D1 with the
// real migrations: who an agent may reach, its tools' answers, tokens and
// disconnecting. Buildbase is a stand-in that knows which workspaces the
// creator belongs to. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { IWorkspace, ScopedActions } from '@buildbase/sdk';
import {
  buildbaseAuth,
  mintAgentToken,
  McpToolError,
} from '@buildbase/sdk/mcp';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from '../db.ts';
import { domainStore } from '../domain-store.ts';
import { type Actor, actorSites, siteAccess } from '../ops/access.ts';
import { agentRevocations, isAgentId, revokeReason } from './revocations.ts';
import { getPage, listSites } from './tools.ts';
import { migratedD1 } from '../../test/d1.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-agent-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

const MINE = 'a'.repeat(24);
const OTHERS = 'b'.repeat(24);
const DELETED = 'c'.repeat(24);

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
  await siteStore(db, { workspaceId: MINE }).create('maya');
  await siteStore(db, { workspaceId: OTHERS }).create('notmaya');
  const gone = siteStore(db, { workspaceId: DELETED });
  const site = await gone.create('oldmaya');
  assert.ok(site);
  await gone.deleteSite(site.id);
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

/** Buildbase as a creator who belongs to MINE and DELETED, not OTHERS. */
const workspaceOf = (id: string) =>
  ({ _id: id, name: `Site ${id[0]}` }) as IWorkspace;
const workspace = {
  list: async () => [workspaceOf(MINE), workspaceOf(DELETED)],
  get: async (id: string) => {
    if (id === OTHERS)
      throw Object.assign(new Error('forbidden'), { status: 403 });
    return workspaceOf(id);
  },
  permissions: async (id: string) => ({
    role: id === OTHERS ? null : 'editor',
    isOwner: false,
    permissions: ['app:site:edit', 'app:site:publish'],
  }),
} as unknown as ScopedActions['workspace'];

const actor: Actor = { userId: 'u1', via: 'agent', clientId: 'c1', workspace };

test("an agent lists only the creator's own sites", async () => {
  const sites = await actorSites(actor, db);
  assert.deepEqual(
    sites.map((site) => site.handle),
    ['maya', 'oldmaya']
  );
});

test("an agent can't reach another creator's site, a bad id or a deleted one", async () => {
  assert.deepEqual(await siteAccess(actor, db, OTHERS), {
    ok: false,
    reason: 'not_found',
  });
  assert.deepEqual(await siteAccess(actor, db, 'not-an-id'), {
    ok: false,
    reason: 'not_found',
  });
  assert.deepEqual(await siteAccess(actor, db, DELETED), {
    ok: false,
    reason: 'deleted',
  });
  // Only for bringing it back does a deleted site come back.
  const deleted = await siteAccess(actor, db, DELETED, { allowDeleted: true });
  assert.ok(deleted.ok);
  assert.equal(deleted.site.status, 'deleted');
  const mine = await siteAccess(actor, db, MINE);
  assert.ok(mine.ok);
  assert.equal(mine.site.handle, 'maya');
  // Not bought: the workspace holds no `site` feature.
  assert.equal(mine.paid, false);
  assert.equal(mine.can('app:site:edit'), true);
  assert.equal(mine.can('app:site:delete'), false);
});

const ctx = () =>
  ({
    bb: { workspace } as unknown as ScopedActions,
    auth: {
      sessionId: 's1',
      userId: 'u1',
      scopes: ['sites:read'],
      claims: { client_id: 'c1' },
    },
    custom: { db },
  }) as never;

test('list_sites answers with ids and addresses, never other sites', async () => {
  const answer = (await listSites.execute({} as never, ctx())) as {
    sites: { site_id: string; address: string; status: string }[];
  };
  assert.deepEqual(
    answer.sites.map(({ site_id, address }) => [site_id, address]),
    [
      [MINE, 'https://maya.levuche.page'],
      [DELETED, 'https://oldmaya.levuche.page'],
    ]
  );
});

test('list_sites reads every page and its own domain in two trips', async () => {
  const mine = await siteAccess(actor, db, MINE);
  assert.ok(mine.ok);
  await domainStore(db, mine.site.id).connect(
    'maya.example',
    'c'.repeat(32),
    null
  );
  let trips = 0;
  const counted = {
    prepare: (sql: string) => {
      trips++;
      return db.prepare(sql);
    },
  } as D1Database;
  const answer = (await listSites.execute(
    {} as never,
    { ...(ctx() as object), custom: { db: counted } } as never
  )) as { sites: { site_id: string; own_domain: unknown }[] };
  await db.prepare('DELETE FROM site_domains').run();
  assert.equal(trips, 2);
  assert.deepEqual(
    answer.sites.map(({ site_id, own_domain }) => [site_id, own_domain]),
    [
      [MINE, { domain: 'maya.example', state: 'checking' }],
      [DELETED, null],
    ]
  );
});

test('get_page reads the home page and refuses what it should', async () => {
  const answer = (await getPage.execute({ site_id: MINE } as never, ctx())) as {
    page: { path: string; is_home: boolean };
    sections: unknown[];
  };
  assert.equal(answer.page.path, '');
  assert.equal(answer.page.is_home, true);
  assert.ok(Array.isArray(answer.sections));

  for (const input of [
    { site_id: OTHERS },
    { site_id: MINE, path: 'nowhere' },
    { site_id: MINE, extra: 1 },
  ])
    await assert.rejects(
      async () => getPage.execute(input as never, ctx()),
      McpToolError
    );
});

test('every tool needs sites:read and has a closed input schema', () => {
  for (const tool of [listSites, getPage]) {
    assert.deepEqual(tool.requiredScopes, ['sites:read']);
    assert.equal(
      (tool.inputSchema as { additionalProperties?: boolean })
        .additionalProperties,
      false
    );
    assert.equal(tool.annotations?.readOnlyHint, true);
  }
});

const SECRET = 'test-only-secret-0123456789abcdef0123456789abcdef';
const ENDPOINT = 'https://app.example/mcp';
const request = { method: 'POST', headers: {} } as never;

test("a token works only for the app's /mcp and carries the session sealed", async () => {
  const { token } = await mintAgentToken({
    claims: {
      id: 'u1',
      email: 'creator@example.com',
      clientId: 'c1',
      scope: ['sites:read'],
      resource: [ENDPOINT],
      sessionId: 'session-1',
    },
    secret: SECRET,
  });
  const payload = JSON.parse(
    Buffer.from(token.split('.')[1], 'base64url').toString()
  );
  assert.notEqual(payload.sid, 'session-1');
  assert.equal(typeof payload.iat, 'number');

  const ours = buildbaseAuth({
    secret: SECRET,
    resource: ENDPOINT,
    requireAudience: true,
  });
  const auth = await ours.verify(token, request);
  assert.equal(auth?.sessionId, 'session-1');
  assert.equal(auth?.userId, 'u1');
  assert.deepEqual(auth?.scopes, ['sites:read']);
  assert.equal(auth?.claims?.client_id, 'c1');

  const elsewhere = buildbaseAuth({
    secret: SECRET,
    resource: 'https://other.example/mcp',
    requireAudience: true,
  });
  assert.equal(await elsewhere.verify(token, request), null);
  const wrongSecret = buildbaseAuth({
    secret: `${SECRET}x`,
    resource: ENDPOINT,
    requireAudience: true,
  });
  assert.equal(await wrongSecret.verify(token, request), null);
});

test('disconnecting an agent ends the tokens minted before it, not later ones', async () => {
  const revocations = agentRevocations(db);
  assert.equal(await revocations.ended('u1', 'c1', 1000), false);
  await revocations.record(
    { userId: 'u1', clientId: 'c1', reason: 'user_disconnected' },
    new Date(2_000_000)
  );
  assert.equal(await revocations.ended('u1', 'c1', 1999), true);
  assert.equal(await revocations.ended('u1', 'c1', 2000), true);
  assert.equal(await revocations.ended('u1', 'c1', 2001), false);
  assert.equal(await revocations.ended('u1', 'other-agent', 1999), false);
  assert.equal(await revocations.ended('u2', 'c1', 1999), false);
});

test("Buildbase's revoke details are kept safe to store", async () => {
  assert.equal(isAgentId('c1'), true);
  assert.equal(isAgentId(''), false);
  assert.equal(isAgentId(undefined), false);
  assert.equal(isAgentId('x'.repeat(2001)), false);
  assert.equal(revokeReason(undefined), 'unknown');
  assert.equal(revokeReason('  '), 'unknown');
  assert.equal(revokeReason('r'.repeat(300)).length, 100);
  await agentRevocations(db).record({
    userId: 'u3',
    clientId: 'c3',
    reason: 42,
  });
  assert.equal(await agentRevocations(db).ended('u3', 'c3', 0), true);
});
