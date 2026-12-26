// A page owner's own affiliate programs (app#1018): which page each is for.
// Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { migratedD1 } from '../../test/d1.ts';
import { siteStore } from '../db.ts';
import {
  joinProgramPath,
  keepOwnerPrograms,
  livePageOfProgram,
  openProgramsOf,
  ownerProgramsFrom,
  pagesOfPrograms,
  payPalAdded,
  sharedPagesFrom,
} from './owner-affiliates.ts';
import { ownerAffiliatesOn } from './switches.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-owner-programs-'));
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

const ID = 'a'.repeat(24);
const program = (over: Record<string, unknown> = {}) => ({
  _id: ID,
  owner: { type: 'seller', sellerId: 's1' },
  name: 'Fans',
  active: true,
  ...over,
});

test('both switches must be on', () => {
  assert.equal(ownerAffiliatesOn({ SELLING: 'on' }), false);
  assert.equal(ownerAffiliatesOn({ OWNER_AFFILIATES: 'on' }), false);
  assert.equal(
    ownerAffiliatesOn({ SELLING: 'on', OWNER_AFFILIATES: 'on' }),
    true
  );
});

test('reads a workspace’s programs, and never the app’s own or a bad row', () => {
  assert.deepEqual(
    ownerProgramsFrom({
      docs: [
        program(),
        program({ _id: 'b'.repeat(24), name: 7, active: false }),
        program({ _id: 'c'.repeat(24), join: 'invite' }),
        program({ _id: '../../x' }),
        program({ owner: { type: 'app' } }),
        null,
      ],
    }),
    [
      { id: ID, name: 'Fans', active: true, open: true },
      { id: 'b'.repeat(24), name: '', active: false, open: false },
      // Only people the owner invites: never on the page.
      { id: 'c'.repeat(24), name: 'Fans', active: true, open: false },
    ]
  );
  assert.deepEqual(ownerProgramsFrom({ message: 'no' }), []);
  assert.equal(joinProgramPath(ID), `/affiliates/join/${ID}`);
});

test('a program names its page only while the page is live', async () => {
  const store = siteStore(db, { workspaceId: 'ws-owner-programs' });
  const site = await store.create('fan-page');
  assert.ok(site);
  const [kept] = ownerProgramsFrom({ docs: [program()] });
  await keepOwnerPrograms(db, site.id, [kept]);
  // Again, as each look at the links does.
  await keepOwnerPrograms(db, site.id, [kept]);
  const pageNow = async () => (await pagesOfPrograms(db, [ID])).get(ID);
  assert.deepEqual(await pageNow(), { handle: 'fan-page', live: false });
  assert.equal(await livePageOfProgram(db, ID), null, 'not live yet');

  assert.equal(await store.publish(site.id, 'user-1', null), 1);
  assert.deepEqual(
    [...(await pagesOfPrograms(db, [ID, ID, 'f'.repeat(24), "x' OR 1=1"]))],
    [[ID, { handle: 'fan-page', live: true }]]
  );
  // Its page to join takes the live version's look.
  const live = await livePageOfProgram(db, ID);
  assert.equal(live?.handle, 'fan-page');
  assert.ok(Array.isArray(JSON.parse(live?.snapshot ?? '{}').pages));
  assert.equal(await livePageOfProgram(db, "x' OR 1=1"), null);
  await store.setOffline(site.id, true);
  // Someone in it still finds what they earned.
  assert.deepEqual(await pageNow(), { handle: 'fan-page', live: false });
  assert.equal(await livePageOfProgram(db, ID), null, 'offline');
  assert.equal((await pagesOfPrograms(db, [])).size, 0);
});

test('a page’s open programs follow Buildbase’s latest list', async () => {
  const store = siteStore(db, { workspaceId: 'ws-open' });
  const site = await store.create('open-programs');
  assert.ok(site);
  const other = 'd'.repeat(24);
  const list = (...rows: unknown[]) =>
    keepOwnerPrograms(db, site.id, ownerProgramsFrom({ docs: rows }));
  assert.deepEqual(await openProgramsOf(db, site.id), []);
  await list(program({ _id: other }), program({ _id: 'e'.repeat(24) }));
  assert.deepEqual(await openProgramsOf(db, site.id), ['e'.repeat(24), other]);
  // One paused, one deleted.
  await list(program({ _id: other, active: false }));
  assert.deepEqual(await openProgramsOf(db, site.id), []);
  await list(program({ _id: other }));
  assert.deepEqual(await openProgramsOf(db, site.id), [other]);
  // The last one deleted: an empty list closes it too.
  await list();
  assert.deepEqual(await openProgramsOf(db, site.id), []);
});

test('PayPal counts as added in both shapes of Buildbase’s answer', () => {
  for (const [destination, added] of [
    [{ paypalEmail: 'ana@fans.test', bank: null, problem: null }, true],
    [{ paypalEmail: null, bank: null, problem: null }, false],
    [{ paypalEmail: ' ', bank: null, problem: null }, false],
    // Paid some other way, or an address that still waits for its yes.
    [{ paypalEmail: null, bank: { last4: '4242' }, problem: null }, false],
    [{ paypalEmail: null, pending: { paypalEmail: 'ana@fans.test' } }, false],
    [{ set: true, method: 'paypal', problem: false }, true],
    [{ set: true, method: 'paypal', problem: true }, true],
    [{ set: true, method: null, problem: false }, true],
    [{ set: true, method: 'wise', problem: false }, false],
    [{ set: false, method: 'paypal', problem: false }, false],
    [{ set: 'yes', method: 'paypal' }, false],
    [null, false],
    [undefined, false],
    ['ana@fans.test', false],
  ] as const)
    assert.equal(payPalAdded(destination), added, JSON.stringify(destination));
});

test('a fan’s pages say what keeps each from earning', () => {
  const [on, off, waits, gone] = ['1', '2', '3', '4'].map((n) => n.repeat(24));
  const pages = new Map([
    [on, { handle: 'maya', live: true }],
    [off, { handle: 'lee', live: false }],
    [waits, { handle: 'sam', live: true }],
  ]);
  const row = (programId: unknown, status = 'active') => ({
    programId,
    status,
  });
  assert.deepEqual(
    sharedPagesFrom(
      {
        docs: [
          row(on),
          row(waits, 'pending'),
          row(off),
          row(on, 'paused'),
          // A deleted page, removed by the owner, and a row that isn't one.
          row(gone),
          row(on, 'banned'),
          row(7),
          null,
        ],
      },
      pages
    ),
    [
      { programId: on, handle: 'maya', held: null },
      { programId: waits, handle: 'sam', held: 'waiting' },
      { programId: off, handle: 'lee', held: 'offline' },
      { programId: on, handle: 'maya', held: 'paused' },
    ]
  );
  assert.deepEqual(sharedPagesFrom(null, pages), []);
});
