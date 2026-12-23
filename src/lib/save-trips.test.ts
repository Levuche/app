// How many times one save goes to the database, which is far from the app:
// each trip is a wait. And that what now goes in one trip still refuses
// another workspace, a stale save and a half-made one. Against a local D1
// with the real migrations. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type {
  D1Database,
  D1PreparedStatement,
} from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from './db.ts';
import { draftSaveStore, PART } from './draft-saves.ts';
import { starterBlocks } from './starter.ts';
import { migratedD1 } from '../test/d1.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-trips-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;
/** The same database, counting each time it's asked. */
let counted: D1Database;
let trips = 0;

/** What `work` answers, and how many trips it took. */
async function took<T>(work: () => Promise<T>): Promise<[T, number]> {
  trips = 0;
  const answer = await work();
  return [answer, trips];
}

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
  const real = new WeakMap<object, D1PreparedStatement>();
  const statement = (one: D1PreparedStatement): D1PreparedStatement => {
    const ask =
      <A extends unknown[], R>(run: (...args: A) => R) =>
      (...args: A) => {
        trips += 1;
        return run.apply(one, args);
      };
    const wrapped = {
      bind: (...values: unknown[]) => statement(one.bind(...values)),
      first: ask(one.first as never),
      all: ask(one.all as never),
      run: ask(one.run as never),
      raw: ask(one.raw as never),
    } as unknown as D1PreparedStatement;
    real.set(wrapped, one);
    return wrapped;
  };
  counted = {
    prepare: (sql: string) => statement(db.prepare(sql)),
    batch: (all: D1PreparedStatement[]) => {
      trips += 1;
      return db.batch(all.map((one) => real.get(one) ?? one));
    },
  } as unknown as D1Database;
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

/** A page of a workspace, its store and the notes of who saved what. */
async function page(name: string) {
  const store = siteStore(counted, { workspaceId: `ws-${name}` });
  const saves = draftSaveStore(counted, { workspaceId: `ws-${name}` });
  const site = await store.create(name, starterBlocks(name));
  assert.ok(site);
  const [home] = await store.pages(site.id);
  return { store, saves, site, home };
}
const by = async (
  saves: ReturnType<typeof draftSaveStore>,
  siteId: string,
  part: ReturnType<(typeof PART)['block']>
) => (await saves.last(siteId, part))?.userId ?? null;

test('a section’s settings and who saved them go in one trip', async () => {
  const { store, saves, site, home } = await page('trips-block');
  const [header] = await store.blocks(home.id);
  const part = PART.block(header.id);
  const save = (props: object, savedAt: string, who: string) =>
    store.updateBlockIf(
      header.id,
      { ...props },
      savedAt,
      saves.stampIfChanged(site.id, part, who)
    );

  const [found, reads] = await took(() => store.block(header.id));
  assert.deepEqual(found, header);
  assert.equal(reads, 1);
  const [done, saved] = await took(() =>
    save({ name: 'Maya' }, header.updatedAt, 'maya')
  );
  assert.ok(done.ok);
  assert.equal(saved, 1);
  assert.equal(await by(saves, site.id, part), 'maya');

  // Saved elsewhere since: nothing changes, and nobody is noted for it.
  assert.deepEqual(await save({ name: 'Sam' }, header.updatedAt, 'sam'), {
    ok: false,
    reason: 'changed',
  });
  assert.equal(await by(saves, site.id, part), 'maya');
  assert.deepEqual((await store.block(header.id))?.props, { name: 'Maya' });
  // A later save is theirs again.
  assert.ok((await save({ name: 'Sam' }, done.updatedAt, 'sam')).ok);
  assert.equal(await by(saves, site.id, part), 'sam');
});

test('adding, moving and removing a section take one trip after the read', async () => {
  const { store, saves, site, home } = await page('trips-order');
  const part = PART.order(home.id);
  const note = (who: string) => saves.stampIfChanged(site.id, part, who);
  const types = async () => (await store.blocks(home.id)).map((b) => b.type);
  const start = await types();

  const [last, atEnd] = await took(() =>
    store.addBlock(home.id, 'text-block', { text: 'Hi' }, undefined, note('a'))
  );
  assert.ok(last);
  assert.equal(atEnd, 1);
  assert.deepEqual(last, (await store.blocks(home.id)).at(-1));
  assert.equal(await by(saves, site.id, part), 'a');

  const [second, inPlace] = await took(() =>
    store.addBlock(home.id, 'spacer', {}, 1, note('b'))
  );
  assert.ok(second);
  assert.equal(inPlace, 2);
  // The answer has the place it ended up in, not the end's.
  assert.equal(second.position, 1);
  assert.deepEqual((await store.blocks(home.id))[1], second);

  const order = await store.blockOrder(last.id);
  assert.ok(order);
  assert.equal(order.pageId, home.id);
  const [moved, moving] = await took(() =>
    store.moveBlock(last.id, 0, {
      order,
      note: saves.stamps(site.id, [part], 'c')[0],
    })
  );
  assert.equal(moved, true);
  assert.equal(moving, 1);
  assert.equal(await by(saves, site.id, part), 'c');
  assert.equal((await types())[0], 'text-block');

  const gone = PART.block(second.id);
  const [removed, removing] = await took(() =>
    store.removeBlock(second.id, saves.stampIfChanged(site.id, gone, 'd'))
  );
  assert.equal(removed, true);
  assert.equal(removing, 2);
  assert.equal(await by(saves, site.id, gone), 'd');
  assert.deepEqual(await types(), ['text-block', ...start]);
  assert.deepEqual(
    (await store.blocks(home.id)).map((b) => b.position),
    [0, ...start.map((_, i) => i + 1)]
  );
  // A second removal finds nothing.
  assert.equal(await store.removeBlock(second.id), false);
});

test('the design, the layout and an arrangement each save in one trip', async () => {
  const { store, site, home } = await page('trips-look');
  const [header] = await store.blocks(home.id);
  const places = [{ i: header.id, x: 0, y: 0, w: 6, h: 3 }];
  const opened = await store.savedTheme(site.id);
  assert.ok(opened !== null);
  for (const [answer, count] of [
    await took(() => store.setTheme(site.id, { look: 'night' }, opened)),
    await took(() =>
      store.setFrame(
        home.id,
        home.frame === 'beside' ? 'column' : 'beside',
        home.frame
      )
    ),
    await took(() => store.saveLayout(home.id, 'desktop', places, null)),
    await took(() => store.saveLayout(home.id, 'desktop', places)),
    await took(() => store.saveLayout(home.id, 'desktop', null)),
  ]) {
    assert.equal(answer, true);
    assert.equal(count, 1);
  }
});

test('the draft, what changed and a publish read everything at once', async () => {
  const { store, site, home } = await page('trips-publish');
  const [draft, reading] = await took(() => store.draft(site.id));
  assert.equal(draft?.pages[0].id, home.id);
  assert.equal(reading, 1);
  // Nothing is live yet.
  assert.equal(await store.sinceLive(site.id), null);
  const [number, publishing] = await took(() =>
    store.publish(site.id, 'maya', null)
  );
  assert.equal(number, 1);
  // One to read the draft, one to write the version.
  assert.equal(publishing, 2);
  assert.deepEqual((await store.sinceLive(site.id))?.changes, []);
  const [header] = await store.blocks(home.id);
  await store.updateBlock(header.id, { name: 'Changed' });
  const [found, comparing] = await took(() => store.sinceLive(site.id));
  assert.equal(found?.changes.length, 1);
  // The draft's changed time is the one of the very draft it read.
  assert.equal(
    found?.site.draftChangedAt,
    (await store.get(site.id))?.draftChangedAt
  );
  assert.equal(comparing, 1);
  assert.equal(await store.publish(site.id, 'maya', null), 2);
});

test('another workspace reads and changes nothing, in one trip or two', async () => {
  const mine = await page('trips-mine');
  const theirs = await page('trips-theirs');
  const [block] = await mine.store.blocks(mine.home.id);
  const before = await mine.store.draft(mine.site.id);
  const note = theirs.saves.stampIfChanged(
    mine.site.id,
    PART.block(block.id),
    'mallory'
  );
  const { store } = theirs;
  assert.equal(await store.block(block.id), null);
  assert.equal(await store.blockOrder(block.id), null);
  assert.deepEqual(
    await store.updateBlockIf(block.id, {}, block.updatedAt, note),
    { ok: false, reason: 'gone' }
  );
  assert.equal(await store.addBlock(mine.home.id, 'spacer', {}), null);
  assert.equal(await store.addBlock(mine.home.id, 'spacer', {}, 0), null);
  assert.equal(await store.moveBlock(block.id, 1), false);
  assert.equal(await store.removeBlock(block.id, note), false);
  assert.equal(await store.draft(mine.site.id), null);
  assert.equal(await store.sinceLive(mine.site.id), null);
  assert.equal(await store.publish(mine.site.id, 'mallory', null), null);
  assert.equal(await store.setFrame(mine.home.id, 'column', 'beside'), false);
  const places = [{ i: block.id, x: 0, y: 0, w: 6, h: 3 }];
  for (const items of [places, null])
    for (const seen of [undefined, null, '[]'])
      assert.equal(
        await store.saveLayout(mine.home.id, 'desktop', items, seen),
        false
      );
  assert.deepEqual(await mine.store.draft(mine.site.id), before);
  assert.equal(await by(mine.saves, mine.site.id, PART.block(block.id)), null);
});
