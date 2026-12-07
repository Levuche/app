// Short links and published policies (link-policy-actions.ts) through the
// Ask or Allow gate (held.ts) and the confirm side (confirm.ts), against a
// local D1 with the real migrations: each tool needs the live page
// permission; by default a call only asks; with "allow" a short link is made
// and changed, a policy is published for the next publish or put on the live
// page at once, and taken off again; a page not bought takes nothing live;
// and the confirm side sees a policy draft that changed. Run with `npm test`.
import '../../test/load-ui.ts';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { IWorkspace, ScopedActions } from '@buildbase/sdk';
import { McpToolError } from '@buildbase/sdk/mcp';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from '../db.ts';
import { policyStore } from '../policy-store.ts';
import { shortLinkStore } from '../short-link-store.ts';
import type { Actor } from '../ops/access.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-link-policy-actions-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

/** Bought and live; the creator is its admin. */
const PAID = 'a'.repeat(24);
/** Not bought. */
const UNPAID = 'b'.repeat(24);

const workspace = {
  get: async (id: string) =>
    ({
      _id: id,
      name: id,
      entitlement: { features: { site: id !== UNPAID } },
    }) as unknown as IWorkspace,
  permissions: async () => ({
    role: 'admin',
    isOwner: true,
    permissions: ['app:site:edit', 'app:site:publish'],
  }),
} as unknown as ScopedActions['workspace'];

const mod = {} as {
  actions: typeof import('./link-policy-actions.ts');
  confirm: typeof import('./confirm.ts');
  requests: typeof import('./requests.ts');
};

const siteIds: Record<string, string> = {};
const policyIds: Record<string, string> = {};

const FIELDS = {
  title: 'Refund policy',
  description: 'How refunds work.',
  slug: 'refunds',
  body: 'You can ask for a refund within 14 days.',
};

before(async () => {
  execFileSync(
    'npx',
    [
      'wrangler',
      'd1',
      'migrations',
      'apply',
      'DB',
      '--local',
      '--persist-to',
      dir,
    ],
    { env: { ...process.env, CI: '1' }, stdio: 'pipe' }
  );
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
  mod.actions = await import('./link-policy-actions.ts');
  mod.confirm = await import('./confirm.ts');
  mod.requests = await import('./requests.ts');
  for (const [id, handle] of [
    [PAID, 'maya'],
    [UNPAID, 'mayafree'],
  ] as const) {
    const store = siteStore(db, { workspaceId: id });
    const site = await store.create(handle);
    assert.ok(site);
    siteIds[id] = site.id;
    const home = (await store.pages(site.id)).find((page) => page.isHome)!;
    assert.ok(await store.addBlock(home.id, 'text-block', { text: 'Hi' }));
    assert.equal(await store.publish(site.id, 'u1', 'First'), 1);
    const made = await policyStore(db, { workspaceId: id }).create(
      site.id,
      'refund',
      FIELDS
    );
    assert.ok(made && typeof made === 'object');
    policyIds[id] = made.id;
  }
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const ctx = () =>
  ({
    bb: { workspace } as unknown as ScopedActions,
    auth: {
      sessionId: 's1',
      userId: 'u1',
      scopes: ['sites:read', 'sites:live'],
      claims: { client_id: 'c1' },
    },
    custom: { db },
  }) as never;

type Tool = { execute: (input: never, ctx: never) => unknown };
const toolOf = (name: string) =>
  mod.actions.linkPolicyTools.find(
    (tool) => tool.name === name
  ) as unknown as Tool;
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

const links = (id: string) =>
  shortLinkStore(db, { workspaceId: id }).list(siteIds[id]);
const live = async (id: string) =>
  (await siteStore(db, { workspaceId: id }).current())!;
const policy = (id: string) =>
  policyStore(db, { workspaceId: id }).get(siteIds[id], policyIds[id]);
const dashboard: Actor = { userId: 'u1', via: 'dashboard', workspace };

test('each tool needs the live page permission and a request key', () => {
  assert.equal(mod.actions.linkPolicyTools.length, 4);
  for (const tool of mod.actions.linkPolicyTools) {
    assert.deepEqual(tool.requiredScopes, ['sites:live']);
    const schema = tool.inputSchema as { required: string[] };
    assert.ok(schema.required.includes('request_key'));
  }
});

test('by default a short link only asks, and Confirm prepares it again', async () => {
  const answer = await call('create_short_link', {
    site_id: PAID,
    name: 'spring',
    sends_to: 'shop.example/sale',
    source: 'instagram',
    request_key: 'link-ask',
  });
  assert.equal(answer.status, 'waiting_for_creator');
  assert.match(
    String(answer.summary),
    /maya\.levuche\.page\/go\/spring, sending visitors to https:\/\/shop\.example\/sale, tagged source instagram/
  );
  assert.equal((await links(PAID)).length, 0);
  const request = (await mod.requests
    .agentRequests(db)
    .get(String(answer.request_id), 'u1'))!;
  assert.equal(request.args.medium, '');
  const fresh = await mod.confirm.freshRequest(request, dashboard, { db });
  assert.ok(fresh.ok, fresh.ok ? '' : fresh.message);
});

test('bad short links are refused with what to fix', async () => {
  await fails(
    'create_short_link',
    {
      site_id: PAID,
      name: 'Spring Sale',
      sends_to: 'https://a.example',
      request_key: 'k1',
    },
    'invalid_arguments'
  );
  await fails(
    'create_short_link',
    {
      site_id: PAID,
      name: 'loop',
      sends_to: 'https://maya.levuche.page/go/x',
      request_key: 'k2',
    },
    'invalid_arguments'
  );
  await fails(
    'create_short_link',
    {
      site_id: PAID,
      name: 'plain',
      sends_to: 'http://a.example',
      request_key: 'k3',
    },
    'invalid_arguments'
  );
  await fails(
    'change_short_link',
    {
      site_id: PAID,
      name: 'none-such',
      sends_to: 'https://a.example',
      request_key: 'k4',
    },
    'not_found'
  );
});

test('with "allow" short links are made and changed at once', async () => {
  const store = mod.requests.agentRequests(db);
  await store.setMode('u1', 'live', 'allow');
  try {
    const made = await call('create_short_link', {
      site_id: PAID,
      name: 'bio',
      sends_to: 'https://shop.example/',
      request_key: 'link-allow',
    });
    assert.equal(made.status, 'done');
    assert.deepEqual(made.outcome, {
      name: 'bio',
      address: 'https://maya.levuche.page/go/bio',
      sends_to: 'https://shop.example/',
    });
    await fails(
      'create_short_link',
      {
        site_id: PAID,
        name: 'bio',
        sends_to: 'https://a.example',
        request_key: 'link-twice',
      },
      'invalid_arguments'
    );

    // Only the campaign changes; the address and other tags stay.
    const changed = await call('change_short_link', {
      site_id: PAID,
      name: 'bio',
      campaign: 'spring',
      request_key: 'link-change',
    });
    assert.equal(changed.status, 'done');
    const [link] = await links(PAID);
    assert.equal(link.target, 'https://shop.example/');
    assert.equal(link.campaign, 'spring');
    // null empties a tag; the same again changes nothing.
    await call('change_short_link', {
      site_id: PAID,
      name: 'bio',
      campaign: null,
      request_key: 'link-clear',
    });
    assert.equal((await links(PAID))[0].campaign, '');
    await fails(
      'change_short_link',
      { site_id: PAID, name: 'bio', campaign: null, request_key: 'link-same' },
      'nothing_to_change'
    );
  } finally {
    await store.setMode('u1', 'live', 'ask');
  }
});

test('the confirm side sees a policy draft that changed', async () => {
  const asked = await call('publish_policy', {
    site_id: PAID,
    policy_id: policyIds[PAID],
    request_key: 'policy-ask',
  });
  assert.equal(asked.status, 'waiting_for_creator');
  assert.match(String(asked.summary), /Refund policy” as version 1/);
  const request = (await mod.requests
    .agentRequests(db)
    .get(String(asked.request_id), 'u1'))!;
  assert.equal(request.args.note, null);
  assert.equal(request.args.on_live_page_now, false);
  // Saved a moment later, so its time differs.
  await new Promise((done) => setTimeout(done, 5));
  await policyStore(db, { workspaceId: PAID }).saveDraft(
    siteIds[PAID],
    policyIds[PAID],
    { ...FIELDS, body: 'Refunds within 30 days.' }
  );
  const fresh = await mod.confirm.freshRequest(request, dashboard, { db });
  assert.ok(fresh.ok);
  assert.deepEqual(fresh.changed, ['The policy’s draft changed.']);
});

test('with "allow" a policy is published, put on the live page and taken off', async () => {
  const store = mod.requests.agentRequests(db);
  await store.setMode('u1', 'live', 'allow');
  try {
    const before = (await live(PAID)).liveVersion;
    const first = await call('publish_policy', {
      site_id: PAID,
      policy_id: policyIds[PAID],
      note: 'First terms',
      request_key: 'policy-1',
    });
    assert.equal(first.status, 'done');
    assert.deepEqual(first.outcome, {
      policy_id: policyIds[PAID],
      version: 1,
      on_live_page: false,
    });
    // Nothing reaches visitors until a publish.
    assert.equal((await live(PAID)).liveVersion, before);
    assert.equal(
      (await policy(PAID))!.history[0].note,
      'First terms (by an AI agent)'
    );
    await fails(
      'publish_policy',
      { site_id: PAID, policy_id: policyIds[PAID], request_key: 'policy-none' },
      'nothing_to_publish'
    );

    const on = await call('set_policy_on_live_page', {
      site_id: PAID,
      policy_id: policyIds[PAID],
      on_live_page: true,
      request_key: 'policy-on',
    });
    assert.equal(on.status, 'done');
    assert.equal((await policy(PAID))!.liveNumber, 1);
    assert.equal((await live(PAID)).liveVersion, before! + 1);

    // A new version, straight onto the live page.
    await policyStore(db, { workspaceId: PAID }).startDraft(
      siteIds[PAID],
      policyIds[PAID]
    );
    const now = await call('publish_policy', {
      site_id: PAID,
      policy_id: policyIds[PAID],
      on_live_page_now: true,
      request_key: 'policy-now',
    });
    assert.equal(now.status, 'done');
    assert.equal((now.outcome as { version: number }).version, 2);
    assert.equal((await policy(PAID))!.liveNumber, 2);

    const off = await call('set_policy_on_live_page', {
      site_id: PAID,
      policy_id: policyIds[PAID],
      on_live_page: false,
      request_key: 'policy-off',
    });
    assert.equal(off.status, 'done');
    assert.equal((await policy(PAID))!.liveNumber, null);
    await fails(
      'set_policy_on_live_page',
      {
        site_id: PAID,
        policy_id: policyIds[PAID],
        on_live_page: false,
        request_key: 'policy-off-2',
      },
      'nothing_to_change'
    );

    // A page not bought takes nothing live, but can publish a version.
    await fails(
      'publish_policy',
      {
        site_id: UNPAID,
        policy_id: policyIds[UNPAID],
        on_live_page_now: true,
        request_key: 'policy-unpaid',
      },
      'needs_buying'
    );
    const quiet = await call('publish_policy', {
      site_id: UNPAID,
      policy_id: policyIds[UNPAID],
      request_key: 'policy-unpaid-quiet',
    });
    assert.equal(quiet.status, 'done');
  } finally {
    await store.setMode('u1', 'live', 'ask');
  }
});
