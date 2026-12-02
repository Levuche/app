// The section tools an AI agent changes a draft with (draft-tools.ts),
// against a local D1 with the real migrations: strict checks on what's
// sent, pictures only from the site, never another creator's sections, and
// no overwriting a change the creator just made. Run with `npm test`.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { IWorkspace, ScopedActions } from '@buildbase/sdk';
import { McpToolError } from '@buildbase/sdk/mcp';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import '../../test/load-ui.ts';
import { siteStore } from '../db.ts';

const {
  addSection,
  draftTools,
  getSectionCatalog,
  getSectionSchema,
  listSections,
  removeSection,
  reorderSections,
  updateSection,
} = await import('./draft-tools.ts');
const { OFFERED_BLOCKS } = await import('../blocks.ts');
const { setSellingAllowed } = await import('../selling/switches.ts');
const { fileUrl } = await import('../files.ts');
const { appUrl } = await import('../site.ts');

const dir = mkdtempSync(join(tmpdir(), 'levuche-draft-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

const MINE = 'a'.repeat(24);
const OTHERS = 'b'.repeat(24);
const VIEWING = 'd'.repeat(24);
const KEPT = '0f8d6c1e-5b0a-4c55-9a3e-2b7f1d9c4e10';
const NOT_KEPT = '1f8d6c1e-5b0a-4c55-9a3e-2b7f1d9c4e10';
let othersSection = '';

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
  const mine = await siteStore(db, { workspaceId: MINE }).create('maya');
  assert.ok(mine);
  await db
    .prepare(
      `INSERT INTO files (id, site_id, type, bytes, width, height, uploaded_by)
       VALUES (?1, ?2, 'image/png', 10, 1, 1, 'u1')`
    )
    .bind(KEPT, mine.id)
    .run();
  await siteStore(db, { workspaceId: VIEWING }).create('mayaviews');
  const others = siteStore(db, { workspaceId: OTHERS });
  const site = await others.create('notmaya');
  assert.ok(site);
  const [home] = await others.pages(site.id);
  const block = await others.addBlock(home.id, 'text-block', { text: 'Hi' });
  assert.ok(block);
  othersSection = block.id;
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

/** Buildbase as a creator who edits MINE, only views VIEWING, not OTHERS. */
const workspace = {
  list: async () => [MINE, VIEWING].map((id) => ({ _id: id, name: id })),
  get: async (id: string) => {
    if (id === OTHERS)
      throw Object.assign(new Error('forbidden'), { status: 403 });
    return { _id: id, name: id } as IWorkspace;
  },
  permissions: async (id: string) => ({
    role: id === OTHERS ? null : id === VIEWING ? 'viewer' : 'editor',
    isOwner: false,
    permissions: id === MINE ? ['app:site:edit'] : [],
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

type Section = {
  section_id: string;
  type: string;
  position: number;
  settings: Record<string, unknown>;
  still_needs: string[];
};

const call = async <T>(
  tool: { execute: (input: never, ctx: never) => unknown },
  input: unknown
) => (await tool.execute(input as never, ctx())) as T;

/** The error a call fails with, by code. */
async function fails(
  tool: { execute: (input: never, ctx: never) => unknown },
  input: unknown,
  code: string
) {
  await assert.rejects(
    async () => tool.execute(input as never, ctx()),
    (error: unknown) =>
      error instanceof McpToolError &&
      error.code === code &&
      // Answers name the problem, never another site's content.
      !error.message.includes('Hi')
  );
}

const homeIds = async () => {
  const store = siteStore(db, { workspaceId: MINE });
  const site = await store.current();
  assert.ok(site);
  const [home] = await store.pages(site.id);
  return (await store.blocks(home.id)).map((b) => b.id);
};

test('list_sections offers every section the editor saves, by name', async () => {
  const { sections } = await call<{
    sections: { type: string; name: string; on_live_page?: string }[];
  }>(listSections, {});
  assert.deepEqual(
    sections.map((s) => s.type),
    [...OFFERED_BLOCKS]
  );
  assert.ok(sections.every((s) => s.name));
  assert.ok(sections.find((s) => s.type === 'youtube-video')?.on_live_page);
});

test('with a site_id, list_sections and the catalog add the selling sections of a page in the pilot', async () => {
  const site = await siteStore(db, { workspaceId: MINE }).current();
  assert.ok(site);
  type Answer = { selling_sections?: { type: string; can_add: boolean }[] };
  const was = process.env.SELLING;
  try {
    // Out of the pilot, or no site_id: nothing about selling.
    process.env.SELLING = 'on';
    assert.equal(
      (await call<Answer>(listSections, { site_id: site.id })).selling_sections,
      undefined
    );
    assert.ok(await setSellingAllowed(db, site.id, true, 'staff-test'));
    assert.equal(
      (await call<Answer>(listSections, {})).selling_sections,
      undefined
    );

    // In the pilot: listed, and never addable yet.
    for (const tool of [listSections, getSectionCatalog]) {
      const answer: Answer = await call<Answer>(tool, { site_id: site.id });
      assert.deepEqual(answer.selling_sections, [
        {
          type: 'featured-pack',
          name: 'Featured product',
          shows: 'The main thing you sell, big, with a Buy button',
          can_add: false,
          note: 'Putting things on sale comes next: this section can’t be added yet.',
        },
      ]);
    }

    // A deploy not built for selling shows none, pilot or not.
    delete process.env.SELLING;
    assert.equal(
      (await call<Answer>(listSections, { site_id: site.id })).selling_sections,
      undefined
    );
  } finally {
    if (was === undefined) delete process.env.SELLING;
    else process.env.SELLING = was;
    await setSellingAllowed(db, site.id, false, 'staff-test');
  }
});

test('get_section_schema gives a closed schema with required settings', async () => {
  const { settings } = await call<{
    settings: {
      required?: string[];
      additionalProperties: boolean;
      properties: Record<string, { description?: string }>;
    };
  }>(getSectionSchema, { type: 'site-image' });
  assert.equal(settings.additionalProperties, false);
  assert.deepEqual(settings.required, ['src', 'alt']);
  assert.match(settings.properties.src.description ?? '', /\/files\//);
  assert.ok(settings.properties.tone, 'the look is there too');
  await fails(getSectionSchema, { type: 'script-tag' }, 'invalid_arguments');
});

test('get_section_catalog gives every section with the settings get_section_schema gives', async () => {
  const { sections } = await call<{
    sections: { type: string; name: string; settings: unknown }[];
  }>(getSectionCatalog, {});
  assert.deepEqual(
    sections.map((s) => s.type),
    [...OFFERED_BLOCKS]
  );
  for (const section of sections) {
    const one = await call<{ name: string; settings: unknown }>(
      getSectionSchema,
      { type: section.type }
    );
    assert.equal(section.name, one.name);
    assert.deepEqual(section.settings, one.settings, section.type);
  }
  await fails(getSectionCatalog, { type: 'site-image' }, 'invalid_arguments');
});

test('add_section adds, says what it still needs, and goes where asked', async () => {
  const first = await call<{ section: Section }>(addSection, {
    site_id: MINE,
    type: 'section-heading',
    settings: { title: 'Hello' },
  });
  assert.deepEqual(first.section.still_needs, []);
  assert.equal(first.section.settings.title, 'Hello');

  const empty = await call<{ section: Section }>(addSection, {
    site_id: MINE,
    type: 'link-list',
    position: 0,
  });
  assert.deepEqual(empty.section.still_needs, ['Links']);
  assert.equal(empty.section.position, 0);
  assert.equal((await homeIds())[0], empty.section.section_id);
});

test("add_section refuses what doesn't fit, and saves nothing", async () => {
  const count = (await homeIds()).length;
  for (const settings of [
    { titel: 'typo' },
    { title: 'Hi', titleCase: 'shouting' },
    { title: 42 },
  ])
    await fails(
      addSection,
      { site_id: MINE, type: 'section-heading', settings },
      'invalid_settings'
    );
  await fails(
    addSection,
    {
      site_id: MINE,
      type: 'link-list',
      settings: { links: [{ label: 'Bad', href: 'javascript:alert(1)' }] },
    },
    'invalid_settings'
  );
  await fails(
    addSection,
    { site_id: MINE, type: 'section-heading', position: -1 },
    'invalid_arguments'
  );
  assert.equal((await homeIds()).length, count);
});

test('pictures must be ones the site already has', async () => {
  await fails(
    addSection,
    {
      site_id: MINE,
      type: 'site-image',
      settings: { src: 'https://tracker.example/pixel.png', alt: 'A pixel' },
    },
    'invalid_settings'
  );
  await fails(
    addSection,
    {
      site_id: MINE,
      type: 'site-image',
      settings: { src: fileUrl(appUrl, NOT_KEPT), alt: 'Gone' },
    },
    'invalid_settings'
  );
  const { section } = await call<{ section: Section }>(addSection, {
    site_id: MINE,
    type: 'site-image',
    settings: { src: fileUrl(appUrl, KEPT), alt: 'Maya on stage' },
  });
  assert.deepEqual(section.still_needs, []);
});

test('update_section changes only what it sends, and null empties', async () => {
  const { section } = await call<{ section: Section }>(addSection, {
    site_id: MINE,
    type: 'section-heading',
    settings: { title: 'Before', detail: 'Some words' },
  });
  const changed = await call<{ section: Section }>(updateSection, {
    site_id: MINE,
    section_id: section.section_id,
    settings: { title: 'After', detail: null },
  });
  assert.equal(changed.section.settings.title, 'After');
  assert.equal('detail' in changed.section.settings, false);

  await fails(
    updateSection,
    {
      site_id: MINE,
      section_id: section.section_id,
      settings: { nope: null },
    },
    'invalid_settings'
  );
  await fails(
    updateSection,
    { site_id: MINE, section_id: othersSection, settings: { text: 'Mine' } },
    'not_found'
  );
});

test("an editor save over a version it didn't see is refused", async () => {
  const store = siteStore(db, { workspaceId: MINE });
  const [id] = await homeIds();
  const page = await store.blockPage(id);
  assert.ok(page);
  const seen = (await store.blocks(page)).find((b) => b.id === id);
  assert.ok(seen);
  const agent = await store.updateBlockIf(id, { links: [] }, seen.updatedAt);
  assert.equal(agent.ok, true);
  assert.deepEqual(
    await store.updateBlockIf(id, { links: [] }, seen.updatedAt),
    { ok: false, reason: 'changed' }
  );
  assert.deepEqual(await store.updateBlockIf('gone', {}, seen.updatedAt), {
    ok: false,
    reason: 'gone',
  });
});

test('reorder_sections takes every section once, and remove_section removes', async () => {
  const ids = await homeIds();
  await fails(
    reorderSections,
    { site_id: MINE, section_ids: ids.slice(1) },
    'invalid_arguments'
  );
  await fails(
    reorderSections,
    { site_id: MINE, section_ids: [...ids.slice(1), othersSection] },
    'invalid_arguments'
  );
  const reversed = [...ids].reverse();
  await call(reorderSections, { site_id: MINE, section_ids: reversed });
  assert.deepEqual(await homeIds(), reversed);

  await call(removeSection, { site_id: MINE, section_id: reversed[0] });
  assert.deepEqual(await homeIds(), reversed.slice(1));
  await fails(
    removeSection,
    { site_id: MINE, section_id: reversed[0] },
    'not_found'
  );
  await fails(
    removeSection,
    { site_id: MINE, section_id: othersSection },
    'not_found'
  );
});

test("a creator who can only view a site, or isn't in it, can't change it", async () => {
  await fails(
    addSection,
    { site_id: VIEWING, type: 'section-heading' },
    'forbidden'
  );
  await fails(
    addSection,
    { site_id: OTHERS, type: 'section-heading' },
    'not_found'
  );
});

test('the tools that change a draft need sites:edit; the others read', () => {
  for (const tool of draftTools) {
    const reads = tool.annotations?.readOnlyHint === true;
    assert.deepEqual(tool.requiredScopes, [
      reads ? 'sites:read' : 'sites:edit',
    ]);
    assert.equal(
      (tool.inputSchema as { additionalProperties?: boolean })
        .additionalProperties,
      false
    );
  }
  assert.equal(removeSection.annotations?.destructiveHint, true);
});

test('the Publish sheet lists what agents changed, as it comes to now', async () => {
  const { agentChangeLines } = await import('../publish.ts');
  const store = siteStore(db, { workspaceId: MINE });
  const site = await store.current();
  assert.ok(site);
  const since = new Date().toISOString();
  // Different from the last change before: changed_at has milliseconds.
  await new Promise((done) => setTimeout(done, 5));

  const { section: kept } = await call<{ section: Section }>(addSection, {
    site_id: MINE,
    type: 'link-list',
    settings: { links: [{ label: 'Shop', href: 'https://shop.example/maya' }] },
  });
  await call(updateSection, {
    site_id: MINE,
    section_id: kept.section_id,
    settings: { links: [{ label: 'Shop', href: 'https://shop.example/new' }] },
  });
  const { section: brief } = await call<{ section: Section }>(addSection, {
    site_id: MINE,
    type: 'section-heading',
    settings: { title: 'Gone soon' },
  });
  await call(removeSection, { site_id: MINE, section_id: brief.section_id });

  const changes = await store.agentChanges(site.id, since);
  assert.deepEqual(
    changes.map((c) => c.action),
    ['added', 'changed', 'added', 'removed']
  );
  assert.ok(changes.every((c) => c.clientId === 'c1'));
  // Another creator's store sees none of them.
  const others = siteStore(db, { workspaceId: OTHERS });
  assert.deepEqual(await others.agentChanges(site.id, null), []);

  const draft = await store.draft(site.id);
  assert.ok(draft);
  const lines = agentChangeLines(changes, draft);
  assert.deepEqual(
    lines.map((l) => [l.blockId, l.what, l.links]),
    [[kept.section_id, 'added', ['https://shop.example/new']]]
  );
});

test('publish_site hands publishing to the creator and changes nothing', async () => {
  const { publishSite } = await import('./publish-tool.ts');
  const store = siteStore(db, { workspaceId: MINE });
  const before = await store.current();
  assert.ok(before);
  const answer = await call<{
    publish_url: string;
    has_unpublished_changes: boolean;
    needs_fixing: { section_id: string | null; problems: string[] }[];
  }>(publishSite, { site_id: MINE });
  assert.equal(answer.publish_url, `${appUrl}/sites/${MINE}/publish`);
  assert.equal(answer.has_unpublished_changes, true);
  assert.ok(Array.isArray(answer.needs_fixing));
  const after = await store.current();
  assert.equal(after?.status, before.status);
  assert.equal(after?.liveVersion, before.liveVersion);
  assert.deepEqual(publishSite.requiredScopes, ['sites:edit']);
  await fails(publishSite, { site_id: VIEWING }, 'forbidden');
  await fails(publishSite, { site_id: OTHERS }, 'not_found');
});
