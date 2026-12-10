// The Levuche team's showcase tools for agents (make_showcase,
// share_showcase_link) against a local D1 with the real migrations: only
// someone on the team gets anything, and only for a page on their own team.
// Run with `npm test`.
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
import { removeShowcase, showcaseByToken } from '../showcase-store.ts';
import { takedownLog } from '../showcase-takedowns.ts';
import {
  makeShowcaseTool,
  restoreShowcaseTool,
  shareShowcaseLink,
} from './showcase-tools.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-showcase-tools-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

const TEAM_PAGE = 'a'.repeat(24);
const OTHERS = 'b'.repeat(24);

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
  assert.ok(
    await siteStore(db, { workspaceId: TEAM_PAGE }).create('mayamakes')
  );
  assert.ok(await siteStore(db, { workspaceId: OTHERS }).create('notours'));
  process.env.STAFF_USER_IDS = 'staff1';
  process.env.STAFF_EMAIL_DOMAINS = 'team.example';
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const workspace = {
  get: async (id: string) => {
    if (id === OTHERS)
      throw Object.assign(new Error('forbidden'), { status: 403 });
    return { _id: id, name: id } as IWorkspace;
  },
  permissions: async (id: string) => ({
    role: id === OTHERS ? null : 'admin',
    isOwner: true,
    permissions: id === TEAM_PAGE ? ['app:site:edit', 'app:site:publish'] : [],
  }),
} as unknown as ScopedActions['workspace'];

const ctx = (profile: Record<string, unknown>) =>
  ({
    bb: {
      workspace,
      users: { getProfile: async () => profile },
    } as unknown as ScopedActions,
    auth: {
      sessionId: 's1',
      userId: String(profile.id),
      scopes: ['sites:read', 'sites:edit'],
      claims: { client_id: 'c1' },
    },
    custom: { db },
  }) as never;

const staff = { id: 'staff1', email: 'x@example.com', emailVerified: true };
const byDomain = { id: 'u9', email: 'sam@team.example', emailVerified: true };
const creator = { id: 'u2', email: 'sam@team.example', emailVerified: false };

async function refused(run: unknown, code: string) {
  await assert.rejects(
    Promise.resolve(run),
    (error: unknown) => error instanceof McpToolError && error.code === code
  );
}

test('someone not on the team gets nothing from either tool', async () => {
  await refused(
    makeShowcaseTool.execute(
      { site_id: TEAM_PAGE, instagram: '@maya.makes' } as never,
      ctx(creator)
    ),
    'forbidden'
  );
  await refused(
    shareShowcaseLink.execute({ site_id: TEAM_PAGE } as never, ctx(creator)),
    'forbidden'
  );
});

test('the team makes its own page a showcase and gets a working link', async () => {
  await refused(
    makeShowcaseTool.execute(
      { site_id: TEAM_PAGE, instagram: 'not an account!' } as never,
      ctx(staff)
    ),
    'invalid_arguments'
  );
  // Not a page on their team.
  await assert.rejects(
    Promise.resolve(
      makeShowcaseTool.execute(
        { site_id: OTHERS, instagram: '@maya.makes' } as never,
        ctx(staff)
      )
    )
  );
  // Not a showcase yet: no link.
  await refused(
    shareShowcaseLink.execute({ site_id: TEAM_PAGE } as never, ctx(staff)),
    'not_now'
  );
  const made = (await makeShowcaseTool.execute(
    {
      site_id: TEAM_PAGE,
      instagram: 'https://www.instagram.com/maya.makes/',
    } as never,
    ctx(staff)
  )) as { made_for: string };
  assert.equal(made.made_for, '@maya.makes on Instagram');
  // A verified address at the team's domain works the same.
  const shared = (await shareShowcaseLink.execute(
    { site_id: TEAM_PAGE } as never,
    ctx(byDomain)
  )) as { link: string };
  const token = shared.link.split('/showcase/')[1];
  assert.match(token, /^[0-9a-z]{64}$/);
  assert.ok(await showcaseByToken(db, token));

  // Asked again, it gives the same working link rather than another.
  const again = (await shareShowcaseLink.execute(
    { site_id: TEAM_PAGE } as never,
    ctx(staff)
  )) as { link: string; made_now: boolean };
  assert.equal(again.link, shared.link);
  assert.equal(again.made_now, false);
  // new_link makes another and turns the first off: links don't end, so a
  // showcase keeps one working link.
  const fresh = (await shareShowcaseLink.execute(
    { site_id: TEAM_PAGE, new_link: true } as never,
    ctx(staff)
  )) as { link: string; made_now: boolean };
  assert.notEqual(fresh.link, shared.link);
  assert.equal(fresh.made_now, true);
  assert.equal(await showcaseByToken(db, token), null);
  assert.ok(await showcaseByToken(db, fresh.link.split('/showcase/')[1]));
});

test('restore_showcase brings back a team member’s removal, and refuses anyone else’s', async () => {
  const siteId = async () =>
    (await db
      .prepare('SELECT id FROM sites WHERE workspace_id = ?1')
      .bind(TEAM_PAGE)
      .first<{ id: string }>())!.id;
  const shareNow = async () => {
    const shared = (await shareShowcaseLink.execute(
      { site_id: TEAM_PAGE } as never,
      ctx(staff)
    )) as { link: string };
    return shared.link.split('/showcase/')[1];
  };
  const restore = (
    profile: Record<string, unknown>,
    reason = 'Removed it by mistake'
  ) =>
    restoreShowcaseTool.execute(
      { site_id: TEAM_PAGE, reason } as never,
      ctx(profile)
    );

  // Not on the team: nothing.
  await refused(restore(creator), 'forbidden');
  // Nothing removed yet.
  await refused(restore(staff), 'not_now');

  // A team member removes it: restore works and logs who and why.
  assert.ok(
    await removeShowcase(db, await shareNow(), { userId: 'staff1', team: true })
  );
  await refused(restore(staff, ' '), 'invalid_arguments');
  const back = (await restore(byDomain)) as { link: string };
  const token = back.link.split('/showcase/')[1];
  assert.ok(await showcaseByToken(db, token));
  const id = await siteId();
  const [last] = (await takedownLog(db)).filter((one) => one.siteId === id);
  assert.equal(last.action, 'restore');
  assert.equal(last.userId, 'u9');
  assert.equal(last.reason, 'Removed it by mistake');

  // Someone signed out removes it: refused, and make_showcase refuses too.
  assert.ok(await removeShowcase(db, token, { userId: null, team: false }));
  await refused(restore(staff), 'forbidden');
  await refused(
    makeShowcaseTool.execute(
      { site_id: TEAM_PAGE, instagram: '@maya.makes' } as never,
      ctx(staff)
    ),
    'not_now'
  );
});
