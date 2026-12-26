// Several pages on one site (#22): adding, naming, moving, copying and
// removing them, publishing, and discarding it all, against a local D1 with
// the real migrations applied. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { hasDraftChanges, siteStore } from './db.ts';
import { draftSaveStore, PART } from './draft-saves.ts';
import { movedPage, pageStore } from './page-store.ts';
import { policyStore } from './policy-store.ts';
import { MAX_PAGES, pageStart } from './site-pages.ts';
import { starterBlocks } from './starter.ts';
import { migratedD1 } from '../test/d1.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-pages-'));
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

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

let made = 0;
/** A site with its Home, published unless told not to. */
async function site({ live = true } = {}) {
  const name = `pages-${++made}`;
  const workspaceId = `ws-${name}`;
  const store = siteStore(db, { workspaceId });
  const pages = pageStore(db, { workspaceId });
  const created = await store.create(name, starterBlocks('Sam'));
  assert.ok(created);
  const siteId = created.id;
  const [home] = await store.pages(siteId);
  if (live) assert.equal(await store.publish(siteId, 'sam', null), 1);
  await tick();
  const add = async (title: string, path = title.toLowerCase()) => {
    const added = await pages.add(
      siteId,
      { title, path },
      pageStart('other', title)
    );
    assert.ok(added && typeof added === 'object', String(added));
    return added.id;
  };
  /** "home shop(hidden) about(gone)", in menu order. */
  const list = async () =>
    (await store.pages(siteId))
      .map(
        (page) =>
          `${page.path || 'home'}${page.hidden ? '(hidden)' : ''}${page.removed ? '(gone)' : ''}`
      )
      .join(' ');
  return { workspaceId, store, pages, siteId, home, add, list };
}

const fields = (page: { title: string; path: string; hidden: boolean }) => ({
  title: page.title,
  path: page.path,
  hidden: page.hidden,
});

test('a page is added after the others, hidden, with its sections', async () => {
  const { store, siteId, add, list, pages } = await site();
  const id = await add('Shop');
  assert.equal(await list(), 'home shop(hidden)');
  assert.deepEqual(
    (await store.blocks(id)).map((block) => [block.type, block.props]),
    [['section-heading', { title: 'Shop' }]]
  );
  const now = await store.get(siteId);
  assert.ok(now && hasDraftChanges(now));
  assert.equal(
    await pages.add(siteId, { title: 'Shop', path: 'shop' }, []),
    'taken'
  );
});

test('a site holds MAX_PAGES pages and no more', async () => {
  const { add, pages, siteId, store } = await site({ live: false });
  for (let n = 1; n < MAX_PAGES; n++) await add(`Page${n}`);
  assert.equal(
    await pages.add(siteId, { title: 'More', path: 'more' }, []),
    'full'
  );
  const [, second] = await store.pages(siteId);
  assert.equal(await pages.copy(second.id), 'full');
  // One that's removed makes room, and can't come back over the limit.
  assert.equal(await pages.setRemoved(second.id, true), true);
  await add('More');
  assert.equal(await pages.setRemoved(second.id, false), 'full');
});

test('another workspace can’t see or change a page', async () => {
  const mine = await site();
  const id = await mine.add('Shop');
  const theirs = pageStore(db, { workspaceId: 'ws-other' });
  const page = { title: 'Theirs', path: 'theirs', hidden: false };
  assert.equal(await theirs.add(mine.siteId, page, []), null);
  assert.equal(
    await theirs.save(id, page, { title: 'Shop', path: 'shop', hidden: true }),
    false
  );
  assert.equal(await theirs.move(id, 1), false);
  assert.equal(await theirs.copy(id), null);
  assert.equal(await theirs.setRemoved(id, true), false);
  assert.deepEqual(await theirs.live(mine.siteId), []);
  assert.equal(await mine.list(), 'home shop(hidden)');
});

test('a page’s settings save only over what the screen showed', async () => {
  const { workspaceId, pages, siteId, store, add, list } = await site();
  const id = await add('Shop');
  const seen = { title: 'Shop', path: 'shop', hidden: true };
  const saves = draftSaveStore(db, { workspaceId });
  const note = () => saves.stampIfChanged(siteId, PART.page(id), 'sam');
  const store2 = { title: 'Store', path: 'store', hidden: false };
  assert.equal(await pages.save(id, store2, seen, note()), true);
  assert.equal(await list(), 'home store');
  assert.equal((await saves.last(siteId, PART.page(id)))?.userId, 'sam');
  // A second screen that still shows the old settings changes nothing.
  assert.equal(await pages.save(id, seen, seen), 'changed');
  await add('About');
  assert.equal(
    await pages.save(id, { ...store2, path: 'about' }, store2),
    'taken'
  );
  // Home keeps its address and is always shown.
  const [home] = await store.pages(siteId);
  assert.equal(
    await pages.save(
      home.id,
      { title: 'Start', path: 'start', hidden: true },
      fields(home)
    ),
    true
  );
  assert.equal(await list(), 'home store about(hidden)');
});

test('the pages inside one move with it, and old links go on (#22)', async () => {
  const { pages, siteId, store, add, list } = await site();
  const shop = await add('Shop');
  const cakes = await add('Cakes', 'shop/cakes');
  await add('Shops', 'shops');
  await store.publish(siteId, 'sam', null);
  await tick();
  const seen = { title: 'Shop', path: 'shop', hidden: true };
  // A save the store refuses moves nothing.
  assert.equal(
    await pages.save(
      shop,
      { ...seen, path: 'store' },
      { ...seen, title: 'Old' }
    ),
    'changed'
  );
  assert.equal(
    await list(),
    'home shop(hidden) shop/cakes(hidden) shops(hidden)'
  );
  assert.equal(await pages.save(shop, { ...seen, path: 'store' }, seen), true);
  assert.equal(
    await list(),
    'home store(hidden) store/cakes(hidden) shops(hidden)'
  );
  const goes = async (path: string) =>
    movedPage(db, siteId, (await store.draft(siteId))!.pages, path);
  assert.equal(await goes('shop'), 'store');
  assert.equal(await goes('shop/cakes'), 'store/cakes');
  // A copy goes beside the one it copies.
  const copy = await pages.copy(cakes);
  assert.ok(copy && typeof copy === 'object');
  assert.match(
    await list(),
    /store\/cakes\(hidden\) store\/cakes-copy\(hidden\)/
  );
  assert.equal((await store.discardDraft(siteId, 'sam')).ok, true);
  assert.match(
    await list(),
    /^home shop\(hidden\) shop\/cakes\(hidden\) shops\(hidden\)/
  );
});

test('another page can be Home, and the old one goes after it (#22)', async () => {
  const { pages, siteId, store, add, list, home } = await site();
  const shop = await add('Shop');
  const about = await add('About');
  await store.publish(siteId, 'sam', null);
  await tick();
  const go = async (path: string) =>
    movedPage(db, siteId, (await store.draft(siteId))!.pages, path);
  const isHome = async () =>
    (await store.pages(siteId)).filter((page) => page.isHome);

  assert.equal(await pages.makeHome(about), true);
  // Home's name is kept as an address, but not one Levuche keeps.
  const old = (await store.pages(siteId))[1];
  assert.equal(old.id, home.id);
  assert.equal(await list(), `home ${old.path} shop(hidden)`);
  assert.deepEqual(
    (await isHome()).map((page) => [page.id, page.path, page.hidden]),
    [[about, '', false]]
  );
  // A link to the page's old address goes to the site's own.
  assert.equal(await go('about'), '');
  // It's Home already: nothing to do.
  assert.equal(await pages.makeHome(about), true);

  // One line on Publish, which puts everything back.
  const found = await store.sinceLive(siteId);
  assert.deepEqual(
    found?.changes.map((change) => change.key),
    ['home']
  );
  assert.ok((await store.discardDraft(siteId, 'sam')).ok);
  assert.equal(await list(), 'home shop(hidden) about(hidden)');
  assert.deepEqual(
    (await isHome()).map((page) => page.id),
    [home.id]
  );

  // Published, then back: the page gets the address it was live at.
  await pages.makeHome(shop);
  await store.publish(siteId, 'sam', null);
  await tick();
  assert.equal(await go('shop'), '');
  assert.equal(await pages.makeHome(home.id), true);
  assert.equal(await list(), 'home shop about(hidden)');
  await store.publish(siteId, 'sam', null);
  // An address Home had for a while goes on to it too.
  assert.equal(await go(old.path), '');
  assert.equal(await go('shop'), 'shop');
});

test('only a page that is there, and one’s own, can be Home', async () => {
  const { pages, siteId, store, add, list, home } = await site();
  const shop = await add('Shop');
  await pages.setRemoved(shop, true);
  assert.equal(await pages.makeHome(shop), false);
  assert.equal(await pages.makeHome('nope'), false);
  const theirs = await site();
  assert.equal(await theirs.pages.makeHome(shop), false);
  await pages.setRemoved(shop, false);
  // Two at once: one Home, whoever wins.
  const about = await add('About');
  await Promise.all([pages.makeHome(shop), pages.makeHome(about)]);
  const all = await store.pages(siteId);
  assert.equal(all.filter((page) => page.isHome).length, 1);
  assert.equal(all.filter((page) => page.path === '').length, 1);
  assert.equal(new Set(all.map((page) => page.path)).size, 3);
  assert.ok(home && (await list()).startsWith('home '));
});

test('a page keeps words of its own for search and sharing (#7)', async () => {
  const { pages, siteId, store, add } = await site();
  const id = await add('Shop');
  const words = async () => {
    const page = (await store.pages(siteId)).find((one) => one.id === id)!;
    return [page.shareTitle, page.shareDescription];
  };
  const seen = { title: 'Shop', path: 'shop', hidden: true };
  const none = { ...seen, shareTitle: null, shareDescription: null };
  const own = {
    ...seen,
    shareTitle: 'Hats by Sam',
    shareDescription: 'Knitted to order.',
  };
  assert.equal(await pages.save(id, own, none), true);
  assert.deepEqual(await words(), ['Hats by Sam', 'Knitted to order.']);
  // Over what the screen showed, or not at all.
  assert.equal(
    await pages.save(id, { ...none, shareTitle: 'Late' }, none),
    'changed'
  );
  // A save that says nothing of them, as showing it in the menu, keeps them.
  assert.equal(await pages.save(id, { ...seen, hidden: false }, seen), true);
  assert.deepEqual(await words(), ['Hats by Sam', 'Knitted to order.']);
  const found = await store.sinceLive(siteId);
  assert.deepEqual(
    found?.changes.map((change) => change.key),
    [`page:${id}`]
  );
  await store.publish(siteId, 'sam', null);
  await tick();
  assert.equal(
    await pages.save(id, { ...none, hidden: false }, { ...own, hidden: false }),
    true
  );
  assert.deepEqual(await words(), [null, null]);
  assert.deepEqual(
    (await store.sinceLive(siteId))?.changes.map((change) => change.key),
    [`sharing:${id}`]
  );
});

test('a page can’t take a policy’s address', async () => {
  const { workspaceId, siteId, pages } = await site();
  await policyStore(db, { workspaceId }).create(siteId, 'privacy', {
    title: 'Privacy',
    description: '',
    slug: 'privacy',
    body: '## What we keep',
  });
  assert.ok((await pages.taken(siteId)).has('privacy'));
});

test('pages move among themselves and Home stays first', async () => {
  const { pages, add, list, home } = await site();
  await add('Shop');
  await add('Classes');
  const about = await add('About');
  assert.equal(await pages.move(about, 0), true);
  assert.equal(await list(), 'home about(hidden) shop(hidden) classes(hidden)');
  assert.equal(await pages.move(about, 99), true);
  assert.equal(await list(), 'home shop(hidden) classes(hidden) about(hidden)');
  assert.equal(await pages.move(home.id, 2), false);
  assert.equal(await pages.setRemoved(home.id, true), false);
});

test('a copy has its own sections, arrangement and address', async () => {
  const { pages, store, add, list, siteId } = await site();
  const shop = await add('Shop');
  await add('About');
  const [heading] = await store.blocks(shop);
  await store.addBlock(shop, 'featured-pack', {
    title: 'Guide',
    sell: { itemId: 'item-1' },
  });
  await store.saveLayout(
    shop,
    'phone',
    [{ i: heading.id, x: 0, y: 0, w: 10, h: 2 }],
    null
  );
  const copied = await pages.copy(shop);
  assert.ok(copied && typeof copied === 'object');
  assert.equal(
    await list(),
    'home shop(hidden) shop-copy(hidden) about(hidden)'
  );
  const blocks = await store.blocks(copied.id);
  assert.equal(blocks.length, 2);
  assert.notEqual(blocks[0].id, heading.id);
  // Nothing goes on sale by copying a page.
  assert.deepEqual(blocks[1].props, { title: 'Guide' });
  const draft = await store.draft(siteId);
  const page = draft?.pages.find((one) => one.id === copied.id);
  assert.deepEqual(page?.layouts, {
    phone: [{ i: blocks[0].id, x: 0, y: 0, w: 10, h: 2 }],
  });
});

test('a removed page goes with the next publish, and can come back until then', async () => {
  const { pages, store, siteId, add, list } = await site();
  const shop = await add('Shop');
  await store.publish(siteId, 'sam', null);
  await tick();
  assert.equal(await pages.setRemoved(shop, true), true);
  assert.equal(await list(), 'home shop(hidden)(gone)');
  assert.deepEqual(
    (await store.draft(siteId))?.pages.map((page) => page.path),
    ['']
  );
  // Its address is free to another page, and it takes another if it returns.
  await add('Store', 'shop');
  assert.equal(await pages.setRemoved(shop, false), true);
  assert.equal(await list(), 'home shop-2(hidden) shop(hidden)');
  assert.equal(await pages.setRemoved(shop, true), true);
  await store.publish(siteId, 'sam', null);
  assert.equal(await list(), 'home shop(hidden)');
  assert.deepEqual(await store.blocks(shop), []);
  const now = await store.get(siteId);
  assert.ok(now);
  assert.equal(hasDraftChanges(now), false);
  assert.deepEqual(
    (await pages.live(siteId)).map((page) => page.path),
    ['', 'shop']
  );
});

test('discarding puts the pages back as visitors see them, and that can be undone', async () => {
  const { pages, store, siteId, add, list } = await site();
  const shop = await add('Shop');
  const about = await add('About');
  await store.publish(siteId, 'sam', null);
  await tick();
  const before = await store.draft(siteId);
  assert.ok(before);

  // One removed, one renamed over its address, one new, and a new order.
  await pages.setRemoved(shop, true);
  await pages.save(
    about,
    { title: 'Shop', path: 'shop', hidden: false },
    { title: 'About', path: 'about', hidden: true }
  );
  const guide = await add('Guide', 'about');
  await store.addBlock(guide, 'spacer', {});
  await pages.move(guide, 1);
  const changed = await store.draft(siteId);
  assert.ok(changed);
  const found = await store.sinceLive(siteId);
  assert.deepEqual(
    found?.changes.map((change) => change.key).sort(),
    [`page:${about}`, `page:${guide}`, `page:${shop}`].sort()
  );

  const discarded = await store.discardDraft(siteId, 'sam');
  assert.ok(discarded.ok);
  assert.deepEqual(await store.draft(siteId), before);
  const now = await store.get(siteId);
  assert.ok(now);
  assert.equal(hasDraftChanges(now), false);

  assert.ok(await store.discarded(siteId));
  assert.ok((await store.putBackDraft(siteId, 'sam')).ok);
  assert.deepEqual(await store.draft(siteId), changed);
});

test('a page with a new address is found from its old ones', async () => {
  const { pages, store, siteId, add } = await site();
  const shop = await add('Shop');
  const publish = () => store.publish(siteId, 'sam', null);
  const goesTo = async (path: string) =>
    movedPage(db, siteId, (await store.draft(siteId))!.pages, path);
  await publish();
  await pages.save(
    shop,
    { title: 'Shop', path: 'store', hidden: true },
    { title: 'Shop', path: 'shop', hidden: true }
  );
  await publish();
  assert.equal(await goesTo('shop'), 'store');
  assert.equal(await goesTo('nothing'), null);
  // A link to either still opens it; one to a page that's gone doesn't.
  assert.deepEqual((await pages.linkable(siteId)).sort(), ['shop', 'store']);
  // An address another page takes is that page's from then on.
  const other = await pages.add(
    siteId,
    { title: 'New shop', path: 'shop' },
    []
  );
  assert.ok(other && typeof other === 'object');
  await publish();
  assert.equal(await goesTo('shop'), 'shop');
  // A page taken off the site leads nowhere.
  await pages.setRemoved(shop, true);
  assert.deepEqual(await pages.linkable(siteId), ['shop']);
  await publish();
  assert.equal(await goesTo('store'), null);
});

test('discarding a page removed and already gone brings it back whole', async () => {
  const { pages, store, siteId, add } = await site();
  const shop = await add('Shop');
  await store.publish(siteId, 'sam', null);
  const live = await store.draft(siteId);
  await tick();
  await pages.setRemoved(shop, true);
  // As after another version went live and was rolled back: no row at all.
  await db.prepare('DELETE FROM pages WHERE id = ?1').bind(shop).run();
  const done = await store.discardDraft(siteId, 'sam', undefined, [
    `page:${shop}`,
  ]);
  assert.ok(done.ok);
  assert.deepEqual(await store.draft(siteId), live);
});
