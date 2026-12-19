// Moving a guest's page into the account they already have (#1112),
// against a local D1 with the real migrations. Run with `npm test`.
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
  MOVE_MINUTES,
  makeMoveTicket,
  moveGuestSite,
  movedNote,
  movingHandle,
  releaseMoveTicket,
  takeMoveTicket,
} from './move-ticket.ts';
import { starterBlocks } from './starter.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-move-'));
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

/** A guest's unpublished page in its own workspace. */
async function guestPage(handle: string) {
  const workspaceId = `ws-guest-${handle}`;
  const site = await siteStore(db, { workspaceId }).create(
    handle,
    starterBlocks('Christmas')
  );
  assert.ok(site);
  return { workspaceId, siteId: site.id, guestId: `guest-${handle}` };
}

const workspaceOf = async (siteId: string) =>
  (
    await db
      .prepare('SELECT workspace_id AS ws FROM sites WHERE id = ?1')
      .bind(siteId)
      .first<{ ws: string }>()
  )?.ws;

test('a ticket moves the page into the account once', async () => {
  const ticket = await guestPage('move-once');
  const token = await makeMoveTicket(db, ticket);
  const taken = await takeMoveTicket(db, token, 'user-real');
  assert.deepEqual(taken, { ok: true, ticket });
  await db
    .prepare(
      `INSERT INTO draft_saves (site_id, what, user_id, via)
       VALUES (?1, 'page', ?2, 'person')`
    )
    .bind(ticket.siteId, ticket.guestId)
    .run();
  assert.equal(
    await moveGuestSite(db, ticket, 'ws-real', 'user-real'),
    'moved'
  );
  // What they saved as a guest reads as theirs, not a former teammate's.
  const saver = await db
    .prepare('SELECT user_id FROM draft_saves WHERE site_id = ?1')
    .bind(ticket.siteId)
    .first<{ user_id: string }>();
  assert.equal(saver?.user_id, 'user-real');
  assert.equal(await workspaceOf(ticket.siteId), 'ws-real');
  // The address came along.
  const handle = await db
    .prepare(`SELECT handle FROM handles WHERE site_id = ?1 AND kind = 'site'`)
    .bind(ticket.siteId)
    .first<{ handle: string }>();
  assert.equal(handle?.handle, 'move-once');
  const row = await db
    .prepare('SELECT used_by, moved_to FROM move_tickets WHERE site_id = ?1')
    .bind(ticket.siteId)
    .first<{ used_by: string; moved_to: string }>();
  assert.deepEqual(row, { used_by: 'user-real', moved_to: 'ws-real' });
  // A second try, from another tab or later, is refused.
  assert.deepEqual(await takeMoveTicket(db, token, 'user-real'), {
    ok: false,
    refusal: 'used',
  });
});

test('a missing, wrong or expired ticket is refused', async () => {
  assert.deepEqual(await takeMoveTicket(db, undefined, 'u'), {
    ok: false,
    refusal: 'missing',
  });
  assert.deepEqual(await takeMoveTicket(db, 'not-a-token', 'u'), {
    ok: false,
    refusal: 'missing',
  });
  assert.deepEqual(await takeMoveTicket(db, 'a'.repeat(64), 'u'), {
    ok: false,
    refusal: 'missing',
  });
  const ticket = await guestPage('move-late');
  const made = new Date('2026-12-10T10:00:00.000Z');
  const token = await makeMoveTicket(db, ticket, made);
  const late = new Date(made.getTime() + (MOVE_MINUTES + 1) * 60_000);
  assert.deepEqual(await takeMoveTicket(db, token, 'user-real', late), {
    ok: false,
    refusal: 'expired',
  });
  assert.equal(await workspaceOf(ticket.siteId), ticket.workspaceId);
});

test('the guest can’t take their own ticket', async () => {
  const ticket = await guestPage('move-self');
  const token = await makeMoveTicket(db, ticket);
  assert.deepEqual(await takeMoveTicket(db, token, ticket.guestId), {
    ok: false,
    refusal: 'same-person',
  });
});

test('a newer ticket replaces an older unused one', async () => {
  const ticket = await guestPage('move-twice');
  const first = await makeMoveTicket(db, ticket);
  const second = await makeMoveTicket(db, ticket);
  assert.deepEqual(await takeMoveTicket(db, first, 'user-real'), {
    ok: false,
    refusal: 'missing',
  });
  assert.equal((await takeMoveTicket(db, second, 'user-real')).ok, true);
});

test('a page that went live or was deleted doesn’t move', async () => {
  const ticket = await guestPage('move-gone');
  const token = await makeMoveTicket(db, ticket);
  await siteStore(db, { workspaceId: ticket.workspaceId }).deleteSite(
    ticket.siteId
  );
  const taken = await takeMoveTicket(db, token, 'user-real');
  assert.equal(taken.ok, true);
  assert.equal(await moveGuestSite(db, ticket, 'ws-real', 'user-real'), 'gone');
  assert.equal(await workspaceOf(ticket.siteId), ticket.workspaceId);
});

test('a ticket given back can be taken again, until the page moved', async () => {
  const ticket = await guestPage('move-retry');
  assert.equal(await movingHandle(db, ticket.siteId), 'move-retry');
  const token = await makeMoveTicket(db, ticket);
  assert.equal((await takeMoveTicket(db, token, 'user-real')).ok, true);
  await releaseMoveTicket(db, token, 'someone-else');
  assert.equal((await takeMoveTicket(db, token, 'user-real')).ok, false);
  await releaseMoveTicket(db, token, 'user-real');
  assert.equal((await takeMoveTicket(db, token, 'user-real')).ok, true);
  assert.equal(
    await moveGuestSite(db, ticket, 'ws-retry', 'user-real'),
    'moved'
  );
  await releaseMoveTicket(db, token, 'user-real');
  assert.deepEqual(await takeMoveTicket(db, token, 'user-real'), {
    ok: false,
    refusal: 'used',
  });
});

test('Your pages says why a guest page didn’t move', () => {
  for (const kind of ['used', 'expired', 'missing', 'same-person', 'no-room'])
    assert.ok(movedNote(kind));
  assert.equal(movedNote(undefined), null);
  assert.equal(movedNote('<script>'), null);
});
