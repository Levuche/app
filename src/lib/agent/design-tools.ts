// The tools an AI agent changes a site's design and page settings with
// (docs/AGENTS.md): the Design tab's choices (a ready-made look, light or
// dark, two colours, a font, a page background, sizes and spacing), a
// page's layout on bigger
// screens, and the search and sharing words. Each one does what the editor
// does, through the same helpers in src/lib/design.ts, and checks strictly:
// a value the editor doesn't offer is an error the agent can fix. All of it
// is part of the draft, so nothing reaches visitors until the creator
// publishes, and the Publish screen lists it as changed by an agent.
import {
  defineMcpTool,
  McpToolError,
  type McpToolContext,
} from '@buildbase/sdk/mcp';
import {
  MAX_CORNER_RADIUS,
  MAX_PAGE_WIDTH,
  MAX_SECTION_GAP,
  MIN_PAGE_WIDTH,
  SITE_LOOK_NAMES,
  SITE_LOOKS,
  type SiteLookName,
} from '@levuche/ui';
import type { AgentChange } from '../db.ts';
import {
  DESIGN_FONTS,
  DESIGN_SCHEMES,
  designColors,
  designFont,
  designPageBackground,
  designPicture,
  designScheme,
  designSizing,
  type SizingKey,
  GLOW_CORNERS,
  glowCorner,
  GRADIENT_ANGLES,
  gradientAngle,
  hasOwnColors,
  PAGE_BACKGROUNDS,
  type PageDesign,
  PICTURE_COVERS,
  PICTURE_POSITIONS,
  pictureCover,
  readDesign,
  accentMoved,
  pickedAccent,
  withAccent,
  withBackground,
  withFont,
  withGlowCorner,
  withGradientAngle,
  withLook,
  withLookColors,
  withPageBackground,
  withPagePicture,
  withPictureCover,
  withPicturePosition,
  withScheme,
  withSizing,
} from '../design.ts';
import { fileUrl, isFileId, keptFiles } from '../files.ts';
import { PAGE_FRAMES, type PageFrame } from '../page-layout.ts';
import {
  cleanShareText,
  MAX_SHARE_DESCRIPTION,
  MAX_SHARE_TITLE,
} from '../sharing.ts';
import { appUrl } from '../site.ts';
import {
  type AgentContext,
  agentActor,
  findPage,
  inputOf,
  openSite,
  pathInput,
  SCOPES,
  siteIdInput,
} from './tools.ts';

type Ctx = McpToolContext<AgentContext>;
type Site = Awaited<ReturnType<typeof openSite>>;

const ids = <T extends { id: string }>(list: readonly T[]) =>
  list.map((one) => one.id);

const HEX = /^#[0-9a-f]{6}$/i;

/** What the Design tab offers, for get_design and set_design's schema. */
const CHOICES = {
  looks: SITE_LOOK_NAMES.map((name) => ({
    look: name,
    name: SITE_LOOKS[name].title,
    shows: SITE_LOOKS[name].summary,
  })),
  schemes: DESIGN_SCHEMES.map(({ id, hint }) => ({ scheme: id, shows: hint })),
  fonts: DESIGN_FONTS.map(({ id, label }) => ({ font: id, name: label })),
  backgrounds: [
    ...PAGE_BACKGROUNDS.map(({ id, hint }) => ({
      background: id,
      shows: hint,
    })),
    {
      background: 'picture',
      shows:
        'A picture behind every section, under a layer of the page colour. Send it as picture.',
    },
  ],
  picture_covers: PICTURE_COVERS.map(({ id, label }) => ({
    cover: id,
    name: label,
  })),
  picture_positions: ids(PICTURE_POSITIONS),
  gradient_angles: GRADIENT_ANGLES.map(({ angle, label }) => ({
    angle,
    name: label,
  })),
  glow_corners: ids(GLOW_CORNERS),
  sizing: {
    page_width: {
      min: MIN_PAGE_WIDTH,
      max: MAX_PAGE_WIDTH,
      shows:
        'How wide the page grows on a big screen, in px: about 480 for a narrow link column, 1152 or more for a wide portfolio. Phones use their whole width. null is the usual: 576 for one column, 1152 beside a profile.',
    },
    section_gap: {
      min: 0,
      max: MAX_SECTION_GAP,
      shows:
        'The space between sections, in px. null is the usual: 24 in one column, 16 beside a profile.',
    },
    card_corners: {
      min: 0,
      max: MAX_CORNER_RADIUS,
      shows:
        'Exactly how round cards and tiles are, in px, over the look’s corner shape. A section with its own corners keeps them. null follows the look.',
    },
    button_corners: {
      min: 0,
      max: MAX_CORNER_RADIUS,
      shows:
        'Exactly how round buttons are, in px, over the look’s button shape. null follows the look (often fully round).',
    },
  },
  layouts: [
    {
      layout: 'beside',
      shows:
        'On a tablet or computer the profile stays in a column on the left, beside the other sections. One column on a phone.',
    },
    {
      layout: 'column',
      shows: 'Every section one under the other, in one centred column.',
    },
  ],
};

/** The design as tools answer with it: the Design tab's choices, by name. */
function designAnswer(design: PageDesign) {
  const scheme = designScheme(design);
  const colours = (version: 'light' | 'dark') => {
    const colors = designColors(design, version);
    // The colour picked, and the shades the page uses where it had to move
    // it so buttons and links stand out (#247).
    const moved = accentMoved(design, version);
    return {
      buttons_and_links: pickedAccent(design, version) ?? colors.accent,
      page: colors.bg,
      ...(moved?.buttons ? { buttons_shown_as: moved.buttons } : {}),
      ...(moved?.links ? { links_shown_as: moved.links } : {}),
    };
  };
  const picture = designPicture(design);
  return {
    look: design.look ?? null,
    scheme,
    font: designFont(design) ?? null,
    colours:
      scheme === 'auto'
        ? { light: colours('light'), dark: colours('dark') }
        : colours(scheme),
    own_colours: Boolean(design.look && hasOwnColors(design)),
    background: designPageBackground(design) ?? null,
    ...(picture
      ? {
          picture: picture.src,
          picture_cover: pictureCover(design) ?? null,
          picture_position: picture.position ?? 'center',
        }
      : {}),
    ...(gradientAngle(design) !== undefined
      ? { gradient_angle: gradientAngle(design) }
      : {}),
    ...(glowCorner(design) ? { glow_corner: glowCorner(design) } : {}),
    sizing: Object.fromEntries(
      SIZING_FIELDS.map(([field, key]) => [
        field,
        designSizing(design)[key] ?? null,
      ])
    ),
  };
}

/** set_design's sizing fields and the design's keys they set (C18). */
const SIZING_FIELDS = [
  ['page_width', 'width', MIN_PAGE_WIDTH, MAX_PAGE_WIDTH],
  ['section_gap', 'sectionGap', 0, MAX_SECTION_GAP],
  ['card_corners', 'radius', 0, MAX_CORNER_RADIUS],
  ['button_corners', 'buttonRadius', 0, MAX_CORNER_RADIUS],
] as const satisfies readonly (readonly [string, SizingKey, number, number])[];

/** Notes the change for the Publish screen, as made by this agent. */
async function noteChange(
  ctx: Ctx,
  site: Site,
  change: Pick<AgentChange, 'pageId' | 'action'>
) {
  const actor = agentActor(ctx);
  await site.store.recordAgentChange(site.site.id, {
    ...change,
    blockId: null,
    blockType: null,
    clientId: actor.clientId ?? 'unknown',
    userId: actor.userId,
  });
}

async function homePage(site: Site) {
  const home = (await site.store.pages(site.site.id)).find((p) => p.isHome);
  if (!home)
    throw new McpToolError('This site has no home page.', {
      code: 'not_found',
    });
  return home;
}

function invalid(problems: string[], what: string): never {
  throw new McpToolError(`${what} wasn’t saved. ${problems.join(' ')}`, {
    code: 'invalid_arguments',
    details: { problems },
  });
}

const oneOf = <T>(list: readonly T[], value: unknown): value is T =>
  (list as readonly unknown[]).includes(value);

export const getDesign = defineMcpTool<never, AgentContext>({
  name: 'get_design',
  title: 'Read a site’s design',
  description:
    'Reads the site’s design as the editor’s Design tab shows it (look, light or dark, font, colours, page background, page width, space between sections and exact corners), each page’s layout, the home page’s search and sharing words, and every choice set_design, set_page_layout and set_sharing take.',
  inputSchema: {
    type: 'object',
    properties: { site_id: siteIdInput },
    required: ['site_id'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  requiredScopes: [SCOPES.read],
  async execute(input, ctx) {
    const { site_id } = inputOf(input, ['site_id']);
    const site = await openSite(ctx, site_id);
    const [theme, pages] = await Promise.all([
      site.store.theme(site.site.id),
      site.store.pages(site.site.id),
    ]);
    const home = pages.find((page) => page.isHome);
    return {
      site_id,
      design: designAnswer(readDesign(theme)),
      pages: pages
        .filter((page) => !page.removed)
        .map((page) => ({
          path: page.path,
          title: page.title,
          layout: page.frame,
        })),
      sharing: {
        title: home?.shareTitle ?? null,
        description: home?.shareDescription ?? null,
        tag_links: site.site.tagLinks,
      },
      choices: CHOICES,
    };
  },
});

export const setDesign = defineMcpTool<never, AgentContext>({
  name: 'set_design',
  title: 'Change a site’s design',
  description:
    'Changes the site’s design, as the editor’s Design tab does: send only what to change. A new look brings its own colours, font and shapes, so send look first and colours after if you want both. page_width and section_gap stay across looks; card_corners and button_corners are cleared by a new look, so send them with or after it. Colours stay readable: words are moved just enough to read on them. Saved in the draft; the creator publishes. Call get_design for the choices.',
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      look: { type: 'string', enum: [...SITE_LOOK_NAMES] },
      scheme: {
        type: 'string',
        enum: ids(DESIGN_SCHEMES),
        description: 'Light, dark, or as each visitor’s device is set (auto).',
      },
      font: { type: 'string', enum: ids(DESIGN_FONTS) },
      buttons_and_links: {
        type: 'string',
        description:
          'The colour of buttons and links, as #rrggbb. A colour too light (or dark) to stand out on the page is shown a shade darker (or lighter): the answer gives those shades as buttons_shown_as and links_shown_as.',
      },
      page: {
        type: 'string',
        description: 'The page colour, as #rrggbb.',
      },
      version: {
        type: 'string',
        enum: ['light', 'dark'],
        description:
          'With scheme auto: which version the two colours are for. Light if left out.',
      },
      own_colours: {
        type: 'boolean',
        description: 'false puts the look’s own colours back.',
      },
      background: {
        type: 'string',
        enum: [...ids(PAGE_BACKGROUNDS), 'picture'],
      },
      picture: {
        type: 'string',
        description:
          'With background picture: a picture this site has, from upload_picture.',
      },
      picture_cover: { type: 'string', enum: ids(PICTURE_COVERS) },
      picture_position: { type: 'string', enum: ids(PICTURE_POSITIONS) },
      gradient_angle: {
        type: 'number',
        enum: GRADIENT_ANGLES.map((one) => one.angle),
      },
      glow_corner: { type: 'string', enum: ids(GLOW_CORNERS) },
      page_width: {
        type: ['integer', 'null'],
        minimum: MIN_PAGE_WIDTH,
        maximum: MAX_PAGE_WIDTH,
        description:
          'How wide the page’s content grows on a big screen, in px, for every page: about 480 for a narrow link column, 1152 or more for a wide portfolio. Phones use their whole width. null goes back to the usual width.',
      },
      section_gap: {
        type: ['integer', 'null'],
        minimum: 0,
        maximum: MAX_SECTION_GAP,
        description:
          'The space between sections, in px: small for a tight page, large for an airy one. null goes back to the usual gap.',
      },
      card_corners: {
        type: ['integer', 'null'],
        minimum: 0,
        maximum: MAX_CORNER_RADIUS,
        description:
          'Exactly how round cards and tiles are, in px (0 is square), over the look’s corner shape. null follows the look again.',
      },
      button_corners: {
        type: ['integer', 'null'],
        minimum: 0,
        maximum: MAX_CORNER_RADIUS,
        description:
          'Exactly how round buttons are, in px (0 is square). null follows the look’s button shape again.',
      },
    },
    required: ['site_id'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const sent = inputOf(input, [
      'site_id',
      'look',
      'scheme',
      'font',
      'buttons_and_links',
      'page',
      'version',
      'own_colours',
      'background',
      'picture',
      'picture_cover',
      'picture_position',
      'gradient_angle',
      'glow_corner',
      'page_width',
      'section_gap',
      'card_corners',
      'button_corners',
    ]);
    const site = await openSite(ctx, sent.site_id, true);
    const before = readDesign(await site.store.theme(site.site.id));
    const problems: string[] = [];
    const check = (ok: boolean, problem: string) => {
      if (!ok) problems.push(problem);
    };
    const has = (key: keyof typeof sent) => sent[key] !== undefined;

    check(
      !has('look') || oneOf(SITE_LOOK_NAMES, sent.look),
      'look is one of get_design’s looks.'
    );
    check(
      !has('scheme') || oneOf(ids(DESIGN_SCHEMES), sent.scheme),
      'scheme is light, dark or auto.'
    );
    check(
      !has('font') || oneOf(ids(DESIGN_FONTS), sent.font),
      'font is one of get_design’s fonts.'
    );
    for (const key of ['buttons_and_links', 'page'] as const)
      check(
        !has(key) || (typeof sent[key] === 'string' && HEX.test(sent[key])),
        `${key} is a colour as #rrggbb.`
      );
    check(
      !has('version') || sent.version === 'light' || sent.version === 'dark',
      'version is light or dark.'
    );
    check(
      !has('own_colours') || sent.own_colours === false,
      'own_colours takes only false, to put the look’s colours back. Send the colours to set your own.'
    );
    check(
      !(
        sent.own_colours === false &&
        (has('buttons_and_links') || has('page'))
      ),
      'Send own_colours false or colours, not both.'
    );
    check(
      !has('background') ||
        oneOf([...ids(PAGE_BACKGROUNDS), 'picture'], sent.background),
      'background is one of get_design’s backgrounds.'
    );
    check(
      (sent.background === 'picture') === has('picture'),
      'Send a picture with background picture, and only then.'
    );
    for (const [field, , min, max] of SIZING_FIELDS) {
      const px = sent[field];
      check(
        !has(field) ||
          px === null ||
          (Number.isInteger(px) &&
            (px as number) >= min &&
            (px as number) <= max),
        `${field} is a whole number of px from ${min} to ${max}, or null for the usual.`
      );
    }
    if (problems.length) invalid(problems, 'The design');

    let design = before;
    if (has('look')) design = withLook(design, sent.look as SiteLookName);
    if (has('scheme'))
      design = withScheme(design, sent.scheme as 'light' | 'dark' | 'auto');
    const version =
      designScheme(design) === 'auto'
        ? ((sent.version as 'light' | 'dark' | undefined) ?? 'light')
        : 'light';
    check(
      !has('version') || designScheme(design) === 'auto',
      'version is only for a design with scheme auto.'
    );
    check(
      !(sent.own_colours === false && !design.look),
      'This design has no look, so it has no look’s colours to put back.'
    );
    if (sent.own_colours === false) design = withLookColors(design);
    if (has('page'))
      design = withBackground(design, sent.page as string, version);
    if (has('buttons_and_links'))
      design = withAccent(design, sent.buttons_and_links as string, version);
    if (has('font'))
      design = withFont(
        design,
        sent.font as (typeof DESIGN_FONTS)[number]['id']
      );

    if (sent.background === 'picture') {
      const src = sent.picture as string;
      const prefix = fileUrl(appUrl, '');
      const id =
        typeof src === 'string' && src.startsWith(prefix)
          ? src.slice(prefix.length)
          : '';
      const kept =
        isFileId(id) &&
        (await keptFiles(ctx.custom.db, site.site.id, [id])).has(id);
      if (!kept && designPicture(before)?.src !== src)
        problems.push(
          'picture must be one this site has: an address from upload_picture.'
        );
      else design = withPagePicture(design, src, designPicture(before));
    } else if (has('background')) {
      design = withPageBackground(
        design,
        sent.background as (typeof PAGE_BACKGROUNDS)[number]['id']
      );
    }

    const now = designPageBackground(design);
    if (has('picture_cover') || has('picture_position')) {
      check(
        now === 'picture',
        'picture_cover and picture_position are for a picture background.'
      );
      check(
        !has('picture_cover') || oneOf(ids(PICTURE_COVERS), sent.picture_cover),
        'picture_cover is one of get_design’s picture covers.'
      );
      check(
        !has('picture_position') ||
          oneOf(ids(PICTURE_POSITIONS), sent.picture_position),
        'picture_position is top, center or bottom.'
      );
    }
    if (has('gradient_angle'))
      check(
        now === 'gradient' &&
          oneOf(
            GRADIENT_ANGLES.map((one) => one.angle),
            sent.gradient_angle
          ),
        'gradient_angle is 180, 135 or 90, for the gradient background.'
      );
    if (has('glow_corner'))
      check(
        now === 'glow' && oneOf(ids(GLOW_CORNERS), sent.glow_corner),
        'glow_corner is one of get_design’s glow corners, for the glow background.'
      );
    if (problems.length) invalid(problems, 'The design');

    if (has('picture_cover'))
      design = withPictureCover(
        design,
        sent.picture_cover as (typeof PICTURE_COVERS)[number]['id']
      );
    if (has('picture_position'))
      design = withPicturePosition(
        design,
        sent.picture_position as (typeof PICTURE_POSITIONS)[number]['id']
      );
    if (has('gradient_angle'))
      design = withGradientAngle(design, sent.gradient_angle as number);
    if (has('glow_corner'))
      design = withGlowCorner(
        design,
        sent.glow_corner as (typeof GLOW_CORNERS)[number]['id']
      );

    // After the look, which clears exact corners, so these win.
    for (const [field, key] of SIZING_FIELDS)
      if (has(field))
        design = withSizing(
          design,
          key,
          sent[field] === null ? undefined : (sent[field] as number)
        );

    const saved = readDesign(design);
    if (JSON.stringify(saved) !== JSON.stringify(before)) {
      if (!(await site.store.setTheme(site.site.id, saved)))
        throw new McpToolError('This site can’t be changed now.', {
          code: 'conflict',
        });
      await noteChange(ctx, site, {
        pageId: (await homePage(site)).id,
        action: 'design',
      });
    }
    return {
      site_id: sent.site_id,
      design: designAnswer(saved),
      next: 'Saved in the draft. Call publish_site when the page is ready, so the creator can publish it.',
    };
  },
});

export const setPageLayout = defineMcpTool<never, AgentContext>({
  name: 'set_page_layout',
  title: 'Change a page’s layout',
  description:
    'Sets how a page is laid out on a tablet or computer: beside (the profile in a column on the left, the rest beside it) or column (one centred column). Phones always show one column. Leave path out for the home page.',
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      path: pathInput,
      layout: { type: 'string', enum: [...PAGE_FRAMES] },
    },
    required: ['site_id', 'layout'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const { site_id, path, layout } = inputOf(input, [
      'site_id',
      'path',
      'layout',
    ]);
    if (!oneOf(PAGE_FRAMES, layout))
      invalid(['layout is beside or column.'], 'The layout');
    const site = await openSite(ctx, site_id, true);
    const page = await findPage(site, path);
    if (page.frame !== layout) {
      if (
        !(await site.store.updatePage(page.id, { frame: layout as PageFrame }))
      )
        throw new McpToolError('That page is gone. Call get_page again.', {
          code: 'not_found',
        });
      await noteChange(ctx, site, { pageId: page.id, action: 'layout' });
    }
    return {
      site_id,
      page: { path: page.path, title: page.title, layout },
      next: 'Saved in the draft. Call publish_site when the page is ready, so the creator can publish it.',
    };
  },
});

export const setSharing = defineMcpTool<never, AgentContext>({
  name: 'set_sharing',
  title: 'Change search and sharing words',
  description: `Sets the title and description search engines and apps show for the site (up to ${MAX_SHARE_TITLE} and ${MAX_SHARE_DESCRIPTION} characters; null goes back to the profile's name and tagline), and whether links to other sites are tagged so they can see visitors came from this page. Send only what to change. Saved in the draft; the creator publishes.`,
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      title: { type: ['string', 'null'], maxLength: MAX_SHARE_TITLE },
      description: {
        type: ['string', 'null'],
        maxLength: MAX_SHARE_DESCRIPTION,
      },
      tag_links: { type: 'boolean' },
    },
    required: ['site_id'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const { site_id, title, description, tag_links } = inputOf(input, [
      'site_id',
      'title',
      'description',
      'tag_links',
    ]);
    const problems: string[] = [];
    for (const [name, value, max] of [
      ['title', title, MAX_SHARE_TITLE],
      ['description', description, MAX_SHARE_DESCRIPTION],
    ] as const)
      if (
        value !== undefined &&
        value !== null &&
        (typeof value !== 'string' || value.trim().length > max)
      )
        problems.push(`${name} is text of up to ${max} characters, or null.`);
    if (tag_links !== undefined && typeof tag_links !== 'boolean')
      problems.push('tag_links is true or false.');
    if (
      title === undefined &&
      description === undefined &&
      tag_links === undefined
    )
      problems.push('Send title, description or tag_links.');
    if (problems.length) invalid(problems, 'Search and sharing');

    const site = await openSite(ctx, site_id, true);
    const home = await homePage(site);
    const words = {
      title:
        title === undefined
          ? home.shareTitle
          : cleanShareText(title, MAX_SHARE_TITLE),
      description:
        description === undefined
          ? home.shareDescription
          : cleanShareText(description, MAX_SHARE_DESCRIPTION),
    };
    const newWords =
      words.title !== home.shareTitle ||
      words.description !== home.shareDescription;
    const newTagging =
      tag_links !== undefined && tag_links !== site.site.tagLinks;
    const saved =
      (!newWords || (await site.store.setPageSharing(home.id, words))) &&
      (!newTagging ||
        (await site.store.setTagLinks(site.site.id, tag_links as boolean)));
    if (!saved)
      throw new McpToolError(
        'That didn’t save. Call get_design and try again.',
        {
          code: 'conflict',
        }
      );
    if (newWords || newTagging)
      await noteChange(ctx, site, { pageId: home.id, action: 'sharing' });
    return {
      site_id,
      sharing: {
        ...words,
        tag_links:
          tag_links === undefined ? site.site.tagLinks : (tag_links as boolean),
      },
      next: 'Saved in the draft. Call publish_site when the page is ready, so the creator can publish it.',
    };
  },
});

/** The design and page-settings tools; stack.ts serves them. */
export const designTools = [getDesign, setDesign, setPageLayout, setSharing];
