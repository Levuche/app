// The design and page-settings tools (design-tools.ts), against a local D1
// with the real migrations: the Design tab's choices only, strict checks,
// pictures only from the site, never another creator's site, and every
// change listed for the Publish screen. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { IWorkspace, ScopedActions } from '@buildbase/sdk';
import { McpToolError } from '@buildbase/sdk/mcp';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import '../../test/load-ui.ts';
import { siteStore } from '../db.ts';
import { migratedD1 } from '../../test/d1.ts';

const {
  arrangeSections,
  checkCustomCss,
  designTools,
  getDesign,
  listFontsTool,
  setDesign,
  removeFont,
  setPageLayout,
  setSharing,
  uploadFont,
} = await import('./design-tools.ts');
const { addSection, getSectionSchema, removeSection, updateSection } =
  await import('./draft-tools.ts');
const { ChangedMeanwhile, overLatest } = await import('./over-latest.ts');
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
  migratedD1(dir);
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
    permissions: id === MINE ? ['app:site:edit', 'app:site:publish'] : [],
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
  picture_fade?: string;
  picture_blur?: string;
  glow_corner?: string;
  background_drift?: string;
  drift_speed?: string | null;
  sizing: Record<string, number | null>;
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
    background_drift: 'up',
    drift_speed: 'slower',
  });
  assert.equal(design.look, 'soft');
  assert.equal(design.background_drift, 'up');
  assert.equal(design.drift_speed, 'slower');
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

test('set_design sets how sections appear and the hover, and a new look keeps the entrance', async () => {
  const set = await call<{
    design: Design & { entrance: string; hover: string };
  }>(setDesign, { site_id: MINE, entrance: 'stagger', hover: 'glow' });
  assert.equal(set.design.entrance, 'stagger');
  assert.equal(set.design.hover, 'glow');
  const site = await store().current();
  assert.ok(site);
  const saved = readDesign(await store().theme(site.id));
  assert.equal(saved.entrance, 'stagger');
  assert.equal(saved.hover, 'glow');

  // A new look brings its own hover, and the entrance stays.
  const looked = await call<{
    design: Design & { entrance: string; hover: string };
  }>(setDesign, { site_id: MINE, look: 'clean' });
  assert.equal(looked.design.entrance, 'stagger');
  assert.equal(looked.design.hover, 'lift');

  // None takes the entrance off the saved theme.
  const still = await call<{ design: Design & { entrance: string } }>(
    setDesign,
    { site_id: MINE, entrance: 'none' }
  );
  assert.equal(still.design.entrance, 'none');
  assert.equal(readDesign(await store().theme(site.id)).entrance, undefined);

  const { choices } = await call<{
    choices: { entrances: { entrance: string }[]; hovers: { hover: string }[] };
  }>(getDesign, { site_id: MINE });
  assert.deepEqual(
    choices.entrances.map((one) => one.entrance),
    ['none', 'fade', 'rise', 'stagger']
  );
  assert.deepEqual(
    choices.hovers.map((one) => one.hover),
    ['lift', 'tint', 'zoom', 'glow', 'none']
  );
});

test('set_design sets when sections appear, kept across looks and left out at its default (#766)', async () => {
  const site = await store().current();
  assert.ok(site);
  const set = await call<{ design: Design & { entrance_when: string } }>(
    setDesign,
    { site_id: MINE, entrance: 'rise', entrance_when: 'scroll' }
  );
  assert.equal(set.design.entrance_when, 'scroll');
  assert.equal(readDesign(await store().theme(site.id)).entranceWhen, 'scroll');
  const looked = await call<{ design: Design & { entrance_when: string } }>(
    setDesign,
    { site_id: MINE, look: 'soft' }
  );
  assert.equal(looked.design.entrance_when, 'scroll');
  const back = await call<{ design: Design & { entrance_when: string } }>(
    setDesign,
    { site_id: MINE, entrance_when: 'open' }
  );
  assert.equal(back.design.entrance_when, 'open');
  assert.equal(
    'entranceWhen' in readDesign(await store().theme(site.id)),
    false
  );

  const { choices } = await call<{
    choices: { motion: { field: string; options: { value: string }[] }[] };
  }>(getDesign, { site_id: MINE });
  const when = choices.motion.find((one) => one.field === 'entrance_when');
  assert.deepEqual(
    when?.options.map((one) => one.value),
    ['open', 'scroll']
  );
});

test('set_design sets what a tap does, kept across looks and left out at its default (#767)', async () => {
  const site = await store().current();
  assert.ok(site);
  const set = await call<{ design: Design & { tap: string } }>(setDesign, {
    site_id: MINE,
    tap: 'press',
  });
  assert.equal(set.design.tap, 'press');
  assert.equal(readDesign(await store().theme(site.id)).tap, 'press');
  const looked = await call<{ design: Design & { tap: string } }>(setDesign, {
    site_id: MINE,
    look: 'soft',
  });
  assert.equal(looked.design.tap, 'press');
  const back = await call<{ design: Design & { tap: string } }>(setDesign, {
    site_id: MINE,
    tap: 'auto',
  });
  assert.equal(back.design.tap, 'auto');
  assert.equal('tap' in readDesign(await store().theme(site.id)), false);

  const { choices } = await call<{
    choices: { motion: { field: string; options: { value: string }[] }[] };
  }>(getDesign, { site_id: MINE });
  const tap = choices.motion.find((one) => one.field === 'tap');
  assert.deepEqual(
    tap?.options.map((one) => one.value),
    ['auto', 'press', 'none']
  );
});

test('set_design turns Catch the eye off for the page, left out when on (#785)', async () => {
  const site = await store().current();
  assert.ok(site);
  const off = await call<{ design: Design & { attention: string } }>(
    setDesign,
    { site_id: MINE, attention: 'off' }
  );
  assert.equal(off.design.attention, 'off');
  assert.equal(readDesign(await store().theme(site.id)).attention, 'off');
  const on = await call<{ design: Design & { attention: string } }>(setDesign, {
    site_id: MINE,
    attention: 'on',
  });
  assert.equal(on.design.attention, 'on');
  assert.equal('attention' in readDesign(await store().theme(site.id)), false);
  await fails(
    setDesign,
    { site_id: MINE, attention: 'loud' },
    'invalid_arguments'
  );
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
    { site_id: MINE, background: 'stars', background_drift: 'up' },
    { site_id: MINE, background: 'grain', background_drift: 'sideways' },
    { site_id: MINE, gradient_angle: 45, background: 'gradient' },
    { site_id: MINE, scheme: 'light', version: 'dark', page: '#ffffff' },
    { site_id: MINE, own_colours: true },
    { site_id: MINE, background: 'picture' },
    { site_id: MINE, colour: '#000000' },
    { site_id: MINE, page_width: 200 },
    { site_id: MINE, page_width: 2000 },
    { site_id: MINE, page_width: '488' },
    { site_id: MINE, section_gap: 12.5 },
    { site_id: MINE, card_corners: -1 },
    { site_id: MINE, button_corners: 49 },
    { site_id: MINE, entrance: 'spin' },
    { site_id: MINE, hover: 'shake' },
    { site_id: MINE, entrance_when: 'later' },
    { site_id: MINE, tap: 'wobble' },
  ])
    await fails(setDesign, input, 'invalid_arguments');
  assert.deepEqual(await store().theme(site.id), before);
});

test('set_design sets the page width, gaps and exact corners, and null resets them', async () => {
  const sized = await call<{ design: Design }>(setDesign, {
    site_id: MINE,
    page_width: 488,
    section_gap: 12,
    card_corners: 22,
    button_corners: 10,
  });
  assert.deepEqual(sized.design.sizing, {
    page_width: 488,
    section_gap: 12,
    card_corners: 22,
    button_corners: 10,
  });
  const site = await store().current();
  assert.ok(site);
  const saved = readDesign(await store().theme(site.id));
  assert.equal(saved.width, 488);
  assert.equal(saved.radius, 22);

  // A new look keeps width and gaps; exact corners sent with it win.
  const looked = await call<{ design: Design }>(setDesign, {
    site_id: MINE,
    look: 'night',
    card_corners: 8,
  });
  assert.deepEqual(looked.design.sizing, {
    page_width: 488,
    section_gap: 12,
    card_corners: 8,
    button_corners: null,
  });

  const read = await call<{
    design: Design;
    choices: { sizing: Record<string, { min: number; max: number }> };
  }>(getDesign, { site_id: MINE });
  assert.equal(read.design.sizing.page_width, 488);
  assert.deepEqual(read.choices.sizing.page_width, {
    ...read.choices.sizing.page_width,
    min: 320,
    max: 1440,
  });

  const back = await call<{ design: Design }>(setDesign, {
    site_id: MINE,
    page_width: null,
    section_gap: null,
    card_corners: null,
  });
  assert.deepEqual(back.design.sizing, {
    page_width: null,
    section_gap: null,
    card_corners: null,
    button_corners: null,
  });
  await call(setDesign, { site_id: MINE, look: 'soft' });
});

test('set_design sets the site’s custom style, refuses an unsafe one and null takes it off', async () => {
  const css = 'h2 { letter-spacing: -0.02em }\n.card { border-radius: 22px }';
  const set = await call<{ design: Design & { custom_css: string | null } }>(
    setDesign,
    { site_id: MINE, custom_css: css }
  );
  assert.equal(set.design.custom_css, css);
  const site = await store().current();
  assert.ok(site);
  assert.equal(readDesign(await store().theme(site.id)).customCss, css);

  // Kept across a new look, and read back with its rules.
  await call(setDesign, { site_id: MINE, look: 'night' });
  const read = await call<{
    design: { custom_css: string | null };
    choices: { custom_css: { max_length: number; shows: string } };
  }>(getDesign, { site_id: MINE });
  assert.equal(read.design.custom_css, css);
  assert.equal(read.choices.custom_css.max_length, 10000);
  assert.match(read.choices.custom_css.shows, /url\(\)/);

  // Anything that could load from another site, or reach outside the
  // page, is refused with the line to change, and nothing is saved.
  for (const unsafe of [
    'body { background: url(https://x.example/a.png) }',
    '@import "https://x.example/a.css";',
    'h2 { color: red }\np { background: u\\72 l(x) }',
    '.x { position: fixed; inset: 0 }',
    '</style><script>alert(1)</script>',
    'a { color: red',
    7,
  ]) {
    const before = await store().theme(site.id);
    await fails(
      setDesign,
      { site_id: MINE, custom_css: unsafe },
      'invalid_arguments'
    );
    assert.deepEqual(await store().theme(site.id), before);
  }
  await assert.rejects(
    async () =>
      setDesign.execute(
        {
          site_id: MINE,
          custom_css: 'p { color: red }\np { background: url(x) }',
        } as never,
        ctx()
      ),
    (error: unknown) =>
      error instanceof McpToolError && /custom_css, line 2/.test(error.message)
  );

  const off = await call<{ design: { custom_css: string | null } }>(setDesign, {
    site_id: MINE,
    custom_css: null,
  });
  assert.equal(off.design.custom_css, null);
  assert.equal(readDesign(await store().theme(site.id)).customCss, undefined);
  await call(setDesign, { site_id: MINE, look: 'soft' });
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
    picture_fade: 'bottom',
    picture_blur: 'soft',
  });
  assert.equal(design.background, 'picture');
  assert.equal(design.picture, fileUrl(appUrl, KEPT));
  assert.equal(design.picture_fade, 'bottom');
  assert.equal(design.picture_blur, 'soft');
  await fails(
    setDesign,
    { site_id: MINE, picture_blur: 'blurry' },
    'invalid_arguments'
  );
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

test('set_sharing sets a sharing picture, bar colour and icon from the site (C17)', async () => {
  const kept = fileUrl(appUrl, KEPT);
  const set = await call<{
    sharing: {
      picture: string | null;
      bar_color: string | null;
      icon: string | null;
    };
  }>(setSharing, {
    site_id: MINE,
    picture: kept,
    bar_color: '#F6F0E6',
    icon: kept,
  });
  assert.deepEqual(
    {
      picture: set.sharing.picture,
      bar_color: set.sharing.bar_color,
      icon: set.sharing.icon,
    },
    { picture: kept, bar_color: '#f6f0e6', icon: kept }
  );
  const read = await call<{
    sharing: { picture: string; bar_color: string; icon: string };
  }>(getDesign, { site_id: MINE });
  assert.equal(read.sharing.picture, kept);
  assert.equal(read.sharing.bar_color, '#f6f0e6');
  assert.equal(read.sharing.icon, kept);
  // It's the draft's, and goes out with a publish.
  const site = await store().current();
  assert.ok(site);
  const draft = await store().draft(site.id);
  assert.equal(draft?.settings?.sharePicture, kept);
  assert.equal(draft?.settings?.barColor, '#f6f0e6');
  assert.equal(draft?.settings?.siteIcon, kept);

  // Only the site's own pictures, and a plain colour.
  for (const bad of [
    { picture: fileUrl(appUrl, NOT_KEPT) },
    { icon: 'https://elsewhere.test/icon.png' },
    { bar_color: 'orange' },
    { bar_color: '#12345' },
    { picture: 3 },
  ])
    await fails(setSharing, { site_id: MINE, ...bad }, 'invalid_arguments');

  // Changing only the colour keeps the pictures; null takes each away.
  const colour = await call<{
    sharing: { picture: string | null; bar_color: string | null };
  }>(setSharing, { site_id: MINE, bar_color: '#abc' });
  assert.equal(colour.sharing.bar_color, '#aabbcc');
  assert.equal(colour.sharing.picture, kept);
  const cleared = await call<{
    sharing: {
      picture: string | null;
      bar_color: string | null;
      icon: string | null;
    };
  }>(setSharing, { site_id: MINE, picture: null, bar_color: null, icon: null });
  assert.deepEqual(
    [cleared.sharing.picture, cleared.sharing.bar_color, cleared.sharing.icon],
    [null, null, null]
  );
  const plain = await store().draft(site.id);
  assert.deepEqual(Object.keys(plain?.settings ?? {}), ['tagLinks']);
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

test('check_custom_css gives set_design’s problems by line and saves nothing (#735)', async () => {
  const site = await store().current();
  assert.ok(site);
  const before = await store().theme(site.id);
  type Checked = {
    scope: string;
    ok: boolean;
    characters: number;
    limit: number;
    problems: { line: number; message: string }[];
  };
  const unsafe = 'p { color: red }\np { background: url(x) }';
  const page = await call<Checked>(checkCustomCss, {
    css: unsafe,
    scope: 'page',
  });
  assert.equal(page.ok, false);
  assert.equal(page.limit, 10000);
  assert.equal(page.characters, unsafe.length);
  assert.deepEqual(
    page.problems.map((problem) => problem.line),
    [2]
  );
  // The same words set_design is refused with.
  await assert.rejects(
    async () =>
      setDesign.execute({ site_id: MINE, custom_css: unsafe } as never, ctx()),
    (error: unknown) =>
      error instanceof McpToolError &&
      error.message.includes(`custom_css, line 2: ${page.problems[0].message}`)
  );

  const { MAX_SECTION_CSS } = await import('@levuche/ui');
  const reach = "[data-part='title'] { letter-spacing: -0.02em }";
  const fine = await call<Checked>(checkCustomCss, {
    css: reach,
    scope: 'section',
  });
  assert.deepEqual(fine, {
    scope: 'section',
    ok: true,
    characters: reach.length,
    limit: MAX_SECTION_CSS,
    problems: [],
  });
  // A page's root is refused in a section, as update_section refuses it.
  const root = await call<Checked>(checkCustomCss, {
    css: 'html { color: red }',
    scope: 'section',
  });
  assert.equal(root.ok, false);
  assert.equal(root.problems[0].line, 1);
  // Empty is fine: it takes the style off.
  assert.equal(
    (await call<Checked>(checkCustomCss, { css: '', scope: 'page' })).ok,
    true
  );

  await fails(checkCustomCss, { css: 7, scope: 'page' }, 'invalid_arguments');
  await fails(
    checkCustomCss,
    { css: 'p{}', scope: 'site' },
    'invalid_arguments'
  );
  await fails(
    checkCustomCss,
    { css: 'p{}', scope: 'page', site_id: MINE },
    'invalid_arguments'
  );
  assert.deepEqual(await store().theme(site.id), before);
  assert.deepEqual(checkCustomCss.requiredScopes, ['sites:read']);
  assert.equal(checkCustomCss.annotations?.readOnlyHint, true);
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

/* Type on the page (C11). */

type TypeDesign = Design & {
  body_font: string | null;
  heading_font: string | null;
  text_size: string;
  own_fonts: { name: string; files: { weight: unknown; style: string }[] }[];
};

test('set_design and get_design set every section’s look, checked as a section’s own (#770)', async () => {
  type Defaults = Record<string, unknown> | null;
  const site = await store().current();
  assert.ok(site);
  const start = await call<{
    design: { section_defaults: Defaults };
    choices: { section_defaults: { fields: { field: string }[] } };
  }>(getDesign, { site_id: MINE });
  // Nothing set: every section draws as it does.
  assert.equal(start.design.section_defaults, null);
  assert.deepEqual(
    start.choices.section_defaults.fields.map((one) => one.field),
    ['shadow', 'surface', 'buttonStyle', 'badge']
  );

  const set = await call<{ design: { section_defaults: Defaults } }>(
    setDesign,
    { site_id: MINE, section_defaults: { shadow: 'md', badge: { tilt: -3 } } }
  );
  assert.deepEqual(set.design.section_defaults, {
    shadow: 'md',
    badge: { tilt: -3 },
  });
  // Each one sent replaces the page's; the rest stay; null takes one off.
  await call(setDesign, {
    site_id: MINE,
    section_defaults: { shadow: 'lg', badge: null },
  });
  assert.deepEqual(readDesign(await store().theme(site.id)).sectionDefaults, {
    shadow: 'lg',
  });
  // Kept across a new look.
  await call(setDesign, { site_id: MINE, look: 'paper' });
  assert.deepEqual(readDesign(await store().theme(site.id)).sectionDefaults, {
    shadow: 'lg',
  });

  // What a section's own Shadow and Badge style would refuse, refused.
  for (const wrong of [
    { shadow: 'huge' },
    { badge: { tilt: 45 } },
    { badge: { words: 'New' } },
    { colour: '#000000' },
    'md',
  ]) {
    const before = await store().theme(site.id);
    await fails(
      setDesign,
      { site_id: MINE, section_defaults: wrong },
      'invalid_arguments'
    );
    assert.deepEqual(await store().theme(site.id), before);
  }

  // Button words too faint to read are saved, with the section style
  // checks' warning, as update_section answers a section's own.
  const faint = await call<{
    style_warnings?: { setting: string; message: string }[];
  }>(setDesign, {
    site_id: MINE,
    section_defaults: { buttonStyle: { fill: '#ffffff', ink: '#eeeeee' } },
  });
  assert.equal(faint.style_warnings?.[0]?.setting, 'buttonStyle');
  assert.match(faint.style_warnings?.[0]?.message ?? '', /4\.5:1/);
  assert.deepEqual(
    readDesign(await store().theme(site.id)).sectionDefaults?.buttonStyle,
    { fill: '#ffffff', ink: '#eeeeee' }
  );

  // null takes them all off.
  await call(setDesign, { site_id: MINE, section_defaults: null });
  assert.equal(
    readDesign(await store().theme(site.id)).sectionDefaults,
    undefined
  );
  await call(setDesign, { site_id: MINE, look: 'soft' });
});

test('set_design picks fonts for words and headings, and a text size', async () => {
  const listed = await call<{
    choices: { font_list: { font: string }[]; text_sizes: string[] };
  }>(getDesign, { site_id: MINE });
  assert.ok(listed.choices.font_list.length >= 15);
  assert.deepEqual(listed.choices.text_sizes, ['compact', 'normal', 'large']);
  const { design } = await call<{ design: TypeDesign }>(setDesign, {
    site_id: MINE,
    body_font: 'humanist',
    heading_font: 'slab',
    text_size: 'large',
  });
  assert.equal(design.body_font, 'humanist');
  assert.equal(design.heading_font, 'slab');
  assert.equal(design.text_size, 'large');
  // Headings back on the font for words, and the size back to normal.
  const back = await call<{ design: TypeDesign }>(setDesign, {
    site_id: MINE,
    heading_font: null,
    text_size: 'normal',
  });
  assert.equal(back.design.heading_font, null);
  assert.equal(back.design.text_size, 'normal');
  const site = await store().current();
  assert.ok(site);
  const saved = readDesign(await store().theme(site.id));
  assert.equal(saved.headingFont, undefined);
  assert.equal(saved.textSize, undefined);
  for (const input of [
    { site_id: MINE, body_font: 'Comic Sans' },
    { site_id: MINE, heading_font: 'x; } h1 { display: none' },
    { site_id: MINE, text_size: 'huge' },
    { site_id: MINE, font: 'book', body_font: 'humanist' },
  ])
    await fails(setDesign, input, 'invalid_arguments');
});

test('set_design picks free fonts and ready-made pairs (app#1138)', async () => {
  const listed = await call<{
    choices: {
      catalogue_fonts: { font: string; name: string; letters: string[] }[];
      font_pairs: { pair: string; heading_font: string; body_font: string }[];
    };
  }>(getDesign, { site_id: MINE });
  const inter = listed.choices.catalogue_fonts.find(
    (one) => one.font === 'g:inter'
  );
  assert.equal(inter?.name, 'Inter');
  assert.ok(inter?.letters.includes('latin'));
  assert.ok(
    listed.choices.catalogue_fonts.some((one) =>
      one.letters.includes('devanagari')
    )
  );
  const pair = listed.choices.font_pairs[0];
  assert.match(pair.heading_font, /^g:/);

  const { design } = await call<{ design: TypeDesign }>(setDesign, {
    site_id: MINE,
    body_font: 'g:inter',
    heading_font: 'g:playfair-display',
  });
  assert.equal(design.body_font, 'g:inter');
  assert.equal(design.heading_font, 'g:playfair-display');
  const site = await store().current();
  assert.ok(site);
  assert.equal(readDesign(await store().theme(site.id)).font, 'g:inter');

  const paired = await call<{ design: TypeDesign }>(setDesign, {
    site_id: MINE,
    font_pair: pair.pair,
  });
  assert.equal(paired.design.heading_font, pair.heading_font);
  assert.equal(paired.design.body_font, pair.body_font);

  for (const input of [
    { site_id: MINE, body_font: 'g:no-such-font' },
    { site_id: MINE, heading_font: 'u:brand' },
    { site_id: MINE, font_pair: 'no-such-pair' },
    { site_id: MINE, font_pair: pair.pair, body_font: 'g:inter' },
  ])
    await fails(setDesign, input, 'invalid_arguments');
  await call(setDesign, { site_id: MINE, look: 'soft' });
});

test('set_design gives words set apart a font and a colour', async () => {
  type Set = TypeDesign & {
    highlight_font: string | null;
    highlight_colour: string | null;
  };
  const { design } = await call<{ design: Set }>(setDesign, {
    site_id: MINE,
    look: 'clean',
    scheme: 'light',
    heading_font: 'slab',
    highlight_font: 'book',
    highlight_colour: '#9A3E16',
  });
  assert.equal(design.heading_font, 'slab');
  assert.equal(design.highlight_font, 'book');
  assert.equal(design.highlight_colour, '#9a3e16');
  // One that wouldn't read is refused, saying why.
  await fails(
    setDesign,
    { site_id: MINE, highlight_colour: '#f6e0d0' },
    'invalid_arguments'
  );
  for (const input of [
    { site_id: MINE, highlight_font: 'Comic Sans' },
    { site_id: MINE, highlight_colour: 'orange' },
  ])
    await fails(setDesign, input, 'invalid_arguments');
  // A darker page makes it unreadable: it goes, and the answer says so.
  const dark = await call<{ design: Set; note?: string }>(setDesign, {
    site_id: MINE,
    page: '#111111',
  });
  assert.equal(dark.design.highlight_colour, null);
  assert.match(dark.note ?? '', /went back to their own colour/);
  // Both back.
  const back = await call<{ design: Set }>(setDesign, {
    site_id: MINE,
    page: '#ffffff',
    highlight_font: null,
    highlight_colour: null,
  });
  assert.equal(back.design.highlight_font, null);
  assert.equal(back.design.highlight_colour, null);
});

test('set_design gives headings and subheadings a colour', async () => {
  type Set = TypeDesign & {
    heading_colour: string | null;
    subheading_colour: string | null;
  };
  const { design } = await call<{ design: Set }>(setDesign, {
    site_id: MINE,
    look: 'clean',
    scheme: 'light',
    heading_colour: '#9A3E16',
    subheading_colour: '#1F4E79',
  });
  assert.equal(design.heading_colour, '#9a3e16');
  assert.equal(design.subheading_colour, '#1f4e79');
  const current = await store().current();
  assert.ok(current);
  const saved = readDesign(await store().theme(current.id));
  assert.equal(saved.headingColor, '#9a3e16');
  assert.equal(saved.subheadingColor, '#1f4e79');
  // One that wouldn't read is refused, saying why, and so is a word.
  for (const input of [
    { site_id: MINE, heading_colour: '#f6e0d0' },
    { site_id: MINE, subheading_colour: '#f6e0d0' },
    { site_id: MINE, heading_colour: 'orange' },
  ])
    await fails(setDesign, input, 'invalid_arguments');
  // A darker page makes both unreadable: they go, and the answer says so.
  const dark = await call<{ design: Set; note?: string }>(setDesign, {
    site_id: MINE,
    page: '#111111',
  });
  assert.equal(dark.design.heading_colour, null);
  assert.equal(dark.design.subheading_colour, null);
  assert.match(dark.note ?? '', /Headings went back to the text colour/);
  assert.match(dark.note ?? '', /Subheadings went back to the text colour/);
  // Set again, then taken off with null.
  await call(setDesign, {
    site_id: MINE,
    page: '#ffffff',
    heading_colour: '#9a3e16',
  });
  const back = await call<{ design: Set }>(setDesign, {
    site_id: MINE,
    heading_colour: null,
  });
  assert.equal(back.design.heading_colour, null);
});

test('set_design gives an Auto page’s dark version its own heading colours', async () => {
  type Set = TypeDesign & {
    heading_colour: string | null;
    dark_heading_colour: string | null;
    dark_subheading_colour: string | null;
  };
  // A light page has no dark version: the dark colours are refused.
  await fails(
    setDesign,
    {
      site_id: MINE,
      look: 'clean',
      scheme: 'light',
      dark_heading_colour: '#F2A97E',
    },
    'invalid_arguments'
  );
  const { design } = await call<{ design: Set }>(setDesign, {
    site_id: MINE,
    look: 'clean',
    scheme: 'auto',
    heading_colour: '#9A3E16',
    dark_heading_colour: '#F2A97E',
  });
  // Each is checked on its own version, so both are kept.
  assert.equal(design.heading_colour, '#9a3e16');
  assert.equal(design.dark_heading_colour, '#f2a97e');
  assert.equal(design.dark_subheading_colour, null);
  const current = await store().current();
  assert.ok(current);
  const saved = readDesign(await store().theme(current.id));
  assert.equal(saved.darkHeadingColor, '#f2a97e');
  // One that wouldn't read on the dark page is refused, saying so.
  await fails(
    setDesign,
    { site_id: MINE, dark_subheading_colour: '#1F4E79' },
    'invalid_arguments'
  );
  // Taken off with null.
  const back = await call<{ design: Set }>(setDesign, {
    site_id: MINE,
    dark_heading_colour: null,
  });
  assert.equal(back.design.dark_heading_colour, null);
  assert.equal(back.design.heading_colour, '#9a3e16');
});

/** An R2 bucket in memory. */
function memoryBucket() {
  const objects = new Map<string, Uint8Array>();
  return {
    objects,
    async put(key: string, value: Uint8Array) {
      objects.set(key, value);
    },
    async get(key: string) {
      const value = objects.get(key);
      return value
        ? {
            body: new Blob([new Uint8Array(value)]).stream(),
            size: value.length,
          }
        : null;
    },
    async delete(keys: string | string[]) {
      for (const key of [keys].flat()) objects.delete(key);
    },
  };
}

/** A small variable WOFF2 font, as base64 (src/test/fonts, app#1146). */
function woff2() {
  return readFileSync(
    new URL('../../test/fonts/variable.woff2', import.meta.url)
  ).toString('base64');
}

test('upload_font keeps a font file, reads what it holds and adds it to the design (app#1149)', async () => {
  const bucket = memoryBucket();
  const queued: { id: string }[] = [];
  const withFiles = (custom: object = {}) =>
    ({
      ...(ctx() as object),
      custom: { db, files: bucket, ...custom },
    }) as never;
  type Answer = {
    status: string;
    upload_id: string;
    font?: string;
    found?: { family: string; weight: string; italic: boolean };
    design?: TypeDesign;
  };
  const send = async (input: object, custom?: object) =>
    (await uploadFont.execute(
      {
        site_id: MINE,
        licence_confirmed: true,
        data: woff2(),
        ...input,
      } as never,
      withFiles(custom)
    )) as Answer;
  // Name and weights come from the file itself.
  const first = await send({});
  assert.equal(first.status, 'done');
  assert.ok(first.found?.family);
  assert.equal(first.found?.weight, '100 to 900');
  assert.equal(first.font, first.found?.family);
  assert.deepEqual(first.design?.own_fonts, [
    { name: first.font, files: [{ weight: '100 to 900', style: 'normal' }] },
  ]);
  // The sent file was taken away once kept; the kept one stays.
  assert.equal(
    [...bucket.objects.keys()].filter((key) => key.startsWith('fonts/')).length,
    1
  );
  assert.equal(
    [...bucket.objects.keys()].filter((key) => key.startsWith('font-uploads/'))
      .length,
    0
  );
  // A name of the agent's own wins; sent again, it replaces its own face.
  const named = await send({ name: 'Inter Tight', weight: 'variable' });
  assert.equal(named.font, 'Inter Tight');
  const again = await send({ name: 'Inter Tight', weight: 'variable' });
  const tight = again.design?.own_fonts.find(
    (one) => one.name === 'Inter Tight'
  );
  assert.equal(tight?.files.length, 1);
  // Then set_design picks it by name.
  const picked = await call<{ design: TypeDesign }>(setDesign, {
    site_id: MINE,
    heading_font: 'Inter Tight',
  });
  assert.equal(picked.design.heading_font, 'Inter Tight');
  const site = await store().current();
  assert.ok(site);
  const saved = readDesign(await store().theme(site.id));
  assert.match(saved.headingFont ?? '', /^'Inter Tight', /);
  assert.match(saved.fonts?.[0].src ?? '', new RegExp(`^${appUrl}/fonts/`));

  // With the checking queue, it answers checking, and upload_id finishes it
  // once checked.
  const waiting = await send(
    { name: 'Queued Sans' },
    { fontQueue: { send: async (one: { id: string }) => queued.push(one) } }
  );
  assert.equal(waiting.status, 'checking');
  assert.deepEqual(queued, [{ id: waiting.upload_id }]);
  const still = (await uploadFont.execute(
    { site_id: MINE, upload_id: waiting.upload_id } as never,
    withFiles()
  )) as Answer;
  assert.equal(still.status, 'checking');
  const { processFontUpload } = await import('../font-uploads.ts');
  await processFontUpload(db, bucket as never, waiting.upload_id);
  const done = (await uploadFont.execute(
    { site_id: MINE, upload_id: waiting.upload_id } as never,
    withFiles()
  )) as Answer;
  assert.equal(done.status, 'done');
  assert.ok(done.design?.own_fonts.some((one) => one.name === 'Queued Sans'));

  // From a public https address.
  const fetched = await send(
    {
      data: undefined,
      url: 'https://fonts.example.com/inter.woff2',
      name: 'From Afar',
    },
    {
      fileFetch: async () =>
        new Response(Buffer.from(woff2(), 'base64'), {
          headers: { 'content-type': 'font/woff2' },
        }),
    }
  );
  assert.equal(fetched.font, 'From Afar');

  const rejects = (input: object, code: string, siteId = MINE) =>
    assert.rejects(
      async () =>
        uploadFont.execute({ site_id: siteId, ...input } as never, withFiles()),
      (error: unknown) => error instanceof McpToolError && error.code === code,
      JSON.stringify(input).slice(0, 80)
    );
  for (const input of [
    // The creator's word on the licence is needed.
    { data: woff2() },
    { data: woff2(), licence_confirmed: false },
    { licence_confirmed: true },
    { licence_confirmed: true, data: woff2(), url: 'https://a.example/f.ttf' },
    { licence_confirmed: true, data: woff2(), name: 'Inter"}body{x' },
    { licence_confirmed: true, data: woff2(), weight: 'heavy' },
    { licence_confirmed: true, data: 'not base64!' },
    { licence_confirmed: true, url: 'http://fonts.example.com/a.woff2' },
    { licence_confirmed: true, url: 'https://localhost/a.woff2' },
  ])
    await rejects(input, 'invalid_arguments');
  await rejects(
    {
      licence_confirmed: true,
      data: btoa('<svg xmlns="http://www.w3.org/2000/svg"/>'.repeat(3)),
    },
    'invalid_font'
  );
  await rejects(
    { upload_id: '00000000-0000-4000-8000-000000000000' },
    'not_found'
  );
  await rejects(
    { licence_confirmed: true, data: woff2() },
    'forbidden',
    VIEWING
  );
});

test('an uploaded font goes in a section’s font, a text style and rich text by its name, and remove_font takes it out', async () => {
  // The upload test above left “Inter Tight” (one file for every weight)
  // among the site's own fonts, as its heading font.
  const bucket = memoryBucket();
  const withFiles = () =>
    ({ ...(ctx() as object), custom: { db, files: bucket } }) as never;
  type Section = {
    section: { section_id: string; settings: Record<string, unknown> };
  };
  const rich = (font: string) =>
    JSON.stringify({
      v: 1,
      blocks: [
        {
          type: 'paragraph',
          lines: [
            [{ type: 'font', font, children: [{ type: 'text', text: 'Hi' }] }],
          ],
        },
      ],
    });
  const added = await call<Section>(addSection, {
    site_id: MINE,
    type: 'text-block',
    settings: {
      text: rich('u:Inter Tight'),
      // By its name, or as the reference a text style keeps.
      font: 'Inter Tight',
      headingFont: 'u:Inter Tight',
      textStyles: { text: { family: 'Inter Tight', weight: '700' } },
    },
  });
  const { settings } = added.section;
  assert.match(String(settings.font), /^'Inter Tight', /);
  assert.equal(settings.headingFont, settings.font);
  assert.deepEqual(settings.textStyles, {
    text: { family: 'u:Inter Tight', weight: '700' },
  });
  assert.equal(settings.text, rich('u:Inter Tight'));
  const id = added.section.section_id;
  // A font the page hasn't got, or a font mark that names no font the page
  // can draw, is refused with the fonts it has: nothing is saved half-read.
  for (const wrong of [
    { font: 'Ghost Sans' },
    { headingFont: 'u:Ghost Sans' },
    { font: "'Ghost Sans', system-ui, sans-serif" },
    { textStyles: { text: { family: 'u:Ghost Sans' } } },
    { text: rich('u:Ghost Sans') },
    { text: rich('Inter Tight') },
  ])
    await assert.rejects(
      async () =>
        updateSection.execute(
          { site_id: MINE, section_id: id, settings: wrong } as never,
          ctx()
        ),
      (error: unknown) =>
        error instanceof McpToolError && error.code === 'invalid_settings',
      JSON.stringify(wrong).slice(0, 80)
    );
  // A button's font takes device fonts only, so an own font is refused
  // there in so many words, never saved and then left undrawn.
  await assert.rejects(
    async () =>
      updateSection.execute(
        {
          site_id: MINE,
          section_id: id,
          settings: { buttonStyle: { family: 'u:Inter Tight' } },
        } as never,
        ctx()
      ),
    (error: unknown) =>
      error instanceof McpToolError && error.code === 'invalid_settings'
  );
  // The schema says how to name an own font, and no closed list of options
  // turns one away before the tool sees it.
  type FontSetting = { enum?: unknown; description?: string };
  const schema = await call<{
    settings: {
      properties: {
        font: FontSetting;
        headingFont: FontSetting;
        textStyles: {
          properties: { title: { properties: { family: FontSetting } } };
        };
        buttonStyle: { properties: { family: FontSetting } };
      };
    };
  }>(getSectionSchema, { type: 'text-block', look: true });
  const settingsOf = schema.settings.properties;
  for (const setting of [settingsOf.font, settingsOf.headingFont]) {
    assert.equal(setting.enum, undefined);
    assert.match(setting.description ?? '', /own uploaded fonts, by its name/);
    assert.match(setting.description ?? '', /"g:inter"/);
  }
  const styleFont = settingsOf.textStyles.properties.title.properties.family;
  assert.equal(styleFont.enum, undefined);
  assert.match(styleFont.description ?? '', /as "u:" and its name/);
  assert.ok(Array.isArray(settingsOf.buttonStyle.properties.family.enum));

  // A free font and a device font's id still go in as before.
  const free = await call<Section>(updateSection, {
    site_id: MINE,
    section_id: id,
    settings: { font: 'g:inter', text: rich('g:lora') },
  });
  assert.equal(free.section.settings.font, 'g:inter');

  // The page's own text styles take it by name too, saved as "u:<name>".
  const scaled = await call<{
    design: { type_scale: Record<string, { family?: string }> | null };
  }>(setDesign, {
    site_id: MINE,
    type_scale: { title: { family: 'Inter Tight', weight: '800' } },
  });
  assert.equal(scaled.design.type_scale?.title.family, 'u:Inter Tight');
  await fails(
    setDesign,
    { site_id: MINE, type_scale: { title: { family: 'u:Ghost Sans' } } },
    'invalid_arguments'
  );

  // A font whose name isn't in Latin letters is a page font like any other.
  const named = (await uploadFont.execute(
    {
      site_id: MINE,
      licence_confirmed: true,
      data: woff2(),
      name: 'Schrift Größe 字体',
    } as never,
    withFiles()
  )) as { font: string };
  assert.equal(named.font, 'Schrift Größe 字体');
  const worded = await call<{
    design: { body_font: string | null; highlight_font: string | null };
  }>(setDesign, {
    site_id: MINE,
    body_font: 'Schrift Größe 字体',
    highlight_font: 'Schrift Größe 字体',
  });
  assert.equal(worded.design.body_font, 'Schrift Größe 字体');
  assert.equal(worded.design.highlight_font, 'Schrift Größe 字体');

  // remove_font: one file by weight and style, or the whole font by name.
  type Removed = {
    removed: { font: string; files: { weight: unknown; style: string }[] };
    design: {
      heading_font: string | null;
      body_font: string | null;
      own_fonts: { name: string; files: unknown[] }[];
    };
  };
  await fails(removeFont, { site_id: MINE, name: 'Ghost Sans' }, 'not_found');
  await fails(removeFont, { site_id: MINE, name: '' }, 'invalid_arguments');
  await fails(
    removeFont,
    { site_id: MINE, name: 'Inter Tight', weight: 'heavy' },
    'invalid_arguments'
  );
  // “Inter Tight” has one file for every weight: there is no 700 alone.
  await fails(
    removeFont,
    { site_id: MINE, name: 'Inter Tight', weight: '700' },
    'not_found'
  );
  await fails(
    removeFont,
    { site_id: VIEWING, name: 'Inter Tight' },
    'forbidden'
  );
  const gone = await call<Removed>(removeFont, {
    site_id: MINE,
    name: 'inter tight',
    weight: 'variable',
    italic: false,
  });
  assert.equal(gone.removed.font, 'Inter Tight');
  assert.equal(gone.removed.files.length, 1);
  assert.ok(!gone.design.own_fonts.some((one) => one.name === 'Inter Tight'));
  // It was the heading font: headings go back to the font for words.
  assert.equal(gone.design.heading_font, null);
  assert.equal(gone.design.body_font, 'Schrift Größe 字体');
  const worded2 = await call<Removed>(removeFont, {
    site_id: MINE,
    name: 'Schrift Größe 字体',
  });
  assert.notEqual(worded2.design.body_font, 'Schrift Größe 字体');
  // Removing it again finds nothing.
  await fails(removeFont, { site_id: MINE, name: 'Inter Tight' }, 'not_found');
});

test('arrange_sections places sections on one screen, fits them and says what it changed (#533)', async () => {
  const { getPage } = await import('./tools.ts');
  const site = await store().current();
  assert.ok(site);
  const home = (await store().pages(site.id)).find((page) => page.isHome);
  assert.ok(home);
  await call(setPageLayout, { site_id: MINE, layout: 'beside' });
  const a = await store().addBlock(home.id, 'social-card', {
    platform: 'instagram',
    handle: 'maya',
  });
  const b = await store().addBlock(home.id, 'site-image', {
    src: 'https://example.com/a.jpg',
    alt: 'A pot',
  });
  assert.ok(a && b);
  type Answer = {
    screen: string;
    arrangement:
      | { section_id: string; x: number; y: number; w: number; h: number }[]
      | null;
    changed: string[];
    next: string;
  };
  const all = (await store().blocks(home.id)).map((block) => block.id);

  // Two sections side by side; the rest are added after them.
  const placed = await call<Answer>(arrangeSections, {
    site_id: MINE,
    screen: 'desktop',
    places: [
      { section_id: a.id, x: 0, y: 0, w: 5, h: 4 },
      { section_id: b.id, x: 5, y: 0, w: 5, h: 4 },
    ],
  });
  assert.equal(placed.screen, 'desktop');
  const at = (answer: Answer, id: string) =>
    answer.arrangement?.find((place) => place.section_id === id);
  assert.deepEqual(at(placed, a.id), {
    section_id: a.id,
    x: 0,
    y: 0,
    w: 5,
    h: 4,
  });
  assert.equal(at(placed, b.id)?.x, 5);
  assert.equal(at(placed, b.id)?.y, 0);
  assert.equal(placed.arrangement?.length, all.length);
  assert.ok(!placed.changed.includes(a.id));
  assert.match(placed.next, /publish_site/);

  // get_page reads it back, and only for the screen that was arranged.
  const read = await call<{
    page: { layout: string };
    arrangements: Record<string, { section_id: string; w: number }[]>;
  }>(getPage, { site_id: MINE });
  assert.equal(read.page.layout, 'beside');
  assert.deepEqual(Object.keys(read.arrangements), ['desktop']);
  assert.equal(
    read.arrangements.desktop?.find((place) => place.section_id === a.id)?.w,
    5
  );

  // A removed section's place goes with it.
  const extra = await call<{ section: { section_id: string } }>(addSection, {
    site_id: MINE,
    type: 'section-heading',
    settings: { title: 'Gone soon' },
  });
  const gone = extra.section.section_id;
  await call(arrangeSections, {
    site_id: MINE,
    screen: 'desktop',
    places: [
      { section_id: a.id, x: 0, y: 0, w: 5, h: 4 },
      { section_id: b.id, x: 5, y: 0, w: 5, h: 4 },
    ],
  });
  const places = async () =>
    (
      await call<{
        arrangements: Record<string, { section_id: string }[]>;
      }>(getPage, { site_id: MINE })
    ).arrangements.desktop.map((place) => place.section_id);
  assert.ok((await places()).includes(gone));
  await call(removeSection, { site_id: MINE, section_id: gone });
  assert.ok(!(await places()).includes(gone));
  assert.ok((await places()).includes(a.id));

  // Too narrow for its kind and on top of another: resized, moved, and said.
  const fitted = await call<Answer>(arrangeSections, {
    site_id: MINE,
    screen: 'desktop',
    places: [
      { section_id: a.id, x: 0, y: 0, w: 1, h: 4 },
      { section_id: b.id, x: 0, y: 0, w: 5, h: 4 },
    ],
  });
  assert.ok((at(fitted, a.id)?.w ?? 0) > 1);
  assert.ok(fitted.changed.includes(a.id));
  const [pa, pb] = [at(fitted, a.id)!, at(fitted, b.id)!];
  const overlap =
    pa.x < pb.x + pb.w &&
    pb.x < pa.x + pa.w &&
    pa.y < pb.y + pb.h &&
    pb.y < pa.y + pa.h;
  assert.equal(overlap, false);

  // Refused whole: a section that isn't the page's, twice the same one,
  // off the grid, or a screen that isn't one.
  for (const places of [
    [{ section_id: 'nope', x: 0, y: 0, w: 5, h: 2 }],
    [
      { section_id: a.id, x: 0, y: 0, w: 5, h: 2 },
      { section_id: a.id, x: 5, y: 0, w: 5, h: 2 },
    ],
    [{ section_id: a.id, x: 8, y: 0, w: 5, h: 2 }],
    [{ section_id: a.id, x: 0, y: 0, w: 2.5, h: 2 }],
    'side by side',
  ])
    await fails(
      arrangeSections,
      { site_id: MINE, screen: 'desktop', places },
      'invalid_arguments'
    );
  await fails(
    arrangeSections,
    { site_id: MINE, screen: 'watch', places: null },
    'invalid_arguments'
  );
  await fails(
    arrangeSections,
    { site_id: MINE, path: 'nowhere', screen: 'phone', places: null },
    'not_found'
  );
  // The refused calls changed nothing.
  assert.deepEqual(
    (
      await call<Answer>(arrangeSections, {
        site_id: MINE,
        screen: 'desktop',
        places: fitted.arrangement,
      })
    ).arrangement,
    fitted.arrangement
  );

  // Someone who can only view, or isn't in the site, can't arrange it.
  await fails(
    arrangeSections,
    { site_id: VIEWING, screen: 'desktop', places: null },
    'forbidden'
  );
  await fails(
    arrangeSections,
    { site_id: OTHERS, screen: 'desktop', places: null },
    'not_found'
  );

  // null goes back to the starting arrangement; a one-column page is told.
  const cleared = await call<Answer>(arrangeSections, {
    site_id: MINE,
    screen: 'desktop',
    places: null,
  });
  assert.equal(cleared.arrangement, null);
  assert.deepEqual(
    (await call<{ arrangements: object }>(getPage, { site_id: MINE }))
      .arrangements,
    {}
  );
  await call(setPageLayout, { site_id: MINE, layout: 'column' });
  const column = await call<Answer>(arrangeSections, {
    site_id: MINE,
    screen: 'phone',
    places: [{ section_id: a.id, x: 0, y: 0, w: 10, h: 3 }],
  });
  assert.match(column.next, /set_page_layout/);
  await call(arrangeSections, { site_id: MINE, screen: 'phone', places: null });
  await call(setPageLayout, { site_id: MINE, layout: 'beside' });
});

test('arrange_sections says how rows are sized, and each tile shape on even rows (#639)', async () => {
  const site = await store().current();
  assert.ok(site);
  await call(setPageLayout, { site_id: MINE, layout: 'beside' });
  type Answer = { rows: string; tile_shapes?: Record<string, string> };
  await call(setDesign, { site_id: MINE, rows: 'auto' });
  const auto = (await call(arrangeSections, {
    site_id: MINE,
    screen: 'tablet',
    places: null,
  })) as Answer;
  assert.equal(auto.rows, 'auto');
  assert.equal(auto.tile_shapes, undefined);

  await call(setDesign, { site_id: MINE, rows: 'even' });
  const shapes = async (screen: string) =>
    (
      (await call(arrangeSections, {
        site_id: MINE,
        screen,
        places: null,
      })) as Answer
    ).tile_shapes;
  // A square is 2 by 3 on a computer and 5 by 3 below it: an agent that
  // reuses a computer's sizes on a tablet draws half-empty tiles.
  assert.equal((await shapes('desktop'))?.square, 'w 2, h 3');
  assert.equal((await shapes('tablet'))?.square, 'w 5, h 3');
  assert.equal((await shapes('phone'))?.square, 'w 5, h 3');
  assert.match(
    arrangeSections.description,
    /a computer’s sizes don’t carry over/
  );

  // On a tablet's even rows a short card keeps one row (ui#281); with rows
  // that fit their content its kind's smallest is two.
  const home = (await store().pages(site.id)).find((page) => page.isHome);
  assert.ok(home);
  const card = await store().addBlock(home.id, 'booking-card', {
    title: 'Book a call',
    href: 'https://example.com/book',
  });
  assert.ok(card);
  type Placed = { arrangement: { section_id: string; h: number }[] };
  const heightOf = async () =>
    (
      (await call(arrangeSections, {
        site_id: MINE,
        screen: 'tablet',
        places: [{ section_id: card.id, x: 0, y: 0, w: 5, h: 1 }],
      })) as Placed
    ).arrangement.find((place) => place.section_id === card.id)?.h;
  assert.equal(await heightOf(), 1);
  await call(setDesign, { site_id: MINE, rows: 'auto' });
  assert.equal(await heightOf(), 2);
  await call(arrangeSections, {
    site_id: MINE,
    screen: 'tablet',
    places: null,
  });
});

test('list_fonts lists device, free and own fonts, filtered (app#1142)', async () => {
  type Listed = {
    fonts: {
      font: string;
      name: string;
      from: string;
      letters?: string[];
      category?: string;
    }[];
    count: number;
    free_font_limit: number;
    note?: string;
  };
  const all = await call<Listed>(listFontsTool, { site_id: MINE });
  assert.equal(all.free_font_limit, 20);
  assert.ok(all.fonts.some((one) => one.from === 'device'));
  assert.ok(all.fonts.some((one) => one.font === 'g:inter'));
  const hindi = await call<Listed>(listFontsTool, {
    site_id: MINE,
    script: 'devanagari',
  });
  assert.ok(hindi.count > 0);
  assert.ok(
    hindi.fonts.every(
      (one) => one.from === 'free' && one.letters?.includes('devanagari')
    )
  );
  const serif = await call<Listed>(listFontsTool, {
    site_id: MINE,
    category: 'serif',
    from: 'free',
  });
  assert.ok(serif.fonts.every((one) => one.category === 'serif'));
  const inter = await call<Listed>(listFontsTool, {
    site_id: MINE,
    search: 'inter',
  });
  assert.ok(inter.fonts.some((one) => one.name === 'Inter'));
  const none = await call<Listed>(listFontsTool, {
    site_id: MINE,
    search: 'no such font name',
  });
  assert.equal(none.count, 0);
  assert.ok(none.note);
  await fails(
    listFontsTool,
    { site_id: MINE, script: 'klingon' },
    'invalid_arguments'
  );
  await fails(
    listFontsTool,
    { site_id: MINE, category: 'fancy' },
    'invalid_arguments'
  );
});

test('set_design sets the page’s text styles, checked and warned (app#1142)', async () => {
  type Answer = {
    design: {
      type_scale: Record<string, Record<string, unknown> | null> | null;
    };
    style_warnings?: { setting: string; message: string }[];
  };
  const listed = await call<{
    choices: {
      type_scale: {
        roles: { role: string }[];
        look_starting_styles: Record<string, unknown>;
      };
    };
  }>(getDesign, { site_id: MINE });
  assert.deepEqual(
    listed.choices.type_scale.roles.map((one) => one.role),
    ['title', 'subtitle', 'body', 'small', 'button']
  );
  assert.ok(listed.choices.type_scale.look_starting_styles.clean);

  const set = await call<Answer>(setDesign, {
    site_id: MINE,
    type_scale: {
      title: { family: 'g:playfair-display', size: 56, weight: '800' },
      body: { lineHeight: 1.6 },
    },
  });
  assert.equal(set.design.type_scale?.title?.size, 56);
  assert.equal(set.design.type_scale?.body?.lineHeight, 1.6);
  assert.equal(set.design.type_scale?.small, null);
  assert.equal(set.style_warnings, undefined);
  const site = await store().current();
  assert.ok(site);
  assert.equal(
    readDesign(await store().theme(site.id)).typeScale?.title?.family,
    'g:playfair-display'
  );

  // A role sent replaces it; null takes one off; the rest stay.
  const merged = await call<Answer>(setDesign, {
    site_id: MINE,
    type_scale: { body: null, small: { size: 10, weight: '200' } },
  });
  assert.equal(merged.design.type_scale?.body, null);
  assert.equal(merged.design.type_scale?.title?.size, 56);
  assert.ok(
    merged.style_warnings?.some((one) => one.setting === 'typeScale.small')
  );

  // A new look keeps them.
  const looked = await call<Answer>(setDesign, { site_id: MINE, look: 'bold' });
  assert.equal(looked.design.type_scale?.title?.size, 56);

  for (const input of [
    { site_id: MINE, type_scale: { heading: { size: 20 } } },
    { site_id: MINE, type_scale: { title: { size: 400 } } },
    { site_id: MINE, type_scale: { title: { family: 'g:no-such-font' } } },
    { site_id: MINE, type_scale: { title: { colour: 'red' } } },
  ])
    await fails(setDesign, input, 'invalid_arguments');

  const cleared = await call<Answer>(setDesign, {
    site_id: MINE,
    type_scale: null,
  });
  assert.equal(cleared.design.type_scale, null);
  await call(setDesign, { site_id: MINE, look: 'soft' });
});

test('check_design reads the draft, names each problem with its fix, and reads only (dev trial, 19 Dec 2026)', async () => {
  const { checkDesignTool } = await import('./check-design-tool.ts');
  const site = await store().current();
  assert.ok(site);
  const home = (await store().pages(site.id)).find((page) => page.isHome);
  assert.ok(home);
  // The header an agent made on its own: the starting photo size, a 1px
  // wide file, and ring words that end with a dot.
  const header = await store().addBlock(home.id, 'creator-header', {
    name: 'Maya',
    tagline: 'Pots and glazes from my studio in Pune.',
    avatar: fileUrl(appUrl, KEPT),
    wordRing: 'Pots • Glazes • Classes • Studio days •',
  });
  const text = await store().addBlock(home.id, 'text-block', {
    text: 'I make pots in Pune.',
    tag: { text: 'About me', place: 'inside', corner: 'top-end' },
  });
  assert.ok(header && text);
  type Answer = {
    site_id: string;
    counts: { high: number; medium: number; low: number };
    findings: {
      kind: string;
      severity: string;
      section_id?: string;
      fix: string;
    }[];
    ready: boolean;
    also_look: string;
  };
  const before = await call<Answer>(checkDesignTool, { site_id: MINE });
  const at = (answer: Answer, id: string) =>
    answer.findings
      .filter((one) => one.section_id === id)
      .map((one) => one.kind);
  assert.equal(before.ready, false);
  assert.ok(before.counts.medium > 0);
  for (const kind of [
    'profile-small',
    'ring-double-separator',
    'picture-small',
  ])
    assert.ok(at(before, header.id).includes(kind), kind);
  assert.deepEqual(at(before, text.id), ['badge-over-content']);
  assert.match(before.also_look, /phone and a computer/);
  // It changed nothing.
  assert.equal(
    (await store().blocks(home.id)).find((one) => one.id === header.id)?.props
      .wordRing,
    'Pots • Glazes • Classes • Studio days •'
  );

  // Fixed as it says, those findings go.
  await store().updateBlock(header.id, {
    name: 'Maya',
    tagline: 'Pots and glazes from my studio in Pune.',
    avatar: fileUrl(appUrl, KEPT),
    avatarSize: 136,
    wordRing: 'Pots • Glazes • Classes • Studio days',
  });
  await store().updateBlock(text.id, {
    text: 'I make pots in Pune.',
    tag: { text: 'About me', place: 'above' },
  });
  const after = await call<Answer>(checkDesignTool, { site_id: MINE });
  assert.deepEqual(at(after, header.id), ['picture-small']);
  assert.deepEqual(at(after, text.id), []);
  await store().removeBlock(header.id);
  await store().removeBlock(text.id);

  // A viewer's agent may check (it only reads); someone else's page is not
  // found; and it takes nothing but site_id.
  assert.equal(
    (await call<Answer>(checkDesignTool, { site_id: VIEWING })).site_id,
    VIEWING
  );
  await fails(checkDesignTool, { site_id: OTHERS }, 'not_found');
  await fails(
    checkDesignTool,
    { site_id: MINE, fix: true },
    'invalid_arguments'
  );
  assert.deepEqual(checkDesignTool.requiredScopes, ['sites:read']);
});

test('suggest_font_pairs offers pairs for the page’s letters and mood, and set_design applies one (app#1154)', async () => {
  const { suggestFontPairsTool } = await import('./font-pair-tool.ts');
  type Pair = {
    pair: string;
    sample: string;
    why: string;
    apply: Record<string, string>;
    heading_font: { font: string };
    body_font: { font: string };
  };
  type Answer = {
    site_id: string;
    letters: string;
    moods?: string[];
    pairs: Pair[];
    next: string;
  };
  const site = await store().current();
  assert.ok(site);
  // The page language is the creator's to set in the editor.
  const language = async (tag: string) =>
    store().setTheme(site.id, {
      ...((await store().theme(site.id)) as Record<string, unknown>),
      language: tag,
    });
  await language('hi');
  const hindi = await call<Answer>(suggestFontPairsTool, {
    site_id: MINE,
    mood: 'calm and classic',
  });
  assert.equal(hindi.letters, 'devanagari');
  assert.deepEqual(hindi.moods, ['calm', 'classic']);
  assert.equal(hindi.pairs[0].pair, 'hindi-classic');
  assert.match(hindi.next, /set_design/);
  // It reads only: the page keeps its fonts until set_design.
  const before = await store().theme(site.id);
  await call(suggestFontPairsTool, { site_id: MINE });
  assert.deepEqual(await store().theme(site.id), before);
  // A pair it made applies by its two fonts joined by +.
  await language('bn');
  const bengali = await call<Answer>(suggestFontPairsTool, {
    site_id: MINE,
    count: 3,
  });
  const made = bengali.pairs.find((one) => one.pair.includes('+'));
  assert.ok(made);
  const applied = await call<{
    design: { heading_font: string; body_font: string };
  }>(setDesign, { site_id: MINE, font_pair: made.pair });
  assert.equal(applied.design.heading_font, made.heading_font.font);
  assert.equal(applied.design.body_font, made.body_font.font);
  for (const input of [
    { site_id: MINE, count: 9 },
    { site_id: MINE, mood: 'x'.repeat(81) },
  ])
    await fails(suggestFontPairsTool, input, 'invalid_arguments');
  await fails(suggestFontPairsTool, { site_id: OTHERS }, 'not_found');
  assert.deepEqual(suggestFontPairsTool.requiredScopes, ['sites:read']);
  await language('en');
  await call(setDesign, { site_id: MINE, look: 'soft' });
});

test('set_design sets the page language, and get_design shows it (ui#471)', async () => {
  type Answer = { design: { language: string } };
  const set = await call<Answer>(setDesign, { site_id: MINE, language: 'ur' });
  assert.equal(set.design.language, 'ur');
  const site = await store().current();
  assert.ok(site);
  assert.equal(readDesign(await store().theme(site.id)).language, 'ur');
  for (const language of ['urdu please', 7, 'x'.repeat(40)])
    await fails(setDesign, { site_id: MINE, language }, 'invalid_arguments');
  const back = await call<Answer>(setDesign, { site_id: MINE, language: null });
  assert.equal(back.design.language, 'en');
});

test('design changes sent at the same moment all stay (#1504)', async () => {
  // As agents do: one setting each, side by side.
  const sent = {
    entrance: 'fade',
    hover: 'glow',
    text_size: 'large',
    language: 'hi',
    section_gap: 41,
    page_width: 701,
    card_corners: 7,
    menu: 'side',
  };
  await Promise.all(
    Object.entries(sent).map(([field, value]) =>
      call(setDesign, { site_id: MINE, [field]: value })
    )
  );
  const { design } = await call<{ design: Record<string, unknown> }>(
    getDesign,
    { site_id: MINE }
  );
  const { section_gap, page_width, card_corners, ...rest } = sent;
  for (const [field, value] of Object.entries(rest))
    assert.equal(design[field], value, field);
  assert.deepEqual(
    { ...(design.sizing as object), button_corners: null },
    { page_width, section_gap, card_corners, button_corners: null }
  );
});

test('an agent’s design change keeps what the creator saved in between (#1504)', async () => {
  const site = await store().current();
  assert.ok(site);
  await call(setDesign, { site_id: MINE, text_size: 'normal', hover: 'lift' });
  // The creator's save lands after the agent read the design: the first
  // save over it finds another one there.
  const real = db.batch.bind(db);
  let between = false;
  const during = new Proxy(db, {
    get(target, key) {
      if (key === 'batch')
        return async (statements: Parameters<typeof real>[0]) => {
          if (!between) {
            between = true;
            const design = readDesign(await store().theme(site.id));
            await store().setTheme(site.id, { ...design, textSize: 'large' });
          }
          return real(statements);
        };
      const value = Reflect.get(target, key);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  await setDesign.execute(
    { site_id: MINE, hover: 'glow' } as never,
    { ...(ctx() as object), custom: { db: during } } as never
  );
  assert.ok(between);
  const { design } = await call<{ design: Record<string, unknown> }>(
    getDesign,
    { site_id: MINE }
  );
  assert.equal(design.hover, 'glow');
  assert.equal(design.text_size, 'large');
});

test('sharing changes sent at the same moment all stay (#1504)', async () => {
  await call(setSharing, { site_id: MINE, title: null, description: null });
  await Promise.all([
    call(setSharing, { site_id: MINE, title: 'Maya' }),
    call(setSharing, { site_id: MINE, description: 'Pots from Leeds' }),
    call(setSharing, { site_id: MINE, bar_color: '#123456' }),
    call(setSharing, {
      site_id: MINE,
      icon: fileUrl(appUrl, KEPT),
    }),
  ]);
  const { sharing } = await call<{ sharing: Record<string, unknown> }>(
    getDesign,
    { site_id: MINE }
  );
  assert.equal(sharing.title, 'Maya');
  assert.equal(sharing.description, 'Pots from Leeds');
  assert.equal(sharing.bar_color, '#123456');
  assert.equal(sharing.icon, fileUrl(appUrl, KEPT));
});

test('a change that keeps losing its turn says so, and isn’t called saved', async () => {
  let tries = 0;
  await assert.rejects(
    overLatest(async () => {
      tries++;
      throw new ChangedMeanwhile();
    })(),
    (error: unknown) =>
      error instanceof McpToolError && error.code === 'conflict'
  );
  assert.ok(tries > 8);
});
