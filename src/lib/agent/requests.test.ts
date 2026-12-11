// The agent requests store (requests.ts) against a local D1 with the real
// migrations: a creator's choice per group, filing a request once per key,
// the cap on waiting ones, expiry, a confirm that runs once, and nobody
// but the creator seeing their requests. Run with `npm test`.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import {
  agentRequests,
  MAX_WAITING,
  type NewRequest,
  outsideOf,
  REQUEST_HOURS,
  SELLING_REQUEST_HOURS,
} from './requests.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-agent-requests-'));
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

const ask = (key: string, more: Partial<NewRequest> = {}): NewRequest => ({
  userId: 'u1',
  clientId: 'c1',
  workspaceId: 'a'.repeat(24),
  tool: 'publish_draft',
  group: 'live',
  args: { site_id: 'a'.repeat(24) },
  summary: 'Publish your draft as version 3 of maya.levuche.page',
  basis: { draft_changed_at: '2026-12-01T10:00:00.000Z' },
  requestKey: key,
  mode: 'ask',
  ...more,
});

test('every group asks until the creator chooses, and buying always asks', async () => {
  const store = agentRequests(db);
  assert.equal(await store.mode('u1', 'live'), 'ask');
  assert.equal(await store.setMode('u1', 'live', 'allow'), true);
  assert.equal(await store.mode('u1', 'live'), 'allow');
  assert.equal(await store.mode('u2', 'live'), 'ask');
  // Buying can't be set to allow, whatever is sent.
  assert.equal(await store.setMode('u1', 'billing' as never, 'allow'), false);
  assert.equal(await store.mode('u1', 'billing'), 'ask');
  const settings = await store.settings('u1');
  assert.deepEqual(settings, {
    live: 'allow',
    manage: 'ask',
    delete: 'ask',
    team: 'ask',
    billing: 'ask',
    selling: 'ask',
  });
  // Selling always asks too (#786).
  assert.equal(await store.setMode('u1', 'selling' as never, 'allow'), false);
  await store.setMode('u1', 'live', 'ask');
  assert.equal(await store.mode('u1', 'live'), 'ask');
});

test('the same key answers with the same request', async () => {
  const store = agentRequests(db);
  const first = await store.file(ask('k-same'));
  assert.ok('request' in first);
  assert.equal(first.created, true);
  assert.equal(first.request.status, 'pending');
  assert.match(first.request.id, /^[0-9a-f]{32}$/);
  assert.deepEqual(first.request.basis, {
    draft_changed_at: '2026-12-01T10:00:00.000Z',
  });
  const again = await store.file(ask('k-same', { summary: 'Something else' }));
  assert.ok('request' in again);
  assert.equal(again.created, false);
  assert.equal(again.request.id, first.request.id);
  assert.equal(again.request.summary, first.request.summary);
  // Another agent's same key is its own request.
  const other = await store.file(ask('k-same', { clientId: 'c2' }));
  assert.ok('request' in other);
  assert.notEqual(other.request.id, first.request.id);
});

test('a request is only ever the creator’s own', async () => {
  const store = agentRequests(db);
  const filed = await store.file(ask('k-own'));
  assert.ok('request' in filed);
  assert.equal(await store.get(filed.request.id, 'u2'), null);
  assert.equal(await store.get('not-an-id', 'u1'), null);
  assert.equal(await store.claim(filed.request.id, 'u2'), false);
  assert.equal(await store.decline(filed.request.id, 'u2'), false);
  assert.equal((await store.get(filed.request.id, 'u1'))?.status, 'pending');
  assert.ok((await store.waiting('u1')).some((r) => r.id === filed.request.id));
  assert.ok(
    !(await store.waiting('u2')).some((r) => r.id === filed.request.id)
  );
});

test('a confirm runs once, and a declined or expired one never', async () => {
  const store = agentRequests(db);
  const filed = await store.file(ask('k-claim'));
  assert.ok('request' in filed);
  const { id } = filed.request;
  const claims = await Promise.all([
    store.claim(id, 'u1'),
    store.claim(id, 'u1'),
    store.claim(id, 'u1'),
  ]);
  assert.equal(claims.filter(Boolean).length, 1);
  await store.finish(id, 'done', { live_version: 3 });
  const done = await store.get(id, 'u1');
  assert.equal(done?.status, 'done');
  assert.deepEqual(done?.outcome, { live_version: 3 });
  assert.ok(done?.decidedAt);

  const declined = await store.file(ask('k-decline'));
  assert.ok('request' in declined);
  assert.equal(await store.decline(declined.request.id, 'u1'), true);
  assert.equal(await store.claim(declined.request.id, 'u1'), false);

  const old = new Date(Date.now() - (REQUEST_HOURS + 1) * 3600_000);
  const expired = await store.file(ask('k-expired'), old);
  assert.ok('request' in expired);
  assert.equal((await store.get(expired.request.id, 'u1'))?.status, 'expired');
  assert.equal(await store.claim(expired.request.id, 'u1'), false);
  assert.ok(
    !(await store.waiting('u1')).some((r) => r.id === expired.request.id)
  );
});

test('allowed requests run at once and are kept as the record', async () => {
  const store = agentRequests(db);
  const filed = await store.file(
    ask('k-allow', { userId: 'u3', mode: 'allow' })
  );
  assert.ok('request' in filed);
  assert.equal(filed.request.status, 'running');
  await store.finish(filed.request.id, 'failed', { error: 'needs_buying' });
  const [latest] = await store.recent('u3');
  assert.equal(latest.id, filed.request.id);
  assert.equal(latest.status, 'failed');
  assert.deepEqual(await store.waiting('u3'), []);
});

test('one agent can keep only so many waiting, and a disconnect ends them', async () => {
  const store = agentRequests(db);
  const user = { userId: 'u4' };
  for (let i = 0; i < MAX_WAITING; i++) {
    const filed = await store.file(ask(`k-many-${i}`, user));
    assert.ok('request' in filed);
  }
  assert.deepEqual(await store.file(ask('k-many-over', user)), {
    error: 'too-many',
  });
  // Allowed ones don't wait, so they aren't capped.
  const allowed = await store.file(
    ask('k-many-allow', { ...user, mode: 'allow' })
  );
  assert.ok('request' in allowed);
  // Another agent has its own room.
  assert.ok(
    'request' in
      (await store.file(ask('k-many-c2', { ...user, clientId: 'c2' })))
  );

  await store.cancelAgent('u4', 'c1');
  const left = await store.waiting('u4');
  assert.deepEqual(
    left.map((r) => r.clientId),
    ['c2']
  );
  assert.ok('request' in (await store.file(ask('k-many-after', user))));
});

test('requests older than the record keeps are removed', async () => {
  const store = agentRequests(db);
  const long = new Date(Date.now() - 31 * 86_400_000);
  const old = await store.file(ask('k-purge', { userId: 'u5' }), long);
  const fresh = await store.file(ask('k-purge-new', { userId: 'u5' }));
  assert.ok('request' in old && 'request' in fresh);
  await store.purge();
  assert.equal(await store.get(old.request.id, 'u5'), null);
  assert.ok(await store.get(fresh.request.id, 'u5'));
});

// #786: who a request waits on, and how long.
const SELLING = {
  tool: 'accept_seller_terms',
  group: 'selling' as const,
  summary: 'Agree to the Seller terms for maya.levuche.page',
};

test('selling and launch requests wait 7 days, others 24 hours', async () => {
  const store = agentRequests(db);
  const day = new Date(Date.now() - (REQUEST_HOURS + 1) * 3600_000);
  const selling = await store.file(ask('k-sell-day', SELLING), day);
  const launch = await store.file(ask('k-launch-day', { launch: true }), day);
  const other = await store.file(ask('k-other-day'), day);
  assert.ok('request' in selling && 'request' in launch && 'request' in other);
  assert.equal(selling.request.status, 'pending');
  assert.equal(launch.request.status, 'pending');
  assert.equal((await store.find(other.request.id))?.status, 'expired');
  const week = new Date(Date.now() - (SELLING_REQUEST_HOURS + 1) * 3600_000);
  const old = await store.file(ask('k-sell-week', SELLING), week);
  assert.ok('request' in old);
  assert.equal((await store.find(old.request.id))?.status, 'expired');
});

test('a routed request always asks, and its approver can decide it', async () => {
  const store = agentRequests(db);
  const ws = 'b'.repeat(24);
  const filed = await store.file(
    ask('k-routed', {
      ...SELLING,
      userId: 'u6',
      workspaceId: ws,
      mode: 'allow',
      waitingOn: 'owner',
      agentName: 'Claude',
    })
  );
  assert.ok('request' in filed);
  assert.equal(filed.request.status, 'pending');
  assert.equal(filed.request.waitingOn, 'owner');
  assert.equal(filed.request.agentName, 'Claude');
  // Found by its page for the people it waits on, not only its creator.
  assert.equal(await store.get(filed.request.id, 'u7'), null);
  assert.equal((await store.find(filed.request.id))?.userId, 'u6');
  assert.ok(
    (await store.waitingOn([ws])).some((one) => one.id === filed.request.id)
  );
  assert.deepEqual(await store.waitingOn([]), []);
  // The owner, checked by the caller, confirms it; who decided is kept.
  assert.equal(await store.claim(filed.request.id, 'u7'), true);
  await store.finish(filed.request.id, 'done', { waiting_on: 'stripe' });
  const done = await store.find(filed.request.id);
  assert.equal(done?.decidedBy, 'u7');
  assert.equal(done?.waitingOutside, 'stripe');
  assert.ok(!(await store.waitingOn([ws])).some((one) => one.id === done?.id));

  const declined = await store.file(
    ask('k-routed-no', { ...SELLING, userId: 'u6', waitingOn: 'owner' })
  );
  assert.ok('request' in declined);
  assert.equal(await store.decline(declined.request.id, 'u7'), true);
  assert.equal((await store.find(declined.request.id))?.decidedBy, 'u7');
});

test('only the steps Stripe or Buildbase still take count as outside', () => {
  assert.equal(outsideOf({ waiting_on: 'stripe' }), 'stripe');
  assert.equal(outsideOf({ waiting_on: 'buildbase' }), 'buildbase');
  assert.equal(outsideOf({ waiting_on: 'someone' }), null);
  assert.equal(outsideOf({}), null);
});
