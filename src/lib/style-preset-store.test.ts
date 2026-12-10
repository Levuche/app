// Style presets in D1 (#730, migrations/0037): saving one, linking
// sections of the same kind on the same page only, a change reaching the
// sections that follow it but not their own values, names, the limit,
// deleting (sections keep their look) and another workspace's reach. Run
// with `npm test`.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import '../test/load-ui.ts';

const { siteStore } = await import('./db.ts');
const { stylePresetStore } = await import('./style-preset-store.ts');
const { presetKeys, withPreset, MAX_STYLE_PRESETS } =
  await import('./style-presets.ts');

const dir = mkdtempSync(join(tmpdir(), 'levuche-style-presets-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;
const A = 'a'.repeat(24);
const B = 'b'.repeat(24);
let siteId = '';
let otherSiteId = '';
let pageId = '';
const TYPE = 'link-card';
const [ONE, TWO] = presetKeys(TYPE);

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
  const site = await siteStore(db, { workspaceId: A }).create('presets');
  const other = await siteStore(db, { workspaceId: B }).create('others');
  assert.ok(site && other);
  siteId = site.id;
  otherSiteId = other.id;
  const page = await db
    .prepare('SELECT id FROM pages WHERE site_id = ?1 LIMIT 1')
    .bind(siteId)
    .first<{ id: string }>();
  assert.ok(page);
  pageId = page.id;
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const blockProps = async (id: string) =>
  (await siteStore(db, { workspaceId: A }).blocks(pageId)).find(
    (b) => b.id === id
  )?.props;

test('a look saved, followed, changed and deleted', async () => {
  const sites = siteStore(db, { workspaceId: A });
  const presets = stylePresetStore(db, { workspaceId: A });
  const look = { [ONE]: 'a', [TWO]: 'b' };
  const first = await sites.addBlock(pageId, TYPE, { title: 'One', ...look });
  const second = await sites.addBlock(pageId, TYPE, { title: 'Two' });
  const other = await sites.addBlock(pageId, 'text-block', { text: 'Hi' });
  assert.ok(first && second && other);

  const made = await presets.create(
    siteId,
    { name: ' Orange card ', type: TYPE, props: first.props },
    'u1'
  );
  assert.ok(made && typeof made === 'object');
  assert.equal(made.name, 'Orange card');
  assert.deepEqual(made.props, look, 'only the look is kept');
  assert.equal(
    await presets.create(
      siteId,
      { name: 'Orange card', type: TYPE, props: {} },
      'u1'
    ),
    'taken'
  );

  assert.equal(await presets.link(first.id, made.id), true);
  // The second section picks it: its settings are saved with the look.
  await sites.updateBlock(
    second.id,
    withPreset(TYPE, second.props, made.props)
  );
  assert.equal(await presets.link(second.id, made.id), true);
  assert.equal(await presets.link(other.id, made.id), false, 'another kind');
  assert.deepEqual(
    (await presets.list(siteId))[0].sections.sort(),
    [first.id, second.id].sort()
  );

  // The second section sets one look setting its own way.
  await sites.updateBlock(second.id, {
    ...(await blockProps(second.id)),
    [ONE]: 'mine',
  });
  const changed = await presets.update(made.id, { [ONE]: 'A', [TWO]: 'B' });
  assert.ok(changed);
  assert.equal(changed.saved.length, 2);
  assert.ok(changed.saved.every((one) => one.updatedAt));
  assert.deepEqual(await blockProps(first.id), {
    title: 'One',
    [ONE]: 'A',
    [TWO]: 'B',
  });
  assert.deepEqual(await blockProps(second.id), {
    title: 'Two',
    [ONE]: 'mine',
    [TWO]: 'B',
  });

  assert.equal(await presets.rename(made.id, 'Card'), true);
  assert.equal(await presets.remove(made.id), true);
  assert.deepEqual(await presets.list(siteId), []);
  // Each section keeps the look it had.
  assert.deepEqual(await blockProps(first.id), {
    title: 'One',
    [ONE]: 'A',
    [TWO]: 'B',
  });
});

test('another workspace can’t see, link or change a preset', async () => {
  const presets = stylePresetStore(db, { workspaceId: A });
  const theirs = stylePresetStore(db, { workspaceId: B });
  const made = await presets.create(
    siteId,
    { name: 'Mine', type: TYPE, props: {} },
    'u1'
  );
  assert.ok(made && typeof made === 'object');
  assert.deepEqual(await theirs.list(siteId), []);
  assert.equal(await theirs.get(made.id), null);
  assert.equal(await theirs.update(made.id, {}), null);
  assert.equal(await theirs.rename(made.id, 'Theirs'), false);
  assert.equal(await theirs.remove(made.id), false);
  assert.equal(
    await theirs.create(siteId, { name: 'X', type: TYPE, props: {} }, 'u2'),
    null
  );
  // A section on another page can't follow this page's preset.
  const page = await db
    .prepare('SELECT id FROM pages WHERE site_id = ?1 LIMIT 1')
    .bind(otherSiteId)
    .first<{ id: string }>();
  const block = await siteStore(db, { workspaceId: B }).addBlock(
    page!.id,
    TYPE,
    {}
  );
  assert.equal(await theirs.link(block!.id, made.id), false);
  await presets.remove(made.id);
});

test('a page holds up to MAX_STYLE_PRESETS presets', async () => {
  const presets = stylePresetStore(db, { workspaceId: A });
  for (let i = 0; i < MAX_STYLE_PRESETS; i += 1)
    assert.equal(
      typeof (await presets.create(
        siteId,
        { name: `P${i}`, type: TYPE, props: {} },
        'u1'
      )),
      'object'
    );
  assert.equal(
    await presets.create(
      siteId,
      { name: 'One more', type: TYPE, props: {} },
      'u1'
    ),
    'full'
  );
});
