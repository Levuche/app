import {
  colorHex,
  contrastRatio,
  fixContrast,
  isSafeColor,
  isSafeFont,
  SITE_CARD_STYLES,
  SITE_HOVERS,
  SITE_LOOK_NAMES,
  SITE_LOOKS,
  type SiteColors,
  type SiteLookName,
  type SiteTheme,
} from '@levuche/ui';

/*
 * The page's design (#3): the theme a creator picks in the editor's Design
 * tab, saved as the site's draft theme and published with the page. A
 * creator starts from one of @levuche/ui's ready-made looks, then changes two
 * colours and the font; everything else follows so the page stays readable.
 */

/** A saved theme, with the look it started from. */
export type PageDesign = SiteTheme & { look?: SiteLookName };

/** The fonts offered, each a list the visitor's device already has. */
export const DESIGN_FONTS = [
  { id: 'plain', label: 'Plain', font: SITE_LOOKS.clean.theme.font! },
  { id: 'rounded', label: 'Rounded', font: SITE_LOOKS.soft.theme.font! },
  { id: 'book', label: 'Book', font: SITE_LOOKS.paper.theme.font! },
  { id: 'code', label: 'Code', font: SITE_LOOKS.terminal.theme.font! },
] as const;
export type DesignFontId = (typeof DESIGN_FONTS)[number]['id'];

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
  const scheme = oneOf(['light', 'dark'] as const, raw.scheme);
  if (scheme) design.scheme = scheme;
  if (isRecord(raw.colors)) {
    const colors: SiteColors = {};
    for (const key of COLOR_KEYS) {
      const value = raw.colors[key];
      if (typeof value === 'string' && isSafeColor(value)) {
        colors[key] = value.trim();
      }
    }
    if (Object.keys(colors).length) design.colors = colors;
  }
  const corners = oneOf(CORNERS, raw.corners);
  if (corners) design.corners = corners;
  const buttonShape = oneOf(BUTTONS, raw.buttonShape);
  if (buttonShape) design.buttonShape = buttonShape;
  const cards = oneOf(SITE_CARD_STYLES, raw.cards);
  if (cards) design.cards = cards;
  const hover = oneOf(SITE_HOVERS, raw.hover);
  if (hover) design.hover = hover;
  for (const key of ['font', 'displayFont'] as const) {
    const value = raw[key];
    if (typeof value === 'string' && isSafeFont(value)) design[key] = value;
  }
  if (
    typeof raw.language === 'string' &&
    /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(raw.language)
  ) {
    design.language = raw.language;
  }
  return design;
}

/** A ready-made look, whole, as a fresh design. */
export function lookDesign(look: SiteLookName): PageDesign {
  const theme = SITE_LOOKS[look].theme;
  return { ...theme, colors: { ...theme.colors }, look };
}

/**
 * What a design is laid over: its look, or nothing for a page that never
 * picked one, which keeps @levuche/ui's own colours and font.
 */
const baseOf = (design: PageDesign): PageDesign =>
  design.look ? lookDesign(design.look) : {};

/** The font a design uses, as one of DESIGN_FONTS, if it's one of them. */
export function designFont(design: PageDesign): DesignFontId | undefined {
  const font = design.font ?? baseOf(design).font;
  return DESIGN_FONTS.find((one) => one.font === font)?.id;
}

/** The design with another font; a look's second font goes with it. */
export function withFont(design: PageDesign, id: DesignFontId): PageDesign {
  const font = DESIGN_FONTS.find((one) => one.id === id);
  if (!font) return design;
  const next: PageDesign = { ...design, font: font.font };
  delete next.displayFont;
  return next;
}

/** The colours the page shows: the design's own over its look's. */
export function designColors(design: PageDesign): SiteColors {
  return { ...baseOf(design).colors, ...design.colors };
}

/** White or near-black, whichever reads better on `background`. */
export function readableOn(background: string): string {
  const light = contrastRatio('#ffffff', background) ?? 0;
  const dark = contrastRatio('#111111', background) ?? 0;
  return light >= dark ? '#ffffff' : '#111111';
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
export function withAccent(design: PageDesign, accent: string): PageDesign {
  if (!isSafeColor(accent)) return design;
  const colors = {
    ...designColors(design),
    accent,
    link: accent,
    onAccent: readableOn(accent),
  };
  return fixContrast({ ...design, colors }) as PageDesign;
}

/**
 * The design with a new page colour. Light or dark follows from it, cards
 * and lines are drawn a shade off it, and the words change only if they
 * can't be read on it any more.
 */
export function withBackground(design: PageDesign, bg: string): PageDesign {
  if (!isSafeColor(bg)) return design;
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
  return fixContrast({
    ...design,
    scheme: dark ? 'dark' : 'light',
    colors,
  }) as PageDesign;
}

/** True when the design's colours differ from its look's own. */
export function hasOwnColors(design: PageDesign): boolean {
  const look = baseOf(design).colors ?? {};
  const own = designColors(design);
  return COLOR_KEYS.some(
    (key) => (own[key] ?? '').toLowerCase() !== (look[key] ?? '').toLowerCase()
  );
}

/** The design with its look's colours back, keeping the font and the rest. */
export function withLookColors(design: PageDesign): PageDesign {
  const rest: PageDesign = { ...design };
  delete rest.scheme;
  delete rest.colors;
  const look = baseOf(design);
  return {
    ...rest,
    ...(look.scheme ? { scheme: look.scheme } : {}),
    ...(look.colors ? { colors: { ...look.colors } } : {}),
  };
}

/**
 * The theme to draw: the look with the design over it. A page that never
 * picked a look draws as @levuche/ui's default, as before #3.
 */
export function designTheme(design: PageDesign): SiteTheme {
  const theme: SiteTheme & { look?: SiteLookName } = { ...design };
  delete theme.look;
  const base: SiteTheme & { look?: SiteLookName } = baseOf(design);
  delete base.look;
  const colors = designColors(design);
  return {
    ...base,
    ...theme,
    ...(Object.keys(colors).length ? { colors } : {}),
  };
}
