// The email to a page's owner when a fan waits for their yes (app#1022).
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
import { fanWaitingFrom, tellFanWaiting } from './fan-waiting.ts';
import { keepOwnerPrograms } from './owner-affiliates.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-fan-waiting-'));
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

const PROGRAM = 'd'.repeat(24);
const joined = (
  affiliate: Record<string, unknown>,
  event = 'affiliate.joined'
) => ({
  id: 'evt_1',
  event,
  data: { affiliate, programName: 'Fans' },
});

test('only a fan who waits, in a program with an id', () => {
  assert.deepEqual(
    fanWaitingFrom(joined({ programId: PROGRAM, status: 'pending' })),
    { eventId: 'evt_1', programId: PROGRAM }
  );
  for (const body of [
    joined({ programId: PROGRAM, status: 'active' }),
    joined({ programId: 'nope', status: 'pending' }),
    joined({ programId: PROGRAM, status: 'pending' }, 'affiliate.approved'),
    null,
    {},
  ])
    assert.equal(fanWaitingFrom(body), null);
});

test('the owner and admins get one email each, which never names the fan', async () => {
  const site = await siteStore(db, { workspaceId: 'ws-fan-waiting' }).create(
    'fan-waiting'
  );
  assert.ok(site);
  const sent: { key: string | null; body: string }[] = [];
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).includes('/api/workspaces/'))
      return Response.json({
        createdBy: { _id: 'u1', email: 'owner@example.com' },
        users: [
          { _id: 'u2', role: 'admin', email: 'admin@example.com' },
          { _id: 'u3', role: 'editor', email: 'editor@example.com' },
        ],
      });
    sent.push({
      key: new Headers(init?.headers).get('idempotency-key'),
      body: String(init?.body),
    });
    return Response.json({ success: true });
  }) as typeof fetch;
  const settings = {
    config: { serverUrl: 'https://stand-in.example', token: 'org:key' },
    appUrl: 'https://app.example',
    fetchFn,
  } as Parameters<typeof tellFanWaiting>[2];
  const waiting = { eventId: 'evt_1', programId: PROGRAM };

  // Levuche's own program, or one no page is known for: nobody is told.
  assert.equal(await tellFanWaiting(db, waiting, settings), 'no-page');
  await keepOwnerPrograms(db, site.id, [
    { id: PROGRAM, name: 'Fans', active: true, open: true },
  ]);
  assert.equal(
    await tellFanWaiting(db, waiting, { ...settings, config: null }),
    'off'
  );
  assert.equal(sent.length, 0);

  assert.equal(await tellFanWaiting(db, waiting, settings), 'sent');
  assert.deepEqual(
    sent.map((one) => one.key),
    ['fan-waiting-evt_1-0', 'fan-waiting-evt_1-1']
  );
  assert.match(sent[0].body, /owner@example\.com/);
  assert.match(sent[1].body, /admin@example\.com/);
  assert.match(
    sent[0].body,
    /https:\/\/app\.example\/sites\/ws-fan-waiting\/selling\/affiliates\?state=pending/
  );
});
