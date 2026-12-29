// Summary emails to a page's team, against a local D1 with the real
// migrations: when each is due, who reads what, that money stays with the
// owner and admins, and that each goes once. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { migratedD1 } from '../test/d1.ts';
import { siteStore } from './db.ts';
import { PART } from './draft-saves.ts';
import { eventAddresses } from './event-sends.ts';
import {
  clearOldSummaries,
  goodNews,
  periodsDue,
  type Report,
  runSummaries,
  SUMMARY_KINDS,
  summaryChoices,
} from './team-summaries.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-team-summaries-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;
let site: string;
const WS = 'a'.repeat(24);
const OTHER = 'b'.repeat(24);

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
  site = (await siteStore(db, { workspaceId: WS }).create('maya'))!.id;
  await siteStore(db, { workspaceId: OTHER }).create('leo');
});

beforeEach(async () => {
  await db.batch([
    ...[
      'event_sends',
      'event_addresses',
      'summary_runs',
      'summary_stops',
      'draft_saves',
      'page_stats_daily',
      'form_answers',
    ].map((table) => db.prepare(`DELETE FROM ${table}`)),
    db.prepare("UPDATE sites SET status = 'live', first_order_at = NULL"),
  ]);
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

// A Wednesday, a Monday, and the 1st of a month (a Thursday).
const WED = new Date('2027-06-09T07:05:00.000Z');
const MON = new Date('2027-06-14T07:05:00.000Z');
const FIRST = new Date('2027-07-01T07:05:00.000Z');

const TEAM = {
  createdBy: { _id: 'own', name: 'Maya', email: 'maya@example.com' },
  users: [
    { _id: 'own', name: 'Maya', email: 'maya@example.com', role: 'admin' },
    { _id: 'adm', name: 'Ada', email: 'ada@example.com', role: 'admin' },
    { _id: 'edi', name: 'Ed', email: 'ed@example.com', role: 'editor' },
    { _id: 'vie', name: 'Vi', email: 'vi@example.com', role: 'viewer' },
    { _id: 'gst', email: 'x@anonymous.invalid', role: 'viewer' },
    {
      _id: 'old',
      name: 'Bo',
      email: 'bo@example.com',
      role: 'admin',
      deleted: true,
    },
  ],
};

type Mail = { to: string; subject: string; text: string; key: string };

function settings(now: Date, { status = 200, team = 200 } = {}) {
  const mails: Mail[] = [];
  const fetchFn = (async (url: string, init?: RequestInit) => {
    if (String(url).endsWith('/emails/send')) {
      const body = JSON.parse(String(init?.body));
      mails.push({
        to: body.to.email,
        subject: body.subject,
        text: body.text,
        key: (init?.headers as Record<string, string>)['idempotency-key'],
      });
      return new Response('{}', { status });
    }
    return Response.json(TEAM, { status: team });
  }) as typeof fetch;
  return {
    mails,
    settings: {
      on: 'on',
      events: undefined as string | undefined,
      config: { serverUrl: 'https://api.example.test', token: 'org:key' },
      appUrl: 'https://app.example.test',
      addressOf: (handle: string) => `${handle}.levuche.page`,
      now,
      fetchFn,
    },
  };
}

const saved = (what: string, by: string, at: string, via = 'person') =>
  db
    .prepare('INSERT INTO draft_saves VALUES (?1, ?2, ?3, ?4, ?5)')
    .bind(site, what, by, via, at)
    .run();

const stat = (
  day: string,
  kind: string,
  dim: string,
  value: string,
  count: number
) =>
  db
    .prepare('INSERT INTO page_stats_daily VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
    .bind(site, day, kind, dim, value, count)
    .run();

const views = (day: string, count: number) =>
  stat(day, 'view', 'total', '', count);

test('each is due in the morning, on its day', () => {
  const due = (at: Date) =>
    periodsDue(at).map(({ kind, from, to }) => [kind, from, to]);
  assert.deepEqual(due(new Date('2027-06-14T06:59:00Z')), []);
  assert.deepEqual(due(WED), [['edits', '2027-06-08', '2027-06-09']]);
  assert.deepEqual(due(MON), [
    ['edits', '2027-06-13', '2027-06-14'],
    ['week', '2027-06-07', '2027-06-14'],
  ]);
  // Tuesday still makes Monday's, if the timer was down.
  assert.deepEqual(due(new Date('2027-06-15T09:00:00Z'))[1], [
    'week',
    '2027-06-07',
    '2027-06-14',
  ]);
  assert.deepEqual(due(FIRST)[1], ['month', '2027-06-01', '2027-07-01']);
  assert.deepEqual(due(new Date('2028-01-01T08:00:00Z')).at(-1), [
    'month',
    '2027-12-01',
    '2028-01-01',
  ]);
});

test('everyone but whoever changed the page hears what they changed, once', async () => {
  const at = '2027-06-08T12:00:00.000Z';
  await saved(PART.block('b1').what, 'edi', at);
  await saved(PART.block('b2').what, 'edi', at, 'agent');
  await saved(PART.design().what, 'edi', at);
  await saved(PART.footer().what, 'adm', at);
  // Not a person's change, and not yesterday's.
  await saved(PART.block('b3').what, 'levuche', at, 'refresh');
  await saved(PART.block('b4').what, 'vie', '2027-06-07T23:59:59.000Z');
  const { mails, settings: on } = settings(WED);
  assert.deepEqual(await runSummaries({ DB: db }, on), {
    pages: 1,
    sent: 4,
    failed: 0,
  });
  const to = (who: string) => mails.find((mail) => mail.to === who)!;
  assert.equal(
    to('maya@example.com').subject,
    '2 teammates changed maya.levuche.page yesterday'
  );
  assert.match(
    to('maya@example.com').text,
    /Ed changed 2 sections and the design\.\n\nAda changed the footer\./
  );
  assert.equal(
    to('ed@example.com').subject,
    'Ada changed maya.levuche.page yesterday'
  );
  assert.doesNotMatch(to('ed@example.com').text, /Ed changed/);
  assert.match(
    to('ada@example.com').text,
    new RegExp(`/sites/${WS}/settings\\?open=emails`)
  );
  assert.equal((await runSummaries({ DB: db }, on)).pages, 0);
  assert.equal(mails.length, 4);
});

test('someone who works alone gets no email about themselves', async () => {
  await saved(PART.block('b1').what, 'own', '2027-06-08T12:00:00.000Z');
  const { mails, settings: on } = settings(WED);
  await runSummaries({ DB: db }, on);
  assert.ok(!mails.some((mail) => mail.to === 'maya@example.com'));
});

test('every part of the draft has words of its own', async () => {
  const parts = Object.values(PART).map(
    (part) => (part as (...ids: string[]) => { what: string })('x', 'y').what
  );
  for (const what of new Set(parts))
    await saved(what, 'edi', '2027-06-08T12:00:00.000Z');
  const { mails, settings: on } = settings(WED);
  await runSummaries({ DB: db }, on);
  assert.doesNotMatch(mails[0].text, /something else/);
});

test('a week says how it went, and sales only to the owner and admins', async () => {
  await views('2027-06-02', 40);
  await views('2027-06-08', 70);
  await views('2027-06-09', 30);
  // Going from one page of the site to another isn't a visit.
  await stat('2027-06-09', 'view', 'channel', 'internal', 10);
  await stat(
    '2027-06-09',
    'link',
    'link',
    ['k', 'links', 'example.com', '/', 'Book a call', ''].join('\t'),
    12
  );
  await db.batch([
    db
      .prepare('UPDATE sites SET first_order_at = ?2 WHERE id = ?1')
      .bind(site, '2027-06-10T10:00:00.000Z'),
    db
      .prepare(
        `INSERT INTO selling_events (event_id, event, event_at, site_id,
           order_id, outcome)
         VALUES ('evt_w1', 'order.paid', '2027-06-10T10:00:00.000Z', ?1, 'o1', 'recorded')`
      )
      .bind(site),
    db
      .prepare(
        `INSERT INTO form_answers (id, site_id, page_path, block_id, version,
           answers, created_at)
         VALUES ('a1', ?1, '', 'b1', 1, '[]', '2027-06-10T10:00:00.000Z')`
      )
      .bind(site),
  ]);
  const { mails, settings: on } = settings(MON);
  await runSummaries({ DB: db }, on);
  const to = (who: string) => mails.find((mail) => mail.to === who)!;
  assert.equal(mails.length, 4);
  const owner = to('maya@example.com');
  assert.equal(owner.subject, 'Your week on maya.levuche.page: 90 visits');
  assert.match(owner.text, /90 visits last week, up from 40 the week before\./);
  assert.match(owner.text, /Your page passed 100 visits\./);
  assert.match(owner.text, /Pressed most:\nBook a call, 12 times/);
  for (const who of ['maya@example.com', 'ada@example.com']) {
    assert.match(to(who).text, /You made your first sale\./);
    assert.match(to(who).text, /You made 1 sale\./);
    assert.match(to(who).text, /1 person answered/);
  }
  for (const who of ['ed@example.com', 'vi@example.com']) {
    assert.match(to(who).text, /90 visits/);
    assert.doesNotMatch(to(who).text, /sale|answered/);
  }
});

test('a page nobody visited, or that isn’t live, gets no week', async () => {
  const { mails, settings: on } = settings(MON);
  await runSummaries({ DB: db }, on);
  await views('2027-06-09', 30);
  await db.prepare("UPDATE sites SET status = 'offline'").run();
  await runSummaries({ DB: db }, on);
  assert.equal(mails.length, 0);
});

test('a month counts its own days', async () => {
  await views('2027-05-31', 5);
  await views('2027-06-01', 20);
  await views('2027-06-30', 1);
  const { mails, settings: on } = settings(FIRST);
  await runSummaries({ DB: db }, on);
  assert.match(
    mails[0].text,
    /21 visits last month, up from 5 the month before/
  );
});

test('each person turns off their own, for one page', async () => {
  await views('2027-06-09', 30);
  const mine = summaryChoices(db, site, 'edi');
  assert.deepEqual(await mine.list(), SUMMARY_KINDS);
  await mine.save(['edits', 'month']);
  assert.deepEqual(await mine.list(), ['edits', 'month']);
  assert.deepEqual(await summaryChoices(db, site, 'vie').list(), SUMMARY_KINDS);
  const { mails, settings: on } = settings(MON);
  await runSummaries({ DB: db }, on);
  assert.ok(!mails.some((mail) => mail.to === 'ed@example.com'));
  assert.ok(mails.some((mail) => mail.to === 'vi@example.com'));
  await mine.save(SUMMARY_KINDS);
  assert.deepEqual(await mine.list(), SUMMARY_KINDS);
});

test('the week goes to other apps too, once, where that’s on', async () => {
  // A year on: a sale can't be taken back out of selling_events.
  await views('2028-06-07', 30);
  await eventAddresses(db, site).add(
    'https://hooks.example.com/a',
    ['report.weekly'],
    'own'
  );
  const { settings: on } = settings(new Date('2028-06-12T07:05:00.000Z'));
  await runSummaries({ DB: db }, { ...on, events: 'on' });
  const { results } = await db
    .prepare('SELECT event, subject, data FROM event_sends')
    .all<{ event: string; subject: string; data: string }>();
  assert.equal(results.length, 1);
  assert.equal(results[0].event, 'report.weekly');
  assert.deepEqual(JSON.parse(results[0].data), {
    from: '2028-06-05',
    to: '2028-06-11',
    visits: 30,
    visits_before: 0,
    top_link: null,
    sales: 0,
    answers: 0,
  });
});

test('nothing goes while it’s off, and a failure stops nothing else', async () => {
  await views('2027-06-09', 30);
  const off = settings(MON);
  await runSummaries({ DB: db }, { ...off.settings, on: undefined });
  await runSummaries({ DB: db }, { ...off.settings, config: null });
  assert.equal(off.mails.length, 0);
  const lost = settings(MON, { team: 500 });
  assert.deepEqual(await runSummaries({ DB: db }, lost.settings), {
    pages: 1,
    sent: 0,
    failed: 1,
  });
  assert.equal(await clearOldSummaries(db, MON), 0);
  assert.equal(
    await clearOldSummaries(db, new Date(MON.getTime() + 61 * 86_400_000)),
    1
  );
});

test('good news is only what’s new', () => {
  const report: Report = {
    visits: 60,
    before: 40,
    links: [],
    best: 50,
    total: { before: 950, now: 1010 },
    sales: 2,
    answers: 0,
    firstSale: false,
  };
  assert.deepEqual(goodNews(report, 'week', true), [
    'Your page passed 1,000 visits.',
    'It was your best week yet.',
  ]);
  assert.deepEqual(
    goodNews(
      { ...report, best: null, total: { before: 1010, now: 1070 } },
      'week',
      true
    ),
    []
  );
});
