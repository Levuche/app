// The team group (team-actions.ts) through the Ask or Allow gate, against a
// local D1 and a stand-in for Buildbase's team calls: only an admin sees or
// changes the team; by default an invitation only asks; with "allow" it is
// sent, a role changes, a teammate is removed and an invitation withdrawn;
// the creator themselves is never changed or removed; someone already on
// the team or invited isn't invited again. Run with `npm test`.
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

const dir = mkdtempSync(join(tmpdir(), 'levuche-team-actions-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

/** The creator is its admin. */
const OWN = '1'.repeat(24);
/** The creator is an editor there. */
const EDITING = '2'.repeat(24);

const members = [
  {
    user: { _id: 'u1', name: 'Asha', email: 'asha@example.com' },
    role: 'admin',
  },
  { user: { _id: 'u2', name: 'Bo', email: 'bo@example.com' }, role: 'viewer' },
];
const invitations: {
  _id: string;
  email: string;
  role: string;
  status: string;
  invitedAt: string;
}[] = [];

const workspace = {
  get: async (id: string) =>
    ({
      _id: id,
      name: id,
      entitlement: { features: { site: true } },
    }) as unknown as IWorkspace,
  permissions: async (id: string) => ({
    role: id === EDITING ? 'editor' : 'admin',
    isOwner: id !== EDITING,
    permissions: ['app:site:edit'],
  }),
} as unknown as ScopedActions['workspace'];

const users = {
  list: async () => members.map((one) => ({ ...one })),
  updateRole: async (_w: string, id: string, role: string) => {
    members.find((one) => one.user._id === id)!.role = role;
    return {};
  },
  remove: async (_w: string, id: string) => {
    members.splice(
      members.findIndex((one) => one.user._id === id),
      1
    );
    return {};
  },
} as unknown as ScopedActions['users'];

const invitationActions = {
  list: async () => invitations.map((one) => ({ ...one })),
  create: async (_w: string, email: string, role: string) => {
    const row = {
      _id: (invitations.length + 10).toString(16).padStart(24, '0'),
      email,
      role,
      status: 'invited',
      invitedAt: new Date().toISOString(),
    };
    invitations.push(row);
    return row;
  },
  revoke: async (_w: string, id: string) => {
    invitations.find((one) => one._id === id)!.status = 'rejected';
    return {};
  },
} as unknown as ScopedActions['invitations'];

const mod = {} as {
  team: typeof import('./team-actions.ts');
  requests: typeof import('./requests.ts');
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
  mod.team = await import('./team-actions.ts');
  mod.requests = await import('./requests.ts');
  for (const [id, handle] of [
    [OWN, 'asha'],
    [EDITING, 'ashaedits'],
  ] as const)
    assert.ok(await siteStore(db, { workspaceId: id }).create(handle));
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const ctx = () =>
  ({
    bb: { workspace, users, invitations: invitationActions },
    auth: {
      sessionId: 's1',
      userId: 'u1',
      scopes: ['sites:read', 'sites:team'],
      claims: { client_id: 'c1' },
    },
    custom: { db },
  }) as never;

type Tool = { execute: (input: never, ctx: never) => unknown };
const toolOf = (name: string) =>
  [mod.team.listTeam, ...mod.team.teamTools].find(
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

async function allowing(body: () => Promise<void>) {
  const store = mod.requests.agentRequests(db);
  await store.setMode('u1', 'team', 'allow');
  try {
    await body();
  } finally {
    await store.setMode('u1', 'team', 'ask');
  }
}

test('every team tool needs the team permission, and only admins reach it', async () => {
  for (const tool of [mod.team.listTeam, ...mod.team.teamTools])
    assert.deepEqual(tool.requiredScopes, ['sites:team'], tool.name);
  const team = await call('list_team', { site_id: OWN });
  assert.equal((team.members as unknown[]).length, 2);
  await fails('list_team', { site_id: EDITING }, 'forbidden');
});

test('by default an invitation only asks', async () => {
  const asked = await call('invite_to_team', {
    site_id: OWN,
    email: 'Cy@Example.com',
    role: 'editor',
    request_key: 'inv-ask',
  });
  assert.equal(asked.status, 'waiting_for_creator');
  assert.match(String(asked.summary), /cy@example\.com/);
  assert.equal(invitations.length, 0);
});

test('the creator is never changed or removed, and nobody is invited twice', async () => {
  await fails(
    'remove_from_team',
    { site_id: OWN, user_id: 'u1', request_key: 'rm-self' },
    'forbidden'
  );
  await fails(
    'change_team_role',
    { site_id: OWN, user_id: 'u1', role: 'viewer', request_key: 'role-self' },
    'forbidden'
  );
  await fails(
    'invite_to_team',
    {
      site_id: OWN,
      email: 'bo@example.com',
      role: 'editor',
      request_key: 'inv-member',
    },
    'nothing_to_change'
  );
  await fails(
    'invite_to_team',
    { site_id: OWN, email: 'not an email', role: 'editor', request_key: 'x' },
    'invalid_arguments'
  );
  await fails(
    'invite_to_team',
    { site_id: OWN, email: 'd@example.com', role: 'owner', request_key: 'y' },
    'invalid_arguments'
  );
});

test('with "allow" the team changes at once', async () => {
  await allowing(async () => {
    const invited = await call('invite_to_team', {
      site_id: OWN,
      email: 'dee@example.com',
      role: 'viewer',
      request_key: 'inv-allow',
    });
    assert.equal(invited.status, 'done');
    assert.equal(invitations[0].email, 'dee@example.com');
    await fails(
      'invite_to_team',
      {
        site_id: OWN,
        email: 'dee@example.com',
        role: 'viewer',
        request_key: 'inv-again',
      },
      'nothing_to_change'
    );

    const role = await call('change_team_role', {
      site_id: OWN,
      user_id: 'u2',
      role: 'editor',
      request_key: 'role-allow',
    });
    assert.equal(role.status, 'done');
    assert.equal(members[1].role, 'editor');

    const withdrawn = await call('withdraw_invitation', {
      site_id: OWN,
      invitation_id: invitations[0]._id,
      request_key: 'wd-allow',
    });
    assert.equal(withdrawn.status, 'done');

    const removed = await call('remove_from_team', {
      site_id: OWN,
      user_id: 'u2',
      request_key: 'rm-allow',
    });
    assert.equal(removed.status, 'done');
    assert.equal(members.length, 1);
  });
});

test('while the page sells, its account holder stays on the team as an admin', async () => {
  // A page that sells (#187): u3, an admin, agreed on Start selling.
  const SELLS = '3'.repeat(24);
  assert.ok(await siteStore(db, { workspaceId: SELLS }).create('ashasells'));
  const site = await siteStore(db, { workspaceId: SELLS }).current();
  assert.ok(site);
  const { setSellingAllowed } = await import('../selling/switches.ts');
  assert.ok(await setSellingAllowed(db, site.id, true, 'staff'));
  await db
    .prepare(`UPDATE sites SET selling_holder = 'u3' WHERE id = ?1`)
    .bind(site.id)
    .run();
  members.push({
    user: { _id: 'u3', name: 'Cy', email: 'cy@example.com' },
    role: 'admin',
  });
  const was = process.env.SELLING;
  process.env.SELLING = 'on';
  try {
    await allowing(async () => {
      for (const role of ['editor', 'viewer'])
        await fails(
          'change_team_role',
          { site_id: SELLS, user_id: 'u3', role, request_key: `h-${role}` },
          'forbidden'
        );
      await fails(
        'remove_from_team',
        { site_id: SELLS, user_id: 'u3', request_key: 'h-remove' },
        'forbidden'
      );
    });
    // Nothing changed in Buildbase.
    assert.equal(members.find((one) => one.user._id === 'u3')?.role, 'admin');

    // With selling off for the page, the holder is a teammate like any other.
    assert.ok(await setSellingAllowed(db, site.id, false, 'staff'));
    const asked = await call('remove_from_team', {
      site_id: SELLS,
      user_id: 'u3',
      request_key: 'h-remove-off',
    });
    assert.equal(asked.status, 'waiting_for_creator');
  } finally {
    process.env.SELLING = was;
    if (was === undefined) delete process.env.SELLING;
  }
});
