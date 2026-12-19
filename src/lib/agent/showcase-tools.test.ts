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
import { createLead, getLead, setStatus } from '../lead-store.ts';
import {
  getLeadPageTool,
  linkLeadSiteTool,
  recordShowcaseTestTool,
} from './lead-tools.ts';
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
const LEAD_PAGE = 'c'.repeat(24);
const QUIET_PAGE = 'd'.repeat(24);
const KEPT_PAGE = 'e'.repeat(24);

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
  assert.ok(await siteStore(db, { workspaceId: LEAD_PAGE }).create('leadpage'));
  assert.ok(
    await siteStore(db, { workspaceId: QUIET_PAGE }).create('quietpage')
  );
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
    permissions: [TEAM_PAGE, LEAD_PAGE, QUIET_PAGE, KEPT_PAGE].includes(id)
      ? ['app:site:edit', 'app:site:publish']
      : [],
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
  // The page's name, then a short code (owner, 18 Dec 2026).
  assert.match(shared.link, /\/showcase\/mayamakes\/[2-9a-hjkmnp-z]{12}$/);
  const token = shared.link.split('/').pop() ?? '';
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
  assert.ok(await showcaseByToken(db, fresh.link.split('/').pop() ?? ''));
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
    return shared.link.split('/').pop() ?? '';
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
  assert.match(back.link, /\/showcase\/[a-z0-9-]+\/[2-9a-hjkmnp-z]{12}$/);
  const token = back.link.split('/').pop() ?? '';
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

test('leads, phase 2: an agent links a lead’s page, makes its showcase and link', async () => {
  const created = await createLead(
    db,
    {
      displayName: 'Tool Lead',
      accounts: [{ link: 'https://www.tiktok.com/@tool_lead' }],
    },
    { userId: 'staff1', via: 'person' }
  );
  assert.ok(created.ok);
  const leadId = created.id;
  const run = (
    tool: { execute: (i: never, c: never) => unknown },
    input: unknown
  ) =>
    tool.execute(input as never, ctx(staff)) as Promise<
      Record<string, unknown>
    >;
  // Someone not on the team gets nothing from the new tools.
  await refused(
    linkLeadSiteTool.execute(
      { lead_id: leadId, site_id: LEAD_PAGE } as never,
      ctx(creator)
    ),
    'forbidden'
  );
  // Only a page on their own team.
  await assert.rejects(
    run(linkLeadSiteTool, { lead_id: leadId, site_id: OTHERS })
  );
  const linked = await run(linkLeadSiteTool, {
    lead_id: leadId,
    site_id: LEAD_PAGE,
  });
  assert.equal(linked.status, 'page_created');
  // No account: the showcase is for the lead's TikTok.
  const made = await run(makeShowcaseTool, {
    site_id: LEAD_PAGE,
    lead_id: leadId,
  });
  assert.equal(made.made_for, '@tool_lead on TikTok');
  assert.equal(made.lead_id, leadId);
  await refused(
    run(shareShowcaseLink, { site_id: TEAM_PAGE, lead_id: leadId }),
    'not_allowed'
  );
  const link = await run(shareShowcaseLink, {
    site_id: LEAD_PAGE,
    lead_id: leadId,
  });
  assert.equal(link.made_now, true);
  assert.equal(link.lead_id, leadId);
  await run(recordShowcaseTestTool, {
    lead_id: leadId,
    notes: 'All links work',
  });
  const shown = await run(getLeadPageTool, { lead_id: leadId });
  const page = shown.page as Record<string, Record<string, unknown>>;
  assert.equal(page.showcase.made_for, '@tool_lead on TikTok');
  assert.equal(page.share_link.link, link.link);
  assert.equal(page.checked.notes, 'All links work');
  const history = (await getLead(db, leadId))?.events ?? [];
  for (const type of ['site_linked', 'showcase_made', 'share_link_made'])
    assert.ok(
      history.some((e) => e.type === type && e.via === 'agent'),
      type
    );
});

test('B9: no showcase or link for a lead marked do not contact, by page or account', async () => {
  const created = await createLead(
    db,
    {
      displayName: 'Quiet Tool Lead',
      accounts: [{ link: 'https://x.com/quiet_tool' }],
    },
    { userId: 'staff1', via: 'person' }
  );
  assert.ok(created.ok);
  assert.ok(
    (
      await setStatus(
        db,
        created.id,
        { status: 'do_not_contact', reason: 'Asked us not to' },
        { userId: 'staff1', via: 'person' }
      )
    ).ok
  );
  // A page not linked to them, for their account.
  await refused(
    makeShowcaseTool.execute(
      {
        site_id: QUIET_PAGE,
        account: 'https://x.com/quiet_tool',
      } as never,
      ctx(staff)
    ),
    'not_allowed'
  );
  // Linking a page to them is refused too.
  await refused(
    linkLeadSiteTool.execute(
      { lead_id: created.id, site_id: QUIET_PAGE } as never,
      ctx(staff)
    ),
    'not_allowed'
  );
});

test('make_showcase called again with only permanent keeps the account', async () => {
  const run = (input: unknown) =>
    makeShowcaseTool.execute(input as never, ctx(staff)) as Promise<
      Record<string, unknown>
    >;
  const PAGE = KEPT_PAGE;
  assert.ok(await siteStore(db, { workspaceId: PAGE }).create('keptpage'));
  // Not a showcase yet: permanent alone still needs the account.
  await refused(run({ site_id: PAGE, permanent: true }), 'invalid_arguments');
  await run({ site_id: PAGE, account: '@kept.page' });
  const kept = await run({ site_id: PAGE, permanent: true });
  assert.equal(kept.made_for, '@kept.page on Instagram');
  assert.equal(kept.permanent, true);
  const row = await db
    .prepare(
      'SELECT showcase_permanent AS permanent FROM sites WHERE workspace_id = ?1'
    )
    .bind(PAGE)
    .first<{ permanent: number }>();
  assert.equal(row?.permanent, 1);
});
