import {
  catalogueFamily,
  catalogueFontPreloads,
  catalogueFontKind,
  FONT_CATALOGUE,
  FONT_PAIRS,
  cleanFontFaces,
  cleanPageBackground,
  cleanSizing,
  colorHex,
  contrastRatio,
  firstFontFamily,
  fixContrast,
  languageDirection,
  fontPreloads,
  headingColorIssue,
  highlightColorIssue,
  highlightSmallColor,
  SCHEME_COLORS,
  fixPageBackground,
  isSafeColor,
  isSafeFont,
  lookTheme,
  parseFontRef,
  MAX_FONT_FACES,
  MAX_SITE_CSS,
  DEFAULT_FADE_STRENGTH,
  MAX_BLUR,
  DRIFT_PATTERNS,
  MIN_DIM,
  PAGE_SIZING_SETTINGS,
  PAGE_MOTION_SETTINGS,
  SITE_CARD_STYLES,
  SITE_ENTRANCES,
  SITE_FONTS,
  SITE_HOVERS,
  SITE_LOOK_NAMES,
  SITE_LOOKS,
  SITE_TEXT_SIZES,
  siteFont,
  siteFontStack,
  type BackgroundCorner,
  type BackgroundLayer,
  type BackgroundPosition,
  type DriftSpeed,
  type DriftWay,
  type CleanLayer,
  type ImageBackground,
  type PageBackground,
  type PictureSide,
  type SiteColors,
  type GridRows,
  type SiteEntrance,
  type SiteFontFace,
  type SiteHover,
  type SiteLookName,
  type SiteScheme,
  type SiteSizing,
  type SiteTextSize,
  type SiteTheme,
  type NumberSetting,
  type SectionDefaults,
  cleanTypeScale,
  typeScaleCatalogueFonts,
  type TextStyle,
  type TypeRole,
} from '@levuche/ui';
import { fitsStyle } from './custom-style.ts';
import { isFontAddress } from './fonts.ts';
import { isPictureAddress } from './pictures.ts';
import { sameJson } from './same-json.ts';
import type { SiteMenuStyle } from './site-menu.ts';
import {
  readSectionDefaults,
  SECTION_DEFAULT_KEYS,
} from './section-defaults.ts';

/*
 * The page's design (#3): the theme a creator picks in the editor's Design
 * tab, saved as the site's draft theme and published with the page. A
 * creator starts from one of @levuche/ui's ready-made looks, then changes two
 * colours and the font; everything else follows so the page stays readable.
 */

/**
 * A saved theme, with the look it started from and the buttons-and-links
 * colour the creator picked for each version (#247). The page uses that
 * colour moved only as far as it needs to stand out (`colors.accent`), so
 * the Design tab keeps showing what was picked and says when it moved.
 */
/**
 * A design as the page draws it: ui's theme, the page's own rows, and how
 * the menu between its pages looks.
 */
export type PageTheme = SiteTheme & {
  rows?: 'even';
  menu?: Exclude<SiteMenuStyle, 'shelf'>;
};

export type PageDesign = SiteTheme & {
  look?: SiteLookName;
  /**
   * Rows of the grid all one height, so tiles are exact squares (a page of
   * tiles): SiteGrid's `rows`. Left out, rows fit what is in them.
   */
  rows?: 'even';
  /** The menu between the site's pages (#6); left out, it's Shelf. */
  menu?: Exclude<SiteMenuStyle, 'shelf'>;
  picked?: Partial<Record<DesignVersion, string>>;
};

/**
 * The two heading colours (#3): `heading` for the creator's name and the
 * section titles (h1, h2), `subheading` for the titles inside sections (h3
 * to h6).
 */
export type HeadingColorKind = 'heading' | 'subheading';

const HEADING_COLOR_KEY = {
  heading: 'headingColor',
  subheading: 'subheadingColor',
} as const satisfies Record<HeadingColorKind, keyof SiteTheme>;

/**
 * The dark version's heading colours, on a page that follows the visitor's
 * device: one colour rarely reads on both a light and a dark page, so each
 * version has its own. Left out, the dark version's headings take its text
 * colour.
 */
const DARK_HEADING_COLOR_KEY = {
  heading: 'darkHeadingColor',
  subheading: 'darkSubheadingColor',
} as const satisfies Record<HeadingColorKind, keyof SiteTheme>;

const HEADING_COLOR_KEYS = Object.values(HEADING_COLOR_KEY);
const DARK_HEADING_COLOR_KEYS = Object.values(DARK_HEADING_COLOR_KEY);

/** Where one version's heading colour of a kind is kept. */
function headingColorKey(
  design: PageDesign,
  kind: HeadingColorKind,
  version: DesignVersion
) {
  return design.scheme === 'auto' && version === 'dark'
    ? DARK_HEADING_COLOR_KEY[kind]
    : HEADING_COLOR_KEY[kind];
}

const PLAIN = SITE_LOOKS.clean.theme.font!;
const ROUNDED = SITE_LOOKS.soft.theme.font!;
const BOOK = SITE_LOOKS.paper.theme.font!;
const CODE = SITE_LOOKS.terminal.theme.font!;
const HEAVY = SITE_LOOKS.bold.theme.displayFont!;

/**
 * The fonts offered, each a list the visitor's device already has: one
 * font for everything, or a pair (#18) with names and headings in
 * `display` over plain words, which read best at small sizes.
 */
export const DESIGN_FONTS: readonly {
  id: string;
  label: string;
  font: string;
  display?: string;
}[] = [
  { id: 'plain', label: 'Plain', font: PLAIN },
  { id: 'rounded', label: 'Rounded', font: ROUNDED },
  { id: 'book', label: 'Book', font: BOOK },
  { id: 'code', label: 'Code', font: CODE },
  { id: 'heavy-plain', label: 'Heavy and plain', font: PLAIN, display: HEAVY },
  { id: 'book-plain', label: 'Book and plain', font: PLAIN, display: BOOK },
  {
    id: 'rounded-plain',
    label: 'Rounded and plain',
    font: PLAIN,
    display: ROUNDED,
  },
  { id: 'code-plain', label: 'Code and plain', font: PLAIN, display: CODE },
] as const;
export type DesignFontId = string;

/**
 * The page backgrounds offered (SiteTheme.background), drawn behind every
 * section from the design's own colours. Cards keep their own fill.
 */
export const PAGE_BACKGROUNDS = [
  {
    id: 'plain',
    label: 'Plain',
    hint: 'Just your page colour.',
    background: undefined,
  },
  {
    id: 'glow',
    label: 'Glow',
    hint: 'A soft glow of your buttons’ colour.',
    background: { type: 'glow' },
  },
  {
    id: 'fade',
    label: 'Fade',
    hint: 'Your page colour, a shade deeper toward the bottom.',
    background: { type: 'gradient', stops: ['bg', 'surface2'], angle: 180 },
  },
  {
    id: 'gradient',
    label: 'Two colours',
    hint: 'Your page colour into your buttons’ colour, soft enough to read on.',
    background: { type: 'gradient', stops: ['bg', 'accent'], angle: 135 },
  },
  {
    id: 'dots',
    label: 'Dots',
    hint: 'Faint dots.',
    background: { type: 'pattern', pattern: 'dots' },
  },
  {
    id: 'grid',
    label: 'Grid',
    hint: 'A faint grid.',
    background: { type: 'pattern', pattern: 'grid' },
  },
  {
    id: 'grain',
    label: 'Grain',
    hint: 'A fine grain, like film or paper.',
    background: { type: 'pattern', pattern: 'grain' },
  },
  {
    id: 'stars',
    label: 'Stars',
    hint: 'Little stars joined by faint lines, like constellations.',
    background: { type: 'pattern', pattern: 'stars', opacity: 24, move: true },
  },
  {
    id: 'dots-glow',
    label: 'A glow with dots',
    hint: 'Faint dots over a soft glow of your buttons’ colour from one corner.',
    background: {
      type: 'layers',
      layers: [
        { type: 'pattern', pattern: 'dots' },
        { type: 'glow', corner: 'top-end' },
      ],
    },
  },
] as const satisfies readonly {
  id: string;
  label: string;
  hint: string;
  background: PageBackground | undefined;
}[];
export type PageBackgroundId = (typeof PAGE_BACKGROUNDS)[number]['id'];

/**
 * A page background the Design tab offers: one of PAGE_BACKGROUNDS, a
 * picture the creator uploads, under a layer of the page colour, or the
 * creator's own list of layers.
 */
export type PageBackgroundChoice = PageBackgroundId | 'picture' | 'layers';

/**
 * How much of the page colour covers a background picture, so words stay
 * readable: ImageBackground's `dim`. Each is made stronger if words would be
 * hard to read on it (fitBackground), so More picture is the lightest cover
 * the page's colours allow.
 */
export const PICTURE_COVERS = [
  { id: 'light', dim: MIN_DIM, label: 'More picture' },
  { id: 'even', dim: 86, label: 'Even' },
  { id: 'strong', dim: 94, label: 'More colour' },
] as const;
export type PictureCoverId = (typeof PICTURE_COVERS)[number]['id'];

/**
 * Which side the page colour over a background picture is strongest on
 * (ImageBackground's `fade`, at full strength there), easing to the cover's
 * own strength at the other side, so more of the picture shows away from
 * the words. Even keeps the same cover all over.
 */
export const PICTURE_FADES = [
  { id: 'none', label: 'Even' },
  { id: 'top', label: 'Top' },
  { id: 'bottom', label: 'Bottom' },
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
] as const satisfies readonly { id: PictureSide | 'none'; label: string }[];
export type PictureFadeId = (typeof PICTURE_FADES)[number]['id'];

/** How soft a background picture is drawn: ImageBackground's `blur`, in px. */
export const PICTURE_BLURS = [
  { id: 'sharp', blur: 0, label: 'Sharp' },
  { id: 'soft', blur: 6, label: 'Soft' },
  { id: 'softer', blur: 14, label: 'Softer' },
] as const satisfies readonly { id: string; blur: number; label: string }[];
export type PictureBlurId = (typeof PICTURE_BLURS)[number]['id'];

/** Which way a two-colour gradient runs, toward the buttons' colour. */
export const GRADIENT_ANGLES = [
  { angle: 180, label: 'Down' },
  { angle: 135, label: 'Diagonal' },
  { angle: 90, label: 'Across' },
] as const;

/** Which part of a background picture shows when it's cropped to fit. */
export const PICTURE_POSITIONS = [
  { id: 'top', label: 'Top' },
  { id: 'center', label: 'Middle' },
  { id: 'bottom', label: 'Bottom' },
] as const satisfies readonly { id: BackgroundPosition; label: string }[];

/**
 * Light, dark, or each visitor's own setting (SiteTheme.scheme). With the
 * device's setting, the page has a light and a dark version of its colours.
 */
export const DESIGN_SCHEMES = [
  { id: 'light', label: 'Light', hint: 'Always light.' },
  { id: 'dark', label: 'Dark', hint: 'Always dark.' },
  {
    id: 'auto',
    label: 'Match the visitor’s device',
    hint: 'Light or dark, as each visitor’s phone or computer is set.',
  },
] as const satisfies readonly {
  id: SiteScheme;
  label: string;
  hint: string;
}[];

/** One version of a page's colours: what a visitor sees, light or dark. */
export type DesignVersion = 'light' | 'dark';

/**
 * Ready colours to pick with one tap beside the colour pickers (#3, #18).
 * Accents come in a set for light pages and a brighter one for dark pages,
 * each readable as a button against its page (a test checks 3:1); page
 * colours mix light and dark, as picking one sets light or dark.
 */
export const ACCENT_PRESETS = {
  light: [
    { name: 'Blue', hex: '#2563eb' },
    { name: 'Violet', hex: '#7c3aed' },
    { name: 'Pink', hex: '#db2777' },
    { name: 'Red', hex: '#dc2626' },
    { name: 'Orange', hex: '#c2410c' },
    { name: 'Green', hex: '#15803d' },
    { name: 'Teal', hex: '#0f766e' },
    { name: 'Ink', hex: '#1f2937' },
  ],
  dark: [
    { name: 'Blue', hex: '#60a5fa' },
    { name: 'Violet', hex: '#a78bfa' },
    { name: 'Pink', hex: '#f472b6' },
    { name: 'Red', hex: '#f87171' },
    { name: 'Orange', hex: '#fb923c' },
    { name: 'Green', hex: '#4ade80' },
    { name: 'Teal', hex: '#2dd4bf' },
    { name: 'Snow', hex: '#f4f4f5' },
  ],
} as const;

/** Ready page colours: four light, four dark. */
export const BACKGROUND_PRESETS = [
  { name: 'White', hex: '#ffffff' },
  { name: 'Cream', hex: '#fdf6ec' },
  { name: 'Mist', hex: '#eef2f7' },
  { name: 'Blush', hex: '#fdf0f5' },
  { name: 'Night', hex: '#0f1020' },
  { name: 'Navy', hex: '#0b1a33' },
  { name: 'Charcoal', hex: '#18181b' },
  { name: 'Plum', hex: '#1e1029' },
] as const;

/** Where a glow can start. */
export const GLOW_CORNERS = [
  { id: 'top-left', label: 'Top left' },
  { id: 'top', label: 'Top' },
  { id: 'top-right', label: 'Top right' },
] as const satisfies readonly { id: BackgroundCorner; label: string }[];

/** The kinds of page background a saved theme may keep. */
const KEPT_BACKGROUNDS = [
  'glow',
  'gradient',
  'pattern',
  'image',
  'layers',
] as const;

/**
 * A saved list of layers with any picture that isn't on https or uploaded
 * here left out, as a single picture background would be dropped.
 */
function keptLayers(raw: Record<string, unknown>): PageBackground {
  if (raw.type !== 'layers' || !Array.isArray(raw.layers))
    return raw as PageBackground;
  const layers = raw.layers.filter(
    (layer) =>
      !isRecord(layer) || layer.type !== 'image' || isPictureAddress(layer.src)
  );
  return { ...raw, layers } as PageBackground;
}

const COLOR_KEYS: readonly (keyof SiteColors)[] = [
  'bg',
  'surface',
  'surface2',
  'border',
  'text',
  'text2',
  'link',
  'accent',
  'onAccent',
  'band',
  'onBand',
];
const CORNERS = ['square', 'soft', 'round'] as const;
const BUTTONS = ['square', 'rounded', 'pill'] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const oneOf = <T extends string>(list: readonly T[], value: unknown) =>
  list.find((item) => item === value);

/** Saved colours as the page may use them: known keys, plain colours. */
function readColors(raw: unknown): SiteColors | undefined {
  if (!isRecord(raw)) return undefined;
  const colors: SiteColors = {};
  for (const key of COLOR_KEYS) {
    const value = raw[key];
    if (typeof value === 'string' && isSafeColor(value)) {
      colors[key] = value.trim();
    }
  }
  return Object.keys(colors).length ? colors : undefined;
}

/**
 * A saved theme as the page may use it: known keys only, plain colours,
 * font lists from the device, and the look's name. Anything else, from an
 * old save or a hand-made request, is dropped rather than put in CSS.
 */
export function readDesign(raw: unknown): PageDesign {
  if (!isRecord(raw)) return {};
  const design: PageDesign = {};
  const look = oneOf(SITE_LOOK_NAMES, raw.look);
  if (look) design.look = look;
  const scheme = oneOf(['light', 'dark', 'auto'] as const, raw.scheme);
  if (scheme) design.scheme = scheme;
  const colors = readColors(raw.colors);
  if (colors) design.colors = colors;
  // Only a page that follows the device has a second, dark version.
  const darkColors = scheme === 'auto' ? readColors(raw.darkColors) : undefined;
  if (darkColors) design.darkColors = darkColors;
  const corners = oneOf(CORNERS, raw.corners);
  if (corners) design.corners = corners;
  const buttonShape = oneOf(BUTTONS, raw.buttonShape);
  if (buttonShape) design.buttonShape = buttonShape;
  const cards = oneOf(SITE_CARD_STYLES, raw.cards);
  if (cards) design.cards = cards;
  const hover = oneOf(SITE_HOVERS, raw.hover);
  if (hover) design.hover = hover;
  // Width, space between sections and exact corners (C18), in range.
  Object.assign(design, cleanSizing(raw as SiteSizing));
  const entrance = oneOf(SITE_ENTRANCES, raw.entrance);
  if (entrance && entrance !== 'none') design.entrance = entrance;
  // The page's other motion choices (ui#317), each left out at its default.
  Object.assign(design, readMotionChoices(raw));
  if (raw.rows === 'even') design.rows = 'even';
  const menu = oneOf(['index', 'side'] as const, raw.menu);
  if (menu) design.menu = menu;
  for (const key of [
    'font',
    'displayFont',
    'headingFont',
    'highlightFont',
  ] as const) {
    const value = raw[key];
    if (isDesignFontValue(value)) design[key] = value;
  }
  // A colour for words set apart (the reference page rebuild), as a plain
  // colour code.
  const highlightColor =
    typeof raw.highlightColor === 'string' && isSafeColor(raw.highlightColor)
      ? colorHex(raw.highlightColor)
      : null;
  if (highlightColor) design.highlightColor = highlightColor;
  // Colours for headings and the titles inside sections (#3), as plain
  // colour codes.
  // On a page that follows the device, the dark version has its own.
  for (const key of [
    ...HEADING_COLOR_KEYS,
    ...(scheme === 'auto' ? DARK_HEADING_COLOR_KEYS : []),
  ]) {
    const value = raw[key];
    const hex =
      typeof value === 'string' && isSafeColor(value) ? colorHex(value) : null;
    if (hex) design[key] = hex;
  }
  const textSize = oneOf(SITE_TEXT_SIZES, raw.textSize);
  if (textSize && textSize !== 'normal') design.textSize = textSize;
  // Fonts the creator uploaded (C11), only from this app's own storage.
  const fonts = cleanFontFaces(raw.fonts).filter((face) =>
    isFontAddress(face.src)
  );
  if (fonts.length) design.fonts = fonts;
  if (
    isRecord(raw.background) &&
    oneOf(KEPT_BACKGROUNDS, raw.background.type) &&
    // A picture is one on https or uploaded here, as a block's is.
    (raw.background.type !== 'image' || isPictureAddress(raw.background.src))
  ) {
    const background = cleanPageBackground(keptLayers(raw.background));
    if (background) design.background = background;
  }
  if (isLanguageTag(raw.language)) design.language = raw.language;
  const picked = readPicked(raw.picked, scheme === 'auto');
  if (picked) design.picked = picked;
  // The creator's own CSS for the site (C19), kept as typed so the Design
  // tab can say what to change; the page draws it only once it's right.
  if (
    typeof raw.customCss === 'string' &&
    raw.customCss.trim() &&
    raw.customCss.length <= MAX_SITE_CSS
  )
    design.customCss = raw.customCss;
  // Every section's shadow, card, button and badge look (#770), read the
  // way a section's own are.
  const sectionDefaults = readSectionDefaults(raw.sectionDefaults);
  if (sectionDefaults) design.sectionDefaults = sectionDefaults;
  // The page's own text styles (ui#465, app#1142): a title, subtitle,
  // body, small and button style, each field in range, as ui reads them.
  const typeScale = cleanTypeScale(raw.typeScale);
  if (typeScale) design.typeScale = typeScale;
  return design;
}

/**
 * The design with its text styles changed (app#1142): each role given
 * replaces that role's style, a role given as null goes back to the
 * page's own, and null for the whole scale clears every role.
 */
export function withTypeScale(
  design: PageDesign,
  scale: Partial<Record<TypeRole, TextStyle | null>> | null
): PageDesign {
  const next: PageDesign = { ...design };
  const merged: Record<string, unknown> =
    scale === null ? {} : { ...(design.typeScale ?? {}) };
  if (scale !== null)
    for (const [role, style] of Object.entries(scale)) {
      if (style === null) delete merged[role];
      else merged[role] = style;
    }
  const clean = cleanTypeScale(merged);
  if (clean) next.typeScale = clean;
  else delete next.typeScale;
  return next;
}

/**
 * Whether two saved themes are the same design once readDesign has read
 * them, whatever order their keys were stored in. A save names the design
 * it last saw, so one saved meanwhile from elsewhere isn't overwritten (#437).
 */
export function sameDesign(a: unknown, b: unknown): boolean {
  return sameJson(readDesign(a), readDesign(b));
}

/** The colours picked, as plain codes; a dark one only with two versions. */
function readPicked(
  raw: unknown,
  twoVersions: boolean
): PageDesign['picked'] | undefined {
  if (!isRecord(raw)) return undefined;
  const picked: PageDesign['picked'] = {};
  for (const version of twoVersions
    ? (['light', 'dark'] as const)
    : (['light'] as const)) {
    const value = raw[version];
    const hex = typeof value === 'string' && colorHex(value);
    if (hex) picked[version] = hex;
  }
  return Object.keys(picked).length ? picked : undefined;
}

/**
 * The buttons-and-links colour the creator picked for one version, when
 * it's known (designs saved before #247 don't say).
 */
export function pickedAccent(
  design: PageDesign,
  version: DesignVersion = 'light'
): string | undefined {
  return design.picked?.[design.scheme === 'auto' ? version : 'light'];
}

/**
 * The design with `version`'s picked colour set, or forgotten. A page with
 * one version keeps only the light key.
 */
function withPicked(
  design: PageDesign,
  version: DesignVersion,
  hex: string | undefined
): PageDesign {
  const key = design.scheme === 'auto' ? version : 'light';
  const picked = { ...design.picked };
  if (hex) picked[key] = hex;
  else delete picked[key];
  const next: PageDesign = { ...design, picked };
  if (!Object.keys(picked).length) delete next.picked;
  return next;
}

/**
 * A ready-made look, whole, as a fresh design: light, dark or both
 * versions, or the look's own (Night is dark, the rest light).
 */
export function lookDesign(
  look: SiteLookName,
  scheme?: SiteScheme
): PageDesign {
  return { ...lookTheme(look, scheme), look };
}

/**
 * The design moved to another look, in the look's own light or dark. A page
 * that follows the visitor's device keeps doing so. Its page background
 * stays, made readable on the new look's colours.
 */
export function withLook(design: PageDesign, look: SiteLookName): PageDesign {
  const next: PageDesign = {
    ...lookDesign(look, design.scheme === 'auto' ? 'auto' : undefined),
    // The page's width and the space between sections aren't part of a
    // look, so they stay (C18). Exact corners go: the look brings its own.
    ...keptSizing(design),
    // So does the creator's own custom style (C19).
    ...(design.customCss ? { customCss: design.customCss } : {}),
    // So does every section's look (#770): the creator's own, like custom
    // style, not the look's.
    ...(design.sectionDefaults
      ? { sectionDefaults: design.sectionDefaults }
      : {}),
  };
  // The look brings its fonts; the creator's uploaded fonts and text size
  // stay, as neither is part of a look (C11).
  if (design.fonts) next.fonts = design.fonts;
  if (design.textSize) next.textSize = design.textSize;
  // The page's own text styles are the creator's, like custom style, so
  // they stay too (app#1142); the Design tab offers the look's as a start.
  if (design.typeScale) next.typeScale = design.typeScale;
  // How sections appear isn't part of a look, so it stays (C12). A font and
  // a colour for words set apart go: the look brings its own fonts and
  // colours, which they were picked to sit with.
  if (design.entrance) next.entrance = design.entrance;
  // Nor are the page's other motion choices, such as when sections appear.
  Object.assign(next, readMotionChoices(design));
  // Nor are even rows: they go with how the page is arranged.
  if (design.rows) next.rows = design.rows;
  // Nor is the menu: it goes with how many pages there are.
  if (design.menu) next.menu = design.menu;
  return design.background
    ? fitBackground({ ...next, background: design.background })
    : next;
}

/**
 * What a design is laid over: its look in the design's light or dark, or
 * nothing for a page that never picked one, which keeps @levuche/ui's own
 * colours and font.
 */
const baseOf = (design: PageDesign): PageDesign =>
  design.look ? lookDesign(design.look, design.scheme) : {};

/** Whether the page is light, dark, or follows the visitor's device. */
export function designScheme(design: PageDesign): SiteScheme {
  return design.scheme ?? baseOf(design).scheme ?? 'light';
}

/**
 * The design as light, dark or following the visitor's device. The colours
 * become the look's own for that choice (or @levuche/ui's, without a
 * look), keeping the creator's own buttons-and-links colour in each.
 */
export function withScheme(design: PageDesign, scheme: SiteScheme): PageDesign {
  if (designScheme(design) === scheme) return design;
  // What the creator picked, when known, not the shade it was moved to.
  const accent = hasOwnColors(design)
    ? (pickedAccent(design, 'light') ?? designColors(design, 'light').accent)
    : undefined;
  const next: PageDesign = { ...design, scheme };
  delete next.colors;
  delete next.darkColors;
  delete next.picked;
  // Only a page that follows the device has a dark version's heading colours.
  if (scheme !== 'auto') {
    for (const key of DARK_HEADING_COLOR_KEYS) delete next[key];
  }
  if (design.look) {
    const look = lookDesign(design.look, scheme);
    if (look.colors) next.colors = look.colors;
    if (look.darkColors) next.darkColors = look.darkColors;
  }
  if (!accent) return fitBackground(next);
  let out = withAccent(next, accent, 'light');
  if (scheme === 'auto') out = withAccent(out, accent, 'dark');
  return out;
}

/**
 * One version of a design that follows the visitor's device, as a plain
 * light or dark design. Any other design is already one version.
 */
function versionOf(design: PageDesign, version: DesignVersion): PageDesign {
  if (design.scheme !== 'auto') return design;
  const one: PageDesign = { ...design, scheme: version };
  delete one.colors;
  delete one.darkColors;
  const colors = version === 'dark' ? design.darkColors : design.colors;
  if (colors) one.colors = colors;
  return one;
}

/**
 * `change` made to one version of the design's colours. For a page that
 * follows the device, the other version stays as it was.
 */
function inVersion(
  design: PageDesign,
  version: DesignVersion,
  change: (one: PageDesign) => PageDesign
): PageDesign {
  if (design.scheme !== 'auto') return change(design);
  const changed = change(versionOf(design, version));
  const next: PageDesign = { ...changed, scheme: 'auto' };
  delete next.colors;
  delete next.darkColors;
  const light = version === 'light' ? changed.colors : design.colors;
  const dark = version === 'dark' ? changed.colors : design.darkColors;
  if (light) next.colors = light;
  if (dark) next.darkColors = dark;
  return fitBackground(next);
}

/** The font a design uses, as one of DESIGN_FONTS, if it's one of them. */
export function designFont(design: PageDesign): DesignFontId | undefined {
  const base = baseOf(design);
  const font = design.font ?? base.font;
  const display = design.displayFont ?? base.displayFont ?? font;
  return (
    DESIGN_FONTS.find(
      (one) => one.font === font && (one.display ?? one.font) === display
    ) ?? DESIGN_FONTS.find((one) => one.font === font && !one.display)
  )?.id;
}

/**
 * The design with another font or pair. Headings take the pair's display
 * font, or the same font, so a look's own second font doesn't stay behind.
 */
export function withFont(design: PageDesign, id: DesignFontId): PageDesign {
  const font = DESIGN_FONTS.find((one) => one.id === id);
  if (!font) return design;
  // A pair's display font is the heading font too (C11).
  const next: PageDesign = {
    ...design,
    font: font.font,
    displayFont: font.display ?? font.font,
  };
  if (font.display) next.headingFont = font.display;
  else delete next.headingFont;
  return next;
}

/*
 * Type on the page (C11): a font for words and one for headings, each from
 * @levuche/ui's list of fonts devices already have or one the creator
 * uploaded, and a text size. A design that never chose them draws as before:
 * headings follow the page's font, at the size every page had.
 */

/**
 * A font a design can use: one from the list of device fonts, a family
 * from the free catalogue (app#1138) or one the creator uploaded.
 */
export type DesignFontChoice = {
  /** A SITE_FONTS id, `g:<id>` for a catalogue family, or an uploaded font's name. */
  id: string;
  label: string;
  stack: string;
  own: boolean;
  /** Set for a family from the free catalogue. */
  catalogue?: true;
};

/**
 * The catalogue family a font value names, when it's a `g:` reference to
 * one that exists.
 */
export function catalogueFontOf(value: unknown) {
  const ref = parseFontRef(value);
  return ref?.kind === 'catalogue' ? catalogueFamily(ref.id) : undefined;
}

/**
 * Whether a saved font value can stay: a safe font list, as every design
 * saved before references has, or a `g:` reference to a catalogue family
 * that exists. A reference to one that doesn't is dropped, so the words
 * take the font around them.
 */
export function isDesignFontValue(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (/^[a-z]:/.test(value)) return Boolean(catalogueFontOf(value));
  return isSafeFont(value);
}

/** The families of the fonts the creator uploaded, in the order added. */
export function ownFontNames(design: PageDesign): string[] {
  return [...new Set((design.fonts ?? []).map((face) => face.family))];
}

/** Every font the design can pick for words or headings. */
export function designFontChoices(design: PageDesign): DesignFontChoice[] {
  return [
    ...SITE_FONTS.map(({ id, label, stack }) => ({
      id,
      label,
      stack,
      own: false,
    })),
    ...ownFontNames(design).map((name) => ({
      id: name,
      label: name,
      stack: siteFontStack(name),
      own: true,
    })),
    ...FONT_CATALOGUE.map((family) => ({
      id: `g:${family.id}`,
      label: family.family,
      stack: siteFontStack(family.family, catalogueFontKind(family)),
      own: false,
      catalogue: true as const,
    })),
  ];
}

/**
 * What a design saves for a choice: a SITE_FONTS id or an uploaded font's
 * name as its font list, as before; a catalogue family as its `g:`
 * reference, which ui draws and loads (ui#463).
 */
export function fontStackFor(
  design: PageDesign,
  choice: string
): string | undefined {
  const listed = siteFont(choice);
  if (listed) return listed.stack;
  if (catalogueFontOf(choice)) return choice;
  return ownFontNames(design).includes(choice)
    ? siteFontStack(choice)
    : undefined;
}

/** Which choice a saved font is, if it's one of the design's choices. */
function choiceOf(design: PageDesign, stack: string | undefined) {
  if (!stack) return undefined;
  if (catalogueFontOf(stack)) return stack;
  const listed = SITE_FONTS.find((one) => one.stack === stack);
  if (listed) return listed.id;
  const family = firstFontFamily(stack);
  return family && ownFontNames(design).includes(family) ? family : undefined;
}

/** The font for words, as a choice; undefined for the app's own font. */
export function designBodyFont(design: PageDesign): string | undefined {
  return choiceOf(design, design.font ?? baseOf(design).font);
}

/**
 * The font for headings, as a choice, or null when headings follow the
 * font for words.
 */
export function designHeadingFont(design: PageDesign): string | null {
  return design.headingFont
    ? (choiceOf(design, design.headingFont) ?? null)
    : null;
}

/** The text size: compact, normal or large. */
export function designTextSize(design: PageDesign): SiteTextSize {
  return design.textSize ?? 'normal';
}

/**
 * The design with another font for words. Headings keep their own font,
 * or follow this one; so do words set apart, as one font for everything.
 */
export function withBodyFont(design: PageDesign, choice: string): PageDesign {
  const stack = fontStackFor(design, choice);
  if (!stack) return design;
  return { ...design, font: stack, displayFont: design.headingFont ?? stack };
}

/**
 * The design with another font for headings, or with headings back on the
 * font for words (null). Words set apart take the heading font too.
 */
export function withHeadingFont(
  design: PageDesign,
  choice: string | null
): PageDesign {
  const next: PageDesign = { ...design };
  if (choice === null) {
    delete next.headingFont;
    const font = design.font ?? baseOf(design).font;
    if (font) next.displayFont = font;
    else delete next.displayFont;
    return next;
  }
  const stack = fontStackFor(design, choice);
  if (!stack) return design;
  return { ...next, headingFont: stack, displayFont: stack };
}

/**
 * The design with a ready-made pair from the catalogue (app#1138): the
 * pair's heading family for headings and its other family for words.
 * Unchanged when either family doesn't exist.
 */
export function withFontPair(
  design: PageDesign,
  pair: { heading: string; text: string }
): PageDesign {
  const heading = `g:${pair.heading}`;
  const text = `g:${pair.text}`;
  if (!catalogueFontOf(heading) || !catalogueFontOf(text)) return design;
  const next = withHeadingFont(withBodyFont(design, text), heading);
  // The page's text styles follow the pair too (app#1154): a style that
  // picked a font of its own takes the pair's heading font for titles and
  // subtitles, and its words font for the rest, so the pair shows
  // everywhere. Styles without a font already follow the page's fonts.
  if (!next.typeScale) return next;
  const scale = { ...next.typeScale };
  for (const [role, style] of Object.entries(scale) as [
    TypeRole,
    TextStyle | undefined,
  ][])
    if (style?.family)
      scale[role] = {
        ...style,
        family: role === 'title' || role === 'subtitle' ? 'heading' : 'text',
      };
  return { ...next, typeScale: scale };
}

/**
 * The two catalogue families a pair names: a ready-made pair's id, or
 * "<heading id>+<words id>" for two free fonts of the agent's choosing
 * (suggest_font_pairs, app#1154); undefined for anything else.
 */
export function fontPairOf(
  value: unknown
): { heading: string; text: string } | undefined {
  if (typeof value !== 'string') return undefined;
  const ready = FONT_PAIRS.find((pair) => pair.id === value);
  if (ready) return ready;
  const [heading, text, ...rest] = value.split('+');
  if (rest.length || !catalogueFamily(heading) || !catalogueFamily(text))
    return undefined;
  return { heading: heading!, text: text! };
}

/** The catalogue families the design's own fonts name, each once. */
export function designCatalogueFonts(design: PageDesign): string[] {
  const found: string[] = [];
  for (const value of [
    design.font,
    design.displayFont,
    design.headingFont,
    design.highlightFont,
  ]) {
    const family = catalogueFontOf(value);
    if (family && !found.includes(family.id)) found.push(family.id);
  }
  // And the free fonts its text styles pick (app#1142).
  for (const id of typeScaleCatalogueFonts(design.typeScale))
    if (!found.includes(id)) found.push(id);
  return found;
}

/** The design at another text size; normal is every page's own. */
/** A language tag a page can be in, as "hi" or "pt-BR" (#252). */
export const isLanguageTag = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length <= 35 &&
  /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(value);

/**
 * The languages the Design tab offers for a page's words (ui#471): those
 * with free fonts first after English, then other common ones. Any other
 * tag an agent sets is kept and shown as its own choice.
 */
export const PAGE_LANGUAGE_CHOICES: readonly { tag: string; label: string }[] =
  [
    { tag: 'en', label: 'English' },
    { tag: 'hi', label: 'Hindi (हिन्दी)' },
    { tag: 'mr', label: 'Marathi (मराठी)' },
    { tag: 'gu', label: 'Gujarati (ગુજરાતી)' },
    { tag: 'bn', label: 'Bengali (বাংলা)' },
    { tag: 'ta', label: 'Tamil (தமிழ்)' },
    { tag: 'ar', label: 'Arabic (العربية)' },
    { tag: 'ur', label: 'Urdu (اردو)' },
    { tag: 'ja', label: 'Japanese (日本語)' },
    { tag: 'es', label: 'Spanish (Español)' },
    { tag: 'fr', label: 'French (Français)' },
    { tag: 'de', label: 'German (Deutsch)' },
    { tag: 'pt', label: 'Portuguese (Português)' },
  ];

/**
 * The design with its words in this language (#252, ui#471): it sets the
 * live page's lang, which way it reads (right to left for Arabic, Urdu,
 * Hebrew and others) and the letters its fonts are checked for. English, or
 * null, takes it off, as every page starts.
 */
export function withLanguage(
  design: PageDesign,
  tag: string | null
): PageDesign {
  const next: PageDesign = { ...design };
  if (!tag || tag === 'en' || !isLanguageTag(tag)) delete next.language;
  else next.language = tag;
  return next;
}

export function withTextSize(
  design: PageDesign,
  size: SiteTextSize
): PageDesign {
  const next: PageDesign = { ...design };
  if (size === 'normal') delete next.textSize;
  else next.textSize = size;
  return next;
}

/*
 * Words set apart (the reference page rebuild): the words a creator marks in a
 * heading or a title can take a font and a colour of their own. Left
 * unset, they keep the heading font and the words' own colour, as before.
 */

/**
 * The font for words set apart, as a choice, or null when they follow the
 * heading font.
 */
export function designHighlightFont(design: PageDesign): string | null {
  return design.highlightFont
    ? (choiceOf(design, design.highlightFont) ?? null)
    : null;
}

/**
 * The design with another font for words set apart, or with them back on
 * the heading font (null).
 */
export function withHighlightFont(
  design: PageDesign,
  choice: string | null
): PageDesign {
  const next: PageDesign = { ...design };
  if (choice === null) {
    delete next.highlightFont;
    return next;
  }
  const stack = fontStackFor(design, choice);
  if (!stack) return design;
  return { ...next, highlightFont: stack };
}

/** The colour for words set apart, as #rrggbb, or null for the words' own. */
export function designHighlightColor(design: PageDesign): string | null {
  return design.highlightColor ?? null;
}

/**
 * Why a colour for words set apart wouldn't read on the page (or, with
 * `look`, on a section's tone), in light or dark (for a page that follows
 * the device, either), or null when it reads. It needs what a title needs, 3
 * to 1: ui draws small words in the nearest shade that reads as text does.
 */
export function highlightColorProblem(
  design: PageDesign,
  color: string,
  look?: OwnLook
): { version: DesignVersion; ratio: number; needed: number } | null {
  const versions: DesignVersion[] =
    design.scheme === 'auto'
      ? ['light', 'dark']
      : [designScheme(design) === 'dark' ? 'dark' : 'light'];
  for (const version of versions) {
    const issue = highlightColorIssue(
      color,
      { colors: designColors(design, version) },
      highlightPlace(look, design.scheme === 'auto' && version === 'dark')
    );
    if (issue) return { version, ratio: issue.ratio, needed: issue.needed };
  }
  return null;
}

/** What a section sets that changes where its own colour shows. */
interface OwnLook {
  tone?: unknown;
  colors?: unknown;
  darkColors?: unknown;
}

/**
 * A section's own tone and colours, which its colour is checked on. With
 * none of its own it sits on the page as the page's colour does, so both
 * get the same answer (#731).
 */
function highlightPlace(
  look: OwnLook | undefined,
  dark: boolean
): Parameters<typeof highlightColorIssue>[2] {
  const own = (value: unknown) =>
    typeof value === 'object' && value !== null ? value : {};
  const colors = {
    ...own(look?.colors),
    ...(dark ? own(look?.darkColors) : {}),
  };
  const tone = typeof look?.tone === 'string' ? look.tone : undefined;
  if (!tone && !Object.keys(colors).length) return undefined;
  return { tone: tone ?? 'surface', colors } as Parameters<
    typeof highlightColorIssue
  >[2];
}

/**
 * The shade small words set apart in the page's colour show, for each
 * version that needs one: empty when the colour reads as it is.
 */
export function highlightShades(
  design: PageDesign
): { version: DesignVersion; shade: string }[] {
  if (!design.highlightColor) return [];
  const versions: DesignVersion[] =
    design.scheme === 'auto'
      ? ['light', 'dark']
      : [designScheme(design) === 'dark' ? 'dark' : 'light'];
  return versions.flatMap((version) => {
    const shade = highlightSmallColor(design.highlightColor, {
      colors: designColors(design, version),
    });
    return shade ? [{ version, shade }] : [];
  });
}

/**
 * The design with a colour for words set apart, or with them back on the
 * words' own colour (null). A colour that wouldn't read is left out.
 */
export function withHighlightColor(
  design: PageDesign,
  color: string | null
): PageDesign {
  const next: PageDesign = { ...design };
  if (color === null) {
    delete next.highlightColor;
    return next;
  }
  const hex = isSafeColor(color) ? colorHex(color) : null;
  if (!hex || highlightColorProblem(design, hex)) return design;
  return { ...next, highlightColor: hex };
}

/**
 * A heading colour, as #rrggbb, or null for the headings' own. On a page
 * that follows the device, `version` picks the light or the dark version's.
 */
export function designHeadingColor(
  design: PageDesign,
  kind: HeadingColorKind,
  version: DesignVersion = 'light'
): string | null {
  return design[headingColorKey(design, kind, version)] ?? null;
}

/**
 * Why a heading colour wouldn't read on the page, in light or dark, or null
 * when it reads. On a page that follows the device, each version has its
 * own colour, checked on that version (`version`) alone. Headings sit on
 * the page and on cards and quiet bands, so they need what text needs.
 */
export function headingColorProblem(
  design: PageDesign,
  color: string,
  version: DesignVersion = 'light'
): { version: DesignVersion; ratio: number; needed: number } | null {
  const one: DesignVersion =
    design.scheme === 'auto'
      ? version
      : designScheme(design) === 'dark'
        ? 'dark'
        : 'light';
  const issue = headingColorIssue(color, {
    colors: designColors(design, one),
  });
  return issue
    ? { version: one, ratio: issue.ratio, needed: issue.needed }
    : null;
}

/**
 * The design with a heading colour, or with those headings back on the
 * page's text colour (null). On a page that follows the device, `version`
 * picks the light or the dark version's. A colour that wouldn't read is
 * left out.
 */
export function withHeadingColor(
  design: PageDesign,
  kind: HeadingColorKind,
  color: string | null,
  version: DesignVersion = 'light'
): PageDesign {
  const key = headingColorKey(design, kind, version);
  const next: PageDesign = { ...design };
  if (color === null) {
    delete next[key];
    return next;
  }
  const hex = isSafeColor(color) ? colorHex(color) : null;
  if (!hex || headingColorProblem(design, hex, version)) return design;
  return { ...next, [key]: hex };
}

/**
 * The heading colours as @levuche/ui draws them. One that a later change of
 * page colour made hard to read gives way to the text colour. On a page
 * that follows the device, a dark version with no colour of its own is
 * given its text colour, as ui would otherwise carry the light version's
 * colour over, which was checked on the light version only.
 */
function drawnHeadingColors(design: PageDesign): Partial<SiteTheme> {
  const out: Partial<SiteTheme> = {};
  const auto = design.scheme === 'auto';
  for (const kind of ['heading', 'subheading'] as const) {
    const light = designHeadingColor(design, kind, 'light');
    if (light && !headingColorProblem(design, light, 'light')) {
      out[HEADING_COLOR_KEY[kind]] = light;
    }
    if (!auto) continue;
    const dark = designHeadingColor(design, kind, 'dark');
    if (dark && !headingColorProblem(design, dark, 'dark')) {
      out[DARK_HEADING_COLOR_KEY[kind]] = dark;
    } else if (out[HEADING_COLOR_KEY[kind]]) {
      out[DARK_HEADING_COLOR_KEY[kind]] =
        designColors(design, 'dark').text ?? SCHEME_COLORS.dark.text;
    }
  }
  return out;
}

/**
 * The design with one more uploaded font file, at most MAX_FONT_FACES. A
 * file for the same name, weight and style takes the old one's place.
 * Picking it for words or headings is a separate step.
 */
export function withOwnFont(
  design: PageDesign,
  face: SiteFontFace
): PageDesign {
  const [clean] = cleanFontFaces([face]).filter((one) =>
    isFontAddress(one.src)
  );
  if (!clean) return design;
  const others = (design.fonts ?? []).filter(
    (one) =>
      !(
        one.family === clean.family &&
        one.weight === clean.weight &&
        one.weightTo === clean.weightTo &&
        one.style === clean.style
      )
  );
  if (others.length >= MAX_FONT_FACES) return design;
  return { ...design, fonts: [...others, clean] };
}

/**
 * The design without one uploaded font file. When its name has no file
 * left, words or headings that used it go back to the look's font.
 */
export function withoutOwnFont(design: PageDesign, src: string): PageDesign {
  const fonts = (design.fonts ?? []).filter((face) => face.src !== src);
  let next: PageDesign = { ...design, fonts };
  if (!fonts.length) delete next.fonts;
  const gone = ownFontNames(design).filter(
    (name) => !ownFontNames(next).includes(name)
  );
  const uses = (stack?: string) =>
    Boolean(stack && gone.includes(firstFontFamily(stack) ?? ''));
  if (uses(next.headingFont)) next = withHeadingFont(next, null);
  if (uses(next.highlightFont)) delete next.highlightFont;
  if (uses(next.font)) {
    delete next.font;
    const base = baseOf(next);
    if (base.font) next.font = base.font;
    next.displayFont = next.headingFont ?? next.font;
    if (!next.displayFont) delete next.displayFont;
  }
  return next;
}

/** How many more font files the design can take. */
export const fontRoom = (design: PageDesign) =>
  MAX_FONT_FACES - (design.fonts?.length ?? 0);

/**
 * The colours the page shows: the design's own over its look's. For a page
 * that follows the device, those of one version, light unless asked.
 */
export function designColors(
  design: PageDesign,
  version: DesignVersion = 'light'
): SiteColors {
  const one = versionOf(design, version);
  return { ...baseOf(one).colors, ...one.colors };
}

/** White or near-black, whichever reads better on `background`. */
export function readableOn(background: string): string {
  const light = contrastRatio('#ffffff', background) ?? 0;
  const dark = contrastRatio('#111111', background) ?? 0;
  return light >= dark ? '#ffffff' : '#111111';
}

/**
 * "rtl" for a page in Arabic, Hebrew or another language written right to
 * left (ui#471), for the live page's <html dir>; undefined for the others,
 * whose markup stays as it was.
 */
export const pageDirection = (design: PageDesign): 'rtl' | undefined =>
  languageDirection(design.language) === 'rtl' ? 'rtl' : undefined;

/** The live page's `lang` (#252): its language, or English when unset. */
export const pageLanguage = (design: PageDesign): string =>
  design.language ?? 'en';

/**
 * The live page's color-scheme (#285), which the browser draws its own
 * scrollbars, form controls and overscroll in. A page that follows the
 * visitor's device is "light dark"; otherwise it's dark when white words
 * read better on the page colour (a Night look, or a dark colour the
 * creator picked), and light when not.
 */
export function colorScheme(
  design: PageDesign
): 'light' | 'dark' | 'light dark' {
  const scheme = designScheme(design);
  if (scheme === 'auto') return 'light dark';
  const page = designColors(design).bg;
  if (page && colorHex(page))
    return readableOn(page) === '#ffffff' ? 'dark' : 'light';
  return scheme;
}

/**
 * The style on a live page's <html> (#285): its color-scheme and its page
 * colour. Levuche's own stylesheet gives <html> Levuche's light colours and
 * color-scheme, which a color-scheme meta tag doesn't override, so a dark
 * page still showed light scrollbars and a white band when pulled past its
 * edge. Only colour codes and fixed words go in, so it's safe in an
 * attribute. A page that follows the device gets each version's colour.
 */
export function pageRootStyle(design: PageDesign): string {
  const scheme = colorScheme(design);
  const page = (version: DesignVersion) => {
    const bg = designColors(design, version).bg;
    return bg ? colorHex(bg) : null;
  };
  let background: string | null;
  if (scheme === 'light dark') {
    const light = page('light');
    const dark = page('dark');
    background = light && dark ? `light-dark(${light}, ${dark})` : null;
  } else {
    background = page('light');
  }
  return background
    ? `color-scheme:${scheme};background-color:${background}`
    : `color-scheme:${scheme}`;
}

/** `a` moved `amount` (0 to 1) of the way to `b`, as #rrggbb. */
export function mix(a: string, b: string, amount: number): string {
  const from = colorHex(a);
  const to = colorHex(b);
  if (!from || !to) return a;
  const channel = (hex: string, at: number) =>
    parseInt(hex.slice(at, at + 2), 16);
  let out = '#';
  for (const at of [1, 3, 5]) {
    const value = Math.round(
      channel(from, at) + (channel(to, at) - channel(from, at)) * amount
    );
    out += value.toString(16).padStart(2, '0');
  }
  return out;
}

/**
 * The design with a new accent: buttons and links take it, button words
 * become white or near-black to match, and anything left too faint is
 * moved just far enough to read (fixContrast).
 */
export function withAccent(
  design: PageDesign,
  accent: string,
  version: DesignVersion = 'light'
): PageDesign {
  if (!isSafeColor(accent)) return design;
  const changed = inVersion(design, version, (one) => {
    const colors = {
      ...designColors(one),
      accent,
      link: accent,
      onAccent: readableOn(accent),
    };
    return fitBackground(fixContrast({ ...one, colors }) as PageDesign);
  });
  return withPicked(changed, version, colorHex(accent) ?? undefined);
}

/** A colour code typed or pasted: #rgb or #rrggbb, with or without #. */
export function hexCode(typed: string): string | null {
  const code = typed.trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{6}$/.test(code)) return `#${code}`;
  if (/^[0-9a-f]{3}$/.test(code))
    return `#${[...code].map((digit) => digit + digit).join('')}`;
  return null;
}

/**
 * How the page moved the picked buttons-and-links colour (#247): buttons
 * need 3:1 against the page and links 4.5:1, so either can take a darker
 * shade on a light page or a lighter one on a dark page. The shades used
 * where they differ from the pick; null when both are as picked, or the
 * pick isn't known.
 */
export function accentMoved(
  design: PageDesign,
  version: DesignVersion = 'light'
): { way: 'darker' | 'lighter'; buttons?: string; links?: string } | null {
  const picked = pickedAccent(design, version);
  if (!picked) return null;
  const colors = designColors(design, version);
  const used = (value: string | undefined) => {
    const hex = value ? colorHex(value) : null;
    return hex && hex !== picked ? hex : undefined;
  };
  const buttons = used(colors.accent);
  const links = used(colors.link);
  if (!buttons && !links) return null;
  const moved = (buttons ?? links) as string;
  return {
    way: luminance(moved) < luminance(picked) ? 'darker' : 'lighter',
    ...(buttons ? { buttons } : {}),
    ...(links ? { links } : {}),
  };
}

/** A colour code's relative luminance, 0 (black) to 1 (white). */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * A ready page colour on which buttons show the picked colour exactly
 * (#247), offered when the page moved it: the first of
 * BACKGROUND_PRESETS that keeps it, other than the page's own. Null when
 * none does, or the colour wasn't moved.
 */
export function pageForPicked(
  design: PageDesign,
  version: DesignVersion = 'light'
): (typeof BACKGROUND_PRESETS)[number] | null {
  const picked = pickedAccent(design, version);
  if (!picked || !accentMoved(design, version)?.buttons) return null;
  const bg = colorHex(designColors(design, version).bg ?? '');
  return (
    BACKGROUND_PRESETS.find(
      (preset) =>
        preset.hex !== bg &&
        colorHex(
          designColors(withBackground(design, preset.hex, version), version)
            .accent ?? ''
        ) === picked
    ) ?? null
  );
}

/**
 * The design with a new page colour. Light or dark follows from it, cards
 * and lines are drawn a shade off it, and the words change only if they
 * can't be read on it any more.
 */
export function withBackground(
  design: PageDesign,
  bg: string,
  version: DesignVersion = 'light'
): PageDesign {
  if (!isSafeColor(bg)) return design;
  const changed = inVersion(design, version, (one) =>
    withOneBackground(one, bg)
  );
  // The creator's picked buttons colour is fitted to the new page afresh,
  // so a page it reads on shows it as picked again (#247).
  const picked = pickedAccent(design, version);
  return picked ? withAccent(changed, picked, version) : changed;
}

/** withBackground for a design with one version of its colours. */
function withOneBackground(design: PageDesign, bg: string): PageDesign {
  const dark = readableOn(bg) === '#ffffff';
  const toward = dark ? '#ffffff' : '#000000';
  const now = designColors(design);
  const text =
    now.text && (contrastRatio(now.text, bg) ?? 0) >= 4.5
      ? now.text
      : dark
        ? '#f5f6fa'
        : '#14161c';
  const colors: SiteColors = {
    ...now,
    bg,
    surface: mix(bg, toward, dark ? 0.07 : 0.035),
    surface2: mix(bg, toward, dark ? 0.12 : 0.07),
    border: mix(bg, toward, dark ? 0.2 : 0.12),
    text,
    text2:
      now.text2 && (contrastRatio(now.text2, bg) ?? 0) >= 4.5
        ? now.text2
        : mix(text, bg, 0.25),
  };
  return fitBackground(
    fixContrast({
      ...design,
      scheme: dark ? 'dark' : 'light',
      colors,
    }) as PageDesign
  );
}

/**
 * True when the design's colours differ from its look's own, in either
 * version for a page that follows the device.
 */
export function hasOwnColors(design: PageDesign): boolean {
  const versions: DesignVersion[] =
    design.scheme === 'auto' ? ['light', 'dark'] : ['light'];
  return versions.some((version) => {
    const one = versionOf(design, version);
    const look = baseOf(one).colors ?? {};
    const own = designColors(one);
    return COLOR_KEYS.some(
      (key) =>
        (own[key] ?? '').toLowerCase() !== (look[key] ?? '').toLowerCase()
    );
  });
}

/**
 * The design with its look's colours back, keeping the font and the rest.
 * A page that follows the device gets both of the look's versions back;
 * light or dark comes back as the look's own (a dark page colour made the
 * page dark).
 */
export function withLookColors(design: PageDesign): PageDesign {
  const rest: PageDesign = { ...design };
  delete rest.scheme;
  delete rest.colors;
  delete rest.darkColors;
  delete rest.picked;
  const look = design.look
    ? lookDesign(design.look, design.scheme === 'auto' ? 'auto' : undefined)
    : {};
  return fitBackground({
    ...rest,
    ...(look.scheme ? { scheme: look.scheme } : {}),
    ...(look.colors ? { colors: { ...look.colors } } : {}),
    ...(look.darkColors ? { darkColors: { ...look.darkColors } } : {}),
  });
}

/** Which page background the design has, if it's one the tab offers. */
export function designPageBackground(
  design: PageDesign
): PageBackgroundChoice | undefined {
  const background = design.background;
  if (!background) return 'plain';
  if (background.type === 'image') return 'picture';
  if (background.type === 'glow') return 'glow';
  if (background.type === 'gradient')
    return background.stops?.includes('accent') ? 'gradient' : 'fade';
  if (background.type === 'pattern') {
    return PAGE_BACKGROUNDS.find(
      (one) =>
        one.background?.type === 'pattern' &&
        one.background.pattern === background.pattern
    )?.id;
  }
  if (background.type === 'layers') {
    const [front, back, ...rest] = designLayers(design) ?? [];
    return front?.type === 'pattern' &&
      front.pattern === 'dots' &&
      !front.ownColor &&
      back?.type === 'glow' &&
      !back.ownColor &&
      !rest.length
      ? 'dots-glow'
      : 'layers';
  }
  return undefined;
}

/** The design's layers, front first, as they're drawn, if it has a list. */
export function designLayers(design: PageDesign): CleanLayer[] | undefined {
  const background = cleanPageBackground(design.background);
  return background?.type === 'layers' ? background.layers : undefined;
}

/**
 * The design with its own list of layers behind every section, front
 * first, made readable on its colours. Unsafe colours, pictures that
 * aren't on https or uploaded here, and layers past six are left out; with
 * none left the design is unchanged.
 */
export function withPageLayers(
  design: PageDesign,
  layers: readonly BackgroundLayer[]
): PageDesign {
  const background = readDesign({
    background: { type: 'layers', layers },
  }).background;
  if (!background) return design;
  return fitBackground({ ...design, background });
}

/**
 * The design with a page background from PAGE_BACKGROUNDS, made readable
 * on its colours. A glow keeps the corner it had, or takes `keptCorner`
 * (the editor's last one) when it's coming back from another background.
 */
export function withPageBackground(
  design: PageDesign,
  id: PageBackgroundId,
  keptCorner?: BackgroundCorner
): PageDesign {
  const choice = PAGE_BACKGROUNDS.find((one) => one.id === id);
  if (!choice) return design;
  const next: PageDesign = { ...design };
  if (!choice.background) {
    delete next.background;
    return next;
  }
  const corner =
    (design.background?.type === 'glow'
      ? design.background.corner
      : undefined) ?? keptCorner;
  next.background =
    choice.background.type === 'glow' && corner
      ? { ...choice.background, corner }
      : (structuredClone(choice.background) as PageBackground);
  return fitBackground(next);
}

/** The design's background picture, if it has one, as it's drawn. */
export function designPicture(
  design: PageDesign
): (ImageBackground & { src: string }) | undefined {
  const background = cleanPageBackground(design.background);
  if (background?.type !== 'image' || typeof background.src !== 'string')
    return undefined;
  return { ...background, src: background.src };
}

/**
 * The design with a picture (#3) behind every section, under a layer of
 * the page colour strong enough to read words on: the lightest such layer
 * for a first picture, or the cover and position of the picture it had, or
 * of `like`, a picture it had before another background.
 */
export function withPagePicture(
  design: PageDesign,
  src: string,
  like?: Pick<
    ImageBackground,
    'dim' | 'position' | 'fade' | 'fadeStrength' | 'blur'
  >
): PageDesign {
  if (!isPictureAddress(src)) return design;
  const before = like ?? designPicture(design);
  return fitBackground({
    ...design,
    background: {
      type: 'image',
      src,
      position: before?.position ?? 'center',
      dim: before?.dim ?? MIN_DIM,
      ...(before?.fade
        ? {
            fade: before.fade,
            fadeStrength: before.fadeStrength ?? DEFAULT_FADE_STRENGTH,
          }
        : {}),
      ...(before?.blur ? { blur: before.blur } : {}),
    },
  });
}

/** The design's picture under one of PICTURE_COVERS, made readable. */
export function withPictureCover(
  design: PageDesign,
  cover: PictureCoverId
): PageDesign {
  const picture = designPicture(design);
  const dim = PICTURE_COVERS.find((one) => one.id === cover)?.dim;
  if (!picture || dim === undefined) return design;
  return fitBackground({ ...design, background: { ...picture, dim } });
}

/** Which of PICTURE_COVERS the design's picture is under, or is nearest. */
export function pictureCover(design: PageDesign): PictureCoverId | undefined {
  const dim = designPicture(design)?.dim;
  if (dim === undefined) return undefined;
  const covers = PICTURE_COVERS.map((one) => ({
    id: one.id,
    dim: designPicture(withPictureCover(design, one.id))?.dim ?? one.dim,
  }));
  return covers.reduce((best, one) =>
    Math.abs(one.dim - dim) < Math.abs(best.dim - dim) ? one : best
  ).id;
}

/** The design's picture showing another part of it. */
export function withPicturePosition(
  design: PageDesign,
  position: BackgroundPosition
): PageDesign {
  const picture = designPicture(design);
  if (!picture) return design;
  return { ...design, background: { ...picture, position } };
}

/**
 * The design's picture with its cover strongest at one side (#997), or
 * even all over, made readable.
 */
export function withPictureFade(
  design: PageDesign,
  fade: PictureFadeId
): PageDesign {
  const picture = designPicture(design);
  if (!picture || !PICTURE_FADES.some((one) => one.id === fade)) return design;
  const next: ImageBackground = { ...picture };
  delete next.fade;
  delete next.fadeStrength;
  if (fade !== 'none') {
    next.fade = fade;
    next.fadeStrength = DEFAULT_FADE_STRENGTH;
  }
  return fitBackground({ ...design, background: next });
}

/** Which side the design's picture cover fades from, or none. */
export function pictureFade(design: PageDesign): PictureFadeId | undefined {
  const picture = designPicture(design);
  if (!picture) return undefined;
  return picture.fade ?? 'none';
}

/** The design's picture drawn sharp or softened (#997). */
export function withPictureBlur(
  design: PageDesign,
  blur: PictureBlurId
): PageDesign {
  const picture = designPicture(design);
  const px = PICTURE_BLURS.find((one) => one.id === blur)?.blur;
  if (!picture || px === undefined) return design;
  const next: ImageBackground = { ...picture };
  delete next.blur;
  if (px > 0) next.blur = Math.min(px, MAX_BLUR);
  return fitBackground({ ...design, background: next });
}

/** Which of PICTURE_BLURS the design's picture is drawn at, or is nearest. */
export function pictureBlur(design: PageDesign): PictureBlurId | undefined {
  const picture = designPicture(design);
  if (!picture) return undefined;
  const px = picture.blur ?? 0;
  return PICTURE_BLURS.reduce((best, one) =>
    Math.abs(one.blur - px) < Math.abs(best.blur - px) ? one : best
  ).id;
}

/** Which way the design's two-colour gradient runs, if it has one. */
export function gradientAngle(design: PageDesign): number | undefined {
  if (designPageBackground(design) !== 'gradient') return undefined;
  const background = cleanPageBackground(design.background);
  return background?.type === 'gradient' ? background.angle : undefined;
}

/** The design's two-colour gradient running another way. */
export function withGradientAngle(
  design: PageDesign,
  angle: number
): PageDesign {
  if (designPageBackground(design) !== 'gradient') return design;
  const background = design.background as PageBackground & {
    type: 'gradient';
  };
  return { ...design, background: { ...background, angle } };
}

type MotionSetting = (typeof PAGE_MOTION_SETTINGS)[number];

/** One of the page's motion settings, found by name, not by its place. */
function motionSetting<N extends MotionSetting['name']>(
  name: N
): Extract<MotionSetting, { name: N }> {
  const setting = PAGE_MOTION_SETTINGS.find((field) => field.name === name);
  if (!setting) throw new Error(`No page motion setting named ${name}`);
  return setting as Extract<MotionSetting, { name: N }>;
}

const ENTRANCE_SETTING = motionSetting('entrance');
const HOVER_SETTING = motionSetting('hover');

const ENTRANCE_HINTS: Record<SiteEntrance, string> = {
  none: 'Sections are simply there when the page opens.',
  fade: 'Every section fades in as the page opens.',
  rise: 'Every section fades in and rises a little.',
  stagger: 'Sections rise in one after another, top to bottom.',
};

/**
 * How the page's sections appear as it opens (C12, SiteTheme.entrance).
 * Under a second and a half, once, and never for visitors who ask for less
 * motion; a section with its own entrance keeps it.
 */
export const DESIGN_ENTRANCES = SITE_ENTRANCES.map((id) => ({
  id,
  label: ENTRANCE_SETTING.optionLabels[id],
  hint: ENTRANCE_HINTS[id],
}));

const HOVER_HINTS: Record<SiteHover, string> = {
  lift: 'They rise a little, and press in on tap.',
  tint: 'Their colour deepens a little.',
  zoom: 'The picture inside grows a little.',
  glow: 'A line and a soft glow in the button colour.',
  none: 'They stay as they are.',
};

/**
 * What links and linked cards do under the pointer, on tap and from a
 * keyboard (SiteTheme.hover). Nothing moves for visitors who ask for less
 * motion; colour changes stay.
 */
export const DESIGN_HOVERS = SITE_HOVERS.map((id) => ({
  id,
  label: HOVER_SETTING.optionLabels[id],
  hint: HOVER_HINTS[id],
}));

/** How the page's sections appear as it opens; none if it never picked one. */
export function designEntrance(design: PageDesign): SiteEntrance {
  return design.entrance ?? 'none';
}

/** The design with its sections appearing another way; none leaves it out. */
export function withEntrance(
  design: PageDesign,
  entrance: SiteEntrance
): PageDesign {
  const next: PageDesign = { ...design };
  if (entrance === 'none') delete next.entrance;
  else next.entrance = entrance;
  return next;
}

/**
 * How the rows of a page beside its profile are sized: `auto` fits each row
 * to what is in it, `even` makes every row the same height, so a section
 * 2 columns wide and 3 rows tall is a square on a computer (5 columns on a
 * phone or tablet) and tiles line up.
 */
export const DESIGN_ROWS: readonly {
  id: GridRows;
  label: string;
  hint: string;
}[] = [
  {
    id: 'auto',
    label: 'Fit what is in them',
    hint: 'Each row is as tall as its tallest section.',
  },
  {
    id: 'even',
    label: 'Even, for a page of tiles',
    hint: 'Every row is the same height, so small tiles are squares and line up. Arrange sets how many rows each section takes.',
  },
];

/** The page's rows: even only where the creator picked it. */
export function designRows(design: PageDesign): GridRows {
  return design.rows === 'even' ? 'even' : 'auto';
}

/** The design with its rows sized another way; auto leaves it out. */
export function withRows(design: PageDesign, rows: GridRows): PageDesign {
  const next: PageDesign = { ...design };
  if (rows === 'even') next.rows = 'even';
  else delete next.rows;
  return next;
}

/**
 * How the menu between a site's pages looks (#6), in the order they're
 * offered. Shelf is every site's until its creator picks another.
 */
export const DESIGN_MENUS: readonly {
  id: SiteMenuStyle;
  label: string;
  hint: string;
}[] = [
  {
    id: 'shelf',
    label: 'Names on top',
    hint: 'The names stay in view: in a bar on top, and by the thumb on a phone. Best for up to four pages.',
  },
  {
    id: 'index',
    label: 'One button',
    hint: 'A Pages button on top opens every page in large letters. Best for many pages or long names.',
  },
  {
    id: 'side',
    label: 'Names at the side',
    hint: 'The names stay beside the page on a computer, and go on top of it on a phone.',
  },
];

/** The site's menu: Shelf unless the creator picked another. */
export const designMenu = (design: PageDesign): SiteMenuStyle =>
  design.menu ?? 'shelf';

/** The design with its menu another way; Shelf leaves it out. */
export function withMenu(design: PageDesign, menu: SiteMenuStyle): PageDesign {
  const next: PageDesign = { ...design };
  if (menu === 'shelf') delete next.menu;
  else next.menu = menu;
  return next;
}

/**
 * The page's motion choices the Design tab and set_design offer as ui gives
 * them in PAGE_MOTION_SETTINGS, with its labels, help and default: when
 * sections appear (ui#317), what a tap or click does (ui#318, #767) and
 * whether sections may catch the eye at all (ui#319, #785). A page saves
 * one only once it's off its default, so a page that never picked one
 * draws exactly as before. Each one is kept
 * when a new look is picked, since none is part of a look.
 */
export const MOTION_CHOICE_NAMES = [
  'entranceWhen',
  'tap',
  'attention',
] as const;
export type MotionChoiceName = (typeof MOTION_CHOICE_NAMES)[number];
type MotionChoiceValue<N extends MotionChoiceName> = NonNullable<SiteTheme[N]>;

export const DESIGN_MOTION_CHOICES = MOTION_CHOICE_NAMES.map((name) => {
  const setting = motionSetting(name);
  return {
    name,
    label: setting.label,
    help: setting.help,
    default: setting.default as MotionChoiceValue<typeof name>,
    options: setting.options.map((id) => ({
      id: id as MotionChoiceValue<typeof name>,
      label: (setting.optionLabels as Record<string, string>)[id],
    })),
  };
});

const motionChoice = (name: MotionChoiceName) =>
  DESIGN_MOTION_CHOICES.find((choice) => choice.name === name)!;

/** The motion choices saved in `raw` that ui knows, off their default. */
function readMotionChoices(raw: Record<string, unknown>): Partial<SiteTheme> {
  const kept: Record<string, string> = {};
  for (const choice of DESIGN_MOTION_CHOICES) {
    const value = choice.options.find((one) => one.id === raw[choice.name]);
    if (value && value.id !== choice.default) kept[choice.name] = value.id;
  }
  return kept as Partial<SiteTheme>;
}

/** One of the page's motion choices: the design's own, else its default. */
export function designMotionChoice<N extends MotionChoiceName>(
  design: PageDesign,
  name: N
): MotionChoiceValue<N> {
  return (design[name] ?? motionChoice(name).default) as MotionChoiceValue<N>;
}

/** The design with one motion choice changed; its default leaves it out. */
export function withMotionChoice<N extends MotionChoiceName>(
  design: PageDesign,
  name: N,
  value: MotionChoiceValue<N>
): PageDesign {
  const next: PageDesign = { ...design };
  if (value === motionChoice(name).default) delete next[name];
  else (next as Record<string, unknown>)[name] = value;
  return next;
}

/** What links do under the pointer: the design's own, else its look's. */
export function designHover(design: PageDesign): SiteHover {
  return design.hover ?? baseOf(design).hover ?? 'lift';
}

/**
 * The design with links doing something else under the pointer. Kept as
 * the design's own, so it shows even where the look picks another; a new
 * look brings its own again.
 */
export function withHover(design: PageDesign, hover: SiteHover): PageDesign {
  return { ...design, hover };
}

/**
 * Whether the design's two-colour gradient drifts across once as the page
 * opens (#3), if it has one. ui plays it in under five seconds, so it needs
 * no pause, and never for visitors who ask for less motion.
 */
export function gradientMoves(design: PageDesign): boolean | undefined {
  if (designPageBackground(design) !== 'gradient') return undefined;
  const background = cleanPageBackground(design.background);
  return background?.type === 'gradient' ? background.move : undefined;
}

/** The design's two-colour gradient set to drift across once, or to stay still. */
export function withGradientMove(
  design: PageDesign,
  move: boolean
): PageDesign {
  if (designPageBackground(design) !== 'gradient') return design;
  const background = design.background as PageBackground & {
    type: 'gradient';
  };
  return { ...design, background: { ...background, move } };
}

/**
 * Whether the design's stars twinkle twice as the page opens (#3), if it
 * has stars. ui plays it in under five seconds, so it needs no pause, and
 * never for visitors who ask for less motion.
 */
export function starsTwinkle(design: PageDesign): boolean | undefined {
  if (designPageBackground(design) !== 'stars') return undefined;
  const background = cleanPageBackground(design.background);
  return background?.type === 'pattern' ? background.move : undefined;
}

/** The design's stars set to twinkle as the page opens, or to stay still. */
export function withStarsTwinkle(
  design: PageDesign,
  move: boolean
): PageDesign {
  if (designPageBackground(design) !== 'stars') return design;
  const background = design.background as PageBackground & {
    type: 'pattern';
  };
  return { ...design, background: { ...background, move } };
}

/**
 * Which way a page background drifts, slowly and on and on (ui#321), or
 * none. A pause button comes with it, and it stays still for visitors who
 * ask for less motion.
 */
export const BACKGROUND_DRIFTS = [
  { id: 'none', label: 'Stay still' },
  { id: 'up', label: 'Up' },
  { id: 'down', label: 'Down' },
  { id: 'start', label: 'Toward the start' },
  { id: 'end', label: 'Toward the end' },
] as const satisfies readonly { id: DriftWay | 'none'; label: string }[];
export type BackgroundDriftId = (typeof BACKGROUND_DRIFTS)[number]['id'];

/** How slowly a drifting page background moves. */
export const DRIFT_SPEED_CHOICES = [
  { id: 'slow', label: 'Slow' },
  { id: 'slower', label: 'Slower' },
  { id: 'slowest', label: 'Slowest' },
] as const satisfies readonly { id: DriftSpeed; label: string }[];

/** Whether the design's page background is one that can drift. */
const canDrift = (design: PageDesign) => {
  const background = design.background;
  return (
    background?.type === 'glow' ||
    (background?.type === 'pattern' &&
      (DRIFT_PATTERNS as readonly string[]).includes(background.pattern))
  );
};

/** Which way the design's page background drifts, if it's one that can. */
export function backgroundDrift(
  design: PageDesign
): BackgroundDriftId | undefined {
  if (!canDrift(design)) return undefined;
  const background = cleanPageBackground(design.background) as
    { drift?: DriftWay } | undefined;
  return background?.drift ?? 'none';
}

/** How slowly the design's page background drifts, if it drifts. */
export function backgroundDriftSpeed(
  design: PageDesign
): DriftSpeed | undefined {
  const drift = backgroundDrift(design);
  if (!drift || drift === 'none') return undefined;
  const background = cleanPageBackground(design.background) as
    { driftSpeed?: DriftSpeed } | undefined;
  return background?.driftSpeed ?? 'slow';
}

/** The design's page background drifting one way, or still. */
export function withBackgroundDrift(
  design: PageDesign,
  drift: BackgroundDriftId,
  speed?: DriftSpeed
): PageDesign {
  if (!canDrift(design) || !BACKGROUND_DRIFTS.some((one) => one.id === drift))
    return design;
  const background = { ...design.background } as PageBackground & {
    drift?: DriftWay;
    driftSpeed?: DriftSpeed;
  };
  delete background.drift;
  delete background.driftSpeed;
  if (drift !== 'none') {
    background.drift = drift;
    const kept = speed ?? backgroundDriftSpeed(design);
    if (kept && kept !== 'slow') background.driftSpeed = kept;
  }
  return { ...design, background };
}

/** Where the design's glow starts, if it has one. */
export function glowCorner(design: PageDesign): BackgroundCorner | undefined {
  const background = design.background;
  if (background?.type !== 'glow') return undefined;
  return background.corner ?? 'top';
}

/** The design's glow from another corner. Anything else stays as it is. */
export function withGlowCorner(
  design: PageDesign,
  corner: BackgroundCorner
): PageDesign {
  if (design.background?.type !== 'glow') return design;
  return { ...design, background: { ...design.background, corner } };
}

/**
 * The design with its page background made readable on its colours: a
 * fainter glow, pattern or gradient, or a stronger layer over a picture, if
 * words on it would be hard to read (fixPageBackground).
 */
export function fitBackground(design: PageDesign): PageDesign {
  if (!design.background) return design;
  // A gradient starts again from full strength, so new colours that allow
  // a stronger one get it, then softens until words read.
  const start =
    design.background.type === 'gradient'
      ? { ...design, background: { ...design.background, strength: 100 } }
      : design;
  const background = fixPageBackground(designTheme(start));
  return background ? { ...design, background } : design;
}

/**
 * The theme to draw: the look with the design over it. A page that never
 * picked a look draws as @levuche/ui's default, as before #3.
 */
export function designTheme(design: PageDesign): PageTheme {
  const theme: PageDesign = { ...design };
  delete theme.look;
  delete theme.darkColors;
  delete theme.picked;
  // Custom style draws only as written: none of it while ui finds something
  // to change, the same as a section's (C19).
  if (!fitsStyle(theme.customCss, 'site')) delete theme.customCss;
  // A colour for words set apart that a later change of page colour made
  // hard to read gives way to the words' own colour.
  if (
    theme.highlightColor &&
    highlightColorProblem(design, theme.highlightColor)
  )
    delete theme.highlightColor;
  // So does a heading colour: those headings go back to the text colour.
  for (const key of [...HEADING_COLOR_KEYS, ...DARK_HEADING_COLOR_KEYS]) {
    delete theme[key];
  }
  Object.assign(theme, drawnHeadingColors(design));
  const base: SiteTheme & { look?: SiteLookName } = baseOf(design);
  delete base.look;
  delete base.darkColors;
  const colors = designColors(design, 'light');
  const darkColors =
    design.scheme === 'auto' ? designColors(design, 'dark') : {};
  return {
    ...base,
    ...theme,
    ...(Object.keys(colors).length ? { colors } : {}),
    ...(Object.keys(darkColors).length ? { darkColors } : {}),
  };
}

/*
 * Sizing (C18): how wide the page grows, the space between its sections and
 * exactly how round cards and buttons are, each in px (SiteSizing in
 * @levuche/ui). Unset, a page keeps its usual sizes, which the Design tab
 * shows as the starting value of each.
 */

/** The sizing keys, in the Design tab's order. */
export const SIZING_KEYS = PAGE_SIZING_SETTINGS.map((field) => field.name);
export type SizingKey = (typeof SIZING_KEYS)[number];

const CORNER_PX = { square: 4, soft: 16, round: 28 } as const;
const BUTTON_PX = { square: 4, rounded: 12, pill: 9999 } as const;

/** What a design keeps when its look changes: width and gap. */
function keptSizing(design: PageDesign): SiteSizing {
  const kept: SiteSizing = {};
  if (design.width !== undefined) kept.width = design.width;
  if (design.sectionGap !== undefined) kept.sectionGap = design.sectionGap;
  return kept;
}

/**
 * The sizes a page has without its own (C18): the 576 px column or the
 * 1152 px grid beside a profile, 24 or 16 px between sections, and the
 * corners of the design's corner and button shapes. A pill button is
 * 9999 px, more than any exact roundness, so it reads as fully round.
 */
export function usualSizing(
  design: PageDesign,
  frame: 'beside' | 'column'
): Required<SiteSizing> {
  const base = baseOf(design);
  const corners = design.corners ?? base.corners ?? 'soft';
  const buttons = design.buttonShape ?? base.buttonShape ?? 'pill';
  return {
    width: frame === 'column' ? 576 : 1152,
    sectionGap: frame === 'column' ? 24 : 16,
    radius: CORNER_PX[corners],
    buttonRadius: BUTTON_PX[buttons],
  };
}

/** The design's own sizing, only the parts it sets. */
export function designSizing(design: PageDesign): SiteSizing {
  return cleanSizing(design);
}

/**
 * The design with one size set, brought into its range, or back to the
 * usual with undefined (or anything that isn't a number).
 *
 * While a creator types a number (`typing`), one under the field's minimum
 * is kept as typed, so typing 488 can pass through 4 and 48 on the way; the
 * page shows it at the minimum until then, and reading it back brings it in.
 */
export function withSizing(
  design: PageDesign,
  key: SizingKey,
  px: number | undefined,
  { typing = false }: { typing?: boolean } = {}
): PageDesign {
  const next: PageDesign = { ...design };
  delete next[key];
  const clean = cleanSizing({ [key]: px });
  if (clean[key] === undefined) return next;
  const field = PAGE_SIZING_SETTINGS.find((one) => one.name === key);
  next[key] =
    typing && field && typeof px === 'number' && px < field.min
      ? Math.max(0, Math.round(px))
      : clean[key];
  return next;
}

/** The design back to the usual width, gaps and corners. */
export function withoutSizing(design: PageDesign): PageDesign {
  const next: PageDesign = { ...design };
  for (const key of SIZING_KEYS) delete next[key];
  return next;
}

/**
 * The sizing fields for the Design tab: @levuche/ui's, each starting at the
 * page's usual size (capped to its range), so a slider shows where the page
 * is before anything is saved.
 */
export function sizingFields(
  design: PageDesign,
  frame: 'beside' | 'column'
): (NumberSetting & { name: SizingKey })[] {
  const usual = usualSizing(design, frame);
  return PAGE_SIZING_SETTINGS.map((field) => ({
    ...field,
    default: Math.min(field.max, Math.max(field.min, usual[field.name])),
  }));
}

/**
 * The font files a page starts loading with its first answer (C11,
 * app#1139): for its words and its headings, the upright file nearest
 * regular weight of an uploaded font, then of a free font, at most two.
 * Fonts from the device's own list load nothing, so a page with neither
 * preloads nothing.
 */
export function pageFontPreloads(design: PageDesign) {
  const theme = designTheme(design);
  const roles = [theme.font, theme.headingFont];
  return [
    ...fontPreloads(theme.fonts ?? [], roles),
    ...catalogueFontPreloads(roles),
  ].slice(0, 2);
}

/*
 * Custom style (C19): the creator's own CSS for every page of the site,
 * scoped to the page by @levuche/ui. Kept as typed; the page draws it only
 * when ui finds nothing to change in it (designTheme).
 */

/** The design with its custom style set, or taken off when it's empty. */
export function withCustomCss(design: PageDesign, css: unknown): PageDesign {
  const next: PageDesign = { ...design };
  delete next.customCss;
  if (typeof css === 'string' && css.trim())
    next.customCss = css.slice(0, MAX_SITE_CSS);
  return next;
}

/*
 * Every section's look (#770, section-defaults.ts): a shadow, a card style,
 * a button style and a badge's look for every section that doesn't set its
 * own. Unset, every section draws as before.
 */

/** The page's section defaults, only what it sets. */
export function designSectionDefaults(design: PageDesign): SectionDefaults {
  return design.sectionDefaults ?? {};
}

/**
 * The design with its section defaults set to `value`, read as a section's
 * settings are; nothing that fits takes them off.
 *
 * While a creator types (`typing`), each one is kept as typed, so a colour
 * code can pass through #1 and #1a7 on the way; the page draws only what
 * fits (ui checks each), and saving reads it back (readDesign).
 */
export function withPageSectionDefaults(
  design: PageDesign,
  value: unknown,
  { typing = false }: { typing?: boolean } = {}
): PageDesign {
  const next: PageDesign = { ...design };
  delete next.sectionDefaults;
  const kept = typing
    ? typedSectionDefaults(value)
    : readSectionDefaults(value);
  if (kept) next.sectionDefaults = kept;
  return next;
}

/** Section defaults as typed: the known ones that hold something. */
function typedSectionDefaults(value: unknown): SectionDefaults | undefined {
  if (!isRecord(value)) return undefined;
  const kept: Record<string, unknown> = {};
  for (const key of SECTION_DEFAULT_KEYS) {
    const one = value[key];
    if (one === undefined || one === null || one === '') continue;
    if (isRecord(one) && !Object.keys(one).length) continue;
    kept[key] = one;
  }
  return Object.keys(kept).length ? (kept as SectionDefaults) : undefined;
}
