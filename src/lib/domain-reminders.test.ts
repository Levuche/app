// Own-domain renewal reminders (#590) against a local D1 with the real
// migrations: which step is due, that each goes once per paid year, and
// what the template is sent. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from './db.ts';
import {
  daysWords,
  dueStep,
  endDateWords,
  pageLinkOf,
  reminderKey,
  sendDomainReminders,
  stepToSend,
} from './domain-reminders.ts';
import { starterBlocks } from './starter.ts';
import { migratedD1 } from '../test/d1.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-domain-reminders-'));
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

const DAY = 86_400_000;
const NOW = new Date('2027-06-01T03:00:00.000Z');
const inDays = (days: number) =>
  new Date(NOW.getTime() + days * DAY).toISOString();

test('the step due: 30 days, 7 days, the day it ends, then nothing', () => {
  assert.equal(dueStep(inDays(45), NOW), null);
  assert.equal(dueStep(inDays(30), NOW), '30');
  assert.equal(dueStep(inDays(8), NOW), '30');
  assert.equal(dueStep(inDays(7), NOW), '7');
  assert.equal(dueStep(inDays(0.5), NOW), '7');
  assert.equal(dueStep(inDays(0), NOW), 'ended');
  assert.equal(dueStep(inDays(-2), NOW), 'ended');
  // Long-lapsed domains aren't told again.
  assert.equal(dueStep(inDays(-4), NOW), null);
  assert.equal(dueStep('not a date', NOW), null);
});

test('each step goes once per paid year, and a skipped one stays skipped', () => {
  const paidUntil = inDays(6);
  assert.equal(
    stepToSend({ paidUntil, reminded: null, remindedFor: null }, NOW),
    '7'
  );
  assert.equal(
    stepToSend({ paidUntil, reminded: '30', remindedFor: paidUntil }, NOW),
    '7'
  );
  assert.equal(
    stepToSend({ paidUntil, reminded: '7', remindedFor: paidUntil }, NOW),
    null
  );
  // A reminder about last year doesn't count for this one.
  assert.equal(
    stepToSend(
      { paidUntil, reminded: 'ended', remindedFor: inDays(-359) },
      NOW
    ),
    '7'
  );
});

test('the words the template is given', () => {
  assert.equal(endDateWords('2027-12-08T10:00:00.000Z'), '8 December 2027');
  assert.equal(daysWords(inDays(30), NOW), 'in 30 days');
  assert.equal(daysWords(inDays(0.4), NOW), 'tomorrow');
  assert.equal(pageLinkOf('maya'), 'maya.levuche.page');
  assert.equal(
    pageLinkOf('maya', 'sites-dev.levuche.com'),
    'sites-dev.levuche.com/maya'
  );
});

const CONFIG = { serverUrl: 'https://bb.example', token: 'org:secret' };

function fakeBuildbase(sendStatus = 202) {
  const sends: { key: string; body: Record<string, unknown> }[] = [];
  const fetchFn = (async (url: string, init: RequestInit = {}) => {
    const headers = (init.headers ?? {}) as Record<string, string>;
    if (url.endsWith('/api/v1/server/emails/send')) {
      sends.push({
        key: headers['idempotency-key'],
        body: JSON.parse(String(init.body)),
      });
      return new Response('{}', { status: sendStatus });
    }
    if (/\/api\/workspaces\/[^/]+$/.test(url))
      return Response.json({
        createdBy: { _id: 'u-owner', email: 'owner@example.com' },
        users: [
          { _id: 'u-owner', email: 'owner@example.com', role: 'admin' },
          { _id: 'u-admin', email: 'admin@example.com', role: 'admin' },
          { _id: 'u-ed', email: 'editor@example.com', role: 'editor' },
        ],
      });
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
  return { fetchFn, sends };
}

async function domainSite(handle: string, paidUntil: string | null) {
  const store = siteStore(db, { workspaceId: `ws-${handle}` });
  const site = await store.create(handle, starterBlocks(handle));
  assert.ok(site);
  await db
    .prepare(
      `INSERT INTO site_domains (site_id, hostname, verify_code, paid_until)
       VALUES (?1, ?2, ?3, ?4)`
    )
    .bind(site.id, `www.${handle}.example`, 'a'.repeat(24), paidUntil)
    .run();
  return site.id;
}

const settings = (fetchFn: typeof fetch, now = NOW) => ({
  config: CONFIG,
  soonTemplateId: 'tpl-soon',
  endedTemplateId: 'tpl-ended',
  appUrl: 'https://app.example/',
  price: '$12',
  now,
  fetchFn,
});

const remindedOf = (siteId: string) =>
  db
    .prepare(
      'SELECT reminded, reminded_for AS remindedFor FROM site_domains WHERE site_id = ?1'
    )
    .bind(siteId)
    .first<{ reminded: string | null; remindedFor: string | null }>();

test('a page that pays in another currency reads its own price', async () => {
  await domainSite('remind-inr', inDays(29));
  await domainSite('remind-usd', inDays(29));
  const bb = fakeBuildbase();
  await sendDomainReminders(db, {
    ...settings(bb.fetchFn),
    priceFor: async (id) => (id === 'ws-remind-inr' ? '₹1,200' : null),
  });
  const sent = bb.sends.map(
    ({ body }) => body.data as { domain: string; price: string }
  );
  const priceOf = (handle: string) =>
    sent.find(({ domain }) => domain === `www.${handle}.example`)?.price;
  assert.equal(priceOf('remind-inr'), '₹1,200');
  assert.equal(priceOf('remind-usd'), '$12');
});

test('the nightly run emails the owner and admins once, from the template', async () => {
  const paidUntil = inDays(20);
  const siteId = await domainSite('remind-a', paidUntil);
  await domainSite('remind-far', inDays(200));
  await domainSite('remind-none', null);
  const bb = fakeBuildbase();

  const first = await sendDomainReminders(db, settings(bb.fetchFn));
  assert.deepEqual(first, { due: 1, sent: 1 });
  assert.deepEqual(
    bb.sends.map((one) => one.body.to),
    [{ email: 'owner@example.com' }, { email: 'admin@example.com' }]
  );
  assert.deepEqual(bb.sends[0].body, {
    to: { email: 'owner@example.com' },
    templateId: 'tpl-soon',
    data: {
      domain: 'www.remind-a.example',
      endDate: endDateWords(paidUntil),
      daysWords: 'in 20 days',
      price: '$12',
      pageLink: 'remind-a.levuche.page',
      renewUrl: 'https://app.example/sites/ws-remind-a/domain',
    },
  });
  assert.equal(bb.sends[0].key, reminderKey(siteId, paidUntil, '30', 0));
  assert.equal(bb.sends[1].key, reminderKey(siteId, paidUntil, '30', 1));
  assert.deepEqual(await remindedOf(siteId), {
    reminded: '30',
    remindedFor: paidUntil,
  });

  // The next night: nothing new.
  const again = await sendDomainReminders(db, settings(bb.fetchFn));
  assert.deepEqual(again, { due: 0, sent: 0 });
  assert.equal(bb.sends.length, 2);

  // 7 days before, then the day it ends, from the other template.
  await sendDomainReminders(
    db,
    settings(bb.fetchFn, new Date(NOW.getTime() + 14 * DAY))
  );
  assert.equal(bb.sends.length, 4);
  assert.equal(bb.sends[2].body.templateId, 'tpl-soon');
  await sendDomainReminders(
    db,
    settings(bb.fetchFn, new Date(NOW.getTime() + 20.5 * DAY))
  );
  assert.equal(bb.sends.length, 6);
  assert.equal(bb.sends[4].body.templateId, 'tpl-ended');
  assert.deepEqual(await remindedOf(siteId), {
    reminded: 'ended',
    remindedFor: paidUntil,
  });
});

test('a failed send is tried again the next night', async () => {
  const siteId = await domainSite('remind-fail', inDays(5));
  const down = fakeBuildbase(503);
  const run = await sendDomainReminders(db, settings(down.fetchFn));
  assert.equal(run.sent, 0);
  assert.ok(run.due >= 1);
  assert.deepEqual(await remindedOf(siteId), {
    reminded: null,
    remindedFor: null,
  });
  const up = fakeBuildbase();
  await sendDomainReminders(db, settings(up.fetchFn));
  assert.equal((await remindedOf(siteId))?.reminded, '7');
});

test('off without the key or the templates, and nothing is marked', async () => {
  const siteId = await domainSite('remind-off', inDays(3));
  const bb = fakeBuildbase();
  const noKey = await sendDomainReminders(db, {
    ...settings(bb.fetchFn),
    config: null,
  });
  assert.equal(noKey.off, 'no-key');
  const noTemplate = await sendDomainReminders(db, {
    ...settings(bb.fetchFn),
    endedTemplateId: undefined,
  });
  assert.equal(noTemplate.off, 'no-template');
  assert.equal(bb.sends.length, 0);
  assert.deepEqual(await remindedOf(siteId), {
    reminded: null,
    remindedFor: null,
  });
});
