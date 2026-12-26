// The lead dashboard against a local D1 with the real migrations: saving
// leads, catching duplicates, status moves and their history. Run with
// `npm test`. Test data is made up: no real creator is named here.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import {
  addAccount,
  createLead,
  findLeads,
  getLead,
  listBatches,
  countLeads,
  LEAD_VIEWS,
  type LeadFilter,
  listLeads,
  overWriteLimit,
  removeAccount,
  setStatus,
  startBatch,
  statusCounts,
  updateAccount,
  updateLead,
  WRITES_PER_MINUTE,
} from './lead-store.ts';
import type { LeadActor } from './leads.ts';
import { migratedD1 } from '../test/d1.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-leads-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const team: LeadActor = { userId: 'u-team', via: 'person' };
const admin: LeadActor = { userId: 'u-admin', via: 'person', admin: true };
const agent: LeadActor = {
  userId: 'u-team',
  via: 'agent',
  clientId: 'client-1',
};

async function made(input: Parameters<typeof createLead>[1], actor = team) {
  const result = await createLead(db, input, actor);
  assert.ok(result.ok, JSON.stringify(result));
  return result.id;
}

test('A1: a lead from one Instagram link, with its history', async () => {
  const id = await made({
    displayName: 'Test Creator One',
    niche: 'Finance',
    accounts: [{ link: 'https://www.instagram.com/test_one/?igsh=zz' }],
  });
  const detail = await getLead(db, id);
  assert.equal(detail?.lead.status, 'researched');
  assert.equal(detail?.lead.priority, 'medium');
  assert.deepEqual(
    detail?.accounts.map((a) => [a.platform, a.handle, a.isPrimary]),
    [['instagram', 'test_one', true]]
  );
  assert.equal(detail?.events.length, 1);
  assert.equal(detail?.events[0].type, 'created');
  assert.equal(detail?.events[0].userId, 'u-team');
  assert.equal(detail?.events[0].via, 'person');
});

test('A2: Instagram and YouTube in one go make one lead', async () => {
  const id = await made({
    displayName: 'Test Creator Two',
    accounts: [
      { link: 'https://www.instagram.com/test_two' },
      {
        link: 'https://www.youtube.com/@TestTwo',
        followers: '12.5k',
        isPrimary: true,
      },
    ],
  });
  const detail = await getLead(db, id);
  assert.equal(detail?.accounts.length, 2);
  assert.equal(detail?.accounts[0].platform, 'youtube');
  assert.equal(detail?.accounts[0].followers, 12500);
  assert.ok(detail?.accounts[0].followersCheckedAt);
  assert.equal(detail?.accounts.filter((a) => a.isPrimary).length, 1);
});

test('A3, A4, A9: an account already saved is caught however it is typed', async () => {
  const [found] = await findLeads(db, ['https://m.instagram.com/TEST_ONE/']);
  assert.equal(found.displayName, 'Test Creator One');
  for (const link of [
    '@Test_One',
    'https://instagram.com/test_one/',
    'instagram.com/TEST_ONE?igsh=x',
  ]) {
    const result = await createLead(
      db,
      {
        displayName: 'Someone else',
        accounts: [{ link, platform: 'instagram' }],
      },
      agent
    );
    assert.equal(result.ok, false);
    assert.equal(!result.ok && result.kind, 'duplicate');
    assert.equal(
      !result.ok && result.kind === 'duplicate' && result.matches[0].leadId,
      found.id
    );
  }
  const all = await listLeads(db, { q: 'Someone else' });
  assert.equal(all.total, 0, 'nothing was saved');
});

test('an @handle is looked up in the index, and only a name reads through the list (#1508)', async () => {
  const asked: string[] = [];
  const watched = {
    prepare: (sql: string) => {
      asked.push(sql);
      return db.prepare(sql);
    },
  } as unknown as D1Database;
  const [found] = await findLeads(watched, ['@Test_One']);
  assert.equal(found.displayName, 'Test Creator One');
  assert.equal(found.matched, 'instagram:test_one');
  assert.ok(!asked.some((sql) => sql.includes('LIKE')));
  const plan = await db
    .prepare(`EXPLAIN QUERY PLAN ${asked[0]}`)
    .bind(...Array.from({ length: 18 }, () => 'x'))
    .all<{ detail: string }>();
  assert.doesNotMatch(plan.results.map((row) => row.detail).join('\n'), /SCAN/);
  // Part of a handle, or a name, still finds it.
  for (const text of ['@test_on', 'creator one'])
    assert.ok(
      (await findLeads(watched, [text])).some((one) => one.id === found.id),
      text
    );
  assert.ok(asked.some((sql) => sql.includes('LIKE')));
});

test('A6: two saves of the same new handle at once leave one lead', async () => {
  const input = {
    displayName: 'Race Creator',
    accounts: [{ link: 'https://www.tiktok.com/@race_test' }],
  };
  const results = await Promise.all([
    createLead(db, input, team),
    createLead(db, input, admin),
  ]);
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.equal(
    results.filter((r) => !r.ok && r.kind === 'duplicate').length,
    1
  );
  assert.equal(
    (await findLeads(db, ['https://www.tiktok.com/@race_test'])).length,
    1
  );
});

test('A7, A8: wrong platform, bad links and long names save nothing', async () => {
  const wrong = await createLead(
    db,
    {
      displayName: 'X',
      accounts: [
        { link: 'https://www.youtube.com/@x_test', platform: 'instagram' },
      ],
    },
    team
  );
  assert.equal(!wrong.ok && wrong.kind, 'invalid');
  const script = await createLead(
    db,
    { displayName: 'Y', accounts: [{ link: 'javascript:alert(1)' }] },
    team
  );
  assert.equal(!script.ok && script.kind, 'invalid');
  const long = await createLead(
    db,
    {
      displayName: 'n'.repeat(121),
      accounts: [{ link: 'https://x.com/long_test' }],
    },
    team
  );
  assert.equal(!long.ok && long.kind, 'invalid');
  // G8: a name with HTML, emoji and right-to-left text is kept as typed.
  const id = await made({
    displayName: '<b>Ana</b> 🌸 مرحبا',
    accounts: [{ link: 'https://x.com/ana_rtl_test' }],
  });
  assert.equal(
    (await getLead(db, id))?.lead.displayName,
    '<b>Ana</b> 🌸 مرحبا'
  );
});

test('A10: a research batch counts new leads and ones already there', async () => {
  const batch = await startBatch(
    db,
    'Finance creators in India, 10k to 100k',
    agent
  );
  assert.ok(batch.ok && 'id' in batch);
  const batchId = batch.id;
  for (let i = 0; i < 3; i++)
    await made(
      {
        displayName: `Batch ${i}`,
        accounts: [{ link: `https://www.instagram.com/batch_${i}` }],
        researchBatchId: batchId,
      },
      agent
    );
  const again = await createLead(
    db,
    {
      displayName: 'Again',
      accounts: [{ link: 'test_two', platform: 'instagram' }],
      researchBatchId: batchId,
    },
    agent
  );
  assert.equal(!again.ok && again.kind, 'duplicate');
  const [listed] = await listBatches(db);
  assert.equal(listed.id, batchId);
  assert.equal(listed.added, 3);
  assert.equal(listed.alreadyThere, 1);
  const { rows } = await listLeads(db, { researchBatchId: batchId });
  assert.equal(rows.length, 3);
  const noBatch = await createLead(
    db,
    {
      displayName: 'Z',
      accounts: [{ link: 'https://x.com/zz_test' }],
      researchBatchId: 'nope',
    },
    agent
  );
  assert.equal(!noBatch.ok && noBatch.kind, 'no-batch');
});

test('B1, B6: the work moves forward, and messaged sets last contacted', async () => {
  const id = await made({
    displayName: 'Mover',
    accounts: [{ link: 'https://www.instagram.com/mover_test' }],
  });
  for (const status of [
    'qualified',
    'page_created',
    'page_ready',
    'showcase_ready',
  ])
    assert.deepEqual(await setStatus(db, id, { status }, agent), {
      ok: true,
      status,
    });
  assert.equal(
    (await listLeads(db, { view: 'ready-not-messaged' })).rows.some(
      (r) => r.id === id
    ),
    true
  );
  assert.deepEqual(await setStatus(db, id, { status: 'messaged' }, team), {
    ok: true,
    status: 'messaged',
  });
  const detail = await getLead(db, id);
  assert.ok(detail?.lead.lastContactedAt);
  assert.equal(
    (await listLeads(db, { view: 'ready-not-messaged' })).rows.some(
      (r) => r.id === id
    ),
    false
  );
  const moves = detail!.events.filter((e) => e.type === 'status');
  assert.equal(moves.length, 5);
  assert.equal(moves[0].toValue, 'messaged');
  assert.equal(moves[0].via, 'person');
  assert.equal(moves[1].via, 'agent');
  assert.equal(moves[1].clientId, 'client-1');
});

test('B2, B3, B5: moves that aren’t allowed change nothing', async () => {
  const id = await made({
    displayName: 'Stays',
    accounts: [{ link: 'https://www.instagram.com/stays_test' }],
  });
  const claimed = await setStatus(db, id, { status: 'claimed' }, team);
  assert.equal(!claimed.ok && claimed.kind, 'refused');
  const noReason = await setStatus(db, id, { status: 'rejected' }, team);
  assert.equal(!noReason.ok && noReason.kind, 'refused');
  const agentDnc = await setStatus(
    db,
    id,
    { status: 'do_not_contact', reason: 'Asked us not to' },
    agent
  );
  assert.equal(!agentDnc.ok && agentDnc.kind, 'refused');
  assert.match(
    !agentDnc.ok && agentDnc.kind === 'refused' ? agentDnc.problem : '',
    /Only a team member/
  );
  const detail = await getLead(db, id);
  assert.equal(detail?.lead.status, 'researched');
  assert.equal(detail?.events.length, 1);
});

test('B4: on hold with a look-again date shows up once the day comes', async () => {
  const id = await made({
    displayName: 'Later',
    accounts: [{ link: 'https://www.instagram.com/later_test' }],
  });
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  assert.deepEqual(
    await setStatus(
      db,
      id,
      { status: 'on_hold', reason: 'Too small for now', lookAgainOn: tomorrow },
      team
    ),
    { ok: true, status: 'on_hold' }
  );
  const today = await listLeads(db, { view: 'look-again' });
  assert.equal(
    today.rows.some((r) => r.id === id),
    false
  );
  const nextDay = await listLeads(
    db,
    { view: 'look-again' },
    1,
    25,
    new Date(Date.now() + 86_400_000)
  );
  assert.equal(
    nextDay.rows.some((r) => r.id === id),
    true
  );
});

test('the counts on the filters come in one trip, each as the list has it', async () => {
  const filters: LeadFilter[] = [
    {},
    { q: 'test' },
    { platform: 'youtube' },
    ...(Object.keys(LEAD_VIEWS) as (keyof typeof LEAD_VIEWS)[]).map((view) => ({
      view,
      createdDays: 7,
    })),
    { q: 'nobody has this name' },
  ];
  let trips = 0;
  const counted = {
    prepare: (sql: string) => db.prepare(sql),
    batch: (statements: Parameters<D1Database['batch']>[0]) => {
      trips++;
      return db.batch(statements);
    },
  } as D1Database;
  const at = new Date();
  const counts = await countLeads(counted, filters, at);
  assert.equal(trips, 1);
  assert.ok(counts[0] > 0);
  assert.deepEqual(
    counts,
    await Promise.all(
      filters.map(async (one) => (await listLeads(db, one, 1, 1, at)).total)
    )
  );
});

test('B9, B10: do not contact locks a lead until an admin lifts it', async () => {
  const id = await made({
    displayName: 'Private Person',
    accounts: [{ link: 'https://www.instagram.com/private_test' }],
  });
  assert.equal(
    (
      await setStatus(
        db,
        id,
        { status: 'do_not_contact', reason: 'Asked us not to contact them' },
        team
      )
    ).ok,
    true
  );
  assert.equal((await updateLead(db, id, { notes: 'hello' }, team)).ok, false);
  assert.equal(
    (await addAccount(db, id, { link: 'https://x.com/private_test' }, team)).ok,
    false
  );
  const teamLift = await setStatus(
    db,
    id,
    { status: 'researched', reason: 'They wrote to us' },
    team
  );
  assert.equal(!teamLift.ok && teamLift.kind, 'refused');
  assert.deepEqual(
    await setStatus(
      db,
      id,
      { status: 'researched', reason: 'They wrote to us' },
      admin
    ),
    { ok: true, status: 'researched' }
  );
  const lifted = (await getLead(db, id))!.events[0];
  assert.equal(lifted.userId, 'u-admin');
  assert.equal(lifted.note, 'They wrote to us');
  // A11: a new lead with the same name as one marked do not contact warns.
  await setStatus(
    db,
    id,
    { status: 'do_not_contact', reason: 'Asked again' },
    team
  );
  const same = await createLead(
    db,
    {
      displayName: 'private person',
      accounts: [{ link: 'https://www.youtube.com/@private_other' }],
    },
    agent
  );
  assert.ok(same.ok);
  assert.equal(same.doNotContactSameName[0].id, id);
});

test('edits, accounts and their history', async () => {
  const id = await made({
    displayName: 'Editable',
    accounts: [{ link: 'https://www.instagram.com/edit_test' }],
  });
  assert.deepEqual(
    await updateLead(db, id, { niche: 'Food', priority: 'high' }, team),
    { ok: true, changed: 2 }
  );
  assert.deepEqual(await updateLead(db, id, { niche: 'Food' }, team), {
    ok: true,
    changed: 0,
  });
  assert.equal(
    (await updateLead(db, id, { priority: 'urgent' }, team)).ok,
    false
  );
  assert.deepEqual(
    await addAccount(
      db,
      id,
      { link: 'https://www.youtube.com/@edit_test', isPrimary: true },
      team
    ),
    { ok: true, changed: 1 }
  );
  const dup = await addAccount(
    db,
    id,
    { link: 'test_one', platform: 'instagram' },
    team
  );
  assert.equal(!dup.ok && dup.kind, 'duplicate');
  let detail = (await getLead(db, id))!;
  assert.equal(detail.accounts[0].platform, 'youtube');
  assert.equal(detail.accounts.filter((a) => a.isPrimary).length, 1);
  const yt = detail.accounts[0];
  assert.deepEqual(
    await updateAccount(
      db,
      id,
      yt.id,
      { followers: '2k', canMessage: 'yes' },
      team
    ),
    { ok: true, changed: 2 }
  );
  assert.deepEqual(await removeAccount(db, id, yt.id, team), {
    ok: true,
    changed: 1,
  });
  detail = (await getLead(db, id))!;
  assert.equal(detail.accounts.length, 1);
  assert.equal(detail.accounts[0].isPrimary, true);
  assert.equal(
    (await removeAccount(db, id, detail.accounts[0].id, team)).ok,
    false
  );
  assert.deepEqual(detail.events.map((e) => e.type).reverse(), [
    'created',
    'edited',
    'edited',
    'account_added',
    'account_changed',
    'account_removed',
  ]);
});

test('the history is append-only', async () => {
  await assert.rejects(db.prepare(`UPDATE lead_events SET note = 'x'`).run());
  await assert.rejects(db.prepare('DELETE FROM lead_events').run());
});

test('the table filters, counts and pages in SQL', async () => {
  const yt = await listLeads(db, { platform: 'youtube' });
  assert.ok(yt.rows.every((r) => r.platforms.includes('youtube')));
  assert.ok(yt.total >= 2);
  const byHandle = await listLeads(db, { q: '@test_two' });
  assert.equal(byHandle.rows[0]?.displayName, 'Test Creator Two');
  assert.equal(byHandle.rows[0]?.followers, 12500);
  assert.equal(byHandle.rows[0]?.primary?.platform, 'youtube');
  const like = await listLeads(db, { q: '%' });
  assert.equal(like.total, 0, 'a % is searched for, not a wildcard');
  const paged = await listLeads(db, {}, 2, 5);
  assert.equal(paged.page, 2);
  assert.equal(paged.from, 6);
  const counts = await statusCounts(db);
  assert.ok(counts.researched > 0);
  assert.equal(counts.claimed, 0);
});

test('a team member making too many changes a minute is stopped', async () => {
  const user = 'u-busy';
  const stmts = Array.from({ length: WRITES_PER_MINUTE }, (_, i) =>
    db
      .prepare(
        `INSERT INTO lead_events (id, lead_id, type, user_id, via) VALUES (?1, 'x', 'edited', ?2, 'agent')`
      )
      .bind(`busy-${i}`, user)
  );
  await db.batch(stmts);
  assert.equal(await overWriteLimit(db, user), true);
  const result = await createLead(
    db,
    { displayName: 'Busy', accounts: [{ link: 'https://x.com/busy_test' }] },
    { userId: user, via: 'agent' }
  );
  assert.equal(!result.ok && result.kind, 'limited');
});

test('research batches count toward the limit too', async () => {
  const user = 'u-batches';
  for (let i = 0; i < WRITES_PER_MINUTE; i++) {
    const made = await startBatch(db, `Made-up brief ${i}`, {
      userId: user,
      via: 'agent',
    });
    assert.equal(made.ok, true);
  }
  const one = await startBatch(db, 'One too many', {
    userId: user,
    via: 'agent',
  });
  assert.equal(!one.ok && 'kind' in one && one.kind, 'limited');
});
