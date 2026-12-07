// The team group (team-actions.ts) through the Ask or Allow gate, against a
// local D1 and a stand-in for Buildbase's team calls: only an admin sees or
// changes the team; by default an invitation only asks; with "allow" it is
// sent, a role changes, a teammate is removed and an invitation withdrawn;
// the creator themselves is never changed or removed; someone already on
// the team or invited isn't invited again; only the owner and admins make
// someone an admin. Run with `npm test`.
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
/** The creator is an admin there, and Bo (u2) owns it. */
const ADMINED = '3'.repeat(24);
/**
 * The creator has a role made in the console there that can change the team
 * but not everything, so it can't give admin.
 */
const TEAM_LEAD = '4'.repeat(24);
/** Changed by a test: the creator's role on OWN now, or null once removed. */
const roleNow: { own: string | null } = { own: 'admin' };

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
      createdBy: id === ADMINED ? 'u2' : 'u1',
      entitlement: { features: { site: true } },
    }) as unknown as IWorkspace,
  permissions: async (id: string) =>
    id === TEAM_LEAD
      ? {
          role: 'team-lead',
          isOwner: false,
          permissions: [
            'workspace:members:view',
            'workspace:members:invite',
            'workspace:members:role-change',
            'app:site:edit',
          ],
        }
      : {
          role: id === EDITING ? 'editor' : id === OWN ? roleNow.own : 'admin',
          isOwner: id === OWN,
          permissions: ['app:site:edit', 'app:site:publish'],
        },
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
    [ADMINED, 'boowns'],
    [TEAM_LEAD, 'ashaleads'],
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

test('the team marks the owner, and roles read as on the Team screen (#439)', async () => {
  const team = await call('list_team', { site_id: ADMINED });
  const owner = (team.members as { user_id: string; is_owner: boolean }[])
    .filter((one) => one.is_owner)
    .map((one) => one.user_id);
  assert.deepEqual(owner, ['u2']);
  // An admin's agent can't change or remove the owner.
  await fails(
    'change_team_role',
    { site_id: ADMINED, user_id: 'u2', role: 'viewer', request_key: 'own-r' },
    'forbidden'
  );
  await fails(
    'remove_from_team',
    { site_id: ADMINED, user_id: 'u2', request_key: 'own-rm' },
    'forbidden'
  );
  const asked = await call('invite_to_team', {
    site_id: OWN,
    email: 'words@example.com',
    role: 'editor',
    request_key: 'inv-words',
  });
  assert.match(
    String(asked.summary),
    /as an editor \(changes and publishes the page\)/
  );
});

test('a role lowered or taken away holds from the agent’s next call (#439)', async () => {
  assert.ok(await call('list_team', { site_id: OWN }));
  roleNow.own = 'viewer';
  try {
    await assert.rejects(
      async () => toolOf('list_team').execute({ site_id: OWN } as never, ctx()),
      (error: unknown) =>
        error instanceof McpToolError &&
        error.code === 'forbidden' &&
        /Only the owner and admins/.test(error.message)
    );
    roleNow.own = null;
    await fails('list_team', { site_id: OWN }, 'not_found');
  } finally {
    roleNow.own = 'admin';
  }
  assert.ok(await call('list_team', { site_id: OWN }));
});

test('only the owner and admins make someone an admin (#434, #439)', async () => {
  const lead = await import('../permissions.ts');
  // The description says who can give admin, in the Team screen's words.
  for (const tool of mod.team.teamTools.filter((one) =>
    ['invite_to_team', 'change_team_role'].includes(one.name)
  ))
    assert.match(
      JSON.stringify(tool.inputSchema),
      /Only the owner and admins can make someone an admin\./,
      tool.name
    );
  // The owner, and an admin of a page someone else owns, can.
  for (const [site, key] of [
    [OWN, 'adm-own'],
    [ADMINED, 'adm-admined'],
  ])
    assert.equal(
      (
        await call('invite_to_team', {
          site_id: site,
          email: 'admin-to-be@example.com',
          role: 'admin',
          request_key: key,
        })
      ).status,
      'waiting_for_creator'
    );
  // A role that can change the team but doesn't hold everything can't,
  // and its refusal says who can.
  for (const [name, input] of [
    ['invite_to_team', { email: 'lead@example.com', request_key: 'lead-inv' }],
    ['change_team_role', { user_id: 'u2', request_key: 'lead-role' }],
  ] as const)
    await assert.rejects(
      async () =>
        toolOf(name).execute(
          { site_id: TEAM_LEAD, role: 'admin', ...input } as never,
          ctx()
        ),
      (error: unknown) =>
        error instanceof McpToolError &&
        error.code === 'forbidden' &&
        error.message.endsWith(lead.WHO_GIVES_ADMIN),
      name
    );
  // It still gives editor and viewer.
  const editor = await call('invite_to_team', {
    site_id: TEAM_LEAD,
    email: 'lead@example.com',
    role: 'editor',
    request_key: 'lead-editor',
  });
  assert.equal(editor.status, 'waiting_for_creator');
  assert.equal(invitations.length, 0);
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
