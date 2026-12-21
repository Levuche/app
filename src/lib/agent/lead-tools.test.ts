// The lead dashboard's agent tools against a local D1 with the real
// migrations: only the Levuche team gets anything (G1), duplicates are
// refused with the existing lead (A9), an agent marks a lead messaged only
// with where the DM went, and never sets the statuses only a person sets
// (B5). Run with `npm test`. Made-up data only.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { ScopedActions } from '@buildbase/sdk';
import { McpToolError } from '@buildbase/sdk/mcp';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { getLead } from '../lead-store.ts';
import {
  addLeadAccountTool,
  createLeadTool,
  findLeadTool,
  leadTools,
  listLeadsTool,
  setLeadStatusTool,
  startResearchBatchTool,
  updateLeadTool,
} from './lead-tools.ts';
import { migratedD1 } from '../../test/d1.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-lead-tools-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
  process.env.STAFF_USER_IDS = 'staff1';
  process.env.STAFF_EMAIL_DOMAINS = 'team.example';
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const ctx = (profile: Record<string, unknown>) =>
  ({
    bb: {
      users: { getProfile: async () => profile },
    } as unknown as ScopedActions,
    auth: {
      sessionId: 's1',
      userId: String(profile.id),
      scopes: ['sites:read', 'sites:edit'],
      claims: { client_id: 'client-9' },
    },
    custom: {
      get db() {
        return db;
      },
    },
  }) as never;

const staff = ctx({
  id: 'staff1',
  email: 'x@example.com',
  emailVerified: true,
});
const outsider = ctx({
  id: 'u2',
  email: 'sam@team.example',
  emailVerified: false,
});

async function refused(run: unknown, code: string, words?: RegExp) {
  await assert.rejects(Promise.resolve(run), (error: unknown) => {
    assert.ok(error instanceof McpToolError, String(error));
    assert.equal(error.code, code, error.message);
    if (words) assert.match(error.message, words);
    return true;
  });
}

const run = (tool: (typeof leadTools)[number], input: unknown, as = staff) =>
  tool.execute(input as never, as) as Promise<Record<string, unknown>>;

test('G1: someone not on the team gets nothing from any lead tool', async () => {
  const inputs: Record<string, unknown> = {
    find_lead: { queries: ['x'] },
    create_lead: {
      display_name: 'X',
      accounts: [{ link: 'https://x.com/x_out' }],
    },
    update_lead: { lead_id: 'x', niche: 'y' },
    add_lead_account: {
      lead_id: 'x',
      account: { link: 'https://x.com/x_out' },
    },
    set_lead_status: { lead_id: 'x', status: 'qualified' },
    list_leads: {},
    start_research_batch: { brief: 'Anything at all' },
    link_lead_site: { lead_id: 'x', site_id: 'x' },
    get_lead_page: { lead_id: 'x' },
    record_showcase_test: { lead_id: 'x', notes: 'x' },
  };
  for (const tool of leadTools) {
    assert.ok(tool.name in inputs, tool.name);
    await refused(
      run(tool, inputs[tool.name], outsider),
      'forbidden',
      /Levuche team only/
    );
  }
});

test('A9, A10: an agent researches a batch without saving anyone twice', async () => {
  const batch = await run(startResearchBatchTool, {
    brief: 'Finance creators, made-up test brief',
  });
  const batchId = batch.research_batch_id as string;
  const made = await run(createLeadTool, {
    display_name: 'Tool Creator',
    niche: 'Finance',
    research_batch_id: batchId,
    accounts: [
      {
        link: 'https://www.instagram.com/tool_creator/',
        followers: 15000,
        source: 'profile page',
      },
      { link: 'https://www.youtube.com/@toolcreator' },
    ],
  });
  const leadId = made.lead_id as string;
  assert.equal(made.status, 'researched');
  const found = await run(findLeadTool, {
    queries: ['@Tool_Creator'],
    platform: 'instagram',
  });
  assert.equal((found.leads as { id: string }[])[0].id, leadId);
  await refused(
    run(createLeadTool, {
      display_name: 'Again',
      research_batch_id: batchId,
      accounts: [{ link: 'instagram.com/TOOL_CREATOR?igsh=1' }],
    }),
    'duplicate',
    new RegExp(leadId)
  );
  const detail = await getLead(db, leadId);
  const created = detail!.events.find((e) => e.type === 'created')!;
  assert.equal(created.via, 'agent');
  assert.equal(created.clientId, 'client-9');
  assert.equal(created.userId, 'staff1');
  assert.ok(
    detail!.events.some((e) => e.type === 'seen_again' && e.batchId === batchId)
  );
});

test('B1, B5: an agent moves the work along and marks the DM it sent', async () => {
  const [{ id }] = (await run(findLeadTool, { queries: ['tool creator'] }))
    .leads as { id: string }[];
  for (const status of [
    'qualified',
    'page_created',
    'page_ready',
    'showcase_ready',
  ])
    assert.equal(
      (await run(setLeadStatusTool, { lead_id: id, status })).status,
      status
    );
  for (const status of ['replied', 'declined', 'do_not_contact'])
    await refused(
      run(setLeadStatusTool, { lead_id: id, status, reason: 'any reason' }),
      'not_allowed',
      /Only a team member/
    );
  await refused(
    run(setLeadStatusTool, { lead_id: id, status: 'claimed' }),
    'not_allowed'
  );
  // Messaged without saying where the DM went: refused, nothing moves.
  await refused(
    run(setLeadStatusTool, { lead_id: id, status: 'messaged' }),
    'not_allowed',
    /Say where the message went/
  );
  assert.equal((await getLead(db, id))?.lead.status, 'showcase_ready');
  const ready = await run(listLeadsTool, { view: 'ready-not-messaged' });
  assert.deepEqual(
    (ready.leads as { lead_id: string }[]).map((l) => l.lead_id),
    [id]
  );
  const sent = await run(setLeadStatusTool, {
    lead_id: id,
    status: 'messaged',
    reason: 'Instagram DM from team_account',
  });
  assert.equal(sent.status, 'messaged');
  assert.deepEqual(sent.next_allowed, ['on_hold']);
  const detail = await getLead(db, id);
  assert.equal(detail?.lead.status, 'messaged');
  assert.ok(detail?.lead.lastContactedAt);
  const [move] = detail!.events.filter((e) => e.type === 'status');
  assert.equal(move.toValue, 'messaged');
  assert.equal(move.via, 'agent');
  assert.equal(move.clientId, 'client-9');
  assert.equal(move.note, 'Instagram DM from team_account');
  // Marked twice (a retry): refused, the first mark stands.
  await refused(
    run(setLeadStatusTool, {
      lead_id: id,
      status: 'messaged',
      reason: 'Instagram DM from team_account',
    }),
    'not_allowed',
    /already Messaged/
  );
  // What the creator answers stays a team member's to set.
  await refused(
    run(setLeadStatusTool, { lead_id: id, status: 'replied' }),
    'not_allowed',
    /Only a team member/
  );
  assert.equal(
    ((await run(listLeadsTool, { view: 'ready-not-messaged' })).leads as [])
      .length,
    0
  );
});

test('details and accounts change, and wrong input is refused', async () => {
  const [{ id }] = (await run(findLeadTool, { queries: ['tool creator'] }))
    .leads as { id: string }[];
  assert.equal(
    (await run(updateLeadTool, { lead_id: id, language: 'Hindi' })).changed,
    1
  );
  const added = await run(addLeadAccountTool, {
    lead_id: id,
    account: { link: 'https://x.com/tool_creator' },
  });
  assert.equal((added.accounts as unknown[]).length, 3);
  await refused(
    run(addLeadAccountTool, {
      lead_id: id,
      account: { link: 'https://www.youtube.com/@x', platform: 'instagram' },
    }),
    'invalid_arguments'
  );
  await refused(
    run(updateLeadTool, { lead_id: id, wrong: 1 }),
    'invalid_arguments'
  );
  await refused(
    run(updateLeadTool, { lead_id: 'nope', niche: 'x' }),
    'not_found'
  );
});
