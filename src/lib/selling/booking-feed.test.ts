// A creator's bookings in their own calendar app (#372): the private
// address in a local D1, what's read from Buildbase, and the file. Every
// id and name here is made up.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import '../../test/load-ui.ts';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { migratedD1 } from '../../test/d1.ts';
import { siteStore } from '../db.ts';
import { starterBlocks } from '../starter.ts';
import {
  bookingFeedStore,
  feedAddress,
  feedByCode,
  feedIcs,
  readFeed,
  readFeedBookings,
} from './booking-feed.ts';
import { refuseAgentHeaders } from './person-only.ts';
import { AgentRefused } from './records.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-feed-'));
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

const booking = (more: Record<string, unknown> = {}) => ({
  _id: 'b1',
  itemTitle: 'A made-up call',
  seller: { subject: { type: 'workspace', id: 'ws' } },
  buyer: { type: 'guest', name: 'Ana Example', email: 'ana@example.com' },
  start: '2027-03-11T09:00:00.000Z',
  end: '2027-03-11T09:30:00.000Z',
  updatedAt: '2027-03-01T08:00:00.000Z',
  status: 'confirmed',
  rescheduled: 0,
  ...more,
});

async function madeSite(handle: string) {
  const site = await siteStore(db, { workspaceId: `ws-${handle}` }).create(
    handle,
    starterBlocks(handle)
  );
  assert.ok(site);
  return site;
}

test('a page has one address at a time; a new one ends the last', async () => {
  const site = await madeSite('feedone');
  const store = bookingFeedStore(db, 'ws-feedone');
  assert.equal(await store.current(site.id), null);
  const first = (await store.make(site.id, 'user-1'))!;
  assert.match(first.code, /^[0-9a-z]{32}$/);
  assert.equal((await store.current(site.id))?.code, first.code);
  assert.equal((await feedByCode(db, first.code))?.kind, 'open');

  const second = (await store.make(site.id, 'user-1'))!;
  assert.notEqual(second.code, first.code);
  assert.deepEqual(await feedByCode(db, first.code), { kind: 'ended' });
  assert.equal((await feedByCode(db, second.code))?.kind, 'open');

  await store.end(site.id);
  assert.equal(await store.current(site.id), null);
  assert.deepEqual(await feedByCode(db, second.code), { kind: 'ended' });
  assert.equal(await feedByCode(db, 'z'.repeat(32)), null);
  assert.equal(await feedByCode(db, "' OR 1=1 --"), null);
});

test('another workspace can’t make, read or end a page’s address', async () => {
  const site = await madeSite('feedtwo');
  const mine = bookingFeedStore(db, 'ws-feedtwo');
  const theirs = bookingFeedStore(db, 'ws-other');
  const { code } = (await mine.make(site.id, 'user-1'))!;
  assert.equal(await theirs.make(site.id, 'user-2'), null);
  assert.equal(await theirs.current(site.id), null);
  await theirs.end(site.id);
  assert.equal((await feedByCode(db, code))?.kind, 'open');

  // A page that changes hands takes no address with it.
  await db
    .prepare("UPDATE sites SET workspace_id = 'ws-new' WHERE id = ?1")
    .bind(site.id)
    .run();
  assert.deepEqual(await feedByCode(db, code), { kind: 'ended' });
});

test('an address reads only the calls its own page put on sale', async () => {
  const site = await madeSite('feedcalls');
  const store = bookingFeedStore(db, 'ws-feedcalls');
  const { code } = (await store.make(site.id, 'user-1'))!;
  for (const [id, item, type] of [
    ['c1', 'call-1', 'call'],
    ['c2', 'call-1', 'call'],
    ['c3', 'file-1', 'download'],
  ])
    await db
      .prepare(
        `INSERT INTO sale_confirmations (id, site_id, block_id, item_id,
         variant_id, price_id, amount, currency, type_key, fee_rule_hash,
         terms_version, user_id)
         VALUES (?1, ?2, 'b', ?3, 'v', 'p', 100, 'usd', ?4, ?5, 't1', 'u')`
      )
      .bind(id, site.id, item, type, 'a'.repeat(64))
      .run();
  assert.deepEqual(await feedByCode(db, code), {
    kind: 'open',
    workspaceId: 'ws-feedcalls',
    name: 'feedcalls',
    itemIds: ['call-1'],
  });
});

test('only confirmed bookings of this seller are read, with a first name', () => {
  assert.equal(readFeedBookings({ error: true }, 'ws'), null);
  const read = readFeedBookings(
    {
      hasNextPage: true,
      docs: [
        booking(),
        booking({ _id: 'b2', status: 'cancelled' }),
        booking({
          _id: 'b3',
          seller: { subject: { type: 'workspace', id: 'someone-else' } },
        }),
        booking({ _id: 'b4', buyer: { name: 'ana@example.com' } }),
        booking({ _id: 'b5', start: 'soon' }),
        null,
      ],
    },
    'ws'
  )!;
  assert.equal(read.more, true);
  assert.deepEqual(
    read.bookings.map((one) => [one.id, one.firstName]),
    [
      ['b1', 'Ana'],
      ['b4', ''],
    ]
  );
});

test('every page of each call is asked for with the key, and a failure throws', async () => {
  const asked: URL[] = [];
  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    asked.push(url);
    assert.equal(
      new Headers(init?.headers).get('authorization'),
      'Bearer org:secret'
    );
    const page = Number(url.searchParams.get('page'));
    const item = url.searchParams.get('itemId')!;
    return Response.json({
      docs: [
        booking({
          _id: `${item}-${page}`,
          start: `2027-03-1${page}T09:00:00.000Z`,
          end: `2027-03-1${page}T10:00:00.000Z`,
        }),
      ],
      hasNextPage: item === 'i1' && page < 2,
    });
  }) as typeof fetch;
  const config = { serverUrl: 'https://bb.test', token: 'org:secret' };
  const found = await readFeed(
    config,
    { workspaceId: 'ws', itemIds: ['i1', 'i2'] },
    Date.parse('2027-03-10T00:00:00Z'),
    fetchFn
  );
  assert.deepEqual(found.map((one) => one.id).sort(), ['i1-1', 'i1-2', 'i2-1']);
  assert.equal(asked.length, 3);
  assert.equal(asked[0].searchParams.get('from'), '2027-02-08T00:00:00.000Z');
  // An empty calendar would look like no bookings: a failure is said.
  await assert.rejects(
    readFeed(
      config,
      { workspaceId: 'ws', itemIds: ['i1'] },
      Date.now(),
      (async () => new Response('{}', { status: 401 })) as typeof fetch
    )
  );
});

test('the file says when, what and a first name, and nothing more', () => {
  const { bookings } = readFeedBookings(
    {
      docs: [
        booking({
          itemTitle: 'Coaching; one, two\r\nEND:VCALENDAR',
          rescheduled: 2,
        }),
        booking({ _id: 'b9', itemTitle: 'é'.repeat(80) }),
      ],
    },
    'ws'
  )!;
  const ics = feedIcs('sam', bookings);
  assert.match(ics, /^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\n/);
  assert.match(ics, /\r\nEND:VCALENDAR\r\n$/);
  assert.match(ics, /DTSTART:20270311T090000Z\r\nDTEND:20270311T093000Z/);
  assert.match(ics, /SEQUENCE:2/);
  assert.match(ics, /UID:b1@levuche\.com/);
  const unfolded = ics.replace(/\r\n /g, '');
  assert.match(
    unfolded,
    /SUMMARY:Coaching\\; one\\, two\\nEND:VCALENDAR with Ana\r\n/
  );
  // A title can't end the calendar early or start a line of its own.
  assert.equal(ics.match(/^END:VCALENDAR/gm)?.length, 1);
  assert.equal(ics.match(/^BEGIN:VEVENT/gm)?.length, 2);
  assert.doesNotMatch(ics, /Example|example\.com/);
  for (const line of ics.split('\r\n'))
    assert.ok(new TextEncoder().encode(line).length <= 75, line);
});

test('the address is the app’s, and an agent’s request can’t make one', () => {
  assert.equal(
    feedAddress('https://app.example/', 'c'.repeat(32)),
    `https://app.example/api/calendar/${'c'.repeat(32)}/bookings.ics`
  );
  assert.throws(
    () => refuseAgentHeaders(new Headers({ Authorization: 'Bearer agent' })),
    AgentRefused
  );
  refuseAgentHeaders(new Headers({ cookie: 'a=b' }));
});
