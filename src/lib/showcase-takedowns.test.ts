// Bringing back a showcase removed from its share link (owner, 9 Dec 2026)
// against a local D1 with the real migrations: who removed it is kept, a
// team member's removal can be undone for 10 minutes or restored later, a
// removal by anyone else stays unless an admin overrides it with a reason,
// make_showcase refuses while a takedown stands, and every step is logged.
// Run with `npm test`.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from './db.ts';
import { FOREVER, showcaseKey, type ShowcaseFor } from './showcase.ts';
import {
  makeShowcase,
  removeShowcase,
  setShowcasePermanent,
  shareShowcase,
  showcaseByToken,
  showcaseList,
} from './showcase-store.ts';
import {
  restoreShowcase,
  takedownLog,
  undoable,
  undoTakedown,
} from './showcase-takedowns.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-takedowns-'));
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

const T0 = new Date('2030-01-01T10:00:00.000Z');
const minutes = (n: number) => new Date(T0.getTime() + n * 60_000);
const days = (n: number) => new Date(T0.getTime() + n * 86_400_000);

const team = { userId: 'staff1', team: true };
const visitor = { userId: null, team: false };
const signedInCreator = { userId: 'creator9', team: false };

/** A showcase for `handle` on Instagram, with a working link, at T0. */
async function showcase(handle: string) {
  const account: ShowcaseFor = { platform: 'instagram', handle };
  const site = await siteStore(db, { workspaceId: `ws-${handle}` }).create(
    handle.replace(/[._]/g, '-')
  );
  assert.ok(site);
  assert.equal(
    await makeShowcase(db, { siteId: site.id, account, by: 'staff1', now: T0 }),
    'made'
  );
  const link = await shareShowcase(db, site.id, 'staff1', T0);
  assert.ok(link);
  const { endsAt } = (await db
    .prepare('SELECT showcase_ends_at AS endsAt FROM sites WHERE id = ?1')
    .bind(site.id)
    .first<{ endsAt: string }>())!;
  return { site, account, link, endsAt };
}

async function takedownOf(siteId: string) {
  return db
    .prepare(
      `SELECT by_team AS byTeam, user_id AS userId, account, removed_at AS removedAt,
       site_id AS siteId, cleared_how AS clearedHow
       FROM showcase_takedowns WHERE site_id = ?1 ORDER BY removed_at DESC`
    )
    .bind(siteId)
    .first<Record<string, unknown>>();
}

const logFor = async (siteId: string) =>
  (await takedownLog(db, 500)).filter((row) => row.siteId === siteId).reverse();

test('a removal records who pressed it, the time, the page and the account', async () => {
  const one = await showcase('who.team');
  const removed = await removeShowcase(db, one.link.token, team, minutes(1));
  assert.ok(removed?.undoToken);
  assert.deepEqual(await takedownOf(one.site.id), {
    byTeam: 1,
    userId: 'staff1',
    account: showcaseKey(one.account),
    removedAt: minutes(1).toISOString(),
    siteId: one.site.id,
    clearedHow: null,
  });

  const two = await showcase('who.creator');
  const byCreator = await removeShowcase(
    db,
    two.link.token,
    signedInCreator,
    minutes(1)
  );
  // Signed in but not on the team: kept as not the team's, and no Undo.
  assert.equal(byCreator?.undoToken, null);
  assert.equal((await takedownOf(two.site.id))?.byTeam, 0);
  assert.equal((await takedownOf(two.site.id))?.userId, 'creator9');

  const three = await showcase('who.nobody');
  assert.equal(
    (await removeShowcase(db, three.link.token, visitor, minutes(1)))
      ?.undoToken,
    null
  );
  assert.equal((await takedownOf(three.site.id))?.userId, null);
});

test('a team member removes, then undoes within 10 minutes: it’s back with a new link', async () => {
  const { site, account, link, endsAt } = await showcase('undo.me');
  const removed = await removeShowcase(db, link.token, team, minutes(1));
  assert.ok(removed?.undoToken);
  assert.equal(await showcaseByToken(db, link.token, minutes(2)), null);
  // make_showcase refuses while the takedown stands.
  const other = await siteStore(db, { workspaceId: 'ws-undo2' }).create(
    'undo-me-two'
  );
  assert.ok(other);
  assert.equal(
    await makeShowcase(db, { siteId: other.id, account, by: 'staff1' }),
    'removed-before'
  );

  // Only the person who removed it, with the token from their browser.
  assert.ok(await undoable(db, removed.undoToken, 'staff1', minutes(5)));
  assert.equal(
    await undoable(db, removed.undoToken, 'staff2', minutes(5)),
    null
  );
  assert.deepEqual(
    await undoTakedown(db, {
      undoToken: removed.undoToken,
      userId: 'staff2',
      now: minutes(5),
    }),
    { result: 'not-yours' }
  );
  assert.deepEqual(
    await undoTakedown(db, {
      undoToken: 'x',
      userId: 'staff1',
      now: minutes(5),
    }),
    { result: 'gone' }
  );
  const undone = await undoTakedown(db, {
    undoToken: removed.undoToken,
    userId: 'staff1',
    now: minutes(5),
  });
  assert.equal(undone.result, 'restored');
  assert.ok('token' in undone);
  // The new link works; the old one stays ended; same end date as before.
  const back = await showcaseByToken(db, undone.token, minutes(6));
  assert.equal(back?.siteId, site.id);
  assert.equal(back?.permanent, false);
  assert.equal(await showcaseByToken(db, link.token, minutes(6)), null);
  const row = (await showcaseList(db, minutes(6))).find(
    (one) => one.siteId === site.id
  );
  assert.equal(row?.removedAt, null);
  assert.equal(row?.endsAt, endsAt);
  // Undo works once.
  assert.deepEqual(
    await undoTakedown(db, {
      undoToken: removed.undoToken,
      userId: 'staff1',
      now: minutes(7),
    }),
    { result: 'gone' }
  );
  // The account can be made a showcase again now.
  assert.equal(
    await makeShowcase(db, { siteId: site.id, account, by: 'staff1' }),
    'made'
  );
  assert.deepEqual(
    (await logFor(site.id)).map((one) => [one.action, one.userId, one.byTeam]),
    [
      ['remove', 'staff1', true],
      ['undo', 'staff1', true],
    ]
  );
});

test('undo ends after 10 minutes', async () => {
  const { link } = await showcase('undo.late');
  const removed = await removeShowcase(db, link.token, team, minutes(1));
  assert.ok(removed?.undoToken);
  assert.equal(
    await undoable(db, removed.undoToken, 'staff1', minutes(12)),
    null
  );
  assert.deepEqual(
    await undoTakedown(db, {
      undoToken: removed.undoToken,
      userId: 'staff1',
      now: minutes(11),
    }),
    { result: 'expired' }
  );
});

test('a team member removes, and the team restores it later with a reason', async () => {
  const { site, link, endsAt } = await showcase('restore.later');
  await removeShowcase(db, link.token, team, minutes(1));
  assert.deepEqual(
    await restoreShowcase(db, {
      siteId: site.id,
      by: 'staff2',
      reason: '  ',
      now: days(2),
    }),
    { result: 'reason-needed' }
  );
  const done = await restoreShowcase(db, {
    siteId: site.id,
    by: 'staff2',
    reason: 'Pressed Remove while checking the link',
    now: days(2),
  });
  assert.equal(done.result, 'restored');
  assert.ok('token' in done);
  assert.ok(await showcaseByToken(db, done.token, days(2)));
  // Neither the link nor the showcase ends (owner, 10 Dec 2026).
  assert.equal(done.endsAt, FOREVER);
  const row = (await showcaseList(db, days(2))).find(
    (one) => one.siteId === site.id
  );
  assert.equal(row?.endsAt, FOREVER);
  assert.equal(endsAt, FOREVER);
  assert.equal(row?.permanent, false);
  assert.deepEqual(
    await restoreShowcase(db, {
      siteId: site.id,
      by: 'staff2',
      reason: 'again',
      now: days(2),
    }),
    { result: 'not-removed' }
  );
  const log = await logFor(site.id);
  assert.deepEqual(
    log.map((one) => [one.action, one.userId, one.reason]),
    [
      ['remove', 'staff1', null],
      ['restore', 'staff2', 'Pressed Remove while checking the link'],
    ]
  );
});

test('restored long after it was removed, it still has no end', async () => {
  const { site, link } = await showcase('restore.ended');
  await removeShowcase(db, link.token, team, minutes(1));
  const done = await restoreShowcase(db, {
    siteId: site.id,
    by: 'staff1',
    reason: 'Bring it back',
    now: days(40),
  });
  assert.equal(done.result, 'restored');
  const row = (await showcaseList(db, days(40))).find(
    (one) => one.siteId === site.id
  );
  assert.equal(row?.endsAt, FOREVER);
  assert.ok('token' in done);
  assert.ok(await showcaseByToken(db, done.token, days(4000)));
});

test('a removal by someone not signed in as the team stays: only an admin override clears it', async () => {
  for (const by of [visitor, signedInCreator]) {
    const handle = by.userId ? 'creator.signed.in' : 'creator.signed.out';
    const { site, account, link } = await showcase(handle);
    await removeShowcase(db, link.token, by, minutes(1));
    const row = (await showcaseList(db, minutes(2))).find(
      (one) => one.siteId === site.id
    );
    assert.equal(row?.removedByTeam, false);
    assert.deepEqual(
      await restoreShowcase(db, {
        siteId: site.id,
        by: 'staff1',
        reason: 'I think it was me',
        now: minutes(3),
      }),
      { result: 'not-team' }
    );
    // make_showcase still refuses.
    assert.equal(
      await makeShowcase(db, { siteId: site.id, account, by: 'staff1' }),
      'removed-before'
    );
    // An override needs a real reason.
    assert.deepEqual(
      await restoreShowcase(db, {
        siteId: site.id,
        by: 'admin1',
        reason: 'mistake',
        override: true,
        now: minutes(3),
      }),
      { result: 'reason-needed' }
    );
    const done = await restoreShowcase(db, {
      siteId: site.id,
      by: 'admin1',
      reason: 'The creator wrote to us asking to see it again',
      override: true,
      now: minutes(3),
    });
    assert.equal(done.result, 'restored');
    assert.deepEqual(
      (await logFor(site.id)).map((one) => [one.action, one.byTeam]),
      [
        ['remove', false],
        ['override', true],
      ]
    );
  }
});

test('a paused page isn’t brought back, and a permanent one can’t be removed', async () => {
  const { site, link } = await showcase('paused.one');
  await removeShowcase(db, link.token, team, minutes(1));
  await db
    .prepare("UPDATE sites SET status = 'paused' WHERE id = ?1")
    .bind(site.id)
    .run();
  assert.deepEqual(
    await restoreShowcase(db, {
      siteId: site.id,
      by: 'staff1',
      reason: 'Bring it back',
      now: minutes(2),
    }),
    { result: 'not-now' }
  );
  assert.equal((await logFor(site.id)).length, 1);

  const kept = await showcase('kept.one');
  assert.equal(
    await setShowcasePermanent(db, kept.site.id, true, T0),
    'permanent'
  );
  assert.equal(
    await removeShowcase(db, kept.link.token, team, minutes(1)),
    null
  );
  assert.equal(await takedownOf(kept.site.id), null);
});
