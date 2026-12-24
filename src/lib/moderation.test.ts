// Reports and pauses (#33) against a local D1 with the real migrations.
// Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from './db.ts';
import { pageStore } from './page-store.ts';
import {
  ALERTS_PER_DAY,
  appeal,
  claimReportAlert,
  closeReports,
  EXAMPLE_VERSION,
  fileReport,
  releaseReportAlert,
  moderationLog,
  openReportCount,
  openReports,
  pausedSites,
  pauseNotice,
  pauseSite,
  reportCopy,
  REPORTS_PER_DAY,
  unpauseSite,
  visitorKey,
} from './moderation.ts';
import { policyStore } from './policy-store.ts';
import { makeShowcase, setShowcasePermanent } from './showcase-store.ts';
import { starterBlocks } from './starter.ts';
import { migratedD1 } from '../test/d1.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-moderation-'));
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

async function liveSite(workspaceId: string, handle: string) {
  const store = siteStore(db, { workspaceId });
  const site = await store.create(handle, starterBlocks(handle));
  assert.ok(site);
  assert.equal(await store.publish(site.id, 'creator-1', null), 1);
  return { store, site };
}

const status = async (siteId: string) =>
  (
    await db
      .prepare('SELECT status FROM sites WHERE id = ?1')
      .bind(siteId)
      .first<{ status: string }>()
  )?.status;

test('a visitor key never holds the address, and changes each day', async () => {
  const today = await visitorKey('203.0.113.9', '2026-11-26');
  assert.match(today, /^[0-9a-f]{64}$/);
  assert.doesNotMatch(today, /203/);
  assert.equal(today, await visitorKey('203.0.113.9', '2026-11-26'));
  assert.notEqual(today, await visitorKey('203.0.113.9', '2026-11-27'));
  assert.notEqual(today, await visitorKey('203.0.113.10', '2026-11-26'));
});

test('a report keeps a copy of the live version, once per visitor and site', async () => {
  const { store, site } = await liveSite('ws-reported', 'reported-one');
  const visitor = await visitorKey('198.51.100.1');
  const report = {
    handle: 'reported-one',
    path: '',
    reason: 'spam' as const,
    details: 'Asks for card details.',
    visitor,
  };
  assert.equal(await fileReport(db, report), 'sent');
  assert.equal(await fileReport(db, report), 'again');
  assert.equal(
    await fileReport(db, {
      ...report,
      visitor: await visitorKey('198.51.100.2'),
    }),
    'sent'
  );

  // The creator publishes again; the report still shows what was reported.
  const [home] = await store.pages(site.id);
  const [header] = await store.blocks(home.id);
  assert.ok(await store.removeBlock(header.id));
  assert.equal(await store.publish(site.id, 'creator-1', null), 2);

  const [reported] = (await openReports(db)).filter(
    (one) => one.siteId === site.id
  );
  assert.equal(reported.reports.length, 2);
  assert.equal(reported.reports[0].version, 1);
  const copy = await reportCopy(db, reported.reports[0].id);
  assert.equal(copy?.snapshot.pages[0].blocks.length, 3);
  assert.equal(copy?.reason, 'spam');
});

test('a permanent showcase can be reported, with the example it shows (app#828)', async () => {
  const store = siteStore(db, { workspaceId: 'ws-example' });
  const site = await store.create('example-one');
  assert.ok(site);
  const home = (await store.pages(site.id)).find((one) => one.isHome)!;
  assert.ok(await store.addBlock(home.id, 'text-block', { text: 'Hi' }));
  assert.ok(await store.addBlock(home.id, 'form-section', {}));
  await pageStore(db, { workspaceId: 'ws-example' }).add(
    site.id,
    { title: 'Shop', path: 'shop' },
    [
      { type: 'text-block', props: { text: 'Hats' } },
      { type: 'form-section', props: {} },
    ]
  );
  const visitor = await visitorKey('198.51.100.80');
  const report = {
    handle: 'example-one',
    path: '',
    reason: 'impersonation' as const,
    details: null,
    visitor,
  };
  assert.equal(
    await makeShowcase(db, {
      siteId: site.id,
      account: { platform: 'instagram', handle: 'example.one' },
      by: 'staff1',
    }),
    'made'
  );
  // Seen only at its share link, so not reportable from its address.
  assert.equal(await fileReport(db, report), 'not-found');

  assert.equal(await setShowcasePermanent(db, site.id, true), 'permanent');
  assert.equal(await fileReport(db, report), 'sent');
  const [reported] = (await openReports(db)).filter(
    (one) => one.siteId === site.id
  );
  assert.equal(reported.reports[0].version, EXAMPLE_VERSION);
  const copy = await reportCopy(db, reported.reports[0].id);
  const blocks = copy?.snapshot.pages[0].blocks.map((one) => one.type);
  assert.ok(blocks?.includes('text-block'));
  // The form a showcase leaves out isn't in the copy either.
  assert.ok(!blocks?.includes('form-section'));
  // Its other pages can be reported, so they're in the copy too (#6).
  assert.deepEqual(
    copy?.snapshot.pages[1].blocks.map((one) => one.type),
    ['text-block']
  );
});

test('only live sites can be reported, and a visitor has a daily limit', async () => {
  const draft = siteStore(db, { workspaceId: 'ws-draft-only' });
  assert.ok(await draft.create('draft-only'));
  const visitor = await visitorKey('198.51.100.50');
  const base = { path: '', reason: 'other' as const, details: null, visitor };
  assert.equal(
    await fileReport(db, { ...base, handle: 'draft-only' }),
    'not-found'
  );
  assert.equal(
    await fileReport(db, { ...base, handle: 'nobody-at-all' }),
    'not-found'
  );

  for (let i = 0; i < REPORTS_PER_DAY; i++) {
    await liveSite(`ws-many-${i}`, `many-${i}`);
    assert.equal(
      await fileReport(db, { ...base, handle: `many-${i}` }),
      'sent'
    );
  }
  await liveSite('ws-one-more', 'one-more');
  assert.equal(
    await fileReport(db, { ...base, handle: 'one-more' }),
    'limited'
  );
});

test('pausing hides a site and closes its reports; unpausing gives back its status', async () => {
  const { site } = await liveSite('ws-pause', 'pause-me');
  await fileReport(db, {
    handle: 'pause-me',
    path: '',
    reason: 'hate',
    details: null,
    visitor: await visitorKey('198.51.100.70'),
  });
  assert.ok(
    await pauseSite(db, {
      siteId: site.id,
      reason: 'hate',
      note: 'The second link goes to a page of slurs.',
      actor: 'staff-1',
    })
  );
  assert.equal(await status(site.id), 'paused');
  assert.equal(
    (await openReports(db)).some((one) => one.siteId === site.id),
    false
  );
  // Pausing twice does nothing, and a paused site can't be published.
  assert.equal(
    await pauseSite(db, {
      siteId: site.id,
      reason: 'hate',
      note: null,
      actor: 'staff-1',
    }),
    false
  );
  assert.equal(
    await siteStore(db, { workspaceId: 'ws-pause' }).publish(
      site.id,
      'creator-1',
      null
    ),
    null
  );

  const [paused] = (await pausedSites(db)).filter(
    (one) => one.siteId === site.id
  );
  assert.equal(paused.reason, 'hate');
  assert.equal(paused.appeal, null);

  assert.ok(
    await unpauseSite(db, { siteId: site.id, note: 'Fixed.', actor: 'staff-2' })
  );
  assert.equal(await status(site.id), 'live');
  assert.equal(
    await unpauseSite(db, { siteId: site.id, note: null, actor: 'staff-2' }),
    false
  );

  const log = (await moderationLog(db)).filter(
    (entry) => entry.handle === 'pause-me'
  );
  assert.deepEqual(
    log.map((entry) => [entry.action, entry.actor]),
    [
      ['unpause', 'staff-2'],
      ['pause', 'staff-1'],
    ]
  );
});

test('an offline site goes back offline when unpaused', async () => {
  const { store, site } = await liveSite('ws-off-paused', 'off-paused');
  assert.ok(await store.setOffline(site.id, true));
  assert.ok(
    await pauseSite(db, {
      siteId: site.id,
      reason: 'other',
      note: null,
      actor: 's',
    })
  );
  // The creator can't put it back online while it's paused.
  assert.equal(await store.setOffline(site.id, false), false);
  assert.ok(await unpauseSite(db, { siteId: site.id, note: null, actor: 's' }));
  assert.equal(await status(site.id), 'offline');
});

test('closing reports keeps the site up and is logged', async () => {
  const { site } = await liveSite('ws-close', 'close-me');
  await fileReport(db, {
    handle: 'close-me',
    path: '',
    reason: 'copyright',
    details: null,
    visitor: await visitorKey('198.51.100.80'),
  });
  assert.equal(
    await closeReports(db, {
      siteId: site.id,
      note: 'Their own photos.',
      actor: 's',
    }),
    1
  );
  assert.equal(await status(site.id), 'live');
  assert.equal(
    await closeReports(db, { siteId: site.id, note: null, actor: 's' }),
    0
  );
  const log = (await moderationLog(db)).filter(
    (entry) => entry.handle === 'close-me'
  );
  assert.deepEqual(
    log.map((entry) => entry.action),
    ['close']
  );
});

test('a creator sees why their site is paused and can appeal once', async () => {
  const { site } = await liveSite('ws-appeal', 'appeal-me');
  assert.equal(await pauseNotice(db, 'ws-appeal', site.id), null);
  await pauseSite(db, {
    siteId: site.id,
    reason: 'impersonation',
    note: 'The page uses another artist’s name.',
    actor: 's',
  });
  // Another workspace sees nothing and can't appeal.
  assert.equal(await pauseNotice(db, 'ws-other', site.id), null);
  assert.equal(
    await appeal(db, {
      workspaceId: 'ws-other',
      siteId: site.id,
      note: 'Hi',
      actor: 'x',
    }),
    false
  );

  const notice = await pauseNotice(db, 'ws-appeal', site.id);
  assert.equal(notice?.reason, 'impersonation');
  assert.equal(notice?.note, 'The page uses another artist’s name.');
  assert.equal(notice?.appealedAt, null);

  assert.equal(
    await appeal(db, {
      workspaceId: 'ws-appeal',
      siteId: site.id,
      note: '  ',
      actor: 'c',
    }),
    false
  );
  assert.ok(
    await appeal(db, {
      workspaceId: 'ws-appeal',
      siteId: site.id,
      note: 'It is my stage name.',
      actor: 'c',
    })
  );
  assert.ok((await pauseNotice(db, 'ws-appeal', site.id))?.appealedAt);
  assert.equal(
    await appeal(db, {
      workspaceId: 'ws-appeal',
      siteId: site.id,
      note: 'Again',
      actor: 'c',
    }),
    false
  );
  const [paused] = (await pausedSites(db)).filter(
    (one) => one.siteId === site.id
  );
  assert.equal(paused.appeal?.note, 'It is my stage name.');
});

test('a report shows the policy versions its page version showed', async () => {
  const workspaceId = 'ws-reported-policy';
  const store = siteStore(db, { workspaceId });
  const site = await store.create('reported-policy', starterBlocks('Policy'));
  assert.ok(site);
  const policies = policyStore(db, { workspaceId });
  const made = await policies.create(site.id, 'terms', {
    title: 'Terms',
    description: '',
    slug: 'terms',
    body: 'First terms',
  });
  assert.ok(made && typeof made === 'object');
  await policies.publish(site.id, made.id, { note: null, by: 'creator-1' });
  assert.equal(await store.publish(site.id, 'creator-1', null), 1);
  assert.equal(
    await fileReport(db, {
      handle: 'reported-policy',
      path: 'terms',
      reason: 'other',
      details: '',
      visitor: await visitorKey('198.51.100.7'),
    }),
    'sent'
  );

  // A newer version of the policy doesn't change what was reported.
  await policies.startDraft(site.id, made.id);
  await policies.saveDraft(site.id, made.id, {
    title: 'Terms',
    description: '',
    slug: 'terms',
    body: 'Second terms',
  });
  await policies.publish(site.id, made.id, { note: null, by: 'creator-1' });
  assert.equal(
    await store.republish(site.id, 'creator-1', null, {
      policyId: made.id,
      keep: true,
    }),
    2
  );
  const [reported] = (await openReports(db)).filter(
    (one) => one.siteId === site.id
  );
  const copy = await reportCopy(db, reported.reports[0].id);
  assert.equal(copy?.path, 'terms');
  assert.deepEqual(
    copy?.policies.map((one) => [one.slug, one.number, one.body]),
    [['terms', 1, 'First terms']]
  );
});

test('the team is alerted once per reported site a day, up to a daily cap', async () => {
  const { site } = await liveSite('ws-alerted', 'alerted-one');
  const before = await openReportCount(db);
  assert.equal(
    await fileReport(db, {
      handle: 'alerted-one',
      path: '',
      reason: 'spam',
      details: null,
      visitor: await visitorKey('198.51.100.80'),
    }),
    'sent'
  );
  assert.equal(await openReportCount(db), before + 1);

  const day = '2026-12-01';
  assert.deepEqual(await claimReportAlert(db, 'alerted-one', day), {
    siteId: site.id,
    openReports: 1,
  });
  assert.equal(await claimReportAlert(db, 'alerted-one', day), null);
  assert.ok(await claimReportAlert(db, 'alerted-one', '2026-12-02'));
  assert.equal(await claimReportAlert(db, 'nobody-here', day), null);

  // A week on, old days are cleared as new alerts go out.
  assert.ok(await claimReportAlert(db, 'alerted-one', '2026-12-10'));
  const kept = await db
    .prepare('SELECT day FROM report_alerts WHERE site_id = ?1 ORDER BY day')
    .bind(site.id)
    .all<{ day: string }>();
  assert.deepEqual(
    kept.results.map((row) => row.day),
    ['2026-12-10']
  );

  // A claim whose email failed is given back, so the next report tries again.
  await releaseReportAlert(db, site.id, '2026-12-10');
  assert.ok(await claimReportAlert(db, 'alerted-one', '2026-12-10'));

  // Past the cap, no more sites are alerted that day.
  const capDay = '2026-12-20';
  assert.equal(ALERTS_PER_DAY, 20);
  await liveSite('ws-capped', 'capped-one');
  assert.ok(await claimReportAlert(db, 'capped-one', capDay, 2));
  assert.ok(await claimReportAlert(db, 'alerted-one', capDay, 2));
  await liveSite('ws-capped-two', 'capped-two');
  assert.equal(await claimReportAlert(db, 'capped-two', capDay, 2), null);
});
