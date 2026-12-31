// The pages and deleting groups (manage-actions.ts) through the Ask or Allow
// gate (held.ts), against a local D1 with the real migrations: each tool
// needs its own group's permission; by default a call only asks; with
// "allow" a new page is made, an address changes, the preview link turns on
// and off, a paused page is asked about once, and a page is deleted and
// brought back; only the owner and admins change an address, and only the
// owner deletes; a deleted page needs its address typed. Run with
// `npm test`.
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
import { setSeller } from '../selling/switches.ts';
import { migratedD1 } from '../../test/d1.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-manage-actions-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

/** The creator is its admin. */
const OWN = 'd'.repeat(24);
/** The creator is an editor there. */
const EDITING = 'e'.repeat(24);
/** The creator is an admin there, but someone else owns it. */
const SHARED = 'a'.repeat(24);
/** Made by create_site. */
const MADE = 'f'.repeat(24);

const removed: string[] = [];
const workspace = {
  get: async (id: string) =>
    ({
      _id: id,
      name: id,
      entitlement: { features: { site: true } },
    }) as unknown as IWorkspace,
  permissions: async (id: string) => ({
    role: id === EDITING ? 'editor' : 'admin',
    isOwner: id !== EDITING && id !== SHARED,
    permissions: ['app:site:edit', 'app:site:publish'],
  }),
  create: async () => ({ _id: MADE }) as unknown as IWorkspace,
  delete: async (id: string) => {
    removed.push(id);
  },
} as unknown as ScopedActions['workspace'];

const mod = {} as {
  manage: typeof import('./manage-actions.ts');
  requests: typeof import('./requests.ts');
  moderation: typeof import('../moderation.ts');
};

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
  mod.manage = await import('./manage-actions.ts');
  mod.requests = await import('./requests.ts');
  mod.moderation = await import('../moderation.ts');
  for (const [id, handle] of [
    [OWN, 'ravi'],
    [EDITING, 'raviedits'],
    [SHARED, 'ravishared'],
  ] as const)
    assert.ok(await siteStore(db, { workspaceId: id }).create(handle));
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const scopes = ['sites:read', 'sites:manage', 'sites:delete'];
const ctx = () =>
  ({
    bb: { workspace } as unknown as ScopedActions,
    auth: {
      sessionId: 's1',
      userId: 'u1',
      scopes,
      claims: { client_id: 'c1' },
    },
    custom: { db },
  }) as never;

type Tool = { execute: (input: never, ctx: never) => unknown };
const tools = () => [...mod.manage.manageTools, ...mod.manage.deleteTools];
const toolOf = (name: string) =>
  tools().find((tool) => tool.name === name) as unknown as Tool;
const call = async (name: string, input: unknown) =>
  (await toolOf(name).execute(input as never, ctx())) as Record<
    string,
    unknown
  >;
async function fails(name: string, input: unknown, code: string) {
  await assert.rejects(
    async () => toolOf(name).execute(input as never, ctx()),
    (error: unknown) => error instanceof McpToolError && error.code === code
  );
}
const site = async (id: string) =>
  (await siteStore(db, { workspaceId: id }).current())!;

/** Runs `body` with the creator's choice for `group` set to allow. */
async function allowing(group: 'manage' | 'delete', body: () => Promise<void>) {
  const store = mod.requests.agentRequests(db);
  await store.setMode('u1', group, 'allow');
  try {
    await body();
  } finally {
    await store.setMode('u1', group, 'ask');
  }
}

test('each tool needs its own group’s permission', () => {
  for (const tool of mod.manage.manageTools)
    assert.deepEqual(tool.requiredScopes, ['sites:manage'], tool.name);
  for (const tool of mod.manage.deleteTools)
    assert.deepEqual(tool.requiredScopes, ['sites:delete'], tool.name);
});

test('by default a new page and a delete only ask', async () => {
  const made = await call('create_site', {
    name: 'Ravi’s shop',
    handle: 'ravishop',
    request_key: 'new-1',
  });
  assert.equal(made.status, 'waiting_for_creator');
  assert.match(String(made.summary), /ravishop\.levuche\.page/);
  assert.ok(!(await siteStore(db, { workspaceId: MADE }).current()));

  const gone = await call('delete_site', {
    site_id: OWN,
    confirm_address: 'ravi',
    request_key: 'del-1',
  });
  assert.equal(gone.status, 'waiting_for_creator');
  assert.equal((await site(OWN)).status, 'unpublished');
});

test('a delete takes the page’s address as list_sites gives it, and no other page’s', async () => {
  const typed = [
    'https://ravi.levuche.page',
    'https://ravi.levuche.page/',
    'ravi.levuche.page',
    ' Ravi ',
  ];
  for (const [at, confirm_address] of typed.entries()) {
    const asked = await call('delete_site', {
      site_id: OWN,
      confirm_address,
      request_key: `del-as-${at}`,
    });
    assert.equal(asked.status, 'waiting_for_creator', confirm_address);
  }
  const others = [
    'https://raviedits.levuche.page',
    'https://ravi.levuche.page/shop',
    'https://ravi.example.com',
    'https://ravi.levuche.page.example.com',
    'levuche.page',
    '',
  ];
  for (const [at, confirm_address] of others.entries())
    await fails(
      'delete_site',
      { site_id: OWN, confirm_address, request_key: `del-not-${at}` },
      'invalid_arguments'
    );
  assert.equal((await site(OWN)).status, 'unpublished');
});

test('bad or unsafe arguments are refused before anything is filed', async () => {
  await fails(
    'create_site',
    { name: 'X', handle: 'raviedits', request_key: 'new-taken' },
    'conflict'
  );
  await fails(
    'create_site',
    { name: '', handle: 'okname', request_key: 'new-noname' },
    'invalid_arguments'
  );
  await fails(
    'change_address',
    { site_id: EDITING, handle: 'raviedits2', request_key: 'addr-editor' },
    'forbidden'
  );
  await fails(
    'delete_site',
    { site_id: OWN, confirm_address: 'raviedits', request_key: 'del-wrong' },
    'invalid_arguments'
  );
  await fails(
    'delete_site',
    { site_id: EDITING, confirm_address: 'raviedits', request_key: 'del-ed' },
    'forbidden'
  );
  // Only the owner deletes or brings back (#433), not another admin.
  await fails(
    'delete_site',
    { site_id: SHARED, confirm_address: 'ravishared', request_key: 'del-adm' },
    'forbidden'
  );
  await fails(
    'restore_site',
    { site_id: SHARED, request_key: 'restore-adm' },
    'forbidden'
  );
  await fails(
    'ask_to_look_again',
    { site_id: OWN, note: 'Please', request_key: 'look-unpaused' },
    'nothing_to_change'
  );
  await fails(
    'restore_site',
    { site_id: OWN, request_key: 'restore-live' },
    'nothing_to_change'
  );
});

test('with "allow" a new page is made at once', async () => {
  await allowing('manage', async () => {
    const made = await call('create_site', {
      name: 'Ravi’s shop',
      handle: 'ravishop2',
      request_key: 'new-allow',
    });
    assert.equal(made.status, 'done');
    const outcome = made.outcome as { site_id: string; address: string };
    assert.equal(outcome.site_id, MADE);
    assert.equal(outcome.address, 'https://ravishop2.levuche.page');
    assert.equal((await site(MADE)).handle, 'ravishop2');
    assert.deepEqual(removed, []);
  });
});

test('with "allow" the address and the preview link change', async () => {
  await allowing('manage', async () => {
    const moved = await call('change_address', {
      site_id: OWN,
      handle: 'ravi-new',
      request_key: 'addr-allow',
    });
    assert.equal(moved.status, 'done');
    assert.equal((await site(OWN)).handle, 'ravi-new');

    await fails(
      'set_preview_link',
      { site_id: OWN, on: false, request_key: 'prev-off-none' },
      'nothing_to_change'
    );
    await fails(
      'set_preview_link',
      { site_id: OWN, on: true, days: 3, request_key: 'prev-3' },
      'invalid_arguments'
    );
    const on = await call('set_preview_link', {
      site_id: OWN,
      on: true,
      days: 7,
      request_key: 'prev-on',
    });
    assert.equal(on.status, 'done');
    // The link itself is never given to the agent.
    const store = siteStore(db, { workspaceId: OWN });
    const link = await store.previewLink((await site(OWN)).id);
    assert.ok(link);
    assert.doesNotMatch(JSON.stringify(on), new RegExp(link.code));
    // A week, give or take the time the call took.
    const days = (Date.parse(link.endsAt) - Date.parse(link.madeAt)) / 864e5;
    assert.equal(days, 7);
    await call('set_preview_link', {
      site_id: OWN,
      on: false,
      request_key: 'prev-off',
    });
    assert.equal(await store.previewLink((await site(OWN)).id), null);
  });
});

test('a paused page is asked about once', async () => {
  const id = (await site(EDITING)).id;
  assert.ok(
    await mod.moderation.pauseSite(db, {
      siteId: id,
      reason: 'spam',
      note: null,
      actor: 'staff-1',
    })
  );
  await allowing('manage', async () => {
    const asked = await call('ask_to_look_again', {
      site_id: EDITING,
      note: 'The links are my own shop.',
      request_key: 'look-1',
    });
    assert.equal(asked.status, 'done');
    await fails(
      'ask_to_look_again',
      { site_id: EDITING, note: 'Again', request_key: 'look-2' },
      'nothing_to_change'
    );
  });
});

test('a page that sold is kept, and the agent hears why', async (t) => {
  const id = 'c'.repeat(24);
  const store = siteStore(db, { workspaceId: id });
  const made = await store.create('ravisold');
  assert.ok(made);
  const input = { site_id: id, confirm_address: 'ravisold' };
  const refusal = async (key: string) => {
    let said = '';
    await assert.rejects(
      async () => call('delete_site', { ...input, request_key: key }),
      (error: unknown) => {
        said = (error as Error).message;
        return error instanceof McpToolError;
      }
    );
    return said;
  };
  const real = globalThis.fetch;
  let answer = Response.json({ sold: false, ended: 0 });
  globalThis.fetch = (async () => answer) as typeof fetch;
  process.env.WIND_DOWN = 'on';
  t.after(() => {
    globalThis.fetch = real;
    delete process.env.WIND_DOWN;
  });
  await setSeller(db, made.id, 'seller-ravisold');
  await allowing('delete', async () => {
    // Buildbase can't tell: nothing is deleted.
    answer = Response.json({}, { status: 502 });
    assert.equal(
      await refusal('sold-key-1'),
      'We can’t check that right now. Try again.'
    );
    // Someone bought meanwhile.
    answer = Response.json({ code: 'SELLER_HAS_ORDERS' }, { status: 409 });
    assert.equal(
      await refusal('sold-key-2'),
      'Someone just bought from it, so it can’t be deleted. Write to us at levuche.com/contact.'
    );
    // From now on it isn't even asked.
    assert.equal(
      await refusal('sold-key-3'),
      'People got something from this page, so it can’t be deleted. Want to stop? Take your products off your pages, or write to us at levuche.com/contact.'
    );
  });
  assert.equal((await site(id)).status, 'unpublished');
});

test('with "allow" a page is deleted and brought back', async () => {
  await allowing('delete', async () => {
    const gone = await call('delete_site', {
      site_id: OWN,
      confirm_address: 'ravi-new',
      request_key: 'del-allow',
    });
    assert.equal(gone.status, 'done');
    assert.equal((await site(OWN)).status, 'deleted');
    const back = await call('restore_site', {
      site_id: OWN,
      request_key: 'restore-allow',
    });
    assert.equal(back.status, 'done');
    assert.equal((await site(OWN)).status, 'unpublished');
  });
});
