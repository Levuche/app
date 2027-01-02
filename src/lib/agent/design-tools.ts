// The tools an AI agent changes a site's design and page settings with
// (docs/AGENTS.md): the Design tab's choices (a ready-made look, light or
// dark, two colours, fonts for words and headings, a text size, a page
// background, fonts the creator uploads, sizes and spacing, how the page
// moves, the site's own custom style), a page's layout on bigger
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
  BACKGROUND_LAYERS_SETTING,
  MAX_CORNER_RADIUS,
  MAX_PAGE_WIDTH,
  MAX_SECTION_GAP,
  MAX_SECTION_CSS,
  MAX_SITE_CSS,
  MIN_PAGE_WIDTH,
  PAGE_SECTION_DEFAULT_SETTINGS,
  customStyleIssues,
  blockGridSize,
  blockInfo,
  fitLayout,
  settingsToJsonSchema,
  SITE_FONTS,
  SITE_LOOK_NAMES,
  SITE_LOOKS,
  SITE_TEXT_SIZES,
  type BackgroundLayer,
  type GridRows,
  type SiteLookName,
  type SiteTextSize,
  FONT_CATALOGUE,
  FONT_PAIRS,
  LOOK_TYPE_SCALES,
  MAX_SCALE_SIZE,
  TYPE_ROLE_LABELS,
  TYPE_ROLES,
} from '@levuche/ui';
import { styleProblems, styleTooLong } from '../custom-style.ts';
import type { AgentChange } from '../db.ts';
import type { SiteMenuStyle } from '../site-menu.ts';
import {
  DESIGN_ENTRANCES,
  DESIGN_MOTION_CHOICES,
  DESIGN_FONTS,
  DESIGN_HOVERS,
  DESIGN_MENUS,
  DESIGN_ROWS,
  DESIGN_SCHEMES,
  designBodyFont,
  designColors,
  designEntrance,
  designMotionChoice,
  designHover,
  designMenu,
  designRows,
  designFont,
  designLayers,
  designFontChoices,
  fontPairOf,
  withFontPair,
  designHeadingFont,
  designHeadingColor,
  designHighlightColor,
  designHighlightFont,
  headingColorProblem,
  highlightColorProblem,
  designPageBackground,
  designPicture,
  designScheme,
  designSectionDefaults,
  designSizing,
  type SizingKey,
  designTextSize,
  fontRoom,
  GLOW_CORNERS,
  glowCorner,
  GRADIENT_ANGLES,
  BACKGROUND_DRIFTS,
  backgroundDrift,
  backgroundDriftSpeed,
  DRIFT_SPEED_CHOICES,
  gradientAngle,
  hasOwnColors,
  ownFontNames,
  PAGE_BACKGROUNDS,
  type PageDesign,
  PICTURE_BLURS,
  PICTURE_COVERS,
  PICTURE_FADES,
  PICTURE_POSITIONS,
  pictureBlur,
  pictureCover,
  pictureFade,
  readDesign,
  accentMoved,
  pickedAccent,
  withAccent,
  withBackground,
  withBodyFont,
  withEntrance,
  withMotionChoice,
  withCustomCss,
  withTypeScale,
  withPageSectionDefaults,
  withFont,
  withBackgroundDrift,
  withGlowCorner,
  withGradientAngle,
  withHeadingFont,
  withHeadingColor,
  withHighlightColor,
  withHighlightFont,
  withHover,
  withMenu,
  withRows,
  withLook,
  withLookColors,
  withPageBackground,
  withPageLayers,
  withPagePicture,
  withPictureBlur,
  withPictureCover,
  withPictureFade,
  withPicturePosition,
  withScheme,
  withSizing,
  withOwnFont,
  withoutOwnFont,
  withTextSize,
  withLanguage,
  isLanguageTag,
  pageLanguage,
} from '../design.ts';
import { fileUrl, isFileId, keptFiles, sweepFiles } from '../files.ts';
import { cleanFontName } from '../font-faces.ts';
import { ownFontProblems, withOwnFontsNamed } from '../own-font-refs.ts';
import {
  finishFontUpload,
  type FontFound,
  type FontUploadReason,
  type FontUploadStatus,
  fontUploadStatus,
  receiveFontUpload,
  startFontUpload,
} from '../font-uploads.ts';
import { canFetchLink, fetchLinkFile } from '../link-details.ts';
import { linkReadsUsedUp } from '../limiters.ts';
import {
  CONTACT_URL,
  FONT_UPLOADS_PER_HOUR,
  FONT_WEIGHTS,
  type FontWeightId,
  MAX_FONT_BYTES,
  MAX_FONT_UPLOAD_BYTES,
  MAX_SITE_FONT_FAMILIES,
  MAX_SITE_FONTS,
} from '../fonts.ts';
import { megabytes, SITE_STORAGE_BYTES } from '../pictures.ts';
import { ChangedMeanwhile, overLatest } from './over-latest.ts';
import { pictureBytes } from './picture-tool.ts';
import {
  ARRANGE_SCREENS,
  isArrangeScreen,
  type Place,
  readArrangement,
  settle,
} from '../arrange.ts';
import {
  DESKTOP_PAGE_WIDTH,
  PAGE_FRAMES,
  type PageFrame,
} from '../page-layout.ts';
import {
  barColorHex,
  cleanShareText,
  MAX_SHARE_DESCRIPTION,
  MAX_SHARE_TITLE,
  type SharingLook,
} from '../sharing.ts';
import { sectionDefaultsProblems } from '../section-defaults.ts';
import { pageStyleWarnings, typeScaleWarnings } from '../style-checks.ts';
import { fontLimitProblem, pageCatalogueFonts } from '../page-fonts.ts';
import {
  designTypeScale,
  FONT_CATEGORIES,
  FONT_SCRIPTS,
  FONT_SOURCES,
  FREE_FONT_LIMIT,
  listFonts,
  type SentTypeScale,
  TYPE_SCALE_SETTINGS,
  typeScaleProblems,
} from '../type-scale.ts';
import { appUrl } from '../site.ts';
import {
  agentActor,
  type AgentContext,
  findPage,
  inputOf,
  openDraft,
  openSite,
  pathInput,
  SCOPES,
  siteIdInput,
} from './tools.ts';
import { describeTool } from './tool-words.ts';

type Ctx = McpToolContext<AgentContext>;
type Site = Awaited<ReturnType<typeof openSite>>;

const ids = <T extends { id: string }>(list: readonly T[]) =>
  list.map((one) => one.id);

const HEX = /^#[0-9a-f]{6}$/i;

/** What the Design tab offers, for get_design and set_design's schema. */
/**
 * set_design's field for each of the page's other motion choices (ui#317),
 * as ui words them: entrance_when for entranceWhen.
 */
const MOTION_FIELDS = DESIGN_MOTION_CHOICES.map((choice) => ({
  ...choice,
  field: choice.name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`),
}));

/** ui's help with the line on less motion, which some of it says already. */
const STILL = 'Always still for visitors who ask for less motion.';
const withStillness = (help: string) =>
  help.includes(STILL) ? help : `${help} ${STILL}`;

const CHOICES = {
  looks: SITE_LOOK_NAMES.map((name) => ({
    look: name,
    name: SITE_LOOKS[name].title,
    shows: SITE_LOOKS[name].summary,
  })),
  schemes: DESIGN_SCHEMES.map(({ id, hint }) => ({ scheme: id, shows: hint })),
  fonts: DESIGN_FONTS.map(({ id, label }) => ({ font: id, name: label })),
  font_list: SITE_FONTS.map(({ id, label, kind }) => ({
    font: id,
    name: label,
    kind,
  })),
  // Free fonts (app#1138): loaded from Levuche's own font server, so they
  // look the same on every device. Up to 20 families on a page.
  catalogue_fonts: FONT_CATALOGUE.map((family) => ({
    font: `g:${family.id}`,
    name: family.family,
    kind: family.category,
    letters: family.scripts,
  })),
  font_pairs: FONT_PAIRS.map((pair) => ({
    pair: pair.id,
    name: pair.name,
    heading_font: `g:${pair.heading}`,
    body_font: `g:${pair.text}`,
    ...(pair.script ? { letters: pair.script } : {}),
  })),
  text_sizes: [...SITE_TEXT_SIZES],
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
    {
      background: 'layers',
      shows:
        'Your own list of layers, such as dots over a glow from one corner. Send them as background_layers, the front one first.',
    },
  ],
  picture_covers: PICTURE_COVERS.map(({ id, label }) => ({
    cover: id,
    name: label,
  })),
  picture_positions: ids(PICTURE_POSITIONS),
  picture_fades: ids(PICTURE_FADES),
  picture_blurs: ids(PICTURE_BLURS),
  background_drifts: ids(BACKGROUND_DRIFTS),
  drift_speeds: ids(DRIFT_SPEED_CHOICES),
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
  entrances: DESIGN_ENTRANCES.map(({ id, hint }) => ({
    entrance: id,
    shows: hint,
  })),
  hovers: DESIGN_HOVERS.map(({ id, hint }) => ({ hover: id, shows: hint })),
  motion: MOTION_FIELDS.map(({ field, label, help, options }) => ({
    field,
    label,
    shows: help,
    options: options.map(({ id, label }) => ({ value: id, label })),
  })),
  rows: DESIGN_ROWS.map(({ id, hint }) => ({ rows: id, shows: hint })),
  menus: DESIGN_MENUS.map(({ id, hint }) => ({ menu: id, shows: hint })),
  custom_css: {
    max_length: MAX_SITE_CSS,
    shows:
      'The site’s own CSS (custom style), for what no setting covers, as h2 { letter-spacing: -0.02em }. It is scoped to the page: body, :root or & mean the page itself, and it never reaches the editor. Plain properties, @media, @supports, @container and @keyframes are allowed. url(), image-set(), attr(), @import, @font-face, nested rules, escapes, position: fixed and anything outside the page are refused, so no picture, font or script loads from another site. A section’s own customCss (in update_section) wins over this.',
  },
  // The page's own text styles (ui#465, app#1142), and each look's
  // starting set, which none of them draws until it's sent.
  type_scale: {
    shows: `The page’s own text styles: one each for titles, subtitles, body, small print and buttons, that every section’s words of that kind take. Each is a text style: family (heading, text, a font_list id or a catalogue font as "g:inter"), size (px, up to ${MAX_SCALE_SIZE}), weight, spacing, lineHeight, case, italic, color and opacity. A section can pick one for its own words, or set its own fields (textStyles, in update_section). Left unset, words draw as the look has them.`,
    roles: TYPE_ROLES.map((role) => ({
      role,
      label: TYPE_ROLE_LABELS[role].label,
      shows: TYPE_ROLE_LABELS[role].help,
    })),
    look_starting_styles: LOOK_TYPE_SCALES,
  },
  section_defaults: {
    shows:
      'Every section’s look, set once for the page: a shadow, a card style (surface), a button style (buttonStyle) and a badge’s look (badge). Each takes the same values as a section’s own setting of that name (get_section_schema). A section that sets its own keeps it; left unset, every section draws as it does.',
    fields: PAGE_SECTION_DEFAULT_SETTINGS.map(({ name, label, help }) => ({
      field: name,
      label,
      shows: help,
    })),
  },
  layouts: [
    {
      layout: 'beside',
      shows:
        'On a tablet or computer the profile stays in a column on the left, beside the other sections. One centred column when there are only one or two links beside it and no saved arrangement. One column on a phone.',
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
    body_font: designBodyFont(design) ?? null,
    heading_font: designHeadingFont(design),
    highlight_font: designHighlightFont(design),
    highlight_colour: designHighlightColor(design),
    heading_colour: designHeadingColor(design, 'heading'),
    subheading_colour: designHeadingColor(design, 'subheading'),
    dark_heading_colour:
      scheme === 'auto' ? designHeadingColor(design, 'heading', 'dark') : null,
    dark_subheading_colour:
      scheme === 'auto'
        ? designHeadingColor(design, 'subheading', 'dark')
        : null,
    text_size: designTextSize(design),
    language: pageLanguage(design),
    own_fonts: ownFontNames(design).map((name) => ({
      name,
      files: (design.fonts ?? [])
        .filter((face) => face.family === name)
        .map((face) => ({
          weight:
            face.weight === face.weightTo
              ? face.weight
              : `${face.weight} to ${face.weightTo}`,
          style: face.style ?? 'normal',
        })),
    })),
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
          picture_fade: pictureFade(design) ?? 'none',
          picture_blur: pictureBlur(design) ?? 'sharp',
        }
      : {}),
    ...(backgroundDrift(design) !== undefined
      ? {
          background_drift: backgroundDrift(design),
          drift_speed: backgroundDriftSpeed(design) ?? null,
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
    ...(designLayers(design)
      ? { background_layers: designLayers(design) }
      : {}),
    entrance: designEntrance(design),
    hover: designHover(design),
    ...Object.fromEntries(
      MOTION_FIELDS.map(({ field, name }) => [
        field,
        designMotionChoice(design, name),
      ])
    ),
    rows: designRows(design),
    menu: designMenu(design),
    custom_css: design.customCss ?? null,
    type_scale: design.typeScale ? designTypeScale(design) : null,
    section_defaults: design.sectionDefaults
      ? designSectionDefaults(design)
      : null,
  };
}

/** set_design's sizing fields and the design's keys they set (C18). */
const SIZING_FIELDS = [
  ['page_width', 'width', MIN_PAGE_WIDTH, MAX_PAGE_WIDTH],
  ['section_gap', 'sectionGap', 0, MAX_SECTION_GAP],
  ['card_corners', 'radius', 0, MAX_CORNER_RADIUS],
  ['button_corners', 'buttonRadius', 0, MAX_CORNER_RADIUS],
] as const satisfies readonly (readonly [string, SizingKey, number, number])[];

/** The pictures in a list of layers. */
const layerPictures = (layers: unknown): string[] =>
  Array.isArray(layers)
    ? layers.flatMap((layer) =>
        layer?.type === 'image' && typeof layer.src === 'string'
          ? [layer.src]
          : []
      )
    : [];

/** set_design's background_layers, as the Design tab's layer list. */
const LAYERS_SCHEMA = {
  ...settingsToJsonSchema([BACKGROUND_LAYERS_SETTING], {
    notes: {
      picture:
        'Only a picture this site already has: an address from upload_picture.',
    },
  }).properties?.layers,
  description:
    'With background layers: the layers, the front one first. Up to six, with one picture. Words are kept readable on them.',
};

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

/** The draft's design, and how it's stored, for saveDesignOver. */
async function designNow(site: Site) {
  const stored = await site.store.savedTheme(site.site.id);
  return {
    design: readDesign(stored === null ? {} : JSON.parse(stored)),
    stored,
  };
}

/**
 * Saves the design over the one it was made from (`stored`, designNow's),
 * inside `overLatest`: a save that landed in between, an agent's or the
 * creator's, sends the change round again instead of being undone (#1504).
 */
async function saveDesignOver(
  site: Site,
  design: Parameters<Site['store']['setTheme']>[1],
  stored: string | null
) {
  const saved =
    stored !== null &&
    (await site.store.setTheme(site.site.id, design, stored));
  if (saved === 'changed') throw new ChangedMeanwhile();
  if (!saved)
    throw new McpToolError('This site can’t be changed now.', {
      code: 'conflict',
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
  const said = what === 'The check' ? 'wasn’t run' : 'wasn’t saved';
  throw new McpToolError(`${what} ${said}. ${problems.join(' ')}`, {
    code: 'invalid_arguments',
    details: { problems },
  });
}

const oneOf = <T>(list: readonly T[], value: unknown): value is T =>
  (list as readonly unknown[]).includes(value);

export const getDesign = defineMcpTool<never, AgentContext>({
  name: 'get_design',
  title: 'Read a site’s design',
  description: describeTool(
    'Reads how a site looks: its colours, fonts, background and spacing, and what can be picked instead.',
    'reads',
    'the same as the editor’s Design tab: look, light or dark, fonts, text size, colours, page background, how sections appear and what links do under the pointer, page width, space between sections and exact corners. Also each page’s layout, the site’s search and sharing words, sharing picture, browser bar colour and icon, and every choice set_design, set_page_layout and set_sharing take. One section’s own look is in get_page, every font with its letters and weights in list_fonts, and what is wrong with the design in check_design.'
  ),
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
    const [theme, pages, look] = await Promise.all([
      site.store.theme(site.site.id),
      site.store.pages(site.site.id),
      site.store.sharingLook(site.site.id),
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
        picture: look?.picture ?? null,
        bar_color: look?.barColor ?? null,
        icon: look?.icon ?? null,
      },
      choices: CHOICES,
    };
  },
});

export const listFontsTool = defineMcpTool<never, AgentContext>({
  name: 'list_fonts',
  title: 'List the fonts a page can use',
  description: describeTool(
    'Shows the fonts a site can use, including ones for Hindi, Gujarati, Tamil, Arabic and other scripts.',
    'reads',
    `for set_design’s fonts and type_scale and a section’s font, headingFont and textStyles: fonts every device has (from: device), free fonts Levuche loads (from: free, sent as "g:<id>", with their letters, weights and the ready-made pairs they sit in) and the site’s own uploaded fonts (from: own, sent by name; in a text style’s family and a rich text font mark as "u:" and the name, such as "u:Inter Tight"). Filter by script (letters: "devanagari" for Hindi or Marathi, "gujarati", "bengali", "tamil", "arabic" for Arabic or Urdu, "japanese"), category (sans, serif, display, handwriting, mono), from, or words in the name. A page loads at most ${FREE_FONT_LIMIT} free font families. suggest_font_pairs picks pairs that suit the page instead, and the fonts it has now are in get_design.`
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      script: {
        type: 'string',
        enum: [...FONT_SCRIPTS],
        description:
          'Only fonts with these letters. Device and own fonts are left out, as their letters aren’t known.',
      },
      category: {
        type: 'string',
        enum: [...FONT_CATEGORIES],
        description: 'Only fonts of this kind.',
      },
      from: {
        type: 'string',
        enum: [...FONT_SOURCES],
        description: 'Only device, free or own fonts.',
      },
      search: {
        type: 'string',
        maxLength: 60,
        description: 'Only fonts whose name has these words.',
      },
    },
    required: ['site_id'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  requiredScopes: [SCOPES.read],
  async execute(input, ctx) {
    const { site_id, script, category, from, search } = inputOf(input, [
      'site_id',
      'script',
      'category',
      'from',
      'search',
    ]);
    const problems: string[] = [];
    if (script !== undefined && !oneOf(FONT_SCRIPTS, script))
      problems.push(`script is one of ${FONT_SCRIPTS.join(', ')}.`);
    if (category !== undefined && !oneOf(FONT_CATEGORIES, category))
      problems.push(`category is one of ${FONT_CATEGORIES.join(', ')}.`);
    if (from !== undefined && !oneOf(FONT_SOURCES, from))
      problems.push(`from is one of ${FONT_SOURCES.join(', ')}.`);
    if (search !== undefined && typeof search !== 'string')
      problems.push('search is words from a font’s name.');
    if (problems.length) invalid(problems, 'The font list');
    const site = await openSite(ctx, site_id);
    const design = readDesign(await site.store.theme(site.site.id));
    const fonts = listFonts(design, {
      script: script as (typeof FONT_SCRIPTS)[number] | undefined,
      category: category as (typeof FONT_CATEGORIES)[number] | undefined,
      from: from as (typeof FONT_SOURCES)[number] | undefined,
      search: search as string | undefined,
    });
    return {
      site_id,
      fonts,
      count: fonts.length,
      free_font_limit: FREE_FONT_LIMIT,
      ...(fonts.length
        ? {}
        : { note: 'No font fits all of these. Send fewer filters.' }),
    };
  },
});

/** set_design's type_scale: one text style group per role (app#1142). */
const TYPE_SCALE_SCHEMA = typeScaleSchema();

/**
 * Each role takes the same settings, so they're spelled out once, on the
 * title, and the fonts are left to list_fonts: every agent reads this
 * schema on every connection (#1498).
 */
function typeScaleSchema() {
  const schema = settingsToJsonSchema(TYPE_SCALE_SETTINGS);
  const [first, ...others] = Object.entries(schema.properties ?? {});
  const [name, role] = first;
  // Every font by name is list_fonts' answer.
  const family = { ...role.properties!.family };
  delete family.enum;
  return {
    ...schema,
    properties: {
      [name]: {
        ...role,
        type: ['object', 'null'],
        properties: {
          ...role.properties,
          family: {
            ...family,
            description:
              'A font as list_fonts gives it, such as "book" or "g:inter", or one of the site’s own as "u:" and its name.',
          },
        },
      },
      ...Object.fromEntries(
        others.map(([other, { description }]) => [
          other,
          {
            type: ['object', 'null'],
            description: [description, `The same settings as ${name}.`]
              .filter(Boolean)
              .join(' '),
          },
        ])
      ),
    },
  };
}

/**
 * set_design's section_defaults: ui's own fields, as a section's are, by
 * name. What each takes is 10 KB, so it stays in get_section_schema (#1498).
 */
const SECTION_DEFAULTS_SCHEMA = {
  properties: Object.fromEntries(
    PAGE_SECTION_DEFAULT_SETTINGS.map(({ name, label, type }) => [
      name,
      {
        title: label,
        type: type === 'group' ? ['object', 'null'] : ['string', 'null'],
      },
    ])
  ),
};

export const setDesign = defineMcpTool<never, AgentContext>({
  name: 'set_design',
  title: 'Change a site’s design',
  description: describeTool(
    'Changes how the whole site looks: colours, fonts, background, spacing, round or square corners and moving effects.',
    'draft',
    'send only what to change. A new look brings its own colours, fonts, shapes and hover; colours and fonts sent with it go over it, so send hover after look if you want both. entrance (how sections appear) and entrance_when (as the page opens, or as each scrolls into view) stay across looks; they and hover are always still for visitors who ask for less motion. page_width and section_gap stay across looks; card_corners, button_corners, highlight_font, highlight_colour, heading_colour and subheading_colour are cleared by a new look, so send them with or after it. Colours stay readable: words are moved just enough to read on them. custom_css is the site’s own CSS, checked and scoped to the page: one with anything to change is refused with each line to change. section_defaults gives every section one shadow, card style, button style and badge look, which a section’s own setting still wins over. type_scale sets the page’s own text styles for titles, subtitles, body, small print and buttons, which a section’s own textStyles still win over. Fonts can be device fonts (font_list), free fonts loaded from Levuche (catalogue_fonts, as "g:inter"; font_pair sets a ready-made pair) or the site’s own_fonts. get_design lists the choices. One section’s own look is changed with update_section, a page’s columns with set_page_layout and its sharing words with set_sharing.'
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      look: {
        type: 'string',
        enum: [...SITE_LOOK_NAMES],
        description: 'The ready-made look to start from.',
      },
      scheme: {
        type: 'string',
        enum: ids(DESIGN_SCHEMES),
        description: 'Light, dark, or as each visitor’s device is set (auto).',
      },
      font: {
        type: 'string',
        enum: ids(DESIGN_FONTS),
        description:
          'A ready font or pair, as before. body_font and heading_font pick each on its own.',
      },
      body_font: {
        type: 'string',
        description:
          'The font for words: a font from get_design’s font_list or catalogue_fonts (as "g:inter"), or the name of one of own_fonts.',
      },
      font_pair: {
        type: 'string',
        maxLength: 80,
        description:
          'A pair of free fonts: a ready-made pair’s id from get_design’s font_pairs, or a pair suggest_font_pairs made, as "<heading font id>+<body font id>" (without g:). Its heading font goes on headings and its body font on words, and any of the page’s text styles that picked a font of its own follows them (titles and subtitles the heading font, the rest the body font).',
      },
      heading_font: {
        type: ['string', 'null'],
        description:
          'The font for headings, as body_font takes it. null puts headings back on the font for words.',
      },
      highlight_font: {
        type: ['string', 'null'],
        description:
          'The font for words set apart (a section’s highlight setting, “Highlighted words”; asterisks in a title are shown as they are), as body_font takes it, so they can differ from the headings around them. null puts them back on the heading font.',
      },
      highlight_colour: {
        type: ['string', 'null'],
        description:
          'The colour of words set apart, as #rrggbb, for the whole page. It must read on the page as a title does (3 to 1), in light and dark for a page that follows the device; one that doesn’t is refused. Titles show it as sent, and small words the nearest shade that reads as text does (4.5 to 1). Cards keep their words’ colour; a section can have its own (highlightColor in update_section’s look). null puts them back on the words’ own colour.',
      },
      heading_colour: {
        type: ['string', 'null'],
        description:
          'The colour of the creator’s name and section titles (h1, h2), as #rrggbb, for the whole page. It must read on the page as text does (4.5 to 1); one that doesn’t is refused. On a page that follows the device it is the light version’s, and dark_heading_colour the dark one’s. A heading with its own colour (the accent, a name tint) keeps it, and so do headings on a card with its own fill, a coloured band or a section with its own colours. null puts them back on the text colour.',
      },
      subheading_colour: {
        type: ['string', 'null'],
        description:
          'The colour of the titles inside sections (h3 to h6: a card’s, a question’s, a step’s), as #rrggbb, for the whole page, read and kept as heading_colour is. null puts them back on the text colour.',
      },
      dark_heading_colour: {
        type: ['string', 'null'],
        description:
          'Only on a page that follows the visitor’s device (scheme auto): the colour of the name and section titles in the dark version, as #rrggbb, checked on the dark page (4.5 to 1). Left out, dark headings take the dark text colour. null puts them back on it.',
      },
      dark_subheading_colour: {
        type: ['string', 'null'],
        description:
          'Only on a page that follows the visitor’s device: the colour of the titles inside sections in the dark version, read and kept as dark_heading_colour is.',
      },
      language: {
        type: ['string', 'null'],
        maxLength: 35,
        description:
          'The language the page is written in, as a tag such as "hi", "ar", "ja" or "pt-BR". It sets the live page’s language for screen readers and search, reads the page right to left for Arabic, Urdu, Persian or Hebrew, and is what fonts are checked against for its letters. null or "en" puts it back on English.',
      },
      text_size: {
        type: 'string',
        enum: [...SITE_TEXT_SIZES],
        description:
          'The size of all words on the page. Normal is every page’s own; sizes follow the visitor’s own text size.',
      },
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
        enum: [...ids(PAGE_BACKGROUNDS), 'picture', 'layers'],
        description:
          'What is behind the page: plain colour, a pattern, or picture or layers with the setting of that kind.',
      },
      background_layers: LAYERS_SCHEMA,
      picture: {
        type: 'string',
        description:
          'With background picture: a picture this site has, from upload_picture.',
      },
      picture_cover: {
        type: 'string',
        enum: ids(PICTURE_COVERS),
        description:
          'How much page colour lies over the picture: light shows the most picture, strong the least.',
      },
      picture_position: {
        type: 'string',
        enum: ids(PICTURE_POSITIONS),
        description: 'The part of the picture kept when it is cut to fit.',
      },
      picture_fade: {
        type: 'string',
        enum: ids(PICTURE_FADES),
        description:
          'The side where the page colour over the picture is strongest, so the words go there; none keeps it even.',
      },
      picture_blur: {
        type: 'string',
        enum: ids(PICTURE_BLURS),
        description: 'How blurred the picture is; sharp is not at all.',
      },
      gradient_angle: {
        type: 'number',
        enum: GRADIENT_ANGLES.map((one) => one.angle),
        description:
          'With background gradient: 180 runs down, 135 diagonally, 90 across.',
      },
      glow_corner: {
        type: 'string',
        enum: ids(GLOW_CORNERS),
        description: 'Where a glow comes from.',
      },
      background_drift: {
        type: 'string',
        enum: ids(BACKGROUND_DRIFTS),
        description:
          'For glow, dots, grid or grain: a slow drift that keeps going, with a pause button; none keeps it still.',
      },
      drift_speed: {
        type: 'string',
        enum: ids(DRIFT_SPEED_CHOICES),
        description: 'How fast background_drift moves.',
      },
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
      entrance: {
        type: 'string',
        enum: ids(DESIGN_ENTRANCES),
        description:
          'How the page’s sections appear as it opens: none, fade, rise, or stagger (one after another, top to bottom). Once, in under a second and a half. A section with its own look motion keeps it.',
      },
      hover: {
        type: 'string',
        enum: ids(DESIGN_HOVERS),
        description:
          'What links and linked cards do under the pointer and on tap: lift, tint, zoom (the picture grows), glow or none. A section’s look hover wins over it.',
      },
      ...Object.fromEntries(
        MOTION_FIELDS.map(({ field, help, options }) => [
          field,
          {
            type: 'string',
            enum: options.map((one) => one.id),
            description: `${withStillness(help)} Stays across looks.`,
          },
        ])
      ),
      rows: {
        type: 'string',
        enum: ids(DESIGN_ROWS),
        description:
          'How the rows of a page with the beside layout are sized: auto (each row fits what is in it) or even (every row the same height, for a page of tiles: with arrange_sections, a section 2 columns wide and 3 rows tall is a square on a computer, 5 columns wide on a phone or tablet). Stays across looks.',
      },
      menu: {
        type: 'string',
        enum: ids(DESIGN_MENUS),
        description:
          'The menu between a site’s pages, on every page of a site that has several: shelf (the names in a bar on top, at the bottom on a phone), index (one button that opens every page in large letters) or side (the names beside the page on a computer, on top of it on a phone). A site with only its home page draws none. Stays across looks.',
      },
      custom_css: {
        type: ['string', 'null'],
        maxLength: MAX_SITE_CSS,
        description:
          'The site’s own CSS for every page (custom style), replacing any before, for what no setting covers: as h2 { letter-spacing: -0.02em }. Scoped to the page: body, :root or & mean the page itself. url(), image-set(), attr(), @import, @font-face, nested rules, escapes, position: fixed and selectors outside the page are refused. null or an empty string takes it off. Stays across looks.',
      },
      type_scale: {
        ...TYPE_SCALE_SCHEMA,
        type: ['object', 'null'],
        additionalProperties: false,
        description:
          'The page’s own text styles, by role: title, subtitle, body, small and button. Send only the roles to change: each one sent replaces that role’s style, null takes a role off, and type_scale null takes them all off. get_design’s choices.type_scale.look_starting_styles has a starting set for each look. Stays across looks. Free fonts count toward the page’s 20. When a style would be hard to read (too faint, too small, too thin, or a font without the page language’s letters), the answer has style_warnings; it is saved all the same.',
      },
      section_defaults: {
        ...SECTION_DEFAULTS_SCHEMA,
        type: ['object', 'null'],
        additionalProperties: false,
        description:
          'Every section’s look, set once for the page: shadow, surface (card style), buttonStyle and badge (a badge’s look, not its words), each the same as a section’s own setting of that name (badge as tag), which get_section_schema gives with look true. Send only what to change: each one sent replaces the page’s, null takes it off; section_defaults null takes them all off. A section with its own value keeps it. Stays across looks. When a style group’s colours wouldn’t read, such as button words too close to their fill, the answer has style_warnings; the change is saved all the same.',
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
  execute: overLatest(async (input, ctx) => {
    const sent = inputOf(input, [
      'site_id',
      'look',
      'scheme',
      'font',
      'body_font',
      'font_pair',
      'heading_font',
      'highlight_font',
      'highlight_colour',
      'heading_colour',
      'subheading_colour',
      'dark_heading_colour',
      'dark_subheading_colour',
      'text_size',
      'language',
      'buttons_and_links',
      'page',
      'version',
      'own_colours',
      'background',
      'picture',
      'background_layers',
      'picture_cover',
      'picture_position',
      'picture_fade',
      'picture_blur',
      'gradient_angle',
      'glow_corner',
      'background_drift',
      'drift_speed',
      'page_width',
      'section_gap',
      'card_corners',
      'button_corners',
      'entrance',
      'hover',
      ...MOTION_FIELDS.map(({ field }) => field),
      'rows',
      'menu',
      'custom_css',
      'type_scale',
      'section_defaults',
    ]);
    const site = await openDraft(ctx, sent.site_id);
    const { design: before, stored } = await designNow(site);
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
    check(
      !(has('font') && (has('body_font') || has('heading_font'))),
      'Send font, or body_font and heading_font, not both.'
    );
    check(
      !has('font_pair') || fontPairOf(sent.font_pair) !== undefined,
      'font_pair is one of get_design’s font_pairs, or two free font ids joined by + as suggest_font_pairs gives them.'
    );
    check(
      !(
        has('font_pair') &&
        (has('font') || has('body_font') || has('heading_font'))
      ),
      'Send font_pair, or font, body_font and heading_font, not both.'
    );
    check(
      !has('text_size') || oneOf(SITE_TEXT_SIZES, sent.text_size),
      'text_size is compact, normal or large.'
    );
    check(
      !has('language') ||
        sent.language === null ||
        isLanguageTag(sent.language),
      'language is a language tag, as "hi", "ar" or "pt-BR", or null.'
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
        oneOf([...ids(PAGE_BACKGROUNDS), 'picture', 'layers'], sent.background),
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
    check(
      (sent.background === 'layers') === has('background_layers'),
      'Send background_layers with background layers, and only then.'
    );
    check(
      !has('background_layers') ||
        (Array.isArray(sent.background_layers) &&
          sent.background_layers.length > 0 &&
          sent.background_layers.every(
            (layer) =>
              typeof layer === 'object' && layer !== null && 'type' in layer
          )),
      'background_layers is a list of layers, each with its type.'
    );
    check(
      !has('entrance') || oneOf(ids(DESIGN_ENTRANCES), sent.entrance),
      'entrance is none, fade, rise or stagger.'
    );
    check(
      !has('hover') || oneOf(ids(DESIGN_HOVERS), sent.hover),
      'hover is lift, tint, zoom, glow or none.'
    );
    for (const { field, options } of MOTION_FIELDS)
      check(
        sent[field] === undefined ||
          options.some((one) => one.id === sent[field]),
        `${field} is ${options.map((one) => one.id).join(' or ')}.`
      );
    check(
      !has('rows') || oneOf(ids(DESIGN_ROWS), sent.rows),
      'rows is auto or even.'
    );
    check(
      !has('menu') || oneOf(ids(DESIGN_MENUS), sent.menu),
      'menu is shelf, index or side.'
    );
    // Custom style (C19): refused, line by line, unless ui draws it as
    // written, so nothing half-kept reaches the page.
    if (has('custom_css') && sent.custom_css !== null) {
      if (typeof sent.custom_css !== 'string')
        problems.push('custom_css is text (CSS), or null to take it off.');
      else if (sent.custom_css.length > MAX_SITE_CSS)
        problems.push(
          `custom_css: ${styleTooLong(sent.custom_css, 'site', MAX_SITE_CSS)}`
        );
      else
        problems.push(...styleProblems(sent.custom_css, 'site', 'custom_css'));
    }
    // Every section's look (#770): the checks a section's own get.
    if (has('section_defaults') && sent.section_defaults !== null)
      problems.push(...sectionDefaultsProblems(sent.section_defaults));
    // The page's own text styles (app#1142): ui's fields, in range. One of
    // the page's own uploaded fonts sent by its name is saved as "u:<name>",
    // and one the page hasn't got is refused (own-font-refs.ts).
    let typeScale = sent.type_scale;
    if (has('type_scale') && typeScale !== null) {
      const ownNow = ownFontNames(before);
      if (typeScale && typeof typeScale === 'object')
        typeScale = withOwnFontsNamed(
          typeScale as Record<string, unknown>,
          ownNow
        );
      problems.push(...typeScaleProblems(typeScale));
      if (typeScale && typeof typeScale === 'object')
        problems.push(
          ...ownFontProblems(
            typeScale as Record<string, unknown>,
            ownNow,
            () => true
          ).map((problem) => `type_scale: ${problem}`)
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
    // A look may bring its fonts, so these come after it.
    const fontChoice = (value: unknown) =>
      typeof value === 'string' &&
      designFontChoices(design).some((one) => one.id === value);
    check(
      !has('body_font') || fontChoice(sent.body_font),
      'body_font is a font from get_design’s font_list or catalogue_fonts, or the name of one of own_fonts.'
    );
    check(
      !has('heading_font') ||
        sent.heading_font === null ||
        fontChoice(sent.heading_font),
      'heading_font is a font from get_design’s font_list or catalogue_fonts, the name of one of own_fonts, or null.'
    );
    const pair = fontPairOf(sent.font_pair);
    if (has('font_pair') && pair) design = withFontPair(design, pair);
    if (has('body_font') && fontChoice(sent.body_font))
      design = withBodyFont(design, sent.body_font as string);
    if (has('heading_font'))
      design = withHeadingFont(
        design,
        sent.heading_font === null ? null : (sent.heading_font as string)
      );
    if (has('text_size') && oneOf(SITE_TEXT_SIZES, sent.text_size))
      design = withTextSize(design, sent.text_size as SiteTextSize);
    if (has('language'))
      design = withLanguage(design, (sent.language as string | null) ?? null);
    // Words set apart (the reference page rebuild), after the look and the
    // colours, which they have to sit with.
    check(
      !has('highlight_font') ||
        sent.highlight_font === null ||
        fontChoice(sent.highlight_font),
      'highlight_font is a font from get_design’s font_list or catalogue_fonts, the name of one of own_fonts, or null.'
    );
    if (has('highlight_font'))
      design = withHighlightFont(
        design,
        sent.highlight_font === null ? null : (sent.highlight_font as string)
      );
    if (has('highlight_colour') && sent.highlight_colour !== null) {
      const colour = sent.highlight_colour;
      if (typeof colour !== 'string' || !HEX.test(colour))
        problems.push('highlight_colour is a colour as #rrggbb, or null.');
      else {
        const problem = highlightColorProblem(design, colour);
        if (problem)
          problems.push(
            `highlight_colour ${colour} reads at ${problem.ratio} to 1 on the ${problem.version} page; words set apart need ${problem.needed} to 1. Pick a ${problem.version === 'dark' ? 'lighter' : 'darker'} shade.`
          );
        else design = withHighlightColor(design, colour);
      }
    } else if (has('highlight_colour'))
      design = withHighlightColor(design, null);
    // Heading colours (#3), after the look and the colours too.
    // On a page that follows the device, the dark version has its own.
    for (const [field, kind, named, version] of [
      ['heading_colour', 'heading', 'headings', 'light'],
      ['subheading_colour', 'subheading', 'subheadings', 'light'],
      ['dark_heading_colour', 'heading', 'headings', 'dark'],
      ['dark_subheading_colour', 'subheading', 'subheadings', 'dark'],
    ] as const) {
      if (!has(field)) continue;
      if (version === 'dark' && design.scheme !== 'auto') {
        problems.push(
          `${field} is only for a page that follows the visitor’s device (scheme auto); this page is ${designScheme(design)}. Use ${field.slice('dark_'.length)}.`
        );
        continue;
      }
      const colour = sent[field];
      if (colour === null) {
        design = withHeadingColor(design, kind, null, version);
        continue;
      }
      if (typeof colour !== 'string' || !HEX.test(colour)) {
        problems.push(`${field} is a colour as #rrggbb, or null.`);
        continue;
      }
      const problem = headingColorProblem(design, colour, version);
      if (problem)
        problems.push(
          `${field} ${colour} reads at ${problem.ratio} to 1 on the ${problem.version} page; ${named} need ${problem.needed} to 1. Pick a ${problem.version === 'dark' ? 'lighter' : 'darker'} shade.`
        );
      else design = withHeadingColor(design, kind, colour, version);
    }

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
    } else if (sent.background === 'layers') {
      const layers = sent.background_layers as BackgroundLayer[];
      const had = new Set(layerPictures(designLayers(before)));
      const prefix = fileUrl(appUrl, '');
      const wanted = layerPictures(layers).filter((src) => !had.has(src));
      const fileIds = wanted.map((src) =>
        src.startsWith(prefix) ? src.slice(prefix.length) : ''
      );
      const kept = await keptFiles(
        ctx.custom.db,
        site.site.id,
        fileIds.filter(isFileId)
      );
      if (wanted.some((_, i) => !kept.has(fileIds[i])))
        problems.push(
          'A picture in background_layers must be one this site has: an address from upload_picture.'
        );
      else {
        const next = withPageLayers(design, layers);
        if (next === design)
          problems.push(
            'background_layers has no layer the page can draw: check each one’s type and values.'
          );
        design = next;
      }
    } else if (has('background')) {
      design = withPageBackground(
        design,
        sent.background as (typeof PAGE_BACKGROUNDS)[number]['id']
      );
    }

    const now = designPageBackground(design);
    if (
      has('picture_cover') ||
      has('picture_position') ||
      has('picture_fade') ||
      has('picture_blur')
    ) {
      check(
        now === 'picture',
        'picture_cover, picture_position, picture_fade and picture_blur are for a picture background.'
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
      check(
        !has('picture_fade') || oneOf(ids(PICTURE_FADES), sent.picture_fade),
        'picture_fade is none, top, bottom, left or right.'
      );
      check(
        !has('picture_blur') || oneOf(ids(PICTURE_BLURS), sent.picture_blur),
        'picture_blur is sharp, soft or softer.'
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
    if (has('background_drift') || has('drift_speed'))
      check(
        backgroundDrift(design) !== undefined &&
          (!has('background_drift') ||
            oneOf(ids(BACKGROUND_DRIFTS), sent.background_drift)) &&
          (!has('drift_speed') ||
            oneOf(ids(DRIFT_SPEED_CHOICES), sent.drift_speed)),
        'background_drift and drift_speed are for a glow, dots, grid or grain background, from get_design’s lists.'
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
    if (has('picture_fade'))
      design = withPictureFade(
        design,
        sent.picture_fade as (typeof PICTURE_FADES)[number]['id']
      );
    if (has('picture_blur'))
      design = withPictureBlur(
        design,
        sent.picture_blur as (typeof PICTURE_BLURS)[number]['id']
      );
    if (has('background_drift') || has('drift_speed'))
      design = withBackgroundDrift(
        design,
        (sent.background_drift as (typeof BACKGROUND_DRIFTS)[number]['id']) ??
          backgroundDrift(design) ??
          'none',
        sent.drift_speed as (typeof DRIFT_SPEED_CHOICES)[number]['id']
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
    if (has('entrance'))
      design = withEntrance(
        design,
        sent.entrance as (typeof DESIGN_ENTRANCES)[number]['id']
      );
    if (has('hover'))
      design = withHover(
        design,
        sent.hover as (typeof DESIGN_HOVERS)[number]['id']
      );
    for (const { field, name } of MOTION_FIELDS)
      if (sent[field] !== undefined)
        design = withMotionChoice(
          design,
          name,
          sent[field] as Parameters<typeof withMotionChoice>[2]
        );

    if (has('rows')) design = withRows(design, sent.rows as GridRows);
    if (has('menu')) design = withMenu(design, sent.menu as SiteMenuStyle);

    if (has('custom_css')) design = withCustomCss(design, sent.custom_css);

    // Each role sent replaces the page's, null takes it off (app#1142).
    if (has('type_scale')) {
      design = withTypeScale(design, typeScale as SentTypeScale | null);
      // A page loads at most 20 free font families: the design's and its
      // sections'.
      const pages = await site.store.pages(site.site.id);
      for (const page of pages.filter((one) => !one.removed)) {
        const problem = fontLimitProblem(
          pageCatalogueFonts(design, await site.store.blocks(page.id))
        );
        if (problem) invalid([`type_scale: ${problem}`], 'The design');
      }
    }

    // Each one sent replaces the page's, null takes it off (#770).
    if (has('section_defaults'))
      design = withPageSectionDefaults(
        design,
        sent.section_defaults === null
          ? {}
          : {
              ...designSectionDefaults(design),
              ...(sent.section_defaults as Record<string, unknown>),
            }
      );

    // A colour for words set apart that the new page colours made hard to
    // read goes back to the words' own colour, and the answer says so.
    const unreadHighlight =
      design.highlightColor &&
      highlightColorProblem(design, design.highlightColor)
        ? design.highlightColor
        : null;
    if (unreadHighlight) design = withHighlightColor(design, null);
    // So does a heading colour, which goes back to the text colour.
    const unreadHeadings = (
      [
        ['heading_colour', 'heading', 'Headings', 'light'],
        ['subheading_colour', 'subheading', 'Subheadings', 'light'],
        ['dark_heading_colour', 'heading', 'Dark headings', 'dark'],
        ['dark_subheading_colour', 'subheading', 'Dark subheadings', 'dark'],
      ] as const
    ).flatMap(([field, kind, named, version]) => {
      if (version === 'dark' && design.scheme !== 'auto') return [];
      const colour = designHeadingColor(design, kind, version);
      if (!colour || !headingColorProblem(design, colour, version)) return [];
      design = withHeadingColor(design, kind, null, version);
      return [
        `${named} went back to the text colour: ${colour} no longer reads on the new page colours. Send ${field} again with a shade that does.`,
      ];
    });

    const saved = readDesign(design);
    if (JSON.stringify(saved) !== JSON.stringify(before)) {
      await saveDesignOver(site, saved, stored);
      await noteChange(ctx, site, {
        pageId: (await homePage(site)).id,
        action: 'design',
      });
    }
    return {
      site_id: sent.site_id,
      design: designAnswer(saved),
      ...(unreadHighlight || unreadHeadings.length
        ? {
            note: [
              ...(unreadHighlight
                ? [
                    `Words set apart went back to their own colour: ${unreadHighlight} no longer reads on the new page colours. Send highlight_colour again with a shade that does.`,
                  ]
                : []),
              ...unreadHeadings,
            ].join(' '),
          }
        : {}),
      // A page this narrow never shows a computer's arrangement (#534).
      ...(saved.width !== undefined && saved.width < DESKTOP_PAGE_WIDTH
        ? {
            width_note: `At ${saved.width} px wide the page never reaches a computer’s layout (${DESKTOP_PAGE_WIDTH} px): visitors on a computer see the tablet arrangement, so arrange_sections for desktop won’t show. Arrange for tablet, or set page_width to ${DESKTOP_PAGE_WIDTH} or more.`,
          }
        : {}),
      // The section style checks on every section's look (#770), as
      // update_section answers a section's own.
      ...styleWarningsAnswer([
        ...(has('section_defaults') ? pageStyleWarnings(saved) : []),
        ...(has('type_scale') ? typeScaleWarnings(saved) : []),
      ]),
      next: 'Saved in the draft. Call publish_site when the page is ready, so the creator can publish it.',
    };
  }),
});

/** style_warnings beside an answer, only when there are any. */
const styleWarningsAnswer = (
  warnings: { setting: string; message: string }[]
) => (warnings.length ? { style_warnings: warnings } : {});

/** The longest base64 a font of MAX_FONT_UPLOAD_BYTES takes, with room. */
const MAX_FONT_DATA = Math.ceil(MAX_FONT_UPLOAD_BYTES / 3) * 4 + 100;

/** Why a font wasn't kept, in words for the agent (app#1149). */
const FONT_REFUSED: Record<
  FontUploadReason | 'busy' | 'empty' | 'bad-name',
  string
> = {
  empty: 'That file is empty. Send the font file again.',
  'bad-name':
    'name is up to 40 letters, numbers, spaces or hyphens, starting with a letter or number.',
  'wrong-type': 'That file isn’t a WOFF2, WOFF, TTF or OTF font.',
  broken:
    'The font file is damaged: its name, weight or letter tables can’t be read, or its outlines don’t add up.',
  restricted:
    'The font’s maker doesn’t let it be embedded in web pages (its fsType), so it can’t be used. The creator needs a web licence or another font.',
  'too-big': `The font is bigger than ${megabytes(MAX_FONT_UPLOAD_BYTES)}.`,
  'needs-woff2': `The font is over ${megabytes(MAX_FONT_BYTES)}. Send a WOFF2 file, or one with fewer weights or letters.`,
  'too-big-to-keep': `Even made smaller, the font is over ${megabytes(MAX_FONT_BYTES)}. Send a file with fewer weights or letters.`,
  'no-name':
    'The font file gives no name that can be used. Send name: up to 40 letters, numbers, spaces or hyphens.',
  expired: 'The upload took too long. Send the font again.',
  'too-many': `The site has ${MAX_SITE_FONTS} font files. The creator can remove fonts they don’t use in Levuche, then publish.`,
  'too-many-families': `The site has ${MAX_SITE_FONT_FAMILIES} font families, the most a page keeps. The creator can remove fonts they don’t use in Levuche and publish, or ask for more at ${CONTACT_URL}.`,
  full: `The site’s pictures and fonts are using all of its ${megabytes(SITE_STORAGE_BYTES)}.`,
  busy: `The site has had ${FONT_UPLOADS_PER_HOUR} font uploads in the last hour, the most it takes. Try again later, or the creator can ask for more at ${CONTACT_URL}.`,
};

const FONT_REFUSED_CODES: Partial<
  Record<FontUploadReason | 'busy' | 'empty' | 'bad-name', string>
> = {
  full: 'storage_full',
  busy: 'rate_limited',
  'too-big': 'too_big',
  expired: 'not_now',
};

/** Throws the words for why a font wasn't kept. */
function fontRefused(
  reason: FontUploadReason | 'busy' | 'empty' | 'bad-name'
): never {
  throw new McpToolError(FONT_REFUSED[reason], {
    code: FONT_REFUSED_CODES[reason] ?? 'invalid_font',
  });
}

/** What a font file said about itself, for the agent. */
const foundAnswer = (found: FontFound) => ({
  family: found.family,
  style: found.style,
  weight:
    found.weight.from === found.weight.to
      ? String(found.weight.from)
      : `${found.weight.from} to ${found.weight.to}`,
  italic: found.italic,
  scripts: found.scripts,
  axes: found.axes.map((axis) => axis.tag),
});

export const uploadFont = defineMcpTool<never, AgentContext>({
  name: 'upload_font',
  title: 'Add a font to the design',
  description: describeTool(
    'Adds the creator’s own font to their site. The font is refused unless the creator has said they have the right to use it on a website.',
    'draft',
    `keeps the file in the site’s own storage and adds it to the design’s own_fonts, for set_design’s body_font, heading_font or highlight_font, a section’s font or headingFont (by its name), and a text style’s family or a rich text font mark (as "u:" and its name). licence_confirmed true states that the creator said they may use this font on web pages; without it the file is refused. Send the file as data (base64) or as url, a public https address Levuche copies it from: WOFF2, WOFF, TTF or OTF, at most ${megabytes(MAX_FONT_UPLOAD_BYTES)}. The font’s name, weights and style are read from the file; send name, weight or italic only to set them differently. One file for each weight and style, or one variable font for every weight. Levuche checks the file and makes it smaller; the answer says what the file holds, or why it was refused. When it answers status checking, a call with upload_id alone a minute later finishes it. A site takes ${FONT_UPLOADS_PER_HOUR} uploads an hour and ${MAX_SITE_FONT_FAMILIES} font families. A file for the same name, weight and style replaces the old one; remove_font takes one out.`
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      licence_confirmed: {
        type: 'boolean',
        description:
          'true: the creator said they may use this font on web pages. Required with data or url.',
      },
      data: {
        type: 'string',
        description: 'The font file as base64.',
        maxLength: MAX_FONT_DATA,
      },
      url: {
        type: 'string',
        description: 'A public https address of the font file.',
        maxLength: 2000,
      },
      name: {
        type: 'string',
        description:
          'The font’s name, as "Inter Tight": up to 40 letters, numbers, spaces or hyphens. Left out, the name in the file.',
        maxLength: 40,
      },
      weight: {
        type: 'string',
        enum: FONT_WEIGHTS.map((one) => one.id),
        description:
          'The weight the file is for, as 400 for regular or 700 for bold, or variable for every weight. Left out, the weights in the file.',
      },
      italic: {
        type: 'boolean',
        description: 'Whether the file is italic. Left out, as the file says.',
      },
      upload_id: {
        type: 'string',
        description:
          'An upload that answered status checking, to finish it. Send it alone with site_id.',
        maxLength: 36,
      },
    },
    required: ['site_id'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const sent = inputOf(input, [
      'site_id',
      'licence_confirmed',
      'data',
      'url',
      'name',
      'weight',
      'italic',
      'upload_id',
    ]);
    const problems: string[] = [];
    const checking = sent.upload_id !== undefined;
    const sources = [sent.data, sent.url, sent.upload_id].filter(
      (one) => one !== undefined
    ).length;
    if (sources !== 1) problems.push('Send one of data, url or upload_id.');
    if (checking && typeof sent.upload_id !== 'string')
      problems.push('upload_id is the id an earlier upload_font answered.');
    if (!checking && sent.licence_confirmed !== true)
      problems.push(
        'licence_confirmed is true, once the creator has said they may use this font on web pages.'
      );
    if (sent.name !== undefined && !cleanFontName(sent.name))
      problems.push(
        'name is up to 40 letters, numbers, spaces or hyphens, starting with a letter or number.'
      );
    if (
      sent.weight !== undefined &&
      !FONT_WEIGHTS.some((one) => one.id === sent.weight)
    )
      problems.push('weight is one of 100 to 900, or variable.');
    if (sent.italic !== undefined && typeof sent.italic !== 'boolean')
      problems.push('italic is true or false.');
    let bytes: Uint8Array | null = null;
    if (sent.data !== undefined) {
      bytes =
        typeof sent.data === 'string' && sent.data.length <= MAX_FONT_DATA
          ? pictureBytes(sent.data)
          : null;
      if (!bytes)
        problems.push(
          `data is the font file as base64, at most ${megabytes(MAX_FONT_UPLOAD_BYTES)}.`
        );
    }
    if (
      sent.url !== undefined &&
      (typeof sent.url !== 'string' ||
        sent.url.length > 2000 ||
        !/^https:/i.test(sent.url) ||
        !canFetchLink(sent.url))
    )
      problems.push('url is a public https address.');
    if (problems.length) invalid(problems, 'The font');

    const site = await openDraft(ctx, sent.site_id);
    const { db, files } = ctx.custom;
    if (!files)
      throw new McpToolError('Fonts can’t be kept here right now.', {
        code: 'not_available',
        status: 503,
      });
    const siteId = site.site.id;
    const before = readDesign(await site.store.theme(siteId));

    let status: FontUploadStatus | null;
    if (checking) {
      status = await fontUploadStatus(db, siteId, sent.upload_id as string);
      if (!status)
        throw new McpToolError(
          'There is no such upload on this site. Send the font again.',
          { code: 'not_found' }
        );
    } else {
      if (fontRoom(before) <= 0)
        invalid(
          [
            'The design has as many font files as it can take. The creator can remove one in the Design tab.',
          ],
          'The font'
        );
      if (sent.url !== undefined) {
        if (await linkReadsUsedUp(agentActor(ctx).userId))
          throw new McpToolError(
            'Too many files and links read at once. Wait a minute and try again.',
            { code: 'rate_limited', details: { retry_after_seconds: 60 } }
          );
        const got = await fetchLinkFile(
          sent.url as string,
          MAX_FONT_UPLOAD_BYTES,
          { fetch: ctx.custom.fileFetch, timeoutMs: 30_000 }
        );
        if (got === 'too-big') fontRefused('too-big');
        if (!got)
          throw new McpToolError(
            'No file could be read at that address. It has to be public, over https.',
            { code: 'fetch_failed' }
          );
        bytes = got.bytes;
      }
      // A good moment to clear out files nothing uses any more.
      await sweepFiles(db, files, siteId);
      const by = agentActor(ctx).userId;
      const started = await startFontUpload(db, {
        siteId,
        by,
        bytes: bytes!.length,
        name: sent.name as string | undefined,
        weight: sent.weight as FontWeightId | undefined,
        italic: sent.italic as boolean | undefined,
      });
      if ('error' in started) fontRefused(started.error);
      const received = await receiveFontUpload(
        db,
        files,
        started.token,
        bytes!
      );
      if ('error' in received) fontRefused(received.error);
      status = await finishFontUpload(
        db,
        files,
        received,
        ctx.custom.fontQueue
      );
      if (!status) fontRefused('expired');
    }

    if (status.status === 'refused') fontRefused(status.reason);
    if (status.status !== 'done')
      return {
        site_id: sent.site_id,
        upload_id: status.id,
        status: 'checking',
        next: 'Levuche is checking the font. Call upload_font with site_id and this upload_id in a minute to finish.',
      };
    // On the design as it is now: the upload took a while.
    const { face } = status;
    const design = await overLatest(async () => {
      const { design: now, stored } = await designNow(site);
      const withFont = readDesign(withOwnFont(now, face));
      const has = (one: typeof now) =>
        (one.fonts ?? []).some((kept) => kept.src === face.src);
      if (!has(withFont))
        invalid(
          [
            'The design has as many font files as it can take. The creator can remove one in the Design tab.',
          ],
          'The font'
        );
      if (!has(now)) {
        await saveDesignOver(site, withFont, stored);
        await noteChange(ctx, site, {
          pageId: (await homePage(site)).id,
          action: 'design',
        });
      }
      return withFont;
    })();
    return {
      site_id: sent.site_id,
      upload_id: status.id,
      status: 'done',
      font: status.face.family,
      found: foundAnswer(status.found),
      design: designAnswer(design),
      next: `Send body_font, heading_font or highlight_font "${status.face.family}" with set_design to use it for the page, or a section’s font or headingFont "${status.face.family}", or "u:${status.face.family}" as a text style’s family or a rich text font mark. Saved in the draft; the creator publishes.`,
    };
  },
});

/** Weights remove_font can name: a file's own, or every weight. */
const FONT_WEIGHT_INPUT = /^(?:[1-9]\d{0,2}|1000|variable)$/;

export const removeFont = defineMcpTool<never, AgentContext>({
  name: 'remove_font',
  title: 'Take a font out of the design',
  description: describeTool(
    'Takes a font the creator uploaded out of their site. Words in that font go back to the site’s usual one.',
    'draft',
    'send name alone to take out every file of that font, or weight (as get_design’s own_fonts gives it: 400, 700, or variable for a file with a range of weights) and italic to take out one file. When the last file of a font goes, a page font that used it (body_font, heading_font, highlight_font) goes back to the page’s usual one; a section or text style that named it draws in the page’s font. The live page keeps the font until the creator publishes, and the file itself is cleared later, once no kept version uses it. Free and device fonts aren’t removed: set_design and update_section replace them with another font.'
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      name: {
        type: 'string',
        maxLength: 40,
        description: 'The font’s name, as get_design’s own_fonts lists it.',
      },
      weight: {
        type: 'string',
        description:
          'Only the file for this weight, as "400" or "700", or "variable" for a file with a range of weights. Left out, every weight.',
      },
      italic: {
        type: 'boolean',
        description:
          'Only the italic file (true) or the upright one (false). Left out, both.',
      },
    },
    required: ['site_id', 'name'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  requiredScopes: [SCOPES.edit],
  execute: overLatest(async (input, ctx) => {
    const sent = inputOf(input, ['site_id', 'name', 'weight', 'italic']);
    const problems: string[] = [];
    if (typeof sent.name !== 'string' || !sent.name.trim())
      problems.push(
        'name is the font’s name, as get_design’s own_fonts lists it.'
      );
    if (
      sent.weight !== undefined &&
      (typeof sent.weight !== 'string' || !FONT_WEIGHT_INPUT.test(sent.weight))
    )
      problems.push(
        'weight is a weight from 1 to 1000 as text, such as "400", or "variable".'
      );
    if (sent.italic !== undefined && typeof sent.italic !== 'boolean')
      problems.push('italic is true or false.');
    if (problems.length) invalid(problems, 'The font');

    const site = await openDraft(ctx, sent.site_id);
    const { design: before, stored } = await designNow(site);
    const name = (sent.name as string).trim();
    const own = ownFontNames(before);
    const family = own.find((one) => one.toLowerCase() === name.toLowerCase());
    if (!family)
      throw new McpToolError(
        own.length
          ? `This site has no font of its own named “${name.slice(0, 40)}”. Its own fonts are ${own.map((one) => `“${one}”`).join(', ')}.`
          : 'This site has no fonts of its own to remove.',
        { code: 'not_found' }
      );
    const gone = (before.fonts ?? []).filter(
      (face) =>
        face.family === family &&
        (sent.weight === undefined ||
          (sent.weight === 'variable'
            ? (face.weightTo ?? face.weight ?? 400) > (face.weight ?? 400)
            : (face.weight ?? 400) === Number(sent.weight) &&
              (face.weightTo ?? face.weight ?? 400) === Number(sent.weight))) &&
        (sent.italic === undefined || (face.style === 'italic') === sent.italic)
    );
    if (!gone.length)
      throw new McpToolError(
        `“${family}” has no file for that weight and style. get_design’s own_fonts lists the ones it has.`,
        { code: 'not_found' }
      );
    let design = before;
    for (const face of gone) design = withoutOwnFont(design, face.src);
    design = readDesign(design);
    await saveDesignOver(site, design, stored);
    await noteChange(ctx, site, {
      pageId: (await homePage(site)).id,
      action: 'design',
    });
    const left = ownFontNames(design).includes(family);
    return {
      site_id: sent.site_id,
      removed: {
        font: family,
        files: gone.map((face) => ({
          weight:
            (face.weightTo ?? face.weight ?? 400) > (face.weight ?? 400)
              ? `${face.weight ?? 400} to ${face.weightTo}`
              : (face.weight ?? 400),
          style: face.style === 'italic' ? 'italic' : 'normal',
        })),
      },
      design: designAnswer(design),
      next: left
        ? `“${family}” keeps its other files. Saved in the draft; the creator publishes.`
        : `“${family}” is out of the design. A section’s font or a text style that named it now draws in the next font in its list (a device font, or the page’s font): set another with update_section or set_design if it should have one. Saved in the draft; the creator publishes.`,
    };
  }),
});

export const setPageLayout = defineMcpTool<never, AgentContext>({
  name: 'set_page_layout',
  title: 'Change a page’s layout',
  description: describeTool(
    'Puts the creator’s profile beside the rest of the page on a tablet or computer, or everything in one column.',
    'draft',
    'beside (the profile in a column on the left, the rest beside it) or column (one centred column). Phones always show one column. Leave path out for the home page. arrange_sections places the sections on the grid a beside page has, reorder_sections sets their order, and set_design changes colours and fonts.'
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      path: pathInput,
      layout: {
        type: 'string',
        enum: [...PAGE_FRAMES],
        description:
          'beside: the profile on the left, the rest beside it. column: one centred column.',
      },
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
    const site = await openDraft(ctx, site_id);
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

/** One section's place, as agents send and read it. */
const placeOut = (place: Place) => ({
  section_id: place.i,
  x: place.x,
  y: place.y,
  w: place.w,
  h: place.h,
});

/**
 * With even rows, what a section's w by h draws as on each screen: three
 * rows are as tall as 2 columns are wide on a computer, 5 on a phone or
 * tablet (SiteGrid's EVEN_ROWS in @levuche/ui).
 */
const TILE_SHAPES: Record<
  'phone' | 'tablet' | 'desktop',
  Record<string, string>
> = {
  desktop: {
    square: 'w 2, h 3',
    wide: 'w 4, h 3',
    tall: 'w 2, h 6',
    big_square: 'w 4, h 6',
    short: 'h 2 for a chip, icons or a button: one row is a third of a square',
  },
  tablet: {
    square: 'w 5, h 3',
    wide: 'w 10, h 3',
    half_width_short_card: 'w 5, h 1 or 2',
    one_row: 'as tall as 1.7 columns are wide: a chip, icons or a button',
  },
  phone: {
    square: 'w 5, h 3',
    wide: 'w 10, h 3',
    full_width_card: 'w 10, h 1 to 3 by how much it holds',
    one_row: 'as tall as 1.7 columns are wide: a chip, icons or a button',
  },
};

export const arrangeSections = defineMcpTool<never, AgentContext>({
  name: 'arrange_sections',
  title: 'Arrange a page’s sections on one screen',
  description: describeTool(
    'Places sections side by side, like tiles, on a phone, tablet or computer. Each screen has its own arrangement.',
    'draft',
    'the same as Arrange in the editor. The grid has 10 columns; each place is a section_id from get_page with x (first column, 0 to 9), y (first row, from 0), w (columns wide, x + w at most 10) and h (rows tall). With the design’s rows on auto (the usual), rows grow to fit what is in them, so h is a share of height, not a fixed size. With rows even (set_design, for a page of tiles), every row is a fixed share of the page’s width and a row on a phone or tablet is two and a half times as tall as one on a computer: a square is 2 wide by 3 tall on a computer and 5 by 3 on a phone or tablet, a wide tile 4 by 3 and 10 by 3, a big square 4 by 6 and 10 by 6. So a computer’s sizes don’t carry over to a tablet or phone: a short section (a link chip, social icons, a button) takes 1 row there and a card 2 or 3, and with more it is drawn with empty room; the answer’s rows and tile_shapes say which applies. A section left out is put after the others; one that is too narrow or too wide for its kind is resized, sections that would overlap move down, and gaps close upwards: the answer gives the arrangement as saved and changed lists the sections that moved or were resized. Send places null to go back to the starting arrangement. A profile on top with a grid under it is the profile first, in the middle (on desktop x 3, w 4; on tablet x 1, w 8), and the rest below it: a profile placed away from the sides scrolls with the page. Only pages with the beside layout (set_page_layout) show an arrangement. Leave path out for the home page. reorder_sections sets the plain order of a page’s sections.'
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      path: pathInput,
      screen: {
        type: 'string',
        enum: [...ARRANGE_SCREENS],
        description: 'The screen this arrangement is for.',
      },
      places: {
        type: ['array', 'null'],
        description:
          'Each section’s place on the 10-column grid, or null for the starting arrangement.',
        items: {
          type: 'object',
          properties: {
            section_id: { type: 'string' },
            x: { type: 'integer', minimum: 0, maximum: 9 },
            y: { type: 'integer', minimum: 0 },
            w: { type: 'integer', minimum: 1, maximum: 10 },
            h: { type: 'integer', minimum: 1 },
          },
          required: ['section_id', 'x', 'y', 'w', 'h'],
          additionalProperties: false,
        },
      },
    },
    required: ['site_id', 'screen', 'places'],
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
    const { site_id, path, screen, places } = inputOf(input, [
      'site_id',
      'path',
      'screen',
      'places',
    ]);
    if (!isArrangeScreen(screen))
      invalid(['screen is phone, tablet or desktop.'], 'The arrangement');
    const site = await openDraft(ctx, site_id);
    const page = await findPage(site, path);
    const gone = () =>
      new McpToolError('That page is gone. Call get_page again.', {
        code: 'not_found',
      });
    // Even rows are a fixed share of the width, so a size is a real shape,
    // and a different one on each screen: say it with the answer (#639).
    const rows = designRows(readDesign(await site.store.theme(site.site.id)));
    const done = (arrangement: Place[] | null, changed: string[]) => ({
      site_id,
      page: { path: page.path, title: page.title, layout: page.frame },
      screen,
      arrangement: arrangement?.map(placeOut) ?? null,
      changed,
      rows,
      ...(rows === 'even' ? { tile_shapes: TILE_SHAPES[screen] } : {}),
      next:
        page.frame === 'beside'
          ? 'Saved in the draft. Call publish_site when the page is ready, so the creator can publish it.'
          : 'Saved in the draft, but this page is in one column, which shows no arrangement: call set_page_layout with beside to show it.',
    });

    if (places === null) {
      if ((await site.store.savedLayout(page.id, screen)) !== null) {
        if (!(await site.store.saveLayout(page.id, screen, null))) throw gone();
        await noteChange(ctx, site, { pageId: page.id, action: 'layout' });
      }
      return done(null, []);
    }

    const blocks = await site.store.blocks(page.id);
    const sent = Array.isArray(places)
      ? places.map((place) => {
          const { section_id, ...rest } = (place ?? {}) as Record<
            string,
            unknown
          >;
          return { i: section_id, ...rest };
        })
      : places;
    const read = readArrangement(
      sent,
      blocks.map((block) => block.id)
    );
    if (!read)
      invalid(
        [
          'places is a list with each section_id from get_page at most once, and whole numbers: x from 0, w at least 1, x + w at most 10, y from 0, h at least 1.',
        ],
        'The arrangement'
      );
    // Each kind's size limits, anything overlapping moved down and the
    // sections left out added (fitLayout), then gaps closed, as the
    // editor's board does.
    const specs = blocks.map((block) => {
      const info = blockInfo(block.type);
      return {
        i: block.id,
        kind: info?.kind ?? ('card' as const),
        size: blockGridSize(block.type, block.props),
      };
    });
    const fitted = settle(fitLayout(read as Place[], specs, screen, rows));
    const was = new Map((read as Place[]).map((place) => [place.i, place]));
    const changed = fitted
      .filter((place) => {
        const asked = was.get(place.i);
        return (
          !asked ||
          asked.x !== place.x ||
          asked.y !== place.y ||
          asked.w !== place.w ||
          asked.h !== place.h
        );
      })
      .map((place) => place.i);
    const before = await site.store.savedLayout(page.id, screen);
    if (before !== JSON.stringify(fitted)) {
      if (!(await site.store.saveLayout(page.id, screen, fitted))) throw gone();
      await noteChange(ctx, site, { pageId: page.id, action: 'layout' });
    }
    return done(fitted, changed);
  },
});

export const setSharing = defineMcpTool<never, AgentContext>({
  name: 'set_sharing',
  title: 'Change how the site looks when shared',
  description: describeTool(
    'Changes what people see when the site’s link is shared or found in search: its title, a line of text and a picture.',
    'draft',
    `title and description are up to ${MAX_SHARE_TITLE} and ${MAX_SHARE_DESCRIPTION} characters; null goes back to the profile’s name and tagline. Also the colour of the browser bar on phones, the site’s icon, and whether links to other sites are tagged so they can see visitors came from this page (utm_source=levuche, utm_medium=referral, utm_campaign=<the page’s handle>, utm_content=<the section’s type>; on for new pages). Pictures are addresses from upload_picture. Send only what to change; null takes a picture or the colour away. The title and description of a page other than Home are set with update_page.`
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      title: {
        type: ['string', 'null'],
        maxLength: MAX_SHARE_TITLE,
        description: `The title in search and on a shared link. At most ${MAX_SHARE_TITLE} characters; null goes back to the profile's name.`,
      },
      description: {
        type: ['string', 'null'],
        maxLength: MAX_SHARE_DESCRIPTION,
        description: `The line or two under it. At most ${MAX_SHARE_DESCRIPTION} characters; null goes back to the profile's tagline.`,
      },
      tag_links: {
        type: 'boolean',
        description:
          'Whether links to other sites carry utm tags naming this page.',
      },
      picture: {
        type: ['string', 'null'],
        description:
          'The picture shown when the site’s link is shared, in place of the one made from the profile: an address from upload_picture. It’s cut to 1200 × 630, so a wide picture works best. null goes back to the one made from the profile.',
      },
      bar_color: {
        type: ['string', 'null'],
        description:
          'The colour phones paint their browser’s bar on the site, as #rrggbb (often the page colour). null leaves it to the browser.',
      },
      icon: {
        type: ['string', 'null'],
        description:
          'The site’s icon in browser tabs, bookmarks and on home screens, in place of Levuche’s: an address from upload_picture. It’s cut to a square, so a square picture of at least 180 pixels works best. null goes back to Levuche’s.',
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
  execute: overLatest(async (input, ctx) => {
    const { site_id, title, description, tag_links, picture, bar_color, icon } =
      inputOf(input, [
        'site_id',
        'title',
        'description',
        'tag_links',
        'picture',
        'bar_color',
        'icon',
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
      bar_color !== undefined &&
      bar_color !== null &&
      !barColorHex(bar_color)
    )
      problems.push('bar_color is a colour as #rrggbb, or null.');
    for (const [name, value] of [
      ['picture', picture],
      ['icon', icon],
    ] as const)
      if (value !== undefined && value !== null && typeof value !== 'string')
        problems.push(`${name} is an address from upload_picture, or null.`);
    if (
      title === undefined &&
      description === undefined &&
      tag_links === undefined &&
      picture === undefined &&
      bar_color === undefined &&
      icon === undefined
    )
      problems.push(
        'Send title, description, tag_links, picture, bar_color or icon.'
      );
    if (problems.length) invalid(problems, 'Search and sharing');

    const site = await openDraft(ctx, site_id);
    const home = await homePage(site);
    const lookBefore = await site.store.sharingLook(site.site.id);
    if (!lookBefore)
      throw new McpToolError('That site is gone. Call list_sites again.', {
        code: 'not_found',
      });
    // A picture is one this site keeps (from upload_picture), or the one it
    // already has, as set_design's background picture.
    const ownPicture = async (src: string, now: string | null) => {
      if (src === now) return true;
      const prefix = fileUrl(appUrl, '');
      const id = src.startsWith(prefix) ? src.slice(prefix.length) : '';
      return (
        isFileId(id) &&
        (await keptFiles(ctx.custom.db, site.site.id, [id])).has(id)
      );
    };
    for (const [name, value, now] of [
      ['picture', picture, lookBefore.picture],
      ['icon', icon, lookBefore.icon],
    ] as const)
      if (typeof value === 'string' && !(await ownPicture(value, now)))
        problems.push(
          `${name} must be one this site has: an address from upload_picture.`
        );
    if (problems.length) invalid(problems, 'Search and sharing');
    const look: SharingLook = {
      picture:
        picture === undefined ? lookBefore.picture : (picture as string | null),
      barColor:
        bar_color === undefined ? lookBefore.barColor : barColorHex(bar_color),
      icon: icon === undefined ? lookBefore.icon : (icon as string | null),
    };
    const newLook =
      look.picture !== lookBefore.picture ||
      look.barColor !== lookBefore.barColor ||
      look.icon !== lookBefore.icon;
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
    // Only over what was read above, so two changes at once both stay.
    const saves = [
      () =>
        !newWords ||
        site.store.setPageSharing(home.id, words, {
          title: home.shareTitle,
          description: home.shareDescription,
        }),
      () =>
        !newTagging ||
        site.store.setTagLinks(site.site.id, tag_links as boolean),
      () =>
        !newLook || site.store.setSharingLook(site.site.id, look, lookBefore),
    ];
    let saved = true;
    for (const save of saves) {
      const done: boolean | 'changed' = saved && (await save());
      if (done === 'changed') throw new ChangedMeanwhile();
      saved = done;
    }
    if (!saved)
      throw new McpToolError(
        'That didn’t save. Call get_design and try again.',
        {
          code: 'conflict',
        }
      );
    if (newWords || newTagging || newLook)
      await noteChange(ctx, site, { pageId: home.id, action: 'sharing' });
    return {
      site_id,
      sharing: {
        ...words,
        tag_links:
          tag_links === undefined ? site.site.tagLinks : (tag_links as boolean),
        picture: look.picture,
        bar_color: look.barColor,
        icon: look.icon,
      },
      next: 'Saved in the draft. Call publish_site when the page is ready, so the creator can publish it.',
    };
  }),
});

/** The design and page-settings tools; stack.ts serves them. */
/**
 * Checks custom style without saving it (#735): the same problems by line
 * that set_design's custom_css and a section's customCss would be refused
 * with, as ui's customStyleIssues gives them, so an agent can fix its CSS
 * before it sends it. Reads nothing of any site.
 */
export const checkCustomCss = defineMcpTool<never, AgentContext>({
  name: 'check_custom_css',
  title: 'Check custom CSS without saving it',
  description: describeTool(
    'Checks the creator’s own design code for mistakes, before it is saved.',
    'reads',
    "checks CSS for a page (set_design’s custom_css) or one section (its customCss setting) and gives back what Levuche would refuse, line by line, with the same words those tools use. set_design and update_section save it. A section’s CSS can reach its parts by name, as [data-part='title']: get_section_schema lists each section’s parts."
  ),
  inputSchema: {
    type: 'object',
    properties: {
      css: { type: 'string', description: 'The CSS to check.' },
      scope: {
        type: 'string',
        enum: ['page', 'section'],
        description:
          'page for the whole page (set_design’s custom_css), section for one section (its customCss).',
      },
    },
    required: ['css', 'scope'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  requiredScopes: [SCOPES.read],
  async execute(input) {
    const { css, scope } = inputOf(input, ['css', 'scope']);
    const problems: string[] = [];
    if (typeof css !== 'string') problems.push('css is text (CSS).');
    if (scope !== 'page' && scope !== 'section')
      problems.push('scope is page or section.');
    if (problems.length) invalid(problems, 'The check');
    const text = css as string;
    const uiScope = scope === 'page' ? 'site' : 'section';
    const limit = uiScope === 'site' ? MAX_SITE_CSS : MAX_SECTION_CSS;
    const found = text.trim() ? customStyleIssues(text, uiScope) : [];
    return {
      scope,
      ok: found.length === 0,
      characters: text.length,
      limit,
      problems: found.map((issue) => ({
        line: issue.line,
        message: issue.message,
      })),
    };
  },
});

export const designTools = [
  checkCustomCss,
  getDesign,
  listFontsTool,
  setDesign,
  uploadFont,
  removeFont,
  setPageLayout,
  arrangeSections,
  setSharing,
];
