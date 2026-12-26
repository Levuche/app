// siteStore against a local D1 with the real migrations applied, mainly to
// prove that one workspace can't read or change another's rows.
// Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import {
  canRestore,
  draftByPreviewToken,
  previewByCode,
  hasDraftChanges,
  HOLD_DAYS,
  MAX_BLOCKS,
  MAX_HELD_HANDLES,
  ownCopyOf,
  readDraft,
  readDrafts,
  RESTORE_DAYS,
  restoreUntil,
  setBadgeRefs,
  sitesByWorkspace,
  siteStore,
  takenHandles,
} from './db.ts';
import { inspiredSource } from './inspired.ts';
import { keepCode, keptCode } from './affiliate-codes.ts';
import { starterBlocks } from './starter.ts';
import { UI_VERSION } from './ui-version.ts';
import { migratedD1 } from '../test/d1.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-db-'));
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

test('many workspaces’ sites come in one read, each as current() has it', async () => {
  const live = siteStore(db, { workspaceId: 'ws-many-1' });
  const gone = siteStore(db, { workspaceId: 'ws-many-2' });
  const other = siteStore(db, { workspaceId: 'ws-many-other' });
  const first = await live.create('many-one');
  const second = await gone.create('many-two');
  assert.ok(first && second && (await other.create('many-other')));
  // A deleted page is still listed, as it can be brought back (#26).
  assert.ok(await gone.deleteSite(second.id));

  let reads = 0;
  const counted = {
    prepare: (sql: string) => {
      reads++;
      return db.prepare(sql);
    },
  } as D1Database;
  const found = await sitesByWorkspace(counted, [
    'ws-many-1',
    'ws-many-2',
    'ws-many-none',
  ]);
  assert.equal(reads, 1);
  // Only the workspaces asked for, and none for one with no site.
  assert.deepEqual([...found.keys()].sort(), ['ws-many-1', 'ws-many-2']);
  assert.deepEqual(found.get('ws-many-1'), await live.current());
  assert.deepEqual(found.get('ws-many-2'), await gone.current());
  assert.equal(found.get('ws-many-2')?.status, 'deleted');

  assert.equal((await sitesByWorkspace(counted, [])).size, 0);
  assert.equal(reads, 1);
});

test('many sites’ drafts come in one trip, each as readDraft has it', async () => {
  const ids: string[] = [];
  for (let n = 0; n < 3; n++) {
    const store = siteStore(db, { workspaceId: `ws-drafts-${n}` });
    const site = await store.create(`drafts-${n}`);
    assert.ok(site);
    const [home] = await store.pages(site.id);
    for (let m = 0; m < n; m++)
      assert.ok(await store.addBlock(home.id, 'text', { text: `${n}.${m}` }));
    ids.push(site.id);
  }
  let trips = 0;
  const counted = {
    prepare: (sql: string) => db.prepare(sql),
    batch: (statements: Parameters<D1Database['batch']>[0]) => {
      trips++;
      return db.batch(statements);
    },
  } as D1Database;
  const drafts = await readDrafts(counted, [ids[0], 'gone', ids[1], ids[2]]);
  assert.equal(trips, 1);
  assert.deepEqual([...drafts.keys()].sort(), [...ids].sort());
  for (const [n, id] of ids.entries()) {
    assert.deepEqual(drafts.get(id), await readDraft(db, id));
    assert.equal(drafts.get(id)?.pages[0].blocks.length, n);
  }
  assert.equal(await readDraft(db, 'gone'), null);

  // More than a trip holds still all come back, in few trips.
  trips = 0;
  const many = await readDrafts(counted, [
    ...Array.from({ length: 30 }, (_, n) => `none-${n}`),
    ...ids,
  ]);
  assert.equal(trips, 2);
  assert.equal(many.size, 3);
  assert.equal((await readDrafts(counted, [])).size, 0);
  assert.equal(trips, 2);
});

test('a new site gets its handle and an empty home page', async () => {
  const store = siteStore(db, { workspaceId: 'ws-new' });
  const site = await store.create('sam');
  assert.ok(site);
  assert.equal(site.handle, 'sam');
  assert.equal(site.status, 'unpublished');
  assert.equal(site.liveVersion, null);
  assert.deepEqual(await store.list(), [site]);

  const [home, ...rest] = await store.pages(site.id);
  assert.deepEqual(rest, []);
  assert.equal(home.path, '');
  assert.equal(home.title, 'Home');
  assert.equal(home.isHome, true);
  assert.equal(home.hidden, false);
});

test('a taken or reserved handle gives no site', async () => {
  await siteStore(db, { workspaceId: 'ws-first' }).create('taken');
  await db
    .prepare("INSERT INTO handles (handle, kind) VALUES ('help', 'reserved')")
    .run();
  const store = siteStore(db, { workspaceId: 'ws-second' });

  assert.equal(await store.create('taken'), null);
  assert.equal(await store.create('help'), null);
  assert.deepEqual(await store.list(), []);
});

test("one workspace can't read or change another's site", async () => {
  const mine = siteStore(db, { workspaceId: 'ws-mine' });
  const theirs = siteStore(db, { workspaceId: 'ws-theirs' });
  const site = await mine.create('mine');
  assert.ok(site);
  const [home] = await mine.pages(site.id);

  assert.equal(await theirs.get(site.id), null);
  assert.deepEqual(await theirs.list(), []);
  assert.deepEqual(await theirs.pages(site.id), []);
  assert.equal(
    await theirs.updatePage(home.id, { title: 'Taken over' }),
    false
  );
  assert.equal((await mine.pages(site.id))[0].title, 'Home');
});

test('changing a page marks the draft as changed', async () => {
  const store = siteStore(db, { workspaceId: 'ws-draft' });
  const site = await store.create('draft');
  assert.ok(site);
  const [home] = await store.pages(site.id);
  const before = '2026-01-01T00:00:00.000Z';
  await db
    .prepare('UPDATE sites SET draft_changed_at = ?1 WHERE id = ?2')
    .bind(before, site.id)
    .run();

  assert.equal(
    await store.updatePage(home.id, { title: 'Start here', hidden: true }),
    true
  );
  const [changed] = await store.pages(site.id);
  assert.equal(changed.title, 'Start here');
  assert.equal(changed.hidden, true);
  assert.equal(changed.frame, 'beside');
  assert.ok((await store.get(site.id))!.draftChangedAt > before);
});

test('the design saves to the draft, and only for its own site (#3)', async () => {
  const store = siteStore(db, { workspaceId: 'ws-design' });
  const theirs = siteStore(db, { workspaceId: 'ws-design-theirs' });
  const site = await store.create('design');
  assert.ok(site);
  assert.deepEqual(await store.theme(site.id), {});
  const before = '2026-01-01T00:00:00.000Z';
  const mark = () =>
    db
      .prepare('UPDATE sites SET draft_changed_at = ?1 WHERE id = ?2')
      .bind(before, site.id)
      .run();
  await mark();

  const night = { look: 'night', scheme: 'dark' };
  assert.equal(await store.setTheme(site.id, night), true);
  assert.deepEqual(await store.theme(site.id), night);
  assert.ok((await store.get(site.id))!.draftChangedAt > before);

  // The same design again changes nothing.
  await mark();
  assert.equal(await store.setTheme(site.id, night), true);
  assert.equal((await store.get(site.id))!.draftChangedAt, before);

  assert.equal(await theirs.setTheme(site.id, { look: 'paper' }), false);
  assert.deepEqual(await theirs.theme(site.id), {});
  assert.deepEqual(await store.theme(site.id), night);
});

test('a workspace holds one site', async () => {
  const store = siteStore(db, { workspaceId: 'ws-one' });
  assert.ok(await store.create('first'));
  await assert.rejects(store.create('second'), /sites\.workspace_id/);
});

test('deleted sites leave the list', async () => {
  const store = siteStore(db, { workspaceId: 'ws-deleted' });
  const site = await store.create('gone');
  assert.ok(site);
  await db
    .prepare("UPDATE sites SET status = 'deleted' WHERE id = ?1")
    .bind(site.id)
    .run();
  assert.deepEqual(await store.list(), []);
});

test('a new site opens with the starting layout, in order', async () => {
  const store = siteStore(db, { workspaceId: 'ws-starter' });
  const site = await store.create('starter', starterBlocks('Sam Rivera'));
  assert.ok(site);
  const [home] = await store.pages(site.id);
  const blocks = await store.blocks(home.id);
  assert.deepEqual(
    blocks.map(({ type, props, position }) => ({ type, props, position })),
    starterBlocks('Sam Rivera').map((block, position) => ({
      ...block,
      position,
    }))
  );
  // Another workspace sees none of them.
  assert.deepEqual(
    await siteStore(db, { workspaceId: 'ws-other' }).blocks(home.id),
    []
  );
});

test('taken, held and reserved handles all count as taken', async () => {
  const site = await siteStore(db, { workspaceId: 'ws-taken' }).create(
    'in-use'
  );
  assert.ok(site);
  await db
    .prepare(
      "INSERT INTO handles (handle, site_id, kind, free_at) VALUES ('was-mine', ?1, 'held', '2099-01-01T00:00:00Z')"
    )
    .bind(site.id)
    .run();
  await db
    .prepare("INSERT INTO handles (handle, kind) VALUES ('kept', 'reserved')")
    .run();
  assert.deepEqual(
    [
      ...(await takenHandles(db, ['in-use', 'was-mine', 'kept', 'free-one'])),
    ].sort(),
    ['in-use', 'kept', 'was-mine']
  );
  assert.deepEqual([...(await takenHandles(db, []))], []);
});

test('blocks are added, changed, moved and removed in order', async () => {
  const store = siteStore(db, { workspaceId: 'ws-edit' });
  const site = await store.create('editing', starterBlocks('Edit me'));
  assert.ok(site);
  const [home] = await store.pages(site.id);
  const types = async () => (await store.blocks(home.id)).map((b) => b.type);

  const text = await store.addBlock(home.id, 'text-block', { text: 'Hi' });
  assert.ok(text);
  assert.equal(text.position, 3);
  assert.deepEqual(await types(), [
    'creator-header',
    'social-icons',
    'link-list',
    'text-block',
  ]);

  assert.equal(await store.updateBlock(text.id, { text: 'Hello' }), true);
  assert.deepEqual(
    (await store.blocks(home.id)).find((b) => b.id === text.id)?.props,
    { text: 'Hello' }
  );

  assert.equal(await store.moveBlock(text.id, 1), true);
  assert.deepEqual(await types(), [
    'creator-header',
    'text-block',
    'social-icons',
    'link-list',
  ]);
  // Past the end goes to the end.
  assert.equal(await store.moveBlock(text.id, 99), true);
  assert.deepEqual(
    (await store.blocks(home.id)).map((b) => [b.type, b.position]),
    [
      ['creator-header', 0],
      ['social-icons', 1],
      ['link-list', 2],
      ['text-block', 3],
    ]
  );

  const [header] = await store.blocks(home.id);
  assert.equal(await store.removeBlock(header.id), true);
  assert.deepEqual(
    (await store.blocks(home.id)).map((b) => [b.type, b.position]),
    [
      ['social-icons', 0],
      ['link-list', 1],
      ['text-block', 2],
    ]
  );
});

test('a block goes in filled in and in its place, in one batch (#1184)', async () => {
  const store = siteStore(db, { workspaceId: 'ws-add-at' });
  const site = await store.create('add-at', starterBlocks('Add at'));
  assert.ok(site);
  const [home] = await store.pages(site.id);
  const order = async () =>
    (await store.blocks(home.id)).map((b) => [b.type, b.position]);

  const copy = await store.addBlock(home.id, 'text-block', { text: 'Copy' }, 1);
  assert.ok(copy);
  assert.deepEqual(copy.props, { text: 'Copy' });
  assert.equal(copy.position, 1);
  assert.deepEqual(await order(), [
    ['creator-header', 0],
    ['text-block', 1],
    ['social-icons', 2],
    ['link-list', 3],
  ]);
  // Past the end goes to the end; 0 goes first.
  assert.ok(await store.addBlock(home.id, 'spacer', {}, 99));
  assert.ok(await store.addBlock(home.id, 'quote-block', {}, 0));
  assert.deepEqual(
    (await order()).map(([type]) => type),
    [
      'quote-block',
      'creator-header',
      'text-block',
      'social-icons',
      'link-list',
      'spacer',
    ]
  );

  // Another workspace adds nothing and moves nothing.
  const theirs = siteStore(db, { workspaceId: 'ws-add-at-theirs' });
  const before = await order();
  assert.equal(await theirs.addBlock(home.id, 'text-block', {}, 0), null);
  assert.deepEqual(await order(), before);
});

test('a full page takes no block in its middle and keeps its order', async () => {
  const store = siteStore(db, { workspaceId: 'ws-full-at' });
  const site = await store.create('full-at');
  assert.ok(site);
  const [home] = await store.pages(site.id);
  for (let i = 0; i < MAX_BLOCKS; i++)
    assert.ok(await store.addBlock(home.id, 'text-block', { text: `${i}` }));
  const before = (await store.blocks(home.id)).map((b) => [b.id, b.position]);
  assert.equal(await store.addBlock(home.id, 'text-block', {}, 2), null);
  assert.deepEqual(
    (await store.blocks(home.id)).map((b) => [b.id, b.position]),
    before
  );
});

test("one workspace can't change another's blocks", async () => {
  const mine = siteStore(db, { workspaceId: 'ws-blocks-mine' });
  const theirs = siteStore(db, { workspaceId: 'ws-blocks-theirs' });
  const site = await mine.create('mine-only', starterBlocks('Mine'));
  assert.ok(site);
  const [home] = await mine.pages(site.id);
  const [header] = await mine.blocks(home.id);

  assert.equal(await theirs.addBlock(home.id, 'text-block', {}), null);
  assert.equal(await theirs.updateBlock(header.id, { name: 'Taken' }), false);
  assert.equal(await theirs.moveBlock(header.id, 2), false);
  assert.equal(await theirs.removeBlock(header.id), false);
  assert.equal(await theirs.blockPage(header.id), null);

  const blocks = await mine.blocks(home.id);
  assert.equal(blocks.length, 3);
  assert.deepEqual(blocks[0].props, { name: 'Mine' });
});

test("replacing a page's blocks swaps them all and drops its arrangements (#581)", async () => {
  const mine = siteStore(db, { workspaceId: 'ws-replace-mine' });
  const theirs = siteStore(db, { workspaceId: 'ws-replace-theirs' });
  const site = await mine.create('replace-me', starterBlocks('Mine'));
  assert.ok(site);
  const [home] = await mine.pages(site.id);
  const [header] = await mine.blocks(home.id);
  const item = { i: header.id, x: 0, y: 0, w: 10, h: 2 };
  assert.equal(await mine.saveLayout(home.id, 'desktop', [item]), true);

  assert.equal(
    await theirs.replaceBlocks(home.id, [{ type: 'text-block', props: {} }]),
    null
  );
  assert.equal((await mine.blocks(home.id)).length, 3);

  const blocks = await mine.replaceBlocks(home.id, [
    { type: 'creator-header', props: { name: 'Mine' } },
    { type: 'text-block', props: { text: 'One' } },
  ]);
  assert.deepEqual(
    blocks?.map((block) => [block.type, block.position]),
    [
      ['creator-header', 0],
      ['text-block', 1],
    ]
  );
  assert.ok(!blocks?.some((block) => block.id === header.id));
  assert.deepEqual(await mine.layouts(home.id), {});
  assert.equal(
    await mine.replaceBlocks(
      home.id,
      Array.from({ length: MAX_BLOCKS + 1 }, () => ({
        type: 'text-block',
        props: {},
      }))
    ),
    null
  );
  assert.equal((await mine.blocks(home.id)).length, 2);
});

test('a page holds at most MAX_BLOCKS blocks', async () => {
  const store = siteStore(db, { workspaceId: 'ws-full' });
  const site = await store.create('full-page');
  assert.ok(site);
  const [home] = await store.pages(site.id);
  for (let i = 0; i < MAX_BLOCKS; i++) {
    assert.ok(await store.addBlock(home.id, 'text-block', { text: `${i}` }));
  }
  assert.equal(await store.addBlock(home.id, 'text-block', {}), null);
  assert.equal((await store.blocks(home.id)).length, MAX_BLOCKS);
});

test('a live site goes offline and back, and nothing else moves', async () => {
  const store = siteStore(db, { workspaceId: 'ws-offline' });
  const site = await store.create('on-off');
  assert.ok(site);
  // Never published: there's nothing to take offline.
  assert.equal(await store.setOffline(site.id, true), false);

  await db
    .prepare("UPDATE sites SET status = 'live', live_version = 1 WHERE id = ?1")
    .bind(site.id)
    .run();
  assert.equal(
    await siteStore(db, { workspaceId: 'ws-not-theirs' }).setOffline(
      site.id,
      true
    ),
    false
  );
  assert.equal(await store.setOffline(site.id, true), true);
  assert.equal((await store.get(site.id))?.status, 'offline');
  assert.equal(await store.setOffline(site.id, true), false);
  assert.equal(await store.setOffline(site.id, false), true);
  assert.equal((await store.get(site.id))?.status, 'live');
  assert.equal((await store.get(site.id))?.liveVersion, 1);

  // A site the team paused stays paused.
  await db
    .prepare("UPDATE sites SET status = 'paused' WHERE id = ?1")
    .bind(site.id)
    .run();
  assert.equal(await store.setOffline(site.id, false), false);
  assert.equal(await store.setOffline(site.id, true), false);
});

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

test('publishing makes numbered versions, and rolling back keeps the draft', async () => {
  const store = siteStore(db, { workspaceId: 'ws-publish' });
  const site = await store.create('publish-me', starterBlocks('Pub'));
  assert.ok(site);
  assert.equal(hasDraftChanges(site), true);

  assert.equal(await store.publish(site.id, 'user-1', 'First'), 1);
  // Each version keeps the ui it went out with (app#1177).
  const drawnWith = await db
    .prepare(
      'SELECT ui_version AS ui FROM versions WHERE site_id = ?1 AND number = 1'
    )
    .bind(site.id)
    .first<{ ui: string }>();
  assert.equal(drawnWith?.ui, UI_VERSION);
  assert.match(UI_VERSION, /^\d+\.\d+\.\d+/);
  let now = await store.get(site.id);
  assert.ok(now);
  assert.equal(now.status, 'live');
  assert.equal(now.liveVersion, 1);
  assert.equal(hasDraftChanges(now), false);

  // A change to the draft shows as draft changes, until the next publish.
  await tick();
  const [home] = await store.pages(site.id);
  const [header] = await store.blocks(home.id);
  await store.updateBlock(header.id, { name: 'Pub two' });
  now = await store.get(site.id);
  assert.ok(now);
  assert.equal(hasDraftChanges(now), true);
  assert.equal(await store.publish(site.id, 'user-2', null), 2);

  const versions = await store.versions(site.id);
  assert.deepEqual(
    versions.map(({ number, note, publishedBy }) => ({
      number,
      note,
      publishedBy,
    })),
    [
      { number: 2, note: null, publishedBy: 'user-2' },
      { number: 1, note: 'First', publishedBy: 'user-1' },
    ]
  );
  const stored = await db
    .prepare('SELECT snapshot FROM versions WHERE site_id = ?1 AND number = 1')
    .bind(site.id)
    .first<{ snapshot: string }>();
  const first = JSON.parse(stored?.snapshot ?? '{}');
  assert.equal(first.pages[0].blocks[0].props.name, 'Pub');
  assert.equal(first.pages[0].blocks.length, 3);

  // Rolling back makes version 1 live and leaves the draft alone.
  assert.equal(await store.rollback(site.id, 1), true);
  assert.equal((await store.get(site.id))?.liveVersion, 1);
  assert.deepEqual((await store.blocks(home.id))[0].props, { name: 'Pub two' });
  assert.equal(await store.rollback(site.id, 9), false);
  // Rollback checks what a version holds before it goes live again.
  const back = await store.versionSnapshot(site.id, 1);
  assert.equal(back?.pages[0].blocks[0].props.name, 'Pub');
  assert.equal(await store.versionSnapshot(site.id, 9), null);
});

test('the Preview screen shows the draft, the live version and the last ten', async () => {
  const store = siteStore(db, { workspaceId: 'ws-shown' });
  const theirs = siteStore(db, { workspaceId: 'ws-shown-other' });
  const site = await store.create('shown-me', starterBlocks('Shown'));
  assert.ok(site);
  const name = (found: Awaited<ReturnType<typeof store.shown>>) =>
    found?.kind === 'shown'
      ? found.snapshot.pages[0].blocks[0].props.name
      : found?.kind;

  // Before the first publish: the draft only.
  assert.equal(name(await store.shown(site.id, 'draft')), 'Shown');
  assert.deepEqual(await store.shown(site.id, 'live'), { kind: 'none' });
  assert.deepEqual(await store.shown(site.id, 1), { kind: 'none' });

  // Twelve versions, each with its own name; the draft moves on after.
  const [home] = await store.pages(site.id);
  const first = (await store.blocks(home.id))[0];
  for (let n = 1; n <= 12; n++) {
    await store.updateBlock(first.id, { name: `Shown ${n}` });
    assert.equal(await store.publish(site.id, 'u', null), n);
  }
  await store.updateBlock(first.id, { name: 'Shown draft' });

  assert.equal(name(await store.shown(site.id, 'draft')), 'Shown draft');
  const live = await store.shown(site.id, 'live');
  assert.equal(name(live), 'Shown 12');
  assert.equal(live?.kind === 'shown' && live.version, 12);
  // The last ten keep their pictures and draw as they would go live.
  assert.equal(name(await store.shown(site.id, 3)), 'Shown 3');
  // Older ones are listed, but their pictures are cleared.
  assert.deepEqual(await store.shown(site.id, 2), { kind: 'too-old' });
  assert.deepEqual(await store.shown(site.id, 99), { kind: 'none' });
  // Gone back to, a version is the live one.
  assert.equal(await store.rollback(site.id, 3), true);
  assert.equal(name(await store.shown(site.id, 'live')), 'Shown 3');

  // Another workspace sees nothing of it.
  assert.equal(await theirs.shown(site.id, 'draft'), null);
  assert.equal(await theirs.shown(site.id, 3), null);
});

test('two publishes at once each get their own number', async () => {
  const store = siteStore(db, { workspaceId: 'ws-race' });
  const site = await store.create('race-me', starterBlocks('Race'));
  assert.ok(site);
  const numbers = await Promise.all([
    store.publish(site.id, 'a', null),
    store.publish(site.id, 'b', null),
    store.publish(site.id, 'c', null),
  ]);
  assert.deepEqual([...numbers].sort(), [1, 2, 3]);
  assert.equal((await store.get(site.id))?.liveVersion !== null, true);
});

test('an offline site stays offline when published; a paused one is not published', async () => {
  const store = siteStore(db, { workspaceId: 'ws-pub-offline' });
  const site = await store.create('pub-offline', starterBlocks('Off'));
  assert.ok(site);
  await store.publish(site.id, 'u', null);
  await store.setOffline(site.id, true);
  assert.equal(await store.publish(site.id, 'u', null), 2);
  assert.equal((await store.get(site.id))?.status, 'offline');

  await db
    .prepare("UPDATE sites SET status = 'paused' WHERE id = ?1")
    .bind(site.id)
    .run();
  assert.equal(await store.publish(site.id, 'u', null), null);
  assert.equal(await store.rollback(site.id, 1), false);
});

test("one workspace can't publish, roll back or read another's versions", async () => {
  const mine = siteStore(db, { workspaceId: 'ws-pub-mine' });
  const theirs = siteStore(db, { workspaceId: 'ws-pub-theirs' });
  const site = await mine.create('pub-mine', starterBlocks('Mine'));
  assert.ok(site);
  await mine.publish(site.id, 'u', null);

  assert.equal(await theirs.publish(site.id, 'x', null), null);
  assert.equal(await theirs.rollback(site.id, 1), false);
  assert.equal(await theirs.versionSnapshot(site.id, 1), null);
  assert.deepEqual(await theirs.versions(site.id), []);
  assert.equal(await theirs.draft(site.id), null);
  assert.equal(await theirs.previewLink(site.id), null);
  assert.equal(
    await theirs.makePreviewLink(site.id, { days: 1, by: 'x' }),
    null
  );
  assert.equal(await theirs.endPreviewLink(site.id), false);
  assert.equal(await mine.previewLink(site.id), null);
});

test('a preview link shows the draft until it ends, and a new one ends it', async () => {
  const store = siteStore(db, { workspaceId: 'ws-preview' });
  const site = await store.create('preview-me', starterBlocks('Peek'));
  assert.ok(site);
  const t0 = new Date('2027-01-10T12:00:00.000Z');
  const later = (hours: number) => new Date(t0.getTime() + hours * 36e5);

  const day = await store.makePreviewLink(site.id, {
    days: 1,
    by: 'u1',
    now: t0,
  });
  assert.ok(day);
  assert.match(day.code, /^[0-9a-z]{32}$/);
  assert.equal(day.endsAt, '2027-01-11T12:00:00.000Z');
  assert.deepEqual(await store.previewLink(site.id, t0), day);
  const found = await previewByCode(db, 'preview-me', day.code, later(23));
  assert.equal(found?.kind, 'open');
  assert.equal(
    found?.kind === 'open' && found.draft.pages[0].blocks[0].props.name,
    'Peek'
  );
  // Only at its own page's address, and never once it's ended.
  assert.equal(await previewByCode(db, 'someone-else', day.code, t0), null);
  assert.equal(await previewByCode(db, 'preview-me', 'x'.repeat(32), t0), null);
  assert.deepEqual(await previewByCode(db, 'preview-me', day.code, later(24)), {
    kind: 'ended',
  });
  assert.equal(await store.previewLink(site.id, later(24)), null);

  // A week, made while the day's link works: a new code, and the day's ends.
  const week = await store.makePreviewLink(site.id, {
    days: 7,
    by: 'u1',
    now: later(1),
  });
  assert.ok(week);
  assert.notEqual(week.code, day.code);
  assert.equal(week.endsAt, '2027-01-17T13:00:00.000Z');
  assert.deepEqual(await previewByCode(db, 'preview-me', day.code, later(2)), {
    kind: 'ended',
  });
  assert.equal(
    (await previewByCode(db, 'preview-me', week.code, later(167)))?.kind,
    'open'
  );

  // Ended early: its address says so.
  assert.equal(await store.endPreviewLink(site.id, later(3)), true);
  assert.equal(await store.previewLink(site.id, later(3)), null);
  assert.deepEqual(await previewByCode(db, 'preview-me', week.code, later(3)), {
    kind: 'ended',
  });
});

test('a paused page, or one in another workspace now, shows no preview', async () => {
  const store = siteStore(db, { workspaceId: 'ws-preview-moves' });
  const site = await store.create('preview-moves', starterBlocks('Moves'));
  assert.ok(site);
  const link = await store.makePreviewLink(site.id, { days: 7, by: 'u' });
  assert.ok(link);
  await db
    .prepare("UPDATE sites SET workspace_id = 'ws-new-owner' WHERE id = ?1")
    .bind(site.id)
    .run();
  assert.deepEqual(await previewByCode(db, 'preview-moves', link.code), {
    kind: 'ended',
  });
  await db
    .prepare(
      "UPDATE sites SET workspace_id = 'ws-preview-moves', status = 'paused' WHERE id = ?1"
    )
    .bind(site.id)
    .run();
  assert.deepEqual(await previewByCode(db, 'preview-moves', link.code), {
    kind: 'ended',
  });
});

test('Preview keeps a link already working, and makes one for a day when none is', async () => {
  const store = siteStore(db, { workspaceId: 'ws-open-preview' });
  const theirs = siteStore(db, { workspaceId: 'ws-open-preview-other' });
  const site = await store.create('open-preview', starterBlocks('Open'));
  assert.ok(site);
  const t0 = new Date('2027-02-01T09:00:00.000Z');

  // Another workspace can't make one.
  assert.equal(await theirs.openPreview(site.id, 'x', t0), null);
  assert.equal(await store.previewLink(site.id, t0), null);

  const first = await store.openPreview(site.id, 'u', t0);
  assert.ok(first);
  assert.equal(first.endsAt, '2027-02-02T09:00:00.000Z');
  // Pressed again, the same link: one already shared keeps working.
  assert.deepEqual(
    await store.openPreview(site.id, 'u', new Date('2027-02-01T20:00:00Z')),
    first
  );
  // Once it's ended, a new one.
  const next = await store.openPreview(
    site.id,
    'u',
    new Date('2027-02-02T10:00:00Z')
  );
  assert.ok(next);
  assert.notEqual(next.code, first.code);
});

test('an old private link at /draft works until its end, then stops', async () => {
  const store = siteStore(db, { workspaceId: 'ws-old-link' });
  const site = await store.create('old-link', starterBlocks('Old'));
  assert.ok(site);
  const token = 'a'.repeat(64);
  // As migration 0061 leaves a link that was on: 7 days to go.
  await db
    .prepare(
      `UPDATE sites SET preview_token = ?2,
       preview_token_ends_at = '2027-03-08T00:00:00.000Z' WHERE id = ?1`
    )
    .bind(site.id, token)
    .run();
  const before = new Date('2027-03-07T23:00:00Z');
  const after = new Date('2027-03-08T00:00:01Z');
  assert.equal(
    (await draftByPreviewToken(db, token, before))?.handle,
    'old-link'
  );
  assert.deepEqual(await store.oldPreviewLink(site.id, before), {
    token,
    endsAt: '2027-03-08T00:00:00.000Z',
  });
  assert.equal(await draftByPreviewToken(db, token, after), null);
  assert.equal(await store.oldPreviewLink(site.id, after), null);

  // A link with no end (made by an older app after the migration) is off.
  await db
    .prepare('UPDATE sites SET preview_token_ends_at = NULL WHERE id = ?1')
    .bind(site.id)
    .run();
  assert.equal(await draftByPreviewToken(db, token, before), null);

  // Ending the preview link ends the old one too.
  await db
    .prepare(
      `UPDATE sites SET preview_token_ends_at = '2999-01-01T00:00:00.000Z'
       WHERE id = ?1`
    )
    .bind(site.id)
    .run();
  assert.equal(await store.endPreviewLink(site.id), true);
  assert.equal(await draftByPreviewToken(db, token), null);
  assert.equal(await draftByPreviewToken(db, 'not-a-token'), null);
});

test('policy links are part of the draft and go live with a publish', async () => {
  const store = siteStore(db, { workspaceId: 'ws-legal' });
  const site = await store.create('legal-me', starterBlocks('Legal'));
  assert.ok(site);
  assert.deepEqual(await store.legal(site.id), {});
  assert.deepEqual((await store.draft(site.id))?.legal, {});
  assert.equal(await store.publish(site.id, 'u', null), 1);

  // Saving links marks the draft as changed, until the next publish.
  await tick();
  const links = {
    privacy: 'https://legal.example/privacy',
    terms: 'https://legal.example/terms',
  };
  assert.equal(await store.setLegal(site.id, links), true);
  assert.deepEqual(await store.legal(site.id), links);
  assert.equal(hasDraftChanges((await store.get(site.id))!), true);
  assert.deepEqual((await store.draft(site.id))?.legal, links);

  assert.equal(await store.publish(site.id, 'u', null), 2);
  const stored = await db
    .prepare('SELECT number, snapshot FROM versions WHERE site_id = ?1')
    .bind(site.id)
    .all<{ number: number; snapshot: string }>();
  const legalOf = (number: number) =>
    JSON.parse(stored.results.find((v) => v.number === number)!.snapshot).legal;
  assert.deepEqual(legalOf(1), {});
  assert.deepEqual(legalOf(2), links);

  // Taking every link off saves an empty set.
  assert.equal(await store.setLegal(site.id, {}), true);
  assert.deepEqual(await store.legal(site.id), {});
});

test("one workspace can't read or change another's policy links", async () => {
  const mine = siteStore(db, { workspaceId: 'ws-legal-mine' });
  const theirs = siteStore(db, { workspaceId: 'ws-legal-theirs' });
  const site = await mine.create('legal-mine');
  assert.ok(site);
  await mine.setLegal(site.id, { terms: 'https://mine.example/terms' });

  assert.deepEqual(await theirs.legal(site.id), {});
  assert.equal(
    await theirs.setLegal(site.id, { terms: 'https://theirs.example/terms' }),
    false
  );
  assert.deepEqual(await mine.legal(site.id), {
    terms: 'https://mine.example/terms',
  });
});

test('policy links change one at a time, so two saves keep both', async () => {
  const store = siteStore(db, { workspaceId: 'ws-legal-one' });
  const site = await store.create('legal-one');
  assert.ok(site);
  assert.equal(await store.publish(site.id, 'u', null), 1);
  await tick();

  const saved = await store.changeLegal(site.id, (links) => ({
    ...links,
    privacy: 'https://one.example/privacy',
  }));
  assert.deepEqual(saved, { privacy: 'https://one.example/privacy' });
  assert.equal(hasDraftChanges((await store.get(site.id))!), true);

  // Another save in between: the change runs again on what's saved now.
  let calls = 0;
  const both = await store.changeLegal(site.id, (links) => {
    calls++;
    if (calls === 1)
      // Stands in for another tab saving Terms while this one reads.
      void db
        .prepare('UPDATE sites SET legal = ?2 WHERE id = ?1')
        .bind(
          site.id,
          JSON.stringify({ ...links, terms: 'https://one.example/terms' })
        )
        .run();
    return {
      ...links,
      custom: [
        { id: 'a1', title: 'Shipping', href: 'https://one.example/ship' },
      ],
    };
  });
  assert.ok(both);
  // It read again and kept the other tab's Terms.
  assert.equal(calls, 2);
  assert.equal(both.terms, 'https://one.example/terms');
  assert.deepEqual(await store.legal(site.id), both);

  // Declining changes nothing; another workspace changes nothing.
  assert.equal(await store.changeLegal(site.id, () => null), null);
  const theirs = siteStore(db, { workspaceId: 'ws-legal-other' });
  assert.equal(
    await theirs.changeLegal(site.id, () => ({ terms: 'https://x.example' })),
    false
  );
  assert.deepEqual(await store.legal(site.id), both);
});

test('sharing and search: title, description and tags go out with a publish; hiding applies at once', async () => {
  const store = siteStore(db, { workspaceId: 'ws-sharing' });
  const site = await store.create('sharing');
  assert.ok(site);
  // Tag links starts on for a new page (#459).
  assert.equal(site.tagLinks, true);
  assert.equal(site.hideFromSearch, false);
  const [home] = await store.pages(site.id);
  assert.equal(home.shareTitle, null);
  assert.equal(home.shareDescription, null);
  assert.equal(await store.publish(site.id, 'user-1', null), 1);
  assert.equal(hasDraftChanges((await store.get(site.id))!), false);

  // Saving the same (empty) words changes nothing.
  assert.ok(
    await store.setPageSharing(home.id, { title: null, description: null })
  );
  assert.equal(hasDraftChanges((await store.get(site.id))!), false);

  assert.ok(
    await store.setPageSharing(home.id, {
      title: 'Sam’s shop',
      description: 'Packs and guides',
    })
  );
  assert.ok(await store.setTagLinks(site.id, false));
  const changed = (await store.get(site.id))!;
  assert.equal(changed.tagLinks, false);
  assert.equal(hasDraftChanges(changed), true);
  const draft = (await store.draft(site.id))!;
  assert.deepEqual(draft.settings, { tagLinks: false });
  assert.equal(draft.pages[0].shareTitle, 'Sam’s shop');
  assert.equal(draft.pages[0].shareDescription, 'Packs and guides');

  // Hiding from search isn't part of the draft.
  assert.equal(await store.publish(site.id, 'user-1', null), 2);
  assert.ok(await store.setHiddenFromSearch(site.id, true));
  const hidden = (await store.get(site.id))!;
  assert.equal(hidden.hideFromSearch, true);
  // Nor is Google Search Console's code; the database keeps only a code.
  assert.equal(hidden.searchConsoleCode, null);
  const code = 'made-up_code-0123456789';
  assert.ok(await store.setSearchConsoleCode(site.id, code));
  assert.equal((await store.get(site.id))!.searchConsoleCode, code);
  assert.equal(hasDraftChanges((await store.get(site.id))!), false);
  await assert.rejects(
    store.setSearchConsoleCode(site.id, `${code}"><script>`)
  );
  assert.equal(hasDraftChanges(hidden), false);

  // Another workspace can't change any of it.
  const other = siteStore(db, { workspaceId: 'ws-sharing-other' });
  assert.equal(
    await other.setPageSharing(home.id, { title: 'x', description: null }),
    false
  );
  assert.equal(await other.setTagLinks(site.id, true), false);
  assert.equal(await other.setHiddenFromSearch(site.id, false), false);
  assert.equal(await other.setSearchConsoleCode(site.id, null), false);
  const after = (await store.get(site.id))!;
  assert.equal(after.tagLinks, false);
  assert.equal(after.hideFromSearch, true);
  assert.equal((await store.pages(site.id))[0].shareTitle, 'Sam’s shop');
});

test('the badge (#8) is on for every page and switches at once, not with a publish', async () => {
  const store = siteStore(db, { workspaceId: 'ws-badge' });
  const site = await store.create('badge-db');
  assert.ok(site);
  assert.equal(site.showBadge, true);
  assert.equal(await store.publish(site.id, 'user-1', null), 1);

  assert.equal(await store.setShowBadge(site.id, false, true), true);
  const off = (await store.get(site.id))!;
  assert.equal(off.showBadge, false);
  assert.equal(hasDraftChanges(off), false);
  // Not in the draft: the published snapshot says nothing of it.
  assert.equal(
    'hideBadge' in ((await store.draft(site.id))!.settings ?? {}),
    false
  );

  // Switched meanwhile by someone else: the screen's `seen` no longer holds.
  assert.equal(await store.setShowBadge(site.id, true, true), 'changed');
  assert.equal((await store.get(site.id))!.showBadge, false);

  // Another workspace can't switch it.
  const other = siteStore(db, { workspaceId: 'ws-badge-other' });
  assert.equal(await other.setShowBadge(site.id, true), false);
  assert.equal((await store.get(site.id))!.showBadge, false);
});

test('a live page can be started from, and counts the pages made from it (#8)', async () => {
  const store = siteStore(db, { workspaceId: 'ws-inspired' });
  const source = await store.create('inspired-src', starterBlocks('Maya K'));
  assert.ok(source);
  await store.setTheme(source.id, { colors: { bg: '#101010' } });
  // Not published yet: nobody can start from it.
  assert.equal(await inspiredSource(db, 'inspired-src'), null);
  assert.equal(await store.publish(source.id, 'user-1', null), 1);
  const found = await inspiredSource(db, 'Inspired-Src');
  assert.ok(found);
  assert.equal(found.siteId, source.id);
  assert.equal(found.handle, 'inspired-src');
  assert.equal(found.name, 'Maya K');
  assert.deepEqual(found.theme, { colors: { bg: '#101010' } });
  assert.ok(found.home.blocks.length > 0);
  // Only what's live: a draft change isn't read.
  await store.setTheme(source.id, { colors: { bg: '#ffffff' } });
  assert.deepEqual((await inspiredSource(db, 'inspired-src'))!.theme, {
    colors: { bg: '#101010' },
  });

  // Two new pages in other workspaces, and one that's deleted later.
  const made = [];
  for (const [ws, handle] of [
    ['ws-inspired-a', 'inspired-a'],
    ['ws-inspired-b', 'inspired-b'],
    ['ws-inspired-c', 'inspired-c'],
  ]) {
    const other = siteStore(db, { workspaceId: ws });
    const page = await other.create(handle);
    assert.ok(page);
    await other.setInspiredBy(page.id, source.id);
    made.push({ other, page });
  }
  assert.equal(await store.inspiredCount(source.id), 3);
  await made[2].other.deleteSite(made[2].page.id);
  assert.equal(await store.inspiredCount(source.id), 2);
  // Set once: a second source doesn't replace the first.
  await made[0].other.setInspiredBy(made[0].page.id, 'someone-else');
  assert.equal(await store.inspiredCount(source.id), 2);
  // Never itself, and only on the workspace's own page.
  await store.setInspiredBy(source.id, source.id);
  await made[1].other.setInspiredBy(source.id, made[1].page.id);
  assert.equal(await made[1].other.inspiredCount(made[1].page.id), 0);
  // Another workspace can't read the count.
  assert.equal(await made[0].other.inspiredCount(source.id), 0);

  // Offline, it can't be started from any more.
  await store.setOffline(source.id, true);
  assert.equal(await inspiredSource(db, 'inspired-src'), null);
});

test('a quick copy of a showcase is found again for its maker only (#1110)', async () => {
  const showcase = siteStore(db, { workspaceId: 'ws-copy-source' });
  const source = await showcase.create('copy-source');
  assert.ok(source);
  assert.equal(await ownCopyOf(db, 'user-copier', source.id), null);

  const first = siteStore(db, { workspaceId: 'ws-copy-1' });
  const one = await first.create('copy-source-a1b2');
  assert.ok(one);
  await first.setCopiedFrom(one.id, source.id, 'user-copier');
  assert.equal(await ownCopyOf(db, 'user-copier', source.id), 'ws-copy-1');
  // Someone else who copies the same showcase has their own.
  assert.equal(await ownCopyOf(db, 'user-other', source.id), null);
  // Set once: a later call doesn't move it to another person or showcase.
  await first.setCopiedFrom(one.id, 'another-source', 'user-other');
  assert.equal(await ownCopyOf(db, 'user-other', 'another-source'), null);
  // Only on the workspace's own page, and never the showcase itself.
  await first.setCopiedFrom(source.id, 'x', 'user-copier');
  assert.equal(await ownCopyOf(db, 'user-copier', 'x'), null);
  await showcase.setCopiedFrom(source.id, source.id, 'user-copier');
  assert.equal(await ownCopyOf(db, 'user-copier', source.id), 'ws-copy-1');

  // A deleted copy is no longer opened.
  await first.deleteSite(one.id);
  assert.equal(await ownCopyOf(db, 'user-copier', source.id), null);
});

test('a deleted site keeps its address and comes back as it was', async () => {
  const store = siteStore(db, { workspaceId: 'ws-delete' });
  const site = await store.create('delete-me', starterBlocks('Gone'));
  assert.ok(site);
  await store.publish(site.id, 'u', null);
  await store.makePreviewLink(site.id, { days: 1, by: 'u' });

  assert.equal(
    await siteStore(db, { workspaceId: 'ws-not-theirs' }).deleteSite(site.id),
    false
  );
  assert.equal(await store.deleteSite(site.id), true);
  assert.equal(await store.deleteSite(site.id), false);

  const deleted = await store.current();
  assert.ok(deleted);
  assert.equal(deleted.status, 'deleted');
  assert.ok(deleted.deletedAt);
  assert.equal(canRestore(deleted), true);
  assert.equal(
    Date.parse(restoreUntil(deleted.deletedAt)) - Date.parse(deleted.deletedAt),
    RESTORE_DAYS * 86_400_000
  );
  // Out of the list and out of reach, but the address isn't free.
  assert.deepEqual(await store.list(), []);
  assert.equal(await store.publish(site.id, 'u', null), null);
  assert.equal(await store.setOffline(site.id, true), false);
  assert.deepEqual([...(await takenHandles(db, ['delete-me']))], ['delete-me']);
  assert.equal(await store.purged(), false);

  assert.equal(
    await siteStore(db, { workspaceId: 'ws-not-theirs' }).restoreSite(site.id),
    false
  );
  assert.equal(await store.restoreSite(site.id), true);
  const back = await store.get(site.id);
  assert.equal(back?.status, 'live');
  assert.equal(back?.liveVersion, 1);
  assert.equal(back?.deletedAt, null);
  assert.equal(await store.restoreSite(site.id), false);
});

test("a site deleted longer ago than RESTORE_DAYS can't come back", async () => {
  const store = siteStore(db, { workspaceId: 'ws-delete-old' });
  const site = await store.create('deleted-long-ago');
  assert.ok(site);
  await store.deleteSite(site.id);
  await db
    .prepare('UPDATE sites SET deleted_at = ?2 WHERE id = ?1')
    .bind(
      site.id,
      new Date(Date.now() - (RESTORE_DAYS + 1) * 86_400_000).toISOString()
    )
    .run();
  const old = await store.current();
  assert.ok(old);
  assert.equal(canRestore(old), false);
  assert.equal(await store.restoreSite(site.id), false);
  assert.equal((await store.get(site.id))?.status, 'deleted');
});

test('a new handle takes over, and the old one is held, then freed (#31)', async () => {
  const store = siteStore(db, { workspaceId: 'ws-rename' });
  const site = await store.create('old-name');
  assert.ok(site);

  assert.equal(await store.changeHandle(site.id, 'new-name'), true);
  assert.equal((await store.get(site.id))?.handle, 'new-name');
  const [held] = await store.heldHandles(site.id);
  assert.equal(held?.handle, 'old-name');
  const days = (Date.parse(held!.freeAt) - Date.now()) / 86_400_000;
  assert.ok(Math.abs(days - HOLD_DAYS) < 1, String(days));
  // Both are taken while the old one is held.
  assert.deepEqual(
    [...(await takenHandles(db, ['old-name', 'new-name']))].sort(),
    ['new-name', 'old-name']
  );
  assert.equal(
    await siteStore(db, { workspaceId: 'ws-other' }).create('old-name'),
    null
  );

  assert.equal(await store.changeHandle(site.id, 'new-name'), 'same');

  // The site can take its old handle back.
  assert.equal(await store.changeHandle(site.id, 'old-name'), true);
  assert.equal((await store.get(site.id))?.handle, 'old-name');
  assert.deepEqual(
    (await store.heldHandles(site.id)).map((one) => one.handle),
    ['new-name']
  );

  // Past its time, a held handle is free for anyone.
  await db
    .prepare(
      `UPDATE handles SET free_at = '2000-01-01T00:00:00.000Z' WHERE handle = 'new-name'`
    )
    .run();
  assert.deepEqual(await store.heldHandles(site.id), []);
  assert.deepEqual([...(await takenHandles(db, ['new-name']))], []);
  assert.ok(
    await siteStore(db, { workspaceId: 'ws-takes-it' }).create('new-name')
  );
});

test('a handle change can’t take a taken name, nor hold too many (#31)', async () => {
  const store = siteStore(db, { workspaceId: 'ws-rename-limits' });
  const site = await store.create('limits-a');
  assert.ok(site);
  assert.ok(
    await siteStore(db, { workspaceId: 'ws-has-it' }).create('limits-taken')
  );
  assert.equal(await store.changeHandle(site.id, 'limits-taken'), 'taken');
  assert.equal((await store.get(site.id))?.handle, 'limits-a');
  assert.deepEqual(await store.heldHandles(site.id), []);

  for (let i = 1; i <= MAX_HELD_HANDLES; i += 1)
    assert.equal(await store.changeHandle(site.id, `limits-${i}`), true);
  assert.equal(await store.changeHandle(site.id, 'limits-more'), 'too-many');
  // Taking one back is still allowed.
  assert.equal(await store.changeHandle(site.id, 'limits-a'), true);

  // Another workspace can't change it, and a paused page can't.
  assert.equal(
    await siteStore(db, { workspaceId: 'ws-stranger' }).changeHandle(
      site.id,
      'x-y-z'
    ),
    null
  );
  await db
    .prepare(`UPDATE sites SET status = 'paused' WHERE id = ?1`)
    .bind(site.id)
    .run();
  assert.equal(await store.changeHandle(site.id, 'limits-b'), 'not-now');
});

test('a theme or an arrangement saved elsewhere is never quietly overwritten (#437)', async () => {
  const store = siteStore(db, { workspaceId: 'ws-stale' });
  const site = await store.create('stale-me', starterBlocks('Stale'));
  assert.ok(site);

  // The theme: two tabs read the same one; the first saves over it.
  const opened = await store.savedTheme(site.id);
  assert.ok(opened !== null);
  assert.equal(await store.setTheme(site.id, { look: 'night' }, opened), true);
  // The second still names what it read: nothing changes.
  assert.equal(
    await store.setTheme(site.id, { look: 'paper' }, opened),
    'changed'
  );
  assert.deepEqual(await store.theme(site.id), { look: 'night' });
  // Saving what's already there is no clash.
  assert.equal(await store.setTheme(site.id, { look: 'night' }, opened), true);

  // An arrangement: from none, then over the one saved.
  const [home] = await store.pages(site.id);
  const [header] = await store.blocks(home.id);
  const here = [{ i: header.id, x: 0, y: 0, w: 6, h: 3 }];
  const there = [{ i: header.id, x: 2, y: 0, w: 6, h: 3 }];
  assert.equal(await store.saveLayout(home.id, 'desktop', here, null), true);
  const saved = await store.savedLayout(home.id, 'desktop');
  assert.ok(saved);
  // A tab that saw none, or the one before, can't replace it.
  assert.equal(
    await store.saveLayout(home.id, 'desktop', there, null),
    'changed'
  );
  assert.equal(
    await store.saveLayout(home.id, 'desktop', null, null),
    'changed'
  );
  assert.deepEqual(await store.layouts(home.id), { desktop: here });
  // One that saw it can move it, then put back the grid's own.
  assert.equal(await store.saveLayout(home.id, 'desktop', there, saved), true);
  const moved = await store.savedLayout(home.id, 'desktop');
  assert.equal(
    await store.saveLayout(home.id, 'desktop', null, saved),
    'changed'
  );
  assert.equal(await store.saveLayout(home.id, 'desktop', null, moved), true);
  assert.deepEqual(await store.layouts(home.id), {});
});

test('a page’s arrangement saves per screen, goes out with a publish, and stays its own (#9)', async () => {
  const store = siteStore(db, { workspaceId: 'ws-arrange' });
  const site = await store.create('arrange-me', starterBlocks('Arr'));
  assert.ok(site);
  const [home] = await store.pages(site.id);
  const [header, links] = await store.blocks(home.id);
  const desktop = [
    { i: links.id, x: 0, y: 0, w: 6, h: 3 },
    { i: header.id, x: 6, y: 0, w: 4, h: 6 },
  ];
  assert.deepEqual(await store.layouts(home.id), {});
  assert.equal(await store.saveLayout(home.id, 'desktop', desktop), true);
  assert.deepEqual(await store.layouts(home.id), { desktop });
  // Saving again replaces it.
  const moved = [{ ...desktop[0], w: 5 }, desktop[1]];
  assert.equal(await store.saveLayout(home.id, 'desktop', moved), true);
  assert.deepEqual(await store.layouts(home.id), { desktop: moved });
  const draft = await store.draft(site.id);
  assert.deepEqual(draft?.pages[0].layouts, { desktop: moved });

  // Another workspace can neither read nor change it.
  const other = siteStore(db, { workspaceId: 'ws-arrange-other' });
  assert.deepEqual(await other.layouts(home.id), {});
  assert.equal(await other.saveLayout(home.id, 'desktop', []), false);
  assert.equal(await other.saveLayout(home.id, 'tablet', null), false);
  assert.deepEqual(await store.layouts(home.id), { desktop: moved });

  // Back to the grid's own arrangement.
  assert.equal(await store.saveLayout(home.id, 'desktop', null), true);
  assert.deepEqual(await store.layouts(home.id), {});
});

test('a new page keeps the affiliate who brought it, once (affiliate program)', async () => {
  const store = siteStore(db, { workspaceId: 'ws-referral' });
  const page = await store.create('referral-page');
  assert.ok(page);
  const read = () =>
    db
      .prepare(
        'SELECT referral_code AS code, referral_clicked_at AS at FROM sites WHERE id = ?1'
      )
      .bind(page.id)
      .first<{ code: string | null; at: string | null }>();
  assert.deepEqual(await read(), { code: null, at: null });
  await store.setReferral(page.id, {
    code: 'MAYA',
    clickedAt: '2026-12-07T12:00:00.000Z',
  });
  assert.deepEqual(await read(), {
    code: 'MAYA',
    at: '2026-12-07T12:00:00.000Z',
  });
  // Set once: a later code doesn't replace it.
  await store.setReferral(page.id, {
    code: 'OTHER',
    clickedAt: '2026-12-08T12:00:00.000Z',
  });
  assert.equal((await read())?.code, 'MAYA');
  // Only on the workspace's own page.
  const other = siteStore(db, { workspaceId: 'ws-referral-other' });
  const theirs = await other.create('referral-other');
  assert.ok(theirs);
  await store.setReferral(theirs.id, {
    code: 'MAYA',
    clickedAt: '2026-12-07T12:00:00.000Z',
  });
  const row = await db
    .prepare('SELECT referral_code AS code FROM sites WHERE id = ?1')
    .bind(theirs.id)
    .first<{ code: string | null }>();
  assert.equal(row?.code, null);
});

test('the owner’s affiliate code is kept per person and put on their own pages', async () => {
  const badgeRef = async (siteId: string) =>
    (
      await db
        .prepare('SELECT badge_ref AS ref FROM sites WHERE id = ?1')
        .bind(siteId)
        .first<{ ref: string | null }>()
    )?.ref ?? null;

  // Kept for the person; a first answer, and a new code, count as changes.
  assert.equal(await keptCode(db, 'user-aff'), null);
  assert.equal(await keepCode(db, 'user-aff', 'MAYA_K'), true);
  assert.equal(await keepCode(db, 'user-aff', 'MAYA_K'), false);
  assert.equal((await keptCode(db, 'user-aff'))?.code, 'MAYA_K');
  assert.equal(await keepCode(db, 'user-none', null), true);
  assert.equal((await keptCode(db, 'user-none'))?.code, null);
  // D1 refuses anything that isn't a code as Buildbase keeps it.
  await assert.rejects(keepCode(db, 'user-bad', 'maya k'));

  // A page made or claimed takes its owner's kept code, or none.
  const store = siteStore(db, { workspaceId: 'ws-aff' });
  const page = await store.create('aff-page');
  assert.ok(page);
  assert.equal(await badgeRef(page.id), null);
  await store.takeBadgeRef(page.id, 'user-aff');
  assert.equal(await badgeRef(page.id), 'MAYA_K');
  await store.takeBadgeRef(page.id, 'user-none');
  assert.equal(await badgeRef(page.id), null);

  // Every workspace they own at once, and only those.
  const other = siteStore(db, { workspaceId: 'ws-aff-other' });
  const theirs = await other.create('aff-other');
  assert.ok(theirs);
  await setBadgeRefs(db, ['ws-aff', 'ws-aff-none'], 'MAYA_K');
  assert.equal(await badgeRef(page.id), 'MAYA_K');
  assert.equal(await badgeRef(theirs.id), null);
  await other.takeBadgeRef(page.id, 'user-aff');
  await setBadgeRefs(db, ['ws-aff'], null);
  assert.equal(await badgeRef(page.id), null);
  await assert.rejects(setBadgeRefs(db, ['ws-aff'], '<x>'));
  await setBadgeRefs(db, [], 'MAYA_K');
  assert.equal(await badgeRef(page.id), null);

  // A showcase never carries one.
  const team = siteStore(db, { workspaceId: 'ws-aff-team' });
  const showcase = await team.create('aff-showcase');
  assert.ok(showcase);
  await db
    .prepare("UPDATE sites SET showcase_for = 'instagram:aff' WHERE id = ?1")
    .bind(showcase.id)
    .run();
  await setBadgeRefs(db, ['ws-aff-team', 'ws-aff'], 'MAYA_K');
  assert.equal(await badgeRef(page.id), 'MAYA_K');
  await team.takeBadgeRef(showcase.id, 'user-aff');
  assert.equal(await badgeRef(showcase.id), null);
});
