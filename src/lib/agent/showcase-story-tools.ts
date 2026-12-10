// levuche.com's showcase stories for showcase publishers' agents (owner,
// 9 Dec 2026): list, read, write and delete the case studies on
// levuche.com/showcases, and upload their pictures. Only a showcase
// publisher (src/lib/staff.ts isShowcasePublisher: on the Levuche team, and
// in SHOWCASE_PUBLISHERS when that is set, checked again on every call from their
// Buildbase profile) gets anything; everyone else, creators included, is
// told the tool isn't for them. The public only reads published stories,
// on levuche.com. The writes use the app's own showcases key, never the
// publisher's session (src/lib/showcase-stories.ts).
import {
  defineMcpTool,
  McpToolError,
  type McpToolContext,
} from '@buildbase/sdk/mcp';
import { buildbase } from '../buildbase-config.ts';
import { stripPictureData } from '../pictures.ts';
import { permanentShowcaseByHandle } from '../showcase-store.ts';
import {
  checkPicture,
  DEVICES,
  FACT_LIMITS,
  fetchPicture,
  LIMITS,
  pageHandleOf,
  readImageSizes,
  readStory,
  RELATIONSHIPS,
  type ShowcaseStories,
  showcaseStories,
  StoriesError,
  type StoredStory,
  type StoryInput,
  storyRecord,
  SLUG_PATTERN,
  STATUSES,
} from '../showcase-stories.ts';
import type { SiteSnapshot } from '../db.ts';
import { siteAddress } from '../handle.ts';
import {
  cloudflareShooter,
  ScreenshotError,
  screenshotConfig,
  SHOT_DEVICES,
  type ShotDevice,
} from '../page-screenshots.ts';
import { showcaseProfile } from '../showcase.ts';
import { websiteUrl } from '../site.ts';
import { isShowcasePublisher } from '../staff.ts';
import { pictureBytes } from './picture-tool.ts';
import { type AgentContext, inputOf, SCOPES } from './tools.ts';

/** The person behind the agent, when they're a showcase publisher. */
async function publisherOnly(ctx: McpToolContext<AgentContext>) {
  const profile = await ctx.bb.users.getProfile().catch(() => null);
  if (!profile || !isShowcasePublisher(profile))
    throw new McpToolError(
      'This tool is for Levuche’s showcase publishers only. Your account isn’t one.',
      { code: 'forbidden' }
    );
  return profile;
}

/** The collection, through the test stand-in or the showcases key. */
function stories(ctx: McpToolContext<AgentContext>): ShowcaseStories {
  if (ctx.custom.showcaseStories) return ctx.custom.showcaseStories;
  const token = process.env.SHOWCASES_BUILDBASE_TOKEN?.trim();
  if (!token)
    throw new McpToolError(
      'Showcase stories aren’t set up here yet: the app has no showcases key (docs/DEPLOY.md).',
      { code: 'not_now' }
    );
  return showcaseStories({ serverUrl: buildbase.serverUrl, token });
}

/** Buildbase's refusals, in words the agent can act on. */
async function asked<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof McpToolError) throw error;
    if (error instanceof StoriesError)
      throw new McpToolError(
        error.status === 401 || error.status === 403
          ? 'Buildbase refused the app’s showcases key. Ask the owner to check its role (docs/DEPLOY.md).'
          : `Buildbase said: ${error.message}`,
        { code: error.status === 404 ? 'not_found' : 'not_now' }
      );
    throw error;
  }
}

const slugInput = {
  type: 'string',
  description:
    'The story’s slug: its address is levuche.com/showcases/<slug>. Lowercase letters, numbers and single hyphens.',
  pattern: SLUG_PATTERN.source,
  maxLength: LIMITS.slug,
} as const;

const addressOf = (slug: unknown) => `${websiteUrl}/showcases/${String(slug)}`;

const summaryOf = (story: StoredStory) => ({
  slug: story.data.slug,
  title: readStory(story.data).title,
  status: story.data.status === 'published' ? 'published' : 'draft',
  relationship: story.data.relationship,
  published_at: story.data.published_at || null,
  order: story.data.order === '' ? null : (story.data.order ?? null),
  address: addressOf(story.data.slug),
});

/** A stored story as the agent reads it: text as written, lists as lists. */
function storyOf(story: StoredStory) {
  const { data } = story;
  return {
    ...summaryOf(story),
    ...readStory(data),
    brand_url: data.brand_url,
    cover_image: data.cover_image,
  };
}

export const listShowcaseStories = defineMcpTool<never, AgentContext>({
  name: 'list_showcase_stories',
  title: 'List levuche.com showcase stories (showcase publishers only)',
  description:
    'Showcase publishers only. Lists the case studies on levuche.com/showcases, drafts included: slug, title, status and address.',
  inputSchema: {
    type: 'object',
    properties: {
      status: {
        type: 'string',
        enum: [...STATUSES],
        description: 'Only drafts, or only published stories.',
      },
    },
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  requiredScopes: [SCOPES.read],
  async execute(input, ctx) {
    await publisherOnly(ctx);
    const { status } = inputOf(input, ['status']);
    const all = await asked(() => stories(ctx).list());
    const seen = new Set<unknown>();
    const shown = all
      .filter((story) => {
        // The website shows the newest record of a slug only.
        if (seen.has(story.data.slug)) return false;
        seen.add(story.data.slug);
        return true;
      })
      .map(summaryOf)
      .filter((story) => !status || story.status === status);
    return { stories: shown };
  },
});

export const getShowcaseStory = defineMcpTool<never, AgentContext>({
  name: 'get_showcase_story',
  title: 'Read a levuche.com showcase story (showcase publishers only)',
  description:
    'Showcase publishers only. Every field of one case study on levuche.com/showcases, its MDX body included, by slug.',
  inputSchema: {
    type: 'object',
    properties: { slug: slugInput },
    required: ['slug'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  requiredScopes: [SCOPES.read],
  async execute(input, ctx) {
    await publisherOnly(ctx);
    const { slug } = inputOf(input, ['slug']);
    const story = await asked(() => stories(ctx).find(String(slug)));
    if (!story)
      throw new McpToolError(`No showcase story has the slug ${slug}.`, {
        code: 'not_found',
      });
    return storyOf(story);
  },
});

/**
 * Keeps a picture's bytes as a public file for levuche.com/showcases, with
 * camera and location data taken out, and answers its address and size.
 */
async function keepPicture(
  ctx: McpToolContext<AgentContext>,
  bytes: Uint8Array,
  name: string
) {
  const checked = checkPicture(bytes);
  if (!checked.ok)
    throw new McpToolError(checked.error, { code: 'invalid_arguments' });
  const clean = stripPictureData(bytes, checked.info.type);
  if (!clean)
    throw new McpToolError('The picture’s file is broken.', {
      code: 'invalid_arguments',
    });
  const base =
    name
      .toLowerCase()
      .replace(/\.[a-z0-9]+$/, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'picture';
  const ext = checked.info.type.split('/')[1].replace('jpeg', 'jpg');
  const address = await asked(() =>
    stories(ctx).upload(
      `showcase-${base}-${crypto.randomUUID().slice(0, 8)}.${ext}`,
      clean,
      checked.info.type
    )
  );
  return { address, width: checked.info.width, height: checked.info.height };
}

export const uploadShowcasePicture = defineMcpTool<never, AgentContext>({
  name: 'upload_showcase_picture',
  title: 'Upload a picture for a showcase story (showcase publishers only)',
  description:
    'Showcase publishers only. Keeps a JPEG, PNG or WebP picture (at most 5 MB) as a public file for levuche.com/showcases, with camera and location data taken out. Send url, a public https address the app fetches itself (best for screenshots), or data, the file as base64 (only for small pictures: an agent writes every character). Use the answer’s address as cover_image, a screenshot’s src, or a picture in the body.',
  inputSchema: {
    type: 'object',
    properties: {
      data: {
        type: 'string',
        description:
          'The picture’s file, as base64. For anything past a few KB, send url instead.',
        maxLength: 7_100_000,
      },
      url: {
        type: 'string',
        description:
          'A public https address of the picture, which the app fetches (instead of data).',
        maxLength: 2000,
      },
      name: {
        type: 'string',
        description: 'A short file name, such as sample-studio-phone.png.',
        maxLength: 120,
      },
    },
    required: ['name'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: false, openWorldHint: true },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    await publisherOnly(ctx);
    const { data, url, name } = inputOf(input, ['data', 'url', 'name']);
    if ((data === undefined) === (url === undefined))
      throw new McpToolError(
        'Send the picture as url (a public https address) or as data (base64), one of them.',
        { code: 'invalid_arguments' }
      );
    let bytes: Uint8Array | null;
    if (url !== undefined) {
      const fetched = await fetchPicture(
        String(url),
        ctx.custom.pictureFetch ?? fetch
      );
      if (!fetched.ok)
        throw new McpToolError(fetched.error, { code: 'invalid_arguments' });
      bytes = fetched.bytes;
    } else {
      bytes = pictureBytes(String(data ?? ''));
      if (!bytes)
        throw new McpToolError('data is the picture’s file as base64.', {
          code: 'invalid_arguments',
        });
    }
    const kept = await keepPicture(ctx, bytes, String(name ?? ''));
    return {
      ...kept,
      next: 'Use address in save_showcase_story: cover_image, a screenshot’s src, or <Screenshot src="…" /> in the body.',
    };
  },
});

const screenshotInput = {
  type: 'object',
  properties: {
    src: {
      type: 'string',
      description: 'An address from upload_showcase_picture.',
    },
    alt: { type: 'string', description: 'What the picture shows.' },
    caption: { type: 'string' },
    device: { type: 'string', enum: [...DEVICES] },
  },
  required: ['src', 'alt'],
  additionalProperties: false,
} as const;

const STORY_KEYS = [
  'slug',
  'title',
  'summary',
  'brand_name',
  'brand_url',
  'relationship',
  'cover_image',
  'screenshots',
  'tools_used',
  'tags',
  'body',
  'status',
  'published_at',
  'order',
  'niche',
  'use_case',
  'style',
  'live_url',
  'made_with',
] as const;

export const saveShowcaseStory = defineMcpTool<never, AgentContext>({
  name: 'save_showcase_story',
  title:
    'Add or change a levuche.com showcase story (showcase publishers only)',
  description:
    'Showcase publishers only. Adds a case study to levuche.com/showcases, or changes the one with this slug (only the fields sent change). A new story needs title, summary, brand_name, brand_url, relationship, cover_image, screenshots and body, and starts as a draft unless status is published. Pictures must come from upload_showcase_picture. The body is MDX with Screenshot, DeviceGallery, BeforeAfter, PromptBlock, Steps/Step, SettingsTable, Callout and CodeBlock; never link to Levuche share, showcase, preview or claim links. Use relationship demo-public-info for a page built from a brand’s public information.',
  inputSchema: {
    type: 'object',
    properties: {
      slug: slugInput,
      title: { type: 'string', maxLength: LIMITS.title },
      summary: {
        type: 'string',
        maxLength: LIMITS.summary,
        description:
          '1 to 2 sentences: the card text and the meta description.',
      },
      brand_name: { type: 'string', maxLength: LIMITS.brand_name },
      brand_url: { type: 'string', description: 'The brand’s web address.' },
      relationship: { type: 'string', enum: [...RELATIONSHIPS] },
      cover_image: {
        type: 'string',
        description: 'An address from upload_showcase_picture.',
      },
      screenshots: { type: 'array', items: screenshotInput, minItems: 1 },
      tools_used: { type: 'array', items: { type: 'string' } },
      tags: { type: 'array', items: { type: 'string' } },
      body: { type: 'string', maxLength: LIMITS.body, description: 'MDX.' },
      status: {
        type: 'string',
        enum: [...STATUSES],
        description: 'draft (the default for a new story) or published.',
      },
      published_at: {
        type: 'string',
        description:
          'A date, such as 2026-12-09: the gallery shows newest first.',
      },
      order: {
        type: ['integer', 'null'],
        description: 'Manual order, lowest first; null for none.',
      },
      niche: {
        type: 'string',
        maxLength: FACT_LIMITS.word,
        description:
          'Who the page is for, such as bakery or fitness coach. levuche.com filters by it.',
      },
      use_case: {
        type: 'string',
        maxLength: FACT_LIMITS.word,
        description:
          'What the page is for, such as link in bio, portfolio or launch page. levuche.com filters by it.',
      },
      style: {
        type: 'string',
        maxLength: FACT_LIMITS.word,
        description: 'Its look in a few words, such as dark minimal.',
      },
      live_url: {
        type: 'string',
        description:
          'The live example: a PERMANENT showcase page’s own address (make_showcase with permanent), such as https://maya.levuche.page. Never a share, preview or claim link, and never a page made for a real customer to claim.',
      },
      made_with: {
        type: 'array',
        items: { type: 'string', maxLength: FACT_LIMITS.madeWithItem },
        maxItems: FACT_LIMITS.madeWith,
        description:
          'The sections and prompts the page was made with, one per item.',
      },
    },
    required: ['slug'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: false, openWorldHint: false },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    await publisherOnly(ctx);
    const story = inputOf(input, STORY_KEYS) as unknown as StoryInput;
    const store = stories(ctx);
    const existing = await asked(() => store.find(String(story.slug ?? '')));
    const record = storyRecord(story, !existing, existing?.data ?? null);
    // The live example is a permanent showcase, never a page someone can
    // claim (owner policy, app#739, app#741).
    const handle = story.live_url ? pageHandleOf(String(story.live_url)) : null;
    if (
      record.ok &&
      handle &&
      ctx.custom.db &&
      !(await permanentShowcaseByHandle(ctx.custom.db, handle))
    )
      throw new McpToolError(
        `live_url: ${handle} isn’t a permanent showcase. Make it one first with make_showcase and permanent: true; a page made for a customer to claim is never a live example.`,
        { code: 'invalid_arguments' }
      );
    if (!record.ok)
      throw new McpToolError(record.problems.join(' '), {
        code: 'invalid_arguments',
      });
    const { data } = record;
    if (record.pictures.length) {
      const before = readImageSizes(existing?.data.image_sizes);
      const sizes = await store.measure(record.pictures, before);
      const json = JSON.stringify(sizes);
      if (json !== JSON.stringify(before) && json.length <= LIMITS.image_sizes)
        data.image_sizes = json;
    }
    const saved = await asked(() =>
      existing ? store.update(existing.record_id, data) : store.create(data)
    );
    const merged = {
      ...saved,
      data: { ...existing?.data, ...saved.data, ...data },
    };
    return {
      ...summaryOf(merged),
      saved: existing ? 'changed' : 'added',
      note:
        merged.data.status === 'published'
          ? 'It is on levuche.com/showcases within a minute.'
          : 'It is a draft: only the preview link shows it.',
    };
  },
});

export const deleteShowcaseStory = defineMcpTool<never, AgentContext>({
  name: 'delete_showcase_story',
  title: 'Delete a levuche.com showcase story (showcase publishers only)',
  description:
    'Showcase publishers only. Deletes the case study with this slug from levuche.com/showcases, every record of it. It can’t be brought back: to take it off the site for now, save it with status draft instead. Send confirm: true.',
  inputSchema: {
    type: 'object',
    properties: {
      slug: slugInput,
      confirm: {
        type: 'boolean',
        description: 'true, to say the story should be deleted for good.',
      },
    },
    required: ['slug', 'confirm'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    openWorldHint: false,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    await publisherOnly(ctx);
    const { slug, confirm } = inputOf(input, ['slug', 'confirm']);
    if (confirm !== true)
      throw new McpToolError(
        'Nothing deleted: send confirm: true to delete it for good, or save it as a draft to take it off the site.',
        { code: 'invalid_arguments' }
      );
    const store = stories(ctx);
    const all = await asked(() => store.list());
    const records = all.filter((story) => story.data.slug === slug);
    if (!records.length)
      throw new McpToolError(`No showcase story has the slug ${slug}.`, {
        code: 'not_found',
      });
    for (const record of records)
      await asked(() => store.remove(record.record_id));
    return { slug, deleted: records.length };
  },
});

/** The page's own name, from its home page's profile section. */
function brandOf(draft: SiteSnapshot, handle: string): string {
  const home = draft.pages.find((page) => page.path === '') ?? draft.pages[0];
  const header = home?.blocks.find((block) => block.type === 'creator-header');
  const name = (header?.props as { name?: unknown } | undefined)?.name;
  const text = typeof name === 'string' ? name.trim() : '';
  return (text || `@${handle}`).slice(0, LIMITS.brand_name);
}

const DEVICE_WORDS: Record<ShotDevice, string> = {
  computer: 'on a computer',
  tablet: 'on a tablet',
  phone: 'on a phone',
};

export const makeShowcaseStory = defineMcpTool<never, AgentContext>({
  name: 'make_showcase_story',
  title:
    'Start a showcase story from a permanent showcase, with screenshots (showcase publishers only)',
  description:
    'Showcase publishers only. One step from a permanent showcase page (make_showcase with permanent) to a DRAFT story on levuche.com/showcases: fills slug, title, summary, brand_name, brand_url, relationship and live_url from the page, takes its first screen on a computer, a tablet and a phone on the server, keeps them as the cover and screenshots, and saves a starter body with them. It never publishes and never changes a story that exists. When screenshots aren’t switched on here, it saves nothing and answers the filled fields, so you can upload pictures with upload_showcase_picture and save with save_showcase_story. Rewrite the summary and body with save_showcase_story before publishing.',
  inputSchema: {
    type: 'object',
    properties: {
      page: {
        type: 'string',
        description:
          'The permanent showcase: its handle (maya) or its own address (https://maya.levuche.page).',
        maxLength: 300,
      },
      slug: {
        ...slugInput,
        description: `${slugInput.description} Left out: the page’s handle.`,
      },
      title: { type: 'string', maxLength: LIMITS.title },
      summary: { type: 'string', maxLength: LIMITS.summary },
      relationship: {
        type: 'string',
        enum: [...RELATIONSHIPS],
        description:
          'demo-public-info (the default: a page built from a brand’s public information) or our-product.',
      },
    },
    required: ['page'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: false, openWorldHint: true },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    await publisherOnly(ctx);
    const given = inputOf(input, [
      'page',
      'slug',
      'title',
      'summary',
      'relationship',
    ]);
    const pageGiven = String(given.page ?? '').trim();
    const handle = (
      /^https?:/i.test(pageGiven) ? pageHandleOf(pageGiven) : pageGiven
    )
      ?.replace(/^@/, '')
      .toLowerCase();
    const showcase =
      handle && ctx.custom.db
        ? await permanentShowcaseByHandle(ctx.custom.db, handle)
        : null;
    if (!handle || !showcase)
      throw new McpToolError(
        `${pageGiven || 'That page'} isn’t a permanent showcase. Make it one first with make_showcase and permanent: true; a page made for a customer to claim is never a live example.`,
        { code: 'invalid_arguments' }
      );
    const slug = String(given.slug ?? showcase.handle);
    const store = stories(ctx);
    if (await asked(() => store.find(slug)))
      throw new McpToolError(
        `A story with the slug ${slug} exists already. Change it with save_showcase_story, or send another slug.`,
        { code: 'invalid_arguments' }
      );
    const brand = brandOf(showcase.draft, showcase.handle);
    const liveUrl = `https://${siteAddress(showcase.handle)}`;
    const fields = {
      slug,
      title: String(given.title ?? `${brand}: a page made with Levuche`),
      summary: String(
        given.summary ??
          `A page for ${brand}, made on Levuche as an example from public information.`
      ),
      brand_name: brand,
      // A showcase for an email address has no profile page (phase 2 of
      // the leads plan): the live page stands in for it.
      brand_url: showcaseProfile(showcase.account).startsWith('https://')
        ? showcaseProfile(showcase.account)
        : liveUrl,
      relationship: String(given.relationship ?? 'demo-public-info'),
      live_url: liveUrl,
      tools_used: ['Levuche'],
    };
    const shoot =
      ctx.custom.shooter !== undefined
        ? ctx.custom.shooter
        : cloudflareShooter(screenshotConfig());
    if (!shoot)
      return {
        saved: 'nothing',
        screenshots: 'off',
        fields,
        next: 'Screenshots aren’t switched on here (docs/DEPLOY.md). Take the page on a computer, a tablet and a phone, upload each with upload_showcase_picture, then save_showcase_story with these fields, cover_image, screenshots and a body.',
      };
    const screenshots = [];
    for (const device of SHOT_DEVICES) {
      let bytes: Uint8Array;
      try {
        bytes = await shoot(liveUrl, device);
      } catch (error) {
        if (error instanceof ScreenshotError)
          throw new McpToolError(`Nothing saved. ${error.message}`, {
            code: 'not_now',
          });
        throw error;
      }
      const kept = await keepPicture(ctx, bytes, `${slug}-${device}.png`);
      screenshots.push({
        src: kept.address,
        alt: `${brand}’s page ${DEVICE_WORDS[device]}`,
        device,
      });
    }
    const body = [
      '## The page',
      '',
      `A starter draft for ${brand}: write what the page is for and how it was made before publishing.`,
      '',
      ...screenshots.map(
        (shot) =>
          `<Screenshot src="${shot.src}" alt="${shot.alt}" device="${shot.device}" />\n`
      ),
    ].join('\n');
    const saved = await saveShowcaseStory.execute(
      {
        ...fields,
        cover_image: screenshots[0].src,
        screenshots,
        body,
        status: 'draft',
      } as never,
      ctx
    );
    return {
      ...(saved as Record<string, unknown>),
      screenshots: screenshots.map(({ src, device }) => ({ src, device })),
      next: 'It is a draft. Rewrite summary and body with save_showcase_story, then save it with status published when it’s ready.',
    };
  },
});

export const showcaseStoryTools = [
  listShowcaseStories,
  getShowcaseStory,
  uploadShowcasePicture,
  saveShowcaseStory,
  deleteShowcaseStory,
  makeShowcaseStory,
];
