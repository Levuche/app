// The design and page-settings tools (design-tools.ts), against a local D1
// with the real migrations: the Design tab's choices only, strict checks,
// pictures only from the site, never another creator's site, and every
// change listed for the Publish screen. Run with `npm test`.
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

const { designTools, getDesign, setDesign, setPageLayout, setSharing } =
  await import('./design-tools.ts');
const { readDesign } = await import('../design.ts');
const { fileUrl } = await import('../files.ts');
const { appUrl } = await import('../site.ts');

const dir = mkdtempSync(join(tmpdir(), 'levuche-design-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

const MINE = 'a'.repeat(24);
const OTHERS = 'b'.repeat(24);
const VIEWING = 'd'.repeat(24);
const KEPT = '0f8d6c1e-5b0a-4c55-9a3e-2b7f1d9c4e10';
const NOT_KEPT = '1f8d6c1e-5b0a-4c55-9a3e-2b7f1d9c4e10';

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
  await siteStore(db, { workspaceId: OTHERS }).create('notmaya');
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

type Tool = { execute: (input: never, ctx: never) => unknown };

const call = async <T>(tool: Tool, input: unknown) =>
  (await tool.execute(input as never, ctx())) as T;

async function fails(tool: Tool, input: unknown, code: string) {
  await assert.rejects(
    async () => tool.execute(input as never, ctx()),
    (error: unknown) => error instanceof McpToolError && error.code === code
  );
}

type Design = {
  look: string | null;
  scheme: string;
  font: string | null;
  colours: Record<string, unknown>;
  background: string | null;
  picture?: string;
  glow_corner?: string;
  background_layers?: Record<string, unknown>[];
};

const store = () => siteStore(db, { workspaceId: MINE });

test('get_design reads the design, layouts, sharing and every choice', async () => {
  const answer = await call<{
    design: Design;
    pages: { path: string; layout: string }[];
    sharing: { title: string | null; tag_links: boolean };
    choices: { looks: { look: string }[]; fonts: { font: string }[] };
  }>(getDesign, { site_id: MINE });
  assert.equal(answer.pages[0].path, '');
  assert.ok(['beside', 'column'].includes(answer.pages[0].layout));
  assert.equal(answer.sharing.title, null);
  assert.ok(answer.choices.looks.some((one) => one.look === 'night'));
  assert.deepEqual(
    answer.choices.fonts.map((one) => one.font),
    [
      'plain',
      'rounded',
      'book',
      'code',
      'heavy-plain',
      'book-plain',
      'rounded-plain',
      'code-plain',
    ]
  );
});

test('set_design changes the look, colours, font and background as the tab does', async () => {
  const { design } = await call<{ design: Design }>(setDesign, {
    site_id: MINE,
    look: 'soft',
    buttons_and_links: '#7b2ff7',
    font: 'book',
    background: 'glow',
    glow_corner: 'top-right',
  });
  assert.equal(design.look, 'soft');
  assert.equal(design.font, 'book');
  assert.equal(design.background, 'glow');
  assert.equal(design.glow_corner, 'top-right');
  assert.equal(
    (design.colours as { buttons_and_links: string }).buttons_and_links,
    '#7b2ff7'
  );
  const site = await store().current();
  assert.ok(site);
  const saved = readDesign(await store().theme(site.id));
  assert.equal(saved.look, 'soft');

  // A light colour is kept as picked, with the shades the page uses (#247).
  const yellow = await call<{ design: Design }>(setDesign, {
    site_id: MINE,
    buttons_and_links: '#fde047',
  });
  const shown = yellow.design.colours as Record<string, string>;
  assert.equal(shown.buttons_and_links, '#fde047');
  assert.match(shown.buttons_shown_as, /^#[0-9a-f]{6}$/);
  assert.notEqual(shown.buttons_shown_as, '#fde047');
  assert.match(shown.links_shown_as, /^#[0-9a-f]{6}$/);
  await call(setDesign, { site_id: MINE, buttons_and_links: '#7b2ff7' });

  // Device's own light or dark: each version has its colours.
  const auto = await call<{ design: Design }>(setDesign, {
    site_id: MINE,
    scheme: 'auto',
    page: '#101018',
    version: 'dark',
  });
  assert.equal(auto.design.scheme, 'auto');
  assert.equal(
    (auto.design.colours as { dark: { page: string } }).dark.page,
    '#101018'
  );

  // The look's colours back.
  const back = await call<{ design: Design & { own_colours: boolean } }>(
    setDesign,
    { site_id: MINE, own_colours: false }
  );
  assert.equal(back.design.own_colours, false);
});

test("set_design refuses what the Design tab doesn't offer, and saves nothing", async () => {
  const site = await store().current();
  assert.ok(site);
  const before = await store().theme(site.id);
  for (const input of [
    { site_id: MINE, look: 'neon' },
    { site_id: MINE, font: 'Comic Sans' },
    { site_id: MINE, buttons_and_links: 'red; background: url(x)' },
    { site_id: MINE, background: 'stripes' },
    { site_id: MINE, background: 'plain', glow_corner: 'top' },
    { site_id: MINE, gradient_angle: 45, background: 'gradient' },
    { site_id: MINE, scheme: 'light', version: 'dark', page: '#ffffff' },
    { site_id: MINE, own_colours: true },
    { site_id: MINE, background: 'picture' },
    { site_id: MINE, colour: '#000000' },
  ])
    await fails(setDesign, input, 'invalid_arguments');
  assert.deepEqual(await store().theme(site.id), before);
});

test('a background picture must be one the site has', async () => {
  await fails(
    setDesign,
    {
      site_id: MINE,
      background: 'picture',
      picture: fileUrl(appUrl, NOT_KEPT),
    },
    'invalid_arguments'
  );
  await fails(
    setDesign,
    {
      site_id: MINE,
      background: 'picture',
      picture: 'https://tracker.example/pixel.png',
    },
    'invalid_arguments'
  );
  const { design } = await call<{ design: Design }>(setDesign, {
    site_id: MINE,
    background: 'picture',
    picture: fileUrl(appUrl, KEPT),
    picture_cover: 'strong',
  });
  assert.equal(design.background, 'picture');
  assert.equal(design.picture, fileUrl(appUrl, KEPT));
});

test('set_design takes a list of layers, with only the site’s own pictures (C10)', async () => {
  // The schema as JSON, to look into without typing every level.
  const schema = JSON.parse(JSON.stringify(setDesign.inputSchema)).properties;
  assert.ok(schema.background.enum.includes('layers'));
  assert.equal(schema.background_layers.type, 'array');
  assert.equal(schema.background_layers.maxItems, 6);
  assert.ok(
    schema.background_layers.items.properties.corner.enum.includes('center')
  );

  const layers = [
    { type: 'pattern', pattern: 'dots', color: 'text', opacity: 10 },
    {
      type: 'glow',
      ownColor: '#f4a582',
      corner: 'top-end',
      size: 120,
      strength: 20,
    },
  ];
  await fails(
    setDesign,
    { site_id: MINE, background: 'layers' },
    'invalid_arguments'
  );
  await fails(
    setDesign,
    { site_id: MINE, background: 'dots', background_layers: layers },
    'invalid_arguments'
  );
  await fails(
    setDesign,
    { site_id: MINE, background: 'layers', background_layers: [] },
    'invalid_arguments'
  );
  await fails(
    setDesign,
    {
      site_id: MINE,
      background: 'layers',
      background_layers: [{ type: 'nothing' }],
    },
    'invalid_arguments'
  );
  await fails(
    setDesign,
    {
      site_id: MINE,
      background: 'layers',
      background_layers: [
        ...layers,
        { type: 'image', src: fileUrl(appUrl, NOT_KEPT), dim: 80 },
      ],
    },
    'invalid_arguments'
  );

  const { design } = await call<{ design: Design }>(setDesign, {
    site_id: MINE,
    background: 'layers',
    background_layers: [
      ...layers,
      { type: 'image', src: fileUrl(appUrl, KEPT), dim: 80 },
    ],
  });
  assert.equal(design.background, 'layers');
  assert.deepEqual(
    design.background_layers?.map((one) => one.type),
    ['pattern', 'glow', 'image']
  );
  assert.equal(design.background_layers?.[1]?.ownColor, '#f4a582');
  assert.equal(design.background_layers?.[1]?.corner, 'top-end');
  const site = await store().current();
  assert.ok(site);
  const saved = readDesign(await store().theme(site.id));
  assert.equal(saved.background?.type, 'layers');

  // The ready-made dots and a glow reads as itself; plain clears the list.
  const preset = await call<{ design: Design }>(setDesign, {
    site_id: MINE,
    background: 'dots-glow',
  });
  assert.equal(preset.design.background, 'dots-glow');
  const plain = await call<{ design: Design }>(setDesign, {
    site_id: MINE,
    background: 'plain',
  });
  assert.equal(plain.design.background, 'plain');
  assert.equal(plain.design.background_layers, undefined);
});

test('set_page_layout and set_sharing change the draft', async () => {
  const layout = await call<{ page: { layout: string } }>(setPageLayout, {
    site_id: MINE,
    layout: 'column',
  });
  assert.equal(layout.page.layout, 'column');
  await fails(
    setPageLayout,
    { site_id: MINE, layout: 'grid' },
    'invalid_arguments'
  );
  await fails(
    setPageLayout,
    { site_id: MINE, path: 'nowhere', layout: 'beside' },
    'not_found'
  );

  const sharing = await call<{
    sharing: { title: string | null; description: string | null };
  }>(setSharing, {
    site_id: MINE,
    title: '  Maya   makes pots ',
    description: 'Hand-thrown pots from Leeds.',
    tag_links: true,
  });
  assert.equal(sharing.sharing.title, 'Maya makes pots');
  const read = await call<{
    sharing: { title: string; tag_links: boolean };
    pages: { layout: string }[];
  }>(getDesign, { site_id: MINE });
  assert.equal(read.sharing.title, 'Maya makes pots');
  assert.equal(read.sharing.tag_links, true);
  assert.equal(read.pages[0].layout, 'column');

  // null goes back to the profile's words; too long is refused.
  const cleared = await call<{ sharing: { title: string | null } }>(
    setSharing,
    { site_id: MINE, title: null }
  );
  assert.equal(cleared.sharing.title, null);
  await fails(
    setSharing,
    { site_id: MINE, title: 'x'.repeat(71) },
    'invalid_arguments'
  );
  await fails(setSharing, { site_id: MINE }, 'invalid_arguments');
});

test("a creator who can only view a site, or isn't in it, can't change it", async () => {
  await fails(setDesign, { site_id: VIEWING, look: 'bold' }, 'forbidden');
  await fails(setDesign, { site_id: OTHERS, look: 'bold' }, 'not_found');
  await fails(
    setPageLayout,
    { site_id: VIEWING, layout: 'column' },
    'forbidden'
  );
  await fails(setSharing, { site_id: VIEWING, title: 'Hi' }, 'forbidden');
  await fails(getDesign, { site_id: OTHERS }, 'not_found');
});

test('the tools that change need sites:edit; get_design reads', () => {
  for (const tool of designTools) {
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
});

test('the Publish screen lists the design, layout and sharing an agent changed', async () => {
  const { agentChangeLines } = await import('../publish.ts');
  const site = await store().current();
  assert.ok(site);
  const since = new Date().toISOString();
  await new Promise((done) => setTimeout(done, 5));

  await call(setDesign, { site_id: MINE, look: 'night' });
  await call(setDesign, { site_id: MINE, look: 'night' }); // no change
  await call(setPageLayout, { site_id: MINE, layout: 'beside' });
  await call(setSharing, { site_id: MINE, description: 'Pots.' });

  const changes = await store().agentChanges(site.id, since);
  assert.deepEqual(
    changes.map((c) => c.action),
    ['design', 'layout', 'sharing']
  );
  const draft = await store().draft(site.id);
  assert.ok(draft);
  assert.deepEqual(
    agentChangeLines(changes, draft).map((l) => [l.label, l.what]),
    [
      ['Design', 'site'],
      ['Home', 'layout'],
      ['Search and sharing, and link tagging', 'site'],
    ]
  );
});
