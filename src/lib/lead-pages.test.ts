// Leads, phase 2, against a local D1 with the real migrations: a lead's
// page, its showcase for an account on any platform, the team's check,
// share links, and claimed and expired set from the showcase (plan C1 to
// C10, B7 to B9). Run with `npm test`. Test data is made up: no real
// creator is named here.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from './db.ts';
import {
  doNotContactFor,
  leadOfSite,
  leadPage,
  leadShareLink,
  leadTest,
  LINKS_PER_TEN_MINUTES,
  linkLeadSite,
  makeLeadShowcase,
  recordShowcaseTest,
  siteIdOfHandle,
  syncLeadShowcases,
  unlinkLeadSite,
} from './lead-pages.ts';
import { createLead, getLead, listLeads, setStatus } from './lead-store.ts';
import type { LeadActor } from './leads.ts';
import { finishClaim, startClaim } from './showcase-store.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-lead-pages-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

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
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const team: LeadActor = { userId: 'u-team', via: 'person' };
const agent: LeadActor = {
  userId: 'u-agent-owner',
  via: 'agent',
  clientId: 'c1',
};

async function lead(name: string, link: string) {
  const result = await createLead(
    db,
    { displayName: name, accounts: [{ link }] },
    team
  );
  assert.ok(result.ok, JSON.stringify(result));
  return result.id;
}

async function page(handle: string) {
  const store = siteStore(db, { workspaceId: `ws-${handle}` });
  const site = await store.create(handle);
  assert.ok(site);
  return site.id;
}

const statusOf = async (id: string) => (await getLead(db, id))?.lead.status;
const eventsOf = async (id: string) =>
  (await getLead(db, id))?.events.map((e) => e.type) ?? [];
const pageOf = async (id: string, withLink = true) =>
  leadPage(db, (await leadTest(db, id))!, { withLink });

test('C1, C2, C3: a page is linked to one lead, moving it to page created', async () => {
  const one = await lead(
    'Page Creator One',
    'https://www.tiktok.com/@page_one'
  );
  const two = await lead(
    'Page Creator Two',
    'https://www.tiktok.com/@page_two'
  );
  const siteId = await page('page-one');
  assert.equal(
    await siteIdOfHandle(db, 'https://page-one.levuche.page/'),
    siteId
  );
  assert.equal(await siteIdOfHandle(db, 'levuche.page/page-one'), siteId);
  assert.equal(await siteIdOfHandle(db, 'nobody-here'), null);

  const linked = await linkLeadSite(db, one, siteId, team);
  assert.deepEqual(linked, { ok: true, changed: true, status: 'page_created' });
  assert.equal(await statusOf(one), 'page_created');
  const events = await eventsOf(one);
  assert.ok(events.includes('site_linked'));
  assert.ok(events.includes('status'));
  // Again: nothing changes.
  assert.deepEqual(await linkLeadSite(db, one, siteId, team), {
    ok: true,
    changed: false,
    status: 'page_created',
  });
  // Never on two leads (C3).
  const taken = await linkLeadSite(db, two, siteId, team);
  assert.equal(taken.ok, false);
  assert.equal(!taken.ok && taken.kind, 'taken');
  assert.equal(!taken.ok && taken.kind === 'taken' && taken.lead.leadId, one);
  // A lead with a page gets no second one until it's unlinked.
  const other = await page('page-one-b');
  const second = await linkLeadSite(db, one, other, team);
  assert.equal(!second.ok && second.kind, 'has-site');
  assert.deepEqual(await leadOfSite(db, siteId), {
    id: one,
    displayName: 'Page Creator One',
    status: 'page_created',
  });
  assert.deepEqual(await unlinkLeadSite(db, one, team), {
    ok: true,
    changed: true,
  });
  assert.equal(await leadOfSite(db, siteId), null);
  // The status stays where the work got to.
  assert.equal(await statusOf(one), 'page_created');
  assert.ok((await eventsOf(one)).includes('site_unlinked'));
});

test('C4, C5: a showcase for the lead’s TikTok, then the check on every screen', async () => {
  const id = await lead('Showcase Creator', 'https://www.tiktok.com/@show_one');
  const other = await lead('Someone Else', 'https://x.com/someone_else');
  const siteId = await page('show-one');
  // No page yet: nothing to make.
  const early = await makeLeadShowcase(db, id, null, team);
  assert.equal(!early.ok && early.kind, 'no-page');
  assert.ok((await linkLeadSite(db, id, siteId, agent)).ok);
  // Another lead's account is refused.
  const wrong = await makeLeadShowcase(
    db,
    id,
    { platform: 'x', handle: 'someone_else' },
    team
  );
  assert.equal(!wrong.ok && wrong.kind, 'other-lead');
  assert.equal(
    !wrong.ok && wrong.kind === 'other-lead' && wrong.lead.leadId,
    other
  );
  // No account given: the lead's own, on TikTok.
  const made = await makeLeadShowcase(db, id, null, agent);
  assert.deepEqual(made, {
    ok: true,
    account: { platform: 'tiktok', handle: 'show_one' },
  });
  const shown = await pageOf(id);
  assert.equal(shown?.showcase?.name, '@show_one on TikTok');
  assert.equal(shown?.showcase?.profile, 'https://www.tiktok.com/@show_one');
  assert.equal(shown?.showcase?.state, 'waiting');
  assert.equal(shown?.tested, null);
  const tooLong = await recordShowcaseTest(db, id, 'x'.repeat(2001), team);
  assert.equal(!tooLong.ok && tooLong.kind, 'invalid');
  const checked = await recordShowcaseTest(db, id, 'Email card hidden', team);
  assert.ok(checked.ok);
  const after = await pageOf(id);
  assert.equal(after?.tested?.notes, 'Email card hidden');
  assert.equal(after?.tested?.by, 'u-team');
  const events = await getLead(db, id);
  const made_ = events?.events.find((e) => e.type === 'showcase_made');
  assert.equal(made_?.toValue, '@show_one on TikTok');
  assert.equal(made_?.via, 'agent');
});

test('C6, C7, C9: one share link is kept, a new one on asking, never its token in the history', async () => {
  const id = await lead('Link Creator', 'https://www.instagram.com/link_one/');
  const siteId = await page('link-one');
  assert.ok((await linkLeadSite(db, id, siteId, team)).ok);
  // Not a showcase yet: no link.
  const none = await leadShareLink(db, id, team);
  assert.equal(!none.ok && none.kind, 'no-showcase');
  assert.ok((await makeLeadShowcase(db, id, null, team)).ok);
  const first = await leadShareLink(db, id, team);
  assert.ok(first.ok && first.madeNow);
  const again = await leadShareLink(db, id, team);
  assert.ok(again.ok && !again.madeNow);
  assert.equal(again.ok && again.link.token, first.ok && first.link.token);
  const fresh = await leadShareLink(db, id, team, { fresh: true });
  assert.ok(fresh.ok && fresh.madeNow);
  assert.notEqual(fresh.ok && fresh.link.token, first.ok && first.link.token);
  // Only when one lead is opened is the link read.
  assert.equal((await pageOf(id, false))?.link, null);
  assert.ok((await pageOf(id))?.link?.token);
  const history = (await getLead(db, id))?.events ?? [];
  const links = history.filter((e) => e.type === 'share_link_made');
  assert.equal(links.length, 2);
  for (const event of history)
    for (const value of [event.fromValue, event.toValue, event.note])
      assert.ok(
        !value?.includes(first.ok ? first.link.token : '-'),
        'no token'
      );

  // Every link ends: the lead shows when, and the link-expired view finds it.
  await db
    .prepare("UPDATE leads SET status = 'messaged' WHERE id = ?1")
    .bind(id)
    .run();
  await db
    .prepare(
      "UPDATE showcase_links SET ends_at = '2026-01-01T00:00:00.000Z' WHERE site_id = ?1"
    )
    .bind(siteId)
    .run();
  const ended = await pageOf(id);
  assert.equal(ended?.link, null);
  assert.equal(ended?.lastLinkEndedAt, '2026-01-01T00:00:00.000Z');
  const view = await listLeads(db, { view: 'link-expired' });
  assert.deepEqual(
    view.rows.map((row) => row.id),
    [id]
  );
});

test('C8: a runaway agent stops after ten links in ten minutes', async () => {
  const id = await lead('Busy Creator', 'https://www.youtube.com/@busy_one');
  const siteId = await page('busy-one');
  assert.ok((await linkLeadSite(db, id, siteId, team)).ok);
  assert.ok((await makeLeadShowcase(db, id, null, team)).ok);
  const runaway: LeadActor = { userId: 'u-runaway', via: 'agent' };
  for (let i = 0; i < LINKS_PER_TEN_MINUTES; i++)
    assert.ok(
      (await leadShareLink(db, id, runaway, { fresh: true })).ok,
      `link ${i}`
    );
  const stopped = await leadShareLink(db, id, runaway, { fresh: true });
  assert.equal(!stopped.ok && stopped.kind, 'too-many-links');
  // Someone else still can.
  assert.ok((await leadShareLink(db, id, team, { fresh: true })).ok);
});

test('C10: a deleted page shows as missing', async () => {
  const id = await lead('Gone Creator', 'https://x.com/gone_one');
  const store = siteStore(db, { workspaceId: 'ws-gone-one' });
  const site = await store.create('gone-one');
  assert.ok(site);
  assert.ok((await linkLeadSite(db, id, site.id, team)).ok);
  await store.deleteSite(site.id);
  const shown = await pageOf(id);
  assert.equal(shown?.missing, true);
  const made = await makeLeadShowcase(db, id, null, team);
  assert.equal(!made.ok && made.kind, 'no-page');
  // A deleted page can't be linked.
  const other = await lead('Gone Creator Two', 'https://x.com/gone_two');
  const linked = await linkLeadSite(db, other, site.id, team);
  assert.equal(!linked.ok && linked.kind, 'no-site');
});

test('B7, B8: claimed and expired come from the showcase, as Levuche', async () => {
  const claimed = await lead(
    'Claim Creator',
    'https://www.instagram.com/claim_one/'
  );
  const ended = await lead(
    'Ended Creator',
    'https://www.instagram.com/ended_one/'
  );
  const waiting = await lead(
    'Early Creator',
    'https://www.instagram.com/early_one/'
  );
  const claimSite = await page('claim-one');
  const endSite = await page('ended-one');
  const earlySite = await page('early-one');
  for (const [id, site] of [
    [claimed, claimSite],
    [ended, endSite],
    [waiting, earlySite],
  ]) {
    assert.ok((await linkLeadSite(db, id, site, team)).ok);
    assert.ok((await makeLeadShowcase(db, id, null, team)).ok);
  }
  await db
    .prepare("UPDATE leads SET status = 'messaged' WHERE id IN (?1, ?2)")
    .bind(claimed, ended)
    .run();
  // The creator claims one.
  const claim = await startClaim(db, {
    siteId: claimSite,
    userId: 'creator-1',
    workspaceId: 'ws-creator-1',
    fromWorkspaceId: 'ws-claim-one',
  });
  assert.ok(claim);
  assert.equal(await finishClaim(db, claim), 'claimed');
  // One ends unclaimed; the third ended too, but it was never shared.
  await db
    .prepare(
      "UPDATE sites SET showcase_ends_at = '2026-01-01T00:00:00.000Z' WHERE id IN (?1, ?2)"
    )
    .bind(endSite, earlySite)
    .run();
  assert.equal(await syncLeadShowcases(db), 2);
  assert.equal(await statusOf(claimed), 'claimed');
  assert.equal(await statusOf(ended), 'expired');
  assert.equal(await statusOf(waiting), 'page_created');
  const moved = (await getLead(db, claimed))?.events.find(
    (e) => e.type === 'status' && e.toValue === 'claimed'
  );
  assert.equal(moved?.via, 'system');
  assert.equal(moved?.userId, 'system');
  assert.equal((await pageOf(claimed))?.claimed, true);
  // Nothing moves twice.
  assert.equal(await syncLeadShowcases(db), 0);
});

test('B9: a lead marked do not contact gets no page, showcase or link', async () => {
  const id = await lead('Quiet Creator', 'https://www.tiktok.com/@quiet_one');
  const siteId = await page('quiet-one');
  assert.ok((await linkLeadSite(db, id, siteId, team)).ok);
  assert.ok((await makeLeadShowcase(db, id, null, team)).ok);
  const marked = await setStatus(
    db,
    id,
    { status: 'do_not_contact', reason: 'Asked not to be contacted' },
    team
  );
  assert.ok(marked.ok, JSON.stringify(marked));
  for (const result of [
    await makeLeadShowcase(db, id, null, team),
    await leadShareLink(db, id, team),
    await recordShowcaseTest(db, id, 'x', team),
    await unlinkLeadSite(db, id, team),
    await linkLeadSite(db, id, await page('quiet-two'), team),
  ])
    assert.equal(!result.ok && result.kind, 'locked');
  // The showcase screens and tools ask by page and by account.
  assert.equal((await doNotContactFor(db, { siteId }))?.leadId, id);
  assert.equal(
    (
      await doNotContactFor(db, {
        account: { platform: 'tiktok', handle: 'quiet_one' },
      })
    )?.reason,
    'Asked not to be contacted'
  );
  assert.equal(
    await doNotContactFor(db, {
      account: { platform: 'tiktok', handle: 'someone_new' },
    }),
    null
  );
  // Do not contact never turns into claimed by the sync.
  assert.equal(await statusOf(id), 'do_not_contact');
});
