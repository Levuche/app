// A site's pages for AI agents (page-tools.ts, #1499), against a local D1
// with the real migrations: the editor's rules and limits, the creator's
// role, and what the Publish screen says of it. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import type { IWorkspace, ScopedActions } from '@buildbase/sdk';
import { McpToolError } from '@buildbase/sdk/mcp';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import '../../test/load-ui.ts';
import { siteStore } from '../db.ts';
import { starterBlocks } from '../starter.ts';
import { migratedD1 } from '../../test/d1.ts';

const { addPage, copyPage, listPages, putBackPage, removePage, updatePage } =
  await import('./page-tools.ts');
const { addSection } = await import('./draft-tools.ts');
const { discardDraftChanges, listDraftChanges } =
  await import('./discard-tools.ts');
const { getPage } = await import('./tools.ts');
const { publishSite } = await import('./publish-tool.ts');
const { agentChangeLines } = await import('../publish.ts');
const { MAX_PAGES } = await import('../site-pages.ts');

const dir = mkdtempSync(join(tmpdir(), 'levuche-agent-pages-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;
let made = 0;
/** The creator's own site, a new one for each test. */
let mine = '';
let siteId = '';
let owned = false;
const OTHERS = 'b'.repeat(24);
const VIEWING = 'd'.repeat(24);
const was = process.env.SITE_PAGES;

const newSite = async (workspaceId: string, handle: string) => {
  const store = siteStore(db, { workspaceId });
  const site = await store.create(handle, starterBlocks('Maya'));
  assert.ok(site);
  assert.equal(await store.publish(site.id, 'u1', null), 1);
  return site.id;
};

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
  await newSite(OTHERS, 'notmaya');
  await newSite(VIEWING, 'mayaviews');
});

beforeEach(async () => {
  process.env.SITE_PAGES = 'on';
  owned = false;
  made += 1;
  mine = made.toString(16).padStart(24, 'a');
  siteId = await newSite(mine, `maya${made}`);
  await new Promise((resolve) => setTimeout(resolve, 5));
});

after(async () => {
  if (was === undefined) delete process.env.SITE_PAGES;
  else process.env.SITE_PAGES = was;
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const workspace = {
  get: async (id: string) => {
    if (id === OTHERS)
      throw Object.assign(new Error('forbidden'), { status: 403 });
    return {
      _id: id,
      name: id,
      entitlement: { features: { site: true, pages: owned } },
    } as unknown as IWorkspace;
  },
  permissions: async (id: string) => ({
    role: id === VIEWING ? 'viewer' : 'editor',
    isOwner: false,
    permissions: id === VIEWING ? [] : ['app:site:edit', 'app:site:publish'],
  }),
} as unknown as ScopedActions['workspace'];

const ctx = () =>
  ({
    bb: { workspace } as unknown as ScopedActions,
    auth: {
      sessionId: 's1',
      userId: 'u1',
      scopes: ['sites:read', 'sites:edit'],
      claims: { client_id: 'c1' },
    },
    custom: { db },
  }) as never;

type Tool = { execute: (input: never, ctx: never) => unknown };
type PageOut = {
  page_id: string;
  name: string;
  path?: string;
  address?: string;
  position?: number;
  is_home: boolean;
  in_menu: boolean;
  share_title?: string | null;
  share_description?: string | null;
  state: string;
};
type Pages = {
  pages: PageOut[];
  removed_pages: PageOut[];
  page: PageOut;
  going_live?: string;
  can_add?: boolean;
  next?: string;
};

const call = async <T = Pages>(tool: Tool, input: object) =>
  (await tool.execute(
    { site_id: mine, ...input } as never,
    ctx()
  )) as unknown as T;

const fails = (tool: Tool, input: object, code: string, words?: RegExp) =>
  assert.rejects(
    async () => tool.execute({ site_id: mine, ...input } as never, ctx()),
    (error: unknown) => {
      assert.ok(error instanceof McpToolError, String(error));
      assert.equal(error.code, code, error.message);
      if (words) assert.match(error.message, words);
      return true;
    }
  );

const names = async () =>
  (await call(listPages, {})).pages.map((page) => page.name);

/** What the Publish screen lists of the agent's work. */
const linesNow = async () => {
  const store = siteStore(db, { workspaceId: mine });
  const site = await store.current();
  const draft = await store.draft(siteId);
  assert.ok(site && draft);
  return agentChangeLines(
    await store.agentChanges(siteId, site.livePublishedAt),
    draft
  ).map((line) => `${line.label}: ${line.what}`);
};

test('an agent adds a page, fills it, and the creator hears what going live takes', async () => {
  const first = await call(listPages, {});
  assert.equal(first.pages.length, 1);
  assert.equal(first.pages[0].path, '');
  assert.equal(first.pages[0].state, 'Live');
  assert.equal(first.can_add, true);
  assert.equal(first.going_live, undefined, 'one page is one page');

  const shop = await call(addPage, { name: ' My  Shop ', in_menu: true });
  assert.deepEqual(
    [shop.page.name, shop.page.path, shop.page.in_menu, shop.page.position],
    ['My Shop', 'my-shop', true, 1]
  );
  assert.match(shop.page.address ?? '', /\/my-shop$/);
  assert.match(shop.going_live ?? '', /buying them once/);
  await call(addSection, {
    path: 'my-shop',
    type: 'section-heading',
    settings: { title: 'New hats' },
  });
  const read = await call<{ sections: { settings: { title?: string } }[] }>(
    getPage,
    { path: 'my-shop' }
  );
  assert.deepEqual(
    read.sections.map((section) => section.settings.title),
    ['My Shop', 'New hats']
  );

  const about = await call(addPage, { name: 'About', kind: 'about' });
  assert.equal(about.page.in_menu, false);
  assert.equal(about.page.state, 'Hidden');
  assert.match(about.next ?? '', /update_page/);

  // publish_site says it too, until several pages are the site's own.
  const before = await call<{ going_live?: string }>(publishSite, {});
  assert.match(before.going_live ?? '', /buying them once/);
  owned = true;
  assert.equal((await call(listPages, {})).going_live, undefined);
  assert.equal(
    (await call<{ going_live?: string }>(publishSite, {})).going_live,
    undefined
  );
});

test('names and addresses keep the editor’s rules', async () => {
  await call(addPage, { name: 'Shop' });
  await fails(addPage, { name: '  ' }, 'invalid_arguments', /Give this page/);
  await fails(addPage, { name: 'x'.repeat(41) }, 'invalid_arguments');
  await fails(
    addPage,
    { name: 'Shop', path: 'shop' },
    'invalid_arguments',
    /has this address/
  );
  await fails(addPage, { name: 'Shop', path: 'My Shop' }, 'invalid_arguments');
  await fails(addPage, { name: 'Shop', path: 'en' }, 'invalid_arguments');
  await fails(addPage, { name: 'Shop', kind: 'blog' }, 'invalid_arguments');
  await fails(addPage, { name: 'Shop', in_menu: 'yes' }, 'invalid_arguments');
  // With no address sent, a free one is found.
  assert.equal((await call(addPage, { name: 'Shop' })).page.path, 'shop-2');
  // No letters an address takes.
  assert.match((await call(addPage, { name: '店' })).page.path ?? '', /^page/);
});

test('ten pages and no more, however many are asked for at once', async () => {
  const answers = await Promise.allSettled(
    Array.from({ length: 14 }, () => call(addPage, { name: 'Page' }))
  );
  const pages = (await call(listPages, {})).pages;
  assert.ok(pages.length <= MAX_PAGES);
  assert.equal(
    answers.filter((one) => one.status === 'fulfilled').length,
    pages.length - 1
  );
  while ((await call(listPages, {})).can_add)
    await call(addPage, { name: 'More' });
  assert.equal((await names()).length, MAX_PAGES);
  await fails(addPage, { name: 'One more' }, 'conflict', /up to 10 pages/);
  await fails(copyPage, {}, 'conflict', /up to 10 pages/);
});

test('an agent renames, shows, moves and copies pages, and Home stays Home', async () => {
  await call(addPage, { name: 'Shop' });
  await call(addPage, { name: 'About' });
  const moved = await call(updatePage, {
    path: 'about',
    name: 'My story',
    new_path: 'story',
    in_menu: true,
    position: 1,
  });
  assert.deepEqual(
    moved.pages.map((page) => [page.name, page.path, page.in_menu]),
    [
      [moved.pages[0].name, '', true],
      ['My story', 'story', true],
      ['Shop', 'shop', false],
    ]
  );
  await fails(updatePage, { path: 'about', name: 'Gone' }, 'not_found');
  await fails(
    updatePage,
    { path: 'story', new_path: 'shop' },
    'invalid_arguments'
  );
  await fails(
    updatePage,
    { path: 'story' },
    'invalid_arguments',
    /what to change/
  );
  await fails(updatePage, { path: 'story', position: 0 }, 'invalid_arguments');

  assert.equal(
    (await call(updatePage, { name: 'Welcome' })).page.name,
    'Welcome'
  );
  await fails(updatePage, { new_path: 'home' }, 'invalid_arguments');
  await fails(updatePage, { in_menu: false }, 'invalid_arguments');
  await fails(updatePage, { position: 2 }, 'invalid_arguments');
  await fails(removePage, { path: '' }, 'invalid_arguments', /Home/);

  const copy = await call(copyPage, { path: 'story' });
  assert.deepEqual(
    [copy.page.name, copy.page.path, copy.page.position, copy.page.in_menu],
    ['My story copy', 'my-story-copy', 2, false]
  );
  assert.deepEqual(await names(), [
    'Welcome',
    'My story',
    'My story copy',
    'Shop',
  ]);
});

test('an agent puts a page inside another, one step deep', async () => {
  await call(addPage, { name: 'Shop' });
  const { page } = await call(addPage, { name: 'Cakes', path: 'shop/cakes' });
  assert.match(page.address ?? '', /\/shop\/cakes$/);
  await fails(
    addPage,
    { name: 'A', path: 'news/a' },
    'invalid_arguments',
    /news/
  );
  await fails(
    addPage,
    { name: 'A', path: 'shop/cakes/a' },
    'invalid_arguments'
  );
  const moved = await call(updatePage, { path: 'shop', new_path: 'store' });
  assert.deepEqual(
    moved.pages.map((one) => one.path),
    ['', 'store', 'store/cakes']
  );
  await call(addPage, { name: 'About' });
  await fails(
    updatePage,
    { path: 'store', new_path: 'about/store' },
    'invalid_arguments',
    /pages inside it/
  );
  assert.equal(
    (await call(updatePage, { path: 'store/cakes', new_path: 'cakes' })).page
      .path,
    'cakes'
  );
});

test('an agent makes another page Home', async () => {
  await call(addPage, { name: 'Shop' });
  const { pages } = await call(updatePage, { path: 'shop', make_home: true });
  assert.deepEqual(
    pages.map((page) => [page.name, page.is_home, page.in_menu]),
    [
      ['Shop', true, true],
      [pages[1].name, false, true],
    ]
  );
  assert.equal(pages[0].path, '');
  await fails(
    updatePage,
    { path: pages[1].path, make_home: false },
    'invalid_arguments',
    /always has a Home/
  );
  await fails(
    updatePage,
    { path: pages[1].path, make_home: true, position: 1 },
    'invalid_arguments'
  );
  // And back.
  const again = await call(updatePage, {
    path: pages[1].path,
    make_home: true,
  });
  assert.deepEqual(
    again.pages.map((page) => page.path),
    ['', 'shop']
  );
});

test('an agent sets what a page’s link says when it’s shared', async () => {
  await call(addPage, { name: 'Shop' });
  const { page } = await call(updatePage, {
    path: 'shop',
    share_title: '  Hats by   Sam ',
    share_description: 'Knitted to order.',
  });
  assert.equal(page.share_title, 'Hats by Sam');
  assert.equal(page.share_description, 'Knitted to order.');
  // Only what's sent changes; null clears.
  const cleared = await call(updatePage, {
    path: 'shop',
    share_description: null,
  });
  assert.equal(cleared.page.share_title, 'Hats by Sam');
  assert.equal(cleared.page.share_description, null);
  await fails(
    updatePage,
    { path: 'shop', share_title: 'x'.repeat(71) },
    'invalid_arguments'
  );
  await fails(
    updatePage,
    { share_title: 'Sam' },
    'invalid_arguments',
    /set_sharing/
  );
});

test('a removed page comes back with what was on it, and gives its address up', async () => {
  const { page } = await call(addPage, { name: 'Shop' });
  await call(addSection, {
    path: 'shop',
    type: 'section-heading',
    settings: { title: 'Hats' },
  });
  const gone = await call(removePage, { path: 'shop' });
  assert.equal(gone.pages.length, 1);
  assert.equal(gone.removed_pages[0].page_id, page.page_id);
  await fails(getPage, { path: 'shop' }, 'not_found');
  assert.equal((await call(addPage, { name: 'Shop' })).page.path, 'shop');

  const back = await call(putBackPage, { page_id: page.page_id });
  assert.equal(back.page.path, 'shop-2');
  const read = await call<{ sections: unknown[] }>(getPage, { path: 'shop-2' });
  assert.equal(read.sections.length, 2);
  await fails(putBackPage, { page_id: 'nothing' }, 'not_found');
});

test('the Publish screen says what an agent did to the pages, and a discard undoes it', async () => {
  const added = await call(addPage, { name: 'Shop' });
  assert.deepEqual(await linesNow(), ['Shop page: added']);
  await call(updatePage, { path: 'shop', name: 'Hats', in_menu: true });
  assert.deepEqual(await linesNow(), ['Hats page: added']);
  // Added, then removed: nothing to say.
  await call(removePage, { path: 'shop' });
  assert.deepEqual(await linesNow(), []);
  await call(putBackPage, { page_id: added.page.page_id });
  assert.deepEqual(await linesNow(), ['Hats page: added']);

  // Live, then changed, moved and removed by an agent.
  await call(addPage, { name: 'About' });
  const store = siteStore(db, { workspaceId: mine });
  assert.equal(await store.publish(siteId, 'u1', null), 2);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual(await linesNow(), []);
  await call(updatePage, { path: 'shop', name: 'Caps' });
  await call(updatePage, { path: 'about', position: 1 });
  assert.deepEqual(await linesNow(), [
    'Caps page: changed',
    'Order of pages: site',
  ]);
  await call(removePage, { path: 'about' });
  assert.ok((await linesNow()).includes('A page: removed'));

  const { changes, seen } = await call<{
    seen: string;
    changes: { change_key: string; kind: string; part: string }[];
  }>(listDraftChanges, {});
  assert.ok(changes.some((change) => change.kind === 'page-removed'));
  const renamed = changes.find((change) => change.kind === 'page');
  assert.ok(renamed);
  await call(discardDraftChanges, { seen, change_keys: [renamed.change_key] });
  assert.ok(!(await linesNow()).some((line) => line.startsWith('Caps')));
  const again = await call<{ seen: string }>(listDraftChanges, {});
  await call(discardDraftChanges, { seen: again.seen, all: true });
  assert.deepEqual(await linesNow(), []);
  assert.deepEqual((await names()).slice(1), ['Hats', 'About']);
});

test('only someone who may edit the site changes its pages, and only their own', async () => {
  for (const [tool, input] of [
    [addPage, { name: 'Shop' }],
    [copyPage, {}],
    [updatePage, { name: 'Shop' }],
    [removePage, { path: 'shop' }],
    [putBackPage, { page_id: 'x' }],
  ] as const) {
    await fails(tool, { ...input, site_id: VIEWING }, 'forbidden');
    await fails(tool, { ...input, site_id: OTHERS }, 'not_found');
  }
  assert.equal((await call(listPages, { site_id: VIEWING })).pages.length, 1);
  await fails(listPages, { site_id: OTHERS }, 'not_found');

  // Another site's page can't be put back by its id.
  const { page } = await call(addPage, { name: 'Shop' });
  const first = mine;
  mine = 'f'.repeat(24);
  await newSite(mine, 'mayaother');
  await fails(putBackPage, { page_id: page.page_id }, 'not_found');
  mine = first;
});

test('where more pages aren’t offered, none is added, and the ones there still change', async () => {
  await call(addPage, { name: 'Shop' });
  delete process.env.SITE_PAGES;
  await fails(addPage, { name: 'About' }, 'not_now', /aren’t offered/);
  await fails(copyPage, { path: 'shop' }, 'not_now');
  assert.equal((await call(listPages, {})).can_add, false);
  assert.equal(
    (await call(updatePage, { path: 'shop', name: 'Hats' })).page.name,
    'Hats'
  );
  await call(removePage, { path: 'shop' });
  assert.equal((await names()).length, 1);
});
