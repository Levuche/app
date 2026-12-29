// The section tools an AI agent changes a draft with (draft-tools.ts),
// against a local D1 with the real migrations: strict checks on what's
// sent, pictures only from the site, never another creator's sections, and
// no overwriting a change the creator just made. Run with `npm test`.
import assert from 'node:assert/strict';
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
import { migratedD1 } from '../../test/d1.ts';
import { blogFeed, madeUpWeb } from '../../test/live-sources.ts';

// Memberships are sold here too, where selling is on (#346).
process.env.MEMBERSHIPS = 'on';

const {
  addSection,
  draftTools,
  getSectionCatalog,
  getSectionSchema,
  listSections,
  removeSection,
  reorderSections,
  updateSection,
  listStylePresets,
  applyStylePreset,
} = await import('./draft-tools.ts');
const { getPage } = await import('./tools.ts');
const { stylePresetStore } = await import('../style-preset-store.ts');
const { presetKeys } = await import('../style-presets.ts');
const { OFFERED_BLOCKS } = await import('../blocks.ts');
const { setSellingAllowed } = await import('../selling/switches.ts');
const { CREATOR_SELLING_WORDS } = await import('../selling-copy.ts');
const { sectionChoices, canAdd } = await import('../section-menu.ts');
const { LINK_BLOCKS } = await import('../blocks.ts');
const { fileUrl } = await import('../files.ts');
const { appUrl } = await import('../site.ts');

// Every key set, so every section is offered; a test below takes one away.
process.env.TWITCH_CLIENT_ID = 'made-up-id';
process.env.TWITCH_CLIENT_SECRET = 'made-up-secret';

const dir = mkdtempSync(join(tmpdir(), 'levuche-draft-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

const MINE = 'a'.repeat(24);
const OTHERS = 'b'.repeat(24);
const VIEWING = 'd'.repeat(24);
/** A site the creator runs as an admin (C7: a form's webhook). */
const RUNS = 'e'.repeat(24);
const KEPT = '0f8d6c1e-5b0a-4c55-9a3e-2b7f1d9c4e10';
const NOT_KEPT = '1f8d6c1e-5b0a-4c55-9a3e-2b7f1d9c4e10';
let othersSection = '';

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
  await siteStore(db, { workspaceId: RUNS }).create('mayaruns');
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
    role:
      id === OTHERS
        ? null
        : id === VIEWING
          ? 'viewer'
          : id === RUNS
            ? 'admin'
            : 'editor',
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

test('a section Levuche has no key for isn’t offered to an agent (#253)', async () => {
  delete process.env.TWITCH_CLIENT_SECRET;
  try {
    for (const tool of [listSections, getSectionCatalog]) {
      const { sections } = await call<{ sections: { type: string }[] }>(
        tool,
        {}
      );
      assert.equal(sections.length, OFFERED_BLOCKS.length - 1);
      assert.ok(!sections.some((one) => one.type === 'live-status'));
    }
    await assert.rejects(call(getSectionSchema, { type: 'live-status' }), {
      message: /doesn’t offer that section/,
    });
  } finally {
    process.env.TWITCH_CLIENT_SECRET = 'made-up-secret';
  }
});

test('list_sections offers every section the editor saves, by name', async () => {
  const { sections } = await call<{
    sections: { type: string; name: string; on_live_page?: string }[];
  }>(listSections, {});
  assert.deepEqual(
    sections.map((s) => s.type),
    [...OFFERED_BLOCKS]
  );
  assert.ok(sections.every((s) => s.name));
  // A player plays on the live page itself (#1223); what can't show there
  // says so, and nothing still says a player only opens its link.
  const live = (type: string) =>
    sections.find((s) => s.type === type)?.on_live_page ?? '';
  for (const type of ['youtube-video', 'spotify-embed', 'tiktok-video'])
    assert.match(live(type), /^Plays on the page itself/, type);
  assert.match(live('amazon-music-embed'), /^Plays on the page itself/);
  assert.match(live('amazon-music-embed'), /artist’s page or a podcast/);
  assert.match(live('link-embed'), /Twitch video opens on Twitch/);
  for (const type of ['calendar-embed', 'ticket-embed', 'booking-embed'])
    assert.match(live(type), /^Shows as a link or button/, type);
  assert.equal(live('link-card'), '');
  assert.ok(sections.find((s) => s.type === 'amazon-music-embed')?.name);
  for (const section of sections)
    assert.doesNotMatch(
      section.on_live_page ?? '',
      /plays only in the editor/,
      section.type
    );
});

test('with a site_id, list_sections and the catalog add the selling sections of a page that may sell', async () => {
  const site = await siteStore(db, { workspaceId: MINE }).current();
  assert.ok(site);
  type Answer = {
    selling_sections?: {
      type: string;
      name: string;
      shows: string;
      can_add: boolean;
      note: string;
      settings?: unknown;
    }[];
  };
  const was = process.env.SELLING;
  try {
    // Selling turned off by staff, or no site_id: nothing about selling.
    process.env.SELLING = 'on';
    assert.ok(await setSellingAllowed(db, site.id, false, 'staff-test'));
    assert.equal(
      (await call<Answer>(listSections, { site_id: MINE })).selling_sections,
      undefined
    );
    assert.ok(await setSellingAllowed(db, site.id, true, 'staff-test'));
    assert.equal(
      (await call<Answer>(listSections, {})).selling_sections,
      undefined
    );

    // Selling on: listed, and an agent may add one, never on sale.
    for (const tool of [listSections, getSectionCatalog]) {
      const answer: Answer = await call<Answer>(tool, { site_id: MINE });
      assert.deepEqual(
        answer.selling_sections?.map((one) => ({
          type: one.type,
          name: one.name,
          shows: one.shows,
          can_add: one.can_add,
          note: one.note,
        })),
        [
          {
            type: 'featured-pack',
            name: 'Featured product',
            shows: 'One product with a Buy button',
            can_add: true,
            note: CREATOR_SELLING_WORDS.agent.canAdd,
          },
          {
            type: 'pack-row',
            name: 'Product in a list',
            shows: 'A product with its price and a Buy button, in a row',
            can_add: true,
            note: CREATOR_SELLING_WORDS.agent.canAdd,
          },
          // #365.
          {
            type: 'lead-magnet',
            name: 'Free download',
            shows: 'Something free people get by email',
            can_add: true,
            note: CREATOR_SELLING_WORDS.agent.canAdd,
          },
          {
            type: 'tip-jar',
            name: 'Tip jar',
            shows: 'Fans tip you an amount they choose',
            can_add: true,
            note: CREATOR_SELLING_WORDS.agent.canAdd,
          },
          // #348.
          {
            type: 'service-card',
            name: 'Service',
            shows: 'Work you do for one buyer, with your questions',
            can_add: true,
            note: CREATOR_SELLING_WORDS.agent.canAdd,
          },
          {
            type: 'pricing-table',
            name: 'Membership',
            shows: 'Up to 4 tiers fans join by the month or the year',
            can_add: true,
            note: CREATOR_SELLING_WORDS.agent.canAdd,
          },
        ]
      );
    }

    // The catalog gives a selling section's settings, as for the others.
    assert.ok(
      (await call<Answer>(getSectionCatalog, { site_id: MINE }))
        .selling_sections?.[0].settings
    );
    assert.equal(
      (await call<Answer>(listSections, { site_id: MINE }))
        .selling_sections?.[0].settings,
      undefined
    );

    // A deploy not built for selling shows none, pilot or not.
    delete process.env.SELLING;
    assert.equal(
      (await call<Answer>(listSections, { site_id: MINE })).selling_sections,
      undefined
    );
  } finally {
    if (was === undefined) delete process.env.SELLING;
    else process.env.SELLING = was;
    await setSellingAllowed(db, site.id, false, 'staff-test');
  }
});

type Schema = {
  type?: string | string[];
  required?: string[];
  additionalProperties?: boolean;
  description?: string;
  properties?: Record<string, Schema>;
  items?: Schema;
};

test('get_section_schema gives what a section holds, and how it looks when asked (#1498)', async () => {
  const image = await call<{
    settings: Schema;
    look_settings: {
      same_for_every_section: string[];
      this_section: string[];
      text_styles_for: string[];
    };
  }>(getSectionSchema, { type: 'site-image' });
  assert.deepEqual(image.settings.required, ['src', 'alt']);
  assert.match(image.settings.properties?.src.description ?? '', /\/files\//);
  assert.equal(image.settings.properties?.tone, undefined, 'no look');
  assert.ok(image.look_settings.same_for_every_section.includes('tone'));
  assert.ok(image.look_settings.this_section.includes('textStyles'));

  const whole = await call<{ settings: Schema; look_settings?: unknown }>(
    getSectionSchema,
    { type: 'site-image', look: true }
  );
  assert.equal(whole.settings.additionalProperties, false);
  assert.deepEqual(whole.settings.required, ['src', 'alt']);
  assert.ok(whole.settings.properties?.tone, 'the look is there');
  assert.equal(whole.look_settings, undefined);
  await fails(
    getSectionSchema,
    { type: 'site-image', look: 'yes' },
    'invalid_arguments'
  );
  await fails(getSectionSchema, { type: 'script-tag' }, 'invalid_arguments');
});

test('every setting of every section is in one of its two answers, and both stay small (#1498)', async () => {
  const size = (value: unknown) => JSON.stringify(value).length;
  for (const type of OFFERED_BLOCKS) {
    const short = await call<{
      settings: Schema;
      look_settings: {
        same_for_every_section: string[];
        this_section: string[];
      };
    }>(getSectionSchema, { type });
    const whole = await call<{ settings: Schema }>(getSectionSchema, {
      type,
      look: true,
    });
    const { same_for_every_section, this_section } = short.look_settings;
    assert.deepEqual(
      [
        ...Object.keys(short.settings.properties ?? {}),
        ...same_for_every_section,
        ...this_section,
      ].sort(),
      Object.keys(whole.settings.properties ?? {}).sort(),
      type
    );
    // A group left to an earlier one names a group that is spelled out.
    const at = (path: string) =>
      path
        .split('.')
        .reduce<Schema | undefined>(
          (one, step) =>
            step.endsWith('[]')
              ? one?.properties?.[step.slice(0, -2)]?.items
              : one?.properties?.[step],
          whole.settings
        );
    for (const [, path] of JSON.stringify(whole.settings).matchAll(
      /The same settings as ([\w.[\]]+?)\."/g
    ))
      assert.ok(at(path)?.properties, `${type} ${path}`);
    // About 4 characters are a token: 5,000 and 15,000 of them.
    assert.ok(size(short) < 20_000, `${type}: ${size(short)}`);
    assert.ok(size(whole) < 60_000, `${type} with its look: ${size(whole)}`);
  }
});

test('get_section_schema names the section’s help page, where it has one (#471)', async () => {
  const image = await call<{ help_url?: string }>(getSectionSchema, {
    type: 'site-image',
  });
  assert.match(
    image.help_url ?? '',
    /^https:\/\/[^/]+\/components\/site-image$/
  );
  const { sections } = await call<{
    sections: { type: string; help_url?: string }[];
  }>(getSectionCatalog, {});
  for (const { type, help_url } of sections)
    assert.ok(help_url?.endsWith(`/components/${type}`), type);
});

test('get_section_schema lists the parts a section draws, by the names its custom style reaches (#735)', async () => {
  const { blockParts, PARTS } = await import('@levuche/ui');
  type Part = { name: string; selector: string; what: string };
  const { parts } = await call<{ parts: Part[] }>(getSectionSchema, {
    type: 'link-list',
  });
  assert.deepEqual(
    parts.map((part) => part.name),
    [...blockParts('link-list')]
  );
  const title = parts.find((part) => part.name === 'title');
  assert.deepEqual(title, {
    name: 'title',
    selector: "[data-part='title']",
    what: PARTS.title,
  });
  // Every section, with its look's badge and status too.
  for (const type of OFFERED_BLOCKS) {
    const one = await call<{ parts: Part[] }>(getSectionSchema, { type });
    const names = one.parts.map((part) => part.name);
    assert.ok(names.includes('tag') && names.includes('status'), type);
    for (const part of one.parts) assert.ok(part.what, `${type} ${part.name}`);
  }
});

test('get_section_catalog gives every section’s settings in a few words each (#1498)', async () => {
  const answer = await call<{
    sections: {
      type: string;
      name: string;
      settings: Record<string, string>;
    }[];
  }>(getSectionCatalog, {});
  assert.deepEqual(
    answer.sections.map((s) => s.type),
    [...OFFERED_BLOCKS]
  );
  for (const section of answer.sections) {
    const one = await call<{ name: string; settings: Schema }>(
      getSectionSchema,
      { type: section.type }
    );
    assert.equal(section.name, one.name);
    assert.deepEqual(
      Object.keys(section.settings),
      Object.keys(one.settings.properties ?? {}),
      section.type
    );
    assert.deepEqual(
      Object.keys(section.settings).filter((name) =>
        section.settings[name].endsWith(', required')
      ),
      Object.keys(section.settings).filter((name) =>
        one.settings.required?.includes(name)
      ),
      section.type
    );
  }
  const image = answer.sections.find((s) => s.type === 'site-image');
  assert.equal(image?.settings.src, 'text, required');
  // All of it was 4 MB, which no agent can read.
  assert.ok(JSON.stringify(answer).length < 40_000);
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

test('a section’s space above and below reaches get_section_schema and add_section (#755)', async () => {
  const { settings } = await call<{
    settings: {
      properties: Record<
        string,
        { properties?: Record<string, { maximum?: number }> }
      >;
    };
  }>(getSectionSchema, { type: 'section-heading', look: true });
  const space = settings.properties.space;
  assert.ok(space, 'the space group is offered');
  assert.equal(space.properties?.top?.maximum, 96);
  assert.equal(space.properties?.bottom?.maximum, 96);

  const added = await call<{ section: Section }>(addSection, {
    site_id: MINE,
    type: 'section-heading',
    settings: { title: 'Spaced', space: { top: 24, bottom: 0 } },
  });
  assert.deepEqual(added.section.settings.space, { top: 24, bottom: 0 });
  await fails(
    addSection,
    {
      site_id: MINE,
      type: 'section-heading',
      settings: { title: 'Too far', space: { top: 500 } },
    },
    'invalid_settings'
  );
});

test('when a section appears and how its items appear reach get_section_schema and update_section (#766)', async () => {
  const { settings } = await call<{
    settings: { properties: Record<string, { enum?: string[] }> };
  }>(getSectionSchema, { type: 'link-list', look: true });
  assert.ok(settings.properties.motion?.enum?.includes('still'));
  assert.deepEqual(settings.properties.itemEntrance?.enum, [
    'together',
    'one-by-one',
  ]);

  const added = await call<{ section: Section }>(addSection, {
    site_id: MINE,
    type: 'section-heading',
    settings: { title: 'Still' },
  });
  // Left unset, the section appears as before.
  assert.equal('motion' in added.section.settings, false);
  const changed = await call<{ section: Section }>(updateSection, {
    site_id: MINE,
    section_id: added.section.section_id,
    settings: { motion: 'still', itemEntrance: 'one-by-one' },
  });
  assert.equal(changed.section.settings.motion, 'still');
  assert.equal(changed.section.settings.itemEntrance, 'one-by-one');
  await fails(
    updateSection,
    {
      site_id: MINE,
      section_id: added.section.section_id,
      settings: { itemEntrance: 'all-at-once' },
    },
    'invalid_settings'
  );
});

test('a section takes free fonts, up to the page’s limit (app#1138)', async () => {
  const { FONT_CATALOGUE, SITE_FONTS } = await import('@levuche/ui');
  const added = await call<{ section: Section }>(addSection, {
    site_id: MINE,
    type: 'section-heading',
    settings: { title: 'Fonts', font: 'g:inter', headingFont: 'g:lora' },
  });
  assert.equal(added.section.settings.font, 'g:inter');
  assert.equal(added.section.settings.headingFont, 'g:lora');
  // A device font stays a font list, as before.
  const device = await call<{ section: Section }>(updateSection, {
    site_id: MINE,
    section_id: added.section.section_id,
    settings: { font: SITE_FONTS[1].stack },
  });
  assert.equal(device.section.settings.font, SITE_FONTS[1].stack);
  // A family that doesn't exist, or a typed font list, is refused.
  for (const font of ['g:no-such-font', "'Comic Sans', cursive"])
    await fails(
      updateSection,
      {
        site_id: MINE,
        section_id: added.section.section_id,
        settings: { font },
      },
      'invalid_settings'
    );

  // Up to 20 families on a page: 19 more, then one too many.
  const ids = FONT_CATALOGUE.map((family) => family.id).filter(
    (id) => id !== 'lora'
  );
  const more: string[] = [];
  for (let at = 0; at < 19; at += 2) {
    const one = await call<{ section: Section }>(addSection, {
      site_id: MINE,
      type: 'section-heading',
      settings: {
        title: `Fonts ${at}`,
        font: `g:${ids[at]}`,
        ...(at + 1 < 19 ? { headingFont: `g:${ids[at + 1]}` } : {}),
      },
    });
    more.push(one.section.section_id);
  }
  await fails(
    updateSection,
    {
      site_id: MINE,
      section_id: added.section.section_id,
      settings: { font: `g:${ids[19]}` },
    },
    'invalid_arguments'
  );
  // A family the page already uses is fine.
  await call(updateSection, {
    site_id: MINE,
    section_id: added.section.section_id,
    settings: { font: `g:${ids[0]}` },
  });
  for (const id of [added.section.section_id, ...more])
    await call(removeSection, { site_id: MINE, section_id: id });
});

test('the schema gives each setting its most characters, and a longer one is refused (#261)', async () => {
  type Property = {
    maxLength?: number;
    description?: string;
    properties?: Record<string, Property>;
    items?: Property;
  };
  const header = await call<{ settings: Property }>(getSectionSchema, {
    type: 'creator-header',
  });
  const name = header.settings.properties?.name;
  assert.equal(name?.maxLength, 80);
  assert.match(name?.description ?? '', /At most 80 characters\./);
  const contact = (
    await call<{ settings: Property }>(getSectionSchema, {
      type: 'save-contact',
    })
  ).settings.properties?.contact?.properties;
  assert.equal(contact?.email?.maxLength, 254);
  assert.match(contact?.email?.description ?? '', /An email address/);
  assert.match(contact?.address?.description ?? '', /At most 300 characters/);
  const faq = (
    await call<{ settings: Property }>(getSectionSchema, {
      type: 'faq-list',
      look: true,
    })
  ).settings.properties?.items?.items?.properties;
  // An answer is rich text (app#1151): room for a document's JSON, and its
  // words held to 2,000.
  assert.equal(faq?.answer?.maxLength, 60_000);
  assert.match(
    faq?.answer?.description ?? '',
    /At most 2000 characters of words/
  );

  const count = (await homeIds()).length;
  await assert.rejects(
    async () =>
      addSection.execute(
        {
          site_id: MINE,
          type: 'creator-header',
          settings: { name: 'x'.repeat(3000) },
        } as never,
        ctx()
      ),
    (error: unknown) =>
      error instanceof McpToolError &&
      error.code === 'invalid_settings' &&
      error.message.includes('Name is 3,000 characters long. Keep it to 80.')
  );
  await fails(
    addSection,
    {
      site_id: MINE,
      type: 'save-contact',
      settings: { contact: { name: 'Asha', email: 'not an email' } },
    },
    'invalid_settings'
  );
  assert.equal((await homeIds()).length, count);
});

test('a link its section can’t use is refused, saying why (#249)', async () => {
  const count = (await homeIds()).length;
  await assert.rejects(
    async () =>
      addSection.execute(
        {
          site_id: MINE,
          type: 'youtube-video',
          settings: { video: 'https://www.youtube.com/@riyabakes' },
        } as never,
        ctx()
      ),
    (error: unknown) =>
      error instanceof McpToolError &&
      error.code === 'invalid_settings' &&
      /YouTube channel, not a video/.test(error.message)
  );
  assert.equal((await homeIds()).length, count);

  // Changing only the channel checks the number already there.
  const { section } = await call<{ section: Section }>(addSection, {
    site_id: MINE,
    type: 'message-card',
    settings: { channel: 'telegram', to: 'riyabakes' },
  });
  await assert.rejects(
    async () =>
      updateSection.execute(
        {
          site_id: MINE,
          section_id: section.section_id,
          settings: { channel: 'whatsapp' },
        } as never,
        ctx()
      ),
    (error: unknown) =>
      error instanceof McpToolError &&
      error.code === 'invalid_settings' &&
      /“riyabakes” isn’t a phone number/.test(error.message)
  );
  const changed = await call<{ section: Section }>(updateSection, {
    site_id: MINE,
    section_id: section.section_id,
    settings: { channel: 'whatsapp', to: '+44 20 7946 0000' },
  });
  assert.equal(changed.section.settings.channel, 'whatsapp');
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

test('only the owner and admins send a form’s answers to a webhook', async () => {
  const form = {
    title: 'Book a call',
    fields: [{ label: 'Your name', required: true }],
  };
  const webhook = { email: true, webhook: 'https://hooks.example.com/x' };
  // An editor builds the form, but answers leaving Levuche aren't theirs.
  await fails(
    addSection,
    {
      site_id: MINE,
      type: 'form-section',
      settings: { ...form, sendTo: webhook },
    },
    'invalid_settings'
  );
  const { section } = await call<{ section: Section }>(addSection, {
    site_id: MINE,
    type: 'form-section',
    settings: form,
  });
  await fails(
    updateSection,
    {
      site_id: MINE,
      section_id: section.section_id,
      settings: { sendTo: webhook },
    },
    'invalid_settings'
  );
  const renamed = await call<{ section: Section }>(updateSection, {
    site_id: MINE,
    section_id: section.section_id,
    settings: { title: 'Ask me', sendTo: { email: false } },
  });
  assert.equal(renamed.section.settings.title, 'Ask me');
  // An admin may.
  const { section: run } = await call<{ section: Section }>(addSection, {
    site_id: RUNS,
    type: 'form-section',
    settings: { ...form, sendTo: webhook },
  });
  assert.deepEqual(run.settings.sendTo, webhook);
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

test('agents list style presets and give a section one (#730)', async () => {
  const store = siteStore(db, { workspaceId: MINE });
  const site = await store.current();
  assert.ok(site);
  const made = await stylePresetStore(db, { workspaceId: MINE }).create(
    site.id,
    {
      name: 'Accent',
      type: 'text-block',
      props: { tone: 'accent', size: 'lg' },
    },
    'u1'
  );
  assert.ok(made && typeof made === 'object');
  const { section } = await call<{ section: Section }>(addSection, {
    site_id: MINE,
    type: 'text-block',
    settings: { text: 'Keep my words', tone: 'muted', radius: 'none' },
  });
  const applied = await call<{ section: Section }>(applyStylePreset, {
    site_id: MINE,
    section_id: section.section_id,
    preset_id: made.id,
  });
  assert.equal(applied.section.settings.text, 'Keep my words');
  assert.equal(applied.section.settings.tone, 'accent');
  assert.equal(applied.section.settings.size, 'lg');
  assert.equal(
    'radius' in applied.section.settings,
    false,
    'preset leaves it unset'
  );

  await call(updateSection, {
    site_id: MINE,
    section_id: section.section_id,
    settings: { size: 'sm' },
  });
  const listed = await call<{
    presets: {
      preset_id: string;
      sections: { section_id: string; own_settings: string[] }[];
    }[];
  }>(listStylePresets, { site_id: MINE });
  const mine = listed.presets.find((one) => one.preset_id === made.id);
  assert.deepEqual(mine?.sections, [
    { section_id: section.section_id, own_settings: ['size'] },
  ]);

  // Another kind of section, another site's section, and a viewer.
  const { section: heading } = await call<{ section: Section }>(addSection, {
    site_id: MINE,
    type: 'section-heading',
    settings: { title: 'Hi there' },
  });
  await fails(
    applyStylePreset,
    { site_id: MINE, section_id: heading.section_id, preset_id: made.id },
    'invalid_arguments'
  );
  await fails(
    applyStylePreset,
    { site_id: MINE, section_id: othersSection, preset_id: made.id },
    'not_found'
  );
  await fails(
    applyStylePreset,
    { site_id: VIEWING, section_id: section.section_id, preset_id: made.id },
    'forbidden'
  );
  const off = await call<{ preset_id: null }>(applyStylePreset, {
    site_id: MINE,
    section_id: section.section_id,
    preset_id: null,
  });
  assert.equal(off.preset_id, null);
});

test('a section’s hovers and tap reach get_section_schema and update_section (#767)', async () => {
  const { settings } = await call<{
    settings: { properties: Record<string, { enum?: string[] }> };
  }>(getSectionSchema, { type: 'link-list', look: true });
  for (const name of ['hover', 'cardHover', 'buttonHover', 'rowHover'])
    assert.deepEqual(settings.properties[name]?.enum, [
      'lift',
      'tint',
      'zoom',
      'glow',
      'none',
    ]);
  assert.deepEqual(settings.properties.tap?.enum, ['auto', 'press', 'none']);
  for (const name of ['hover', 'cardHover', 'buttonHover', 'rowHover', 'tap'])
    assert.ok(presetKeys('link-list').includes(name), name);

  const added = await call<{ section: Section }>(addSection, {
    site_id: MINE,
    type: 'link-list',
    settings: { links: [{ label: 'Shop', href: 'https://example.com/shop' }] },
  });
  // Left unset, the section follows the page, as before.
  for (const name of ['hover', 'cardHover', 'buttonHover', 'rowHover', 'tap'])
    assert.equal(name in added.section.settings, false, name);
  const changed = await call<{ section: Section }>(updateSection, {
    site_id: MINE,
    section_id: added.section.section_id,
    settings: { rowHover: 'glow', buttonHover: 'tint', tap: 'press' },
  });
  assert.equal(changed.section.settings.rowHover, 'glow');
  assert.equal(changed.section.settings.buttonHover, 'tint');
  assert.equal(changed.section.settings.tap, 'press');
  await fails(
    updateSection,
    {
      site_id: MINE,
      section_id: added.section.section_id,
      settings: { tap: 'wobble' },
    },
    'invalid_settings'
  );
});

test('Catch the eye reaches agents and stays on one section of a page (#785)', async () => {
  const { settings } = await call<{
    settings: {
      properties: Record<
        string,
        { properties?: Record<string, { enum?: string[] }> }
      >;
    };
  }>(getSectionSchema, { type: 'link-list', look: true });
  assert.deepEqual(settings.properties.attention?.properties?.effect?.enum, [
    'none',
    'shine',
    'wiggle',
  ]);

  const links = [{ label: 'Shop', href: 'https://example.com/shop' }];
  const first = await call<{ section: Section }>(addSection, {
    site_id: MINE,
    type: 'link-list',
    settings: { links },
  });
  // Left unset, nothing plays, as before.
  assert.equal('attention' in first.section.settings, false);
  const shining = await call<{
    section: Section;
    attention_moved_from?: string[];
  }>(updateSection, {
    site_id: MINE,
    section_id: first.section.section_id,
    settings: { attention: { effect: 'shine', plays: 2 } },
  });
  assert.deepEqual(shining.section.settings.attention, {
    effect: 'shine',
    plays: 2,
  });
  assert.equal(shining.attention_moved_from, undefined);

  // A second section taking it takes it off the first, and says so.
  const second = await call<{
    section: Section;
    attention_moved_from?: string[];
    attention_note?: string;
  }>(addSection, {
    site_id: MINE,
    type: 'link-list',
    settings: { links, attention: { effect: 'wiggle' } },
  });
  assert.deepEqual(second.attention_moved_from, [first.section.section_id]);
  assert.match(second.attention_note ?? '', /one section per page/);
  const { sections } = await call<{ sections: Section[] }>(getPage, {
    site_id: MINE,
  });
  const after = sections.find(
    (one) => one.section_id === first.section.section_id
  );
  assert.equal(after && 'attention' in after.settings, false);
  assert.deepEqual(after?.settings.links, links);

  // A change that leaves the effect as it was moves nothing.
  const retitled = await call<{ attention_moved_from?: string[] }>(
    updateSection,
    {
      site_id: MINE,
      section_id: second.section.section_id,
      settings: { attention: { effect: 'wiggle' } },
    }
  );
  assert.equal(retitled.attention_moved_from, undefined);
  for (const id of [first.section.section_id, second.section.section_id])
    await call(removeSection, { site_id: MINE, section_id: id });
});

test('a membership card’s period sent as "" or null shows no period (B1)', async () => {
  const card = {
    title: 'Every guide',
    price: '$49',
    perks: ['All 13 guides'],
    href: 'https://example.com/join',
  };
  const added = await call<{ section: Section }>(addSection, {
    site_id: MINE,
    type: 'membership-card',
    settings: { ...card, period: '' },
  });
  assert.equal(added.section.settings.period, '');
  assert.deepEqual(added.section.still_needs, []);

  // Set, then emptied with null: saved empty, not removed.
  const set = await call<{ section: Section }>(updateSection, {
    site_id: MINE,
    section_id: added.section.section_id,
    settings: { period: 'year' },
  });
  assert.equal(set.section.settings.period, 'year');
  const emptied = await call<{ section: Section }>(updateSection, {
    site_id: MINE,
    section_id: added.section.section_id,
    settings: { period: null },
  });
  assert.equal(emptied.section.settings.period, '');

  // Left out, it stays left out (and shows no period either, ui #228).
  const plain = await call<{ section: Section }>(addSection, {
    site_id: MINE,
    type: 'membership-card',
    settings: card,
  });
  assert.equal('period' in plain.section.settings, false);

  const { settings } = await call<{
    settings: { properties: Record<string, { description?: string }> };
  }>(getSectionSchema, { type: 'membership-card', look: true });
  assert.match(
    settings.properties.period.description ?? '',
    /send "" or null, to show none/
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

test('a live status’s ring and pulse reach get_section_schema and update_section (Levuche/website#489)', async () => {
  type Property = {
    enum?: string[];
    maximum?: number;
    properties?: Record<string, Property>;
  };
  const { settings } = await call<{ settings: Property }>(getSectionSchema, {
    type: 'text-block',
    look: true,
  });
  const status = settings.properties?.presence?.properties ?? {};
  assert.deepEqual(status.ring?.enum, ['card', 'color', 'none']);
  assert.ok(status.ringColor && status.ringWidth);
  assert.deepEqual(status.pulse?.enum, ['auto', 'none', 'few']);

  const { section } = await call<{ section: Section }>(addSection, {
    site_id: MINE,
    type: 'section-heading',
    settings: { title: 'Open now', presence: { state: 'online' } },
  });
  // A status set before has neither, so its dot looks and moves as before.
  const before = section.settings.presence as Record<string, unknown>;
  assert.equal('ring' in before || 'pulse' in before, false);
  const changed = await call<{ section: Section }>(updateSection, {
    site_id: MINE,
    section_id: section.section_id,
    settings: {
      presence: { state: 'online', ring: 'none', pulse: 'few' },
    },
  });
  assert.deepEqual(changed.section.settings.presence, {
    state: 'online',
    ring: 'none',
    pulse: 'few',
  });
  await call(removeSection, { site_id: MINE, section_id: section.section_id });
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

test('a card picture’s exact size, line, corners and spread reach get_section_schema and update_section (#757)', async () => {
  type Property = {
    type?: string;
    properties?: Record<string, Property>;
    items?: Property;
  };
  const DETAILS = ['width', 'line', 'lineWidth', 'radius', 'spread'];
  for (const type of ['featured-link', 'link-card']) {
    const { settings } = await call<{ settings: Property }>(getSectionSchema, {
      type,
    });
    const media = settings.properties?.media?.properties ?? {};
    for (const name of DETAILS) assert.ok(media[name], `${type} ${name}`);
  }
  const collection = await call<{ settings: Property }>(getSectionSchema, {
    type: 'collection',
  });
  const item = Object.values(collection.settings.properties ?? {}).find(
    (one) => one.items?.properties?.media
  );
  for (const name of DETAILS)
    assert.ok(item?.items?.properties?.media?.properties?.[name], name);
  // The picture group holds the pictures themselves, so it's on Content
  // and a style preset doesn't copy it (see #757).
  assert.equal(presetKeys('featured-link').includes('media'), false);

  const { section } = await call<{ section: Section }>(addSection, {
    site_id: MINE,
    type: 'featured-link',
    settings: {
      title: 'Book a call',
      href: 'https://maya.example/book',
      media: { type: 'photo', name: 'Maya' },
    },
  });
  // A picture saved before this keeps its usual look: none of them is set.
  const before = section.settings.media as Record<string, unknown>;
  for (const name of DETAILS) assert.equal(name in before, false, name);
  const changed = await call<{ section: Section }>(updateSection, {
    site_id: MINE,
    section_id: section.section_id,
    settings: {
      media: {
        type: 'photo',
        name: 'Maya',
        width: 64,
        radius: 8,
        line: '#1a73e8',
        lineWidth: 2,
      },
    },
  });
  assert.deepEqual(changed.section.settings.media, {
    type: 'photo',
    name: 'Maya',
    width: 64,
    radius: 8,
    line: '#1a73e8',
    lineWidth: 2,
  });
  await call(removeSection, { site_id: MINE, section_id: section.section_id });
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

test('badge details, and a badge on a link list row, reach get_section_schema and update_section (#756)', async () => {
  type Property = {
    type?: string;
    description?: string;
    properties?: Record<string, Property>;
    items?: Property;
  };
  const DETAILS = ['line', 'lineWidth', 'size', 'spacing', 'caps', 'x', 'y'];
  const { settings } = await call<{ settings: Property }>(getSectionSchema, {
    type: 'link-list',
    look: true,
  });
  // Every section's badge, from the look: a row's was spelled out first.
  assert.match(
    settings.properties?.tag?.description ?? '',
    /The same settings as links\[\]\.tag\./
  );
  // And each row's own.
  const row = settings.properties?.links?.items?.properties?.tag?.properties;
  for (const name of ['text', ...DETAILS]) assert.ok(row?.[name], name);
  // A style preset copies the section's badge look, since it's on Style.
  assert.ok(presetKeys('link-list').includes('tag'));

  const links = [
    { label: 'Shop', href: 'https://maya.example/shop' },
    { label: 'Blog', href: 'https://maya.example/blog' },
  ];
  const { section } = await call<{ section: Section }>(addSection, {
    site_id: MINE,
    type: 'link-list',
    settings: { links },
  });
  // Rows saved before this have no badge, so they look as before.
  const saved = section.settings.links as Record<string, unknown>[];
  assert.ok(saved.every((one) => !('tag' in one)));
  const changed = await call<{ section: Section }>(updateSection, {
    site_id: MINE,
    section_id: section.section_id,
    settings: {
      links: [
        { ...links[0], tag: { text: 'New', caps: true, lineWidth: 1, x: 4 } },
        links[1],
      ],
    },
  });
  const [first, second] = changed.section.settings.links as Record<
    string,
    unknown
  >[];
  assert.deepEqual(first.tag, { text: 'New', caps: true, lineWidth: 1, x: 4 });
  assert.equal('tag' in second, false);
  await call(removeSection, { site_id: MINE, section_id: section.section_id });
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

test('publish_site says which page a fix is on when the site has several (#1500)', async () => {
  const { publishSite } = await import('./publish-tool.ts');
  const { pageStore } = await import('../page-store.ts');
  const site = await siteStore(db, { workspaceId: MINE }).current();
  assert.ok(site);
  type Fixes = { needs_fixing: { label: string; page?: string }[] };
  const one = await call<Fixes>(publishSite, { site_id: MINE });
  assert.ok(one.needs_fixing.every((fix) => fix.page === undefined));

  const pages = pageStore(db, { workspaceId: MINE });
  const shop = await pages.add(site.id, { title: 'Shop', path: 'shop-1500' }, [
    { type: 'link-list', props: { links: [] } },
  ]);
  assert.ok(shop && typeof shop === 'object');
  try {
    const several = await call<Fixes>(publishSite, { site_id: MINE });
    assert.deepEqual(
      several.needs_fixing
        .filter((fix) => fix.page === 'Shop')
        .map((fix) => fix.label),
      ['Links']
    );
    assert.ok(several.needs_fixing.every((fix) => fix.page));
  } finally {
    assert.ok(await pages.setRemoved(shop.id, true));
  }
});

/** Runs `body` with this deploy built for selling and MINE in the pilot. */
async function inPilot(body: () => Promise<void>) {
  const site = await siteStore(db, { workspaceId: MINE }).current();
  assert.ok(site);
  const was = process.env.SELLING;
  process.env.SELLING = 'on';
  assert.ok(await setSellingAllowed(db, site.id, true, 'staff-test'));
  try {
    await body();
  } finally {
    if (was === undefined) delete process.env.SELLING;
    else process.env.SELLING = was;
    await setSellingAllowed(db, site.id, false, 'staff-test');
  }
}

/** The draft's home page as saved, to prove a refusal wrote nothing. */
const homeNow = async () => {
  const store = siteStore(db, { workspaceId: MINE });
  const site = await store.current();
  assert.ok(site);
  const [home] = await store.pages(site.id);
  return JSON.stringify(await store.blocks(home.id));
};

test('the catalog lists what the editor lists, for pages in and out of the pilot', async () => {
  type Catalog = {
    sections: { type: string }[];
    selling_sections?: { type: string; can_add: boolean }[];
  };
  // The editor's list (Add a section), as the agent can add it: every
  // section the panel adds, its selling sections when the page shows them,
  // and the players only a pasted link adds. Never a locked pack section.
  const expected = (selling: boolean) =>
    [
      ...sectionChoices({ selling })
        .filter((choice) => canAdd(choice))
        .map((choice) => choice.type),
      ...LINK_BLOCKS,
    ].sort();
  const listed = (answer: Catalog) =>
    [
      ...answer.sections.map((one) => one.type),
      ...(answer.selling_sections ?? [])
        .filter((one) => one.can_add)
        .map((one) => one.type),
    ].sort();
  for (const tool of [listSections, getSectionCatalog])
    assert.deepEqual(
      listed(await call<Catalog>(tool, { site_id: MINE })),
      expected(false),
      tool.name
    );
  await inPilot(async () => {
    for (const tool of [listSections, getSectionCatalog])
      assert.deepEqual(
        listed(await call<Catalog>(tool, { site_id: MINE })),
        expected(true),
        tool.name
      );
    const { sections } = await call<Catalog>(getSectionCatalog, {
      site_id: MINE,
    });
    // ui has Reviews, but Levuche doesn't offer it.
    assert.ok(!sections.some((one) => one.type === 'review-summary'));
  });
});

/** The sections that can sell, with the name the agent and editor show. */
const SELLING_SECTIONS = [
  ['featured-pack', 'Featured product'],
  ['pack-row', 'Product in a list'],
  ['tip-jar', 'Tip jar'],
  ['service-card', 'Service'],
  ['pricing-table', 'Membership'],
] as const;

test('update_section and add_section say when a section’s button words won’t read (#753)', async () => {
  type Answer = {
    section: Section;
    style_warnings?: { setting: string; message: string }[];
  };
  const added = await call<Answer>(addSection, {
    site_id: MINE,
    type: 'text-block',
    settings: { buttonStyle: { fill: '#ffffff', ink: '#eeeeee' } },
  });
  assert.equal(added.style_warnings?.[0].setting, 'buttonStyle');
  assert.match(added.style_warnings?.[0].message ?? '', /4\.5:1/);
  // Saved all the same: a warning never stops a change.
  assert.deepEqual(added.section.settings.buttonStyle, {
    fill: '#ffffff',
    ink: '#eeeeee',
  });
  const fixed = await call<Answer>(updateSection, {
    site_id: MINE,
    section_id: added.section.section_id,
    settings: { buttonStyle: { fill: '#111111', ink: '#ffffff' } },
  });
  assert.equal('style_warnings' in fixed, false);
  await call(removeSection, {
    site_id: MINE,
    section_id: added.section.section_id,
  });
});

test('a link list’s row style reaches agents, with a warning when its icon won’t read (#758)', async () => {
  for (const type of ['link-list', 'link-card']) {
    const { settings } = await call<{
      settings: { properties: Record<string, { properties?: object }> };
    }>(getSectionSchema, { type, look: true });
    assert.ok(settings.properties.rowStyle?.properties, type);
  }
  type Answer = {
    section: Section;
    style_warnings?: { setting: string; message: string }[];
  };
  const added = await call<Answer>(addSection, {
    site_id: MINE,
    type: 'link-list',
    settings: { iconColor: '#ffe9d6', rowStyle: { icon: '#fff4ea' } },
  });
  assert.equal(added.style_warnings?.[0].setting, 'rowStyle');
  assert.match(added.style_warnings?.[0].message ?? '', /3:1/);
  assert.deepEqual(added.section.settings.rowStyle, { icon: '#fff4ea' });
  const fixed = await call<Answer>(updateSection, {
    site_id: MINE,
    section_id: added.section.section_id,
    settings: { rowStyle: { icon: '#3a1a00' } },
  });
  assert.equal('style_warnings' in fixed, false);
  await call(removeSection, {
    site_id: MINE,
    section_id: added.section.section_id,
  });
});

test('add_section adds each selling section to a page in the pilot, never on sale (D10)', async () => {
  for (const [type, label] of SELLING_SECTIONS) {
    // Out of the pilot: refused, and nothing written.
    const before = await homeNow();
    await fails(
      addSection,
      { site_id: MINE, type, settings: { title: 'Guide' } },
      'invalid_arguments'
    );
    await fails(getSectionSchema, { type }, 'invalid_arguments');
    assert.equal(await homeNow(), before);

    await inPilot(async () => {
      const { settings } = await call<{
        settings: { properties: Record<string, unknown> };
      }>(getSectionSchema, { type, site_id: MINE });
      // The product's own settings aren't the agent's to send.
      for (const name of ['sell', 'sellLabels', 'price', 'was', 'href'])
        assert.equal(name in settings.properties, false, `${type} ${name}`);
      assert.ok('title' in settings.properties);

      const added = await call<{
        section: Section & { on_sale: boolean };
        note: string;
        next: string;
      }>(addSection, {
        site_id: MINE,
        type,
        settings: { title: 'My guide', detail: 'Forty pages of tips.' },
      });
      assert.equal(added.section.type, type);
      assert.equal(added.section.on_sale, false);
      assert.deepEqual(added.section.still_needs, []);
      assert.equal(added.note, 'Not on sale yet · added by your assistant');
      assert.equal(added.next, CREATOR_SELLING_WORDS.agent.added);
      assert.equal('sell' in added.section.settings, false);

      // The Publish screen lists it under the agent's changes, not on sale.
      const { agentChangeLines } = await import('../publish.ts');
      const store = siteStore(db, { workspaceId: MINE });
      const site = await store.current();
      assert.ok(site);
      const draft = await store.draft(site.id);
      assert.ok(draft);
      const line = agentChangeLines(
        await store.agentChanges(site.id, null),
        draft
      ).find((one) => one.blockId === added.section.section_id);
      assert.deepEqual(
        line && { what: line.what, label: line.label, sale: line.sale },
        {
          what: 'added',
          label,
          sale: 'Not on sale yet · added by your assistant',
        }
      );
      await call(removeSection, {
        site_id: MINE,
        section_id: added.section.section_id,
      });
    });
  }
});

test('settingsProblems refuses any sell an agent sends to either selling section, and nothing is written (D10)', async () => {
  await inPilot(async () => {
    const SELL = { itemId: 'i1', variantId: 'v1', priceId: 'p1' };
    for (const [type] of SELLING_SECTIONS) {
      const before = await homeNow();
      for (const settings of [
        { title: 'Guide', sell: SELL },
        { title: 'Guide', price: 'Made-up price' },
        { title: 'Guide', href: 'https://shop.example/buy' },
        { title: 'Guide', sellLabels: { idle: 'Get it' } },
      ])
        await fails(
          addSection,
          { site_id: MINE, type, settings },
          'invalid_settings'
        );
      assert.equal(await homeNow(), before, type);

      // A selling section the creator put a product in: the agent changes
      // its words, can't touch or empty its sell, and the sell stays.
      const store = siteStore(db, { workspaceId: MINE });
      const site = await store.current();
      assert.ok(site);
      const [home] = await store.pages(site.id);
      const block = await store.addBlock(home.id, type, {
        title: 'Guide',
        sell: SELL,
      });
      assert.ok(block);
      const was = await homeNow();
      for (const settings of [
        { sell: null },
        { sell: { itemId: 'i2' } },
        { sellLabels: { idle: 'Get it' } },
        { price: 'Made-up price' },
      ])
        await fails(
          updateSection,
          { site_id: MINE, section_id: block.id, settings },
          'invalid_settings'
        );
      assert.equal(await homeNow(), was, type);
      const { section } = await call<{
        section: Section & {
          on_sale?: boolean;
          product_picked?: boolean;
          sale?: string;
        };
      }>(updateSection, {
        site_id: MINE,
        section_id: block.id,
        settings: { title: 'New guide' },
      });
      assert.deepEqual(section.settings, { title: 'New guide', sell: SELL });
      // A picked product isn't a sale (#1039): the answer never says
      // on_sale: true, which only the selling checks can know. It says a
      // product is picked and names the tool that reads where it stands.
      assert.equal('on_sale' in section, false, type);
      assert.equal(section.product_picked, true);
      assert.match(section.sale ?? '', /get_selling_status/);
      await store.removeBlock(block.id);
    }

    // A section that already sells: an agent can't send a sell either.
    const before = await homeNow();
    await fails(
      addSection,
      { site_id: MINE, type: 'booking-card', settings: { sell: SELL } },
      'invalid_settings'
    );
    assert.equal(await homeNow(), before);
  });
});

test('a form question’s width reaches get_section_schema and update_section (#764)', async () => {
  const { settings } = await call<{
    settings: {
      properties: Record<
        string,
        { items?: { properties?: Record<string, { enum?: string[] }> } }
      >;
    };
  }>(getSectionSchema, { type: 'form-section' });
  assert.deepEqual(settings.properties.fields?.items?.properties?.width?.enum, [
    'full',
    'half',
  ]);

  const added = await call<{ section: Section }>(addSection, {
    site_id: MINE,
    type: 'form-section',
    settings: {
      title: 'Say hello',
      fields: [
        { label: 'Your name', type: 'text' },
        { label: 'Your email', type: 'email' },
      ],
    },
  });
  // A form saved before the setting has no width, so it draws as before.
  const before = added.section.settings.fields as Record<string, unknown>[];
  assert.equal(
    before.some((field) => 'width' in field),
    false
  );
  const changed = await call<{ section: Section }>(updateSection, {
    site_id: MINE,
    section_id: added.section.section_id,
    settings: {
      fields: [
        { label: 'Your name', type: 'text', width: 'half' },
        { label: 'Your email', type: 'email', width: 'half' },
      ],
    },
  });
  assert.deepEqual(
    (changed.section.settings.fields as { width?: string }[]).map(
      (field) => field.width
    ),
    ['half', 'half']
  );
  await fails(
    updateSection,
    {
      site_id: MINE,
      section_id: added.section.section_id,
      settings: {
        fields: [{ label: 'Your name', type: 'text', width: 'third' }],
      },
    },
    'invalid_settings'
  );
});

test('a profile’s photo, tick and name details reach get_section_schema and update_section (#759)', async () => {
  type Property = {
    type?: string;
    minimum?: number;
    maximum?: number;
    enum?: string[];
    properties?: Record<string, Property>;
  };
  const { settings } = await call<{ settings: Property }>(getSectionSchema, {
    type: 'creator-header',
    look: true,
  });
  const details = settings.properties?.headerStyle?.properties ?? {};
  assert.deepEqual(Object.keys(details).sort(), [
    'gap',
    'gapColor',
    'nameSize',
    'nameSpacing',
    'ringColor',
    'ringWidth',
    'tickLine',
    'tickLineWidth',
    'tickPlace',
    'tickSize',
  ]);
  assert.deepEqual(details.tickPlace?.enum, ['name', 'photo']);
  assert.equal(details.nameSize?.maximum, 64);
  // A style preset copies it, since it's on the Style tab.
  assert.ok(presetKeys('creator-header').includes('headerStyle'));

  const { section } = await call<{ section: Section }>(addSection, {
    site_id: MINE,
    type: 'creator-header',
    settings: { name: 'Maya' },
  });
  // A profile that never sets it saves none, so it looks as before.
  assert.equal('headerStyle' in section.settings, false);
  const changed = await call<{ section: Section }>(updateSection, {
    site_id: MINE,
    section_id: section.section_id,
    settings: {
      headerStyle: { ringWidth: 3, gap: 2, tickPlace: 'photo', nameSize: 40 },
    },
  });
  assert.deepEqual(changed.section.settings.headerStyle, {
    ringWidth: 3,
    gap: 2,
    tickPlace: 'photo',
    nameSize: 40,
  });
  await fails(
    updateSection,
    {
      site_id: MINE,
      section_id: section.section_id,
      settings: { headerStyle: { nameSize: 200 } },
    },
    'invalid_settings'
  );
  await call(removeSection, { site_id: MINE, section_id: section.section_id });
});

test('update_section takes rich text as a document or markdown, where the field draws it (app#1151)', async () => {
  const doc = {
    v: 1,
    blocks: [
      {
        type: 'paragraph',
        style: 'title',
        lines: [
          [
            { type: 'text', text: 'Hello ' },
            {
              type: 'font',
              font: 'g:lora',
              children: [
                {
                  type: 'color',
                  color: '#c2410c',
                  children: [{ type: 'text', text: 'there' }],
                },
              ],
            },
          ],
        ],
      },
    ],
  };
  const { section } = await call<{ section: Section }>(addSection, {
    site_id: MINE,
    type: 'text-block',
    settings: { text: doc },
  });
  // Sent as an object, kept as its JSON text.
  assert.equal(section.settings.text, JSON.stringify(doc));
  // Markdown still works.
  const markdown = await call<{ section: Section }>(updateSection, {
    site_id: MINE,
    section_id: section.section_id,
    settings: { text: 'Plain **bold**' },
  });
  assert.equal(markdown.section.settings.text, 'Plain **bold**');
  // As JSON text too, and many marks over few words still fit.
  const long = {
    v: 1,
    blocks: [
      {
        type: 'paragraph',
        lines: Array.from({ length: 80 }, () => [
          {
            type: 'color',
            color: '#c2410c',
            children: [{ type: 'text', text: 'word' }],
          },
        ]),
      },
    ],
  };
  assert.ok(JSON.stringify(long).length > 2000);
  await call(updateSection, {
    site_id: MINE,
    section_id: section.section_id,
    settings: { text: JSON.stringify(long) },
  });
  // Five fonts, or a document in a field that draws plain words, is refused.
  const fonts = {
    v: 1,
    blocks: [
      {
        type: 'paragraph',
        lines: [
          ['g:inter', 'g:lora', 'g:roboto', 'heading', 'g:poppins'].map(
            (font) => ({
              type: 'font',
              font,
              children: [{ type: 'text', text: font }],
            })
          ),
        ],
      },
    ],
  };
  await fails(
    updateSection,
    {
      site_id: MINE,
      section_id: section.section_id,
      settings: { text: fonts },
    },
    'invalid_settings'
  );
  const heading = await call<{ section: Section }>(addSection, {
    site_id: MINE,
    type: 'section-heading',
    settings: { title: 'A title' },
  });
  await fails(
    updateSection,
    {
      site_id: MINE,
      section_id: heading.section.section_id,
      settings: { title: JSON.stringify(doc) },
    },
    'invalid_settings'
  );
  // The schema tells agents, with room for the JSON.
  const { settings } = await call<{
    settings: {
      properties: Record<string, { maxLength?: number; description?: string }>;
    };
  }>(getSectionSchema, { type: 'text-block' });
  assert.ok((settings.properties.text.maxLength ?? 0) > 2000);
  assert.match(settings.properties.text.description ?? '', /"v":1/);
});

/** A bucket in memory, for the pictures a read keeps. */
const memoryBucket = () => {
  const objects = new Map<string, Uint8Array>();
  return {
    async put(key: string, value: Uint8Array) {
      objects.set(key, value);
    },
    async get() {
      return null;
    },
    async delete(keys: string | string[]) {
      for (const key of [keys].flat()) objects.delete(key);
    },
  };
};

type ReadAnswer = {
  section: Section;
  read_now?: string;
  not_read?: string;
};

/** Calls a tool with these made-up sites standing in for the web. */
const callReading = async (
  tool: { execute: (input: never, ctx: never) => unknown },
  input: unknown,
  web: ReturnType<typeof madeUpWeb>
) =>
  (await tool.execute(
    input as never,
    {
      ...(ctx() as object),
      custom: { db, files: memoryBucket(), webFetch: web.fetch },
    } as never
  )) as ReadAnswer;

test('add_section reads a section that shows another site’s details, so it can be published', async () => {
  const web = madeUpWeb({
    'https://blog.example.com/feed.xml': blogFeed([
      { title: 'First loaf', day: '2026-12-01' },
    ]),
  });
  const added = await callReading(
    addSection,
    {
      site_id: MINE,
      type: 'latest-posts',
      settings: { feed: 'https://blog.example.com/feed.xml' },
    },
    web
  );
  assert.deepEqual(added.section.still_needs, []);
  assert.match(added.read_now ?? '', /just now/);
  assert.equal(added.not_read, undefined);

  // A change that leaves the link alone doesn't read it again.
  const asked = web.asked.length;
  const renamed = await callReading(
    updateSection,
    {
      site_id: MINE,
      section_id: added.section.section_id,
      settings: { title: 'From the blog' },
    },
    web
  );
  assert.equal(web.asked.length, asked);
  assert.equal(renamed.read_now, undefined);
  assert.deepEqual(renamed.section.still_needs, []);

  // A new link is read; one that can't be is said, and waited for.
  const gone = await callReading(
    updateSection,
    {
      site_id: MINE,
      section_id: added.section.section_id,
      settings: { feed: 'https://gone.example.com/feed.xml' },
    },
    web
  );
  assert.deepEqual(gone.section.still_needs, ['The posts from your blog']);
  assert.match(gone.not_read ?? '', /Call update_section with its link/);
  // Publish's list says what an agent can do, not which button to press.
  const { publishSite } = await import('./publish-tool.ts');
  const { needs_fixing } = await call<{
    needs_fixing: { section_id: string | null; problems: string[] }[];
  }>(publishSite, { site_id: MINE });
  const waiting = needs_fixing.find(
    (one) => one.section_id === added.section.section_id
  );
  assert.match(waiting?.problems.join() ?? '', /Call update_section/);
  assert.doesNotMatch(waiting?.problems.join() ?? '', /Choose Get/);
  web.answers['https://gone.example.com/feed.xml'] = blogFeed([
    { title: 'Back again', day: '2026-12-02' },
  ]);
  const back = await callReading(
    updateSection,
    {
      site_id: MINE,
      section_id: added.section.section_id,
      settings: { feed: 'https://gone.example.com/feed.xml' },
    },
    web
  );
  assert.deepEqual(back.section.still_needs, []);
  assert.match(back.read_now ?? '', /just now/);
});

test('add_section reads a GitHub profile, and says when GitHub has none', async () => {
  const web = madeUpWeb({
    'https://api.github.com/users/mayamakes': {
      json: {
        login: 'mayamakes',
        name: 'Maya Makes',
        bio: 'Bread and code',
        public_repos: 0,
        followers: 3,
        html_url: 'https://github.com/mayamakes',
      },
    },
    'https://api.github.com/users/mayamakes/repos?type=owner&per_page=100&page=1':
      { json: [] },
  });
  const read = await callReading(
    addSection,
    {
      site_id: MINE,
      type: 'github-profile',
      settings: { profile: 'https://github.com/mayamakes' },
    },
    web
  );
  assert.deepEqual(read.section.still_needs, []);
  const none = await callReading(
    addSection,
    {
      site_id: MINE,
      type: 'github-profile',
      settings: { profile: 'https://github.com/nobodyhere' },
    },
    web
  );
  assert.deepEqual(none.section.still_needs, ['The profile from GitHub']);
  assert.match(none.not_read ?? '', /GitHub has no profile by that name/);
});

test('a section with no link yet isn’t read', async () => {
  const web = madeUpWeb();
  const empty = await callReading(
    addSection,
    { site_id: MINE, type: 'package-stats' },
    web
  );
  assert.equal(web.asked.length, 0);
  assert.equal(empty.read_now, undefined);
  assert.equal(empty.not_read, undefined);
});
