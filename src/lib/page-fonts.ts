import {
  catalogueFontsIn,
  isRichDocText,
  MAX_CATALOGUE_FONTS,
  richTextFonts,
  sectionTextStyleCatalogueFonts,
} from '@levuche/ui';
import {
  designCatalogueFonts,
  designTheme,
  type PageDesign,
  type PageTheme,
} from './design.ts';

/*
 * Free fonts on a page (app#1138, app#1139): the catalogue families the
 * page's design and its sections name. A page loads at most
 * MAX_CATALOGUE_FONTS of them, as for uploaded fonts, so the picker stops
 * at the limit and agents are told it.
 */

/** The section settings that hold a font: a section's own and its headings'. */
export const SECTION_FONT_KEYS = ['font', 'headingFont'] as const;

/** The catalogue families one section's settings name, each once. */
export function sectionCatalogueFonts(props: unknown): string[] {
  if (!props || typeof props !== 'object') return [];
  const record = props as Record<string, unknown>;
  const found = catalogueFontsIn([
    ...SECTION_FONT_KEYS.map((key) => record[key]),
    // Fonts its text styles pick (app#1142): the section's own styles for
    // each kind of words, and a card's own style (a title or detail style)
    // at any depth, each a text style with a `g:` family.
    ...textStyleFamilies(record),
  ]);
  for (const id of sectionTextStyleCatalogueFonts(record.textStyles))
    if (!found.includes(id)) found.push(id);
  // Fonts its rich text's words use (app#1151), in any field or list item.
  for (const id of catalogueFontsIn(richTextFontsIn(record)))
    if (!found.includes(id)) found.push(id);
  return found;
}

/** The font marks of every rich document in a section's settings. */
function richTextFontsIn(value: unknown, depth = 0): string[] {
  if (isRichDocText(value)) return richTextFonts(value);
  if (depth > 6 || !value || typeof value !== 'object') return [];
  return Object.values(value).flatMap((item) =>
    richTextFontsIn(item, depth + 1)
  );
}

/** The `family` of every text style in a section's settings, in order. */
function textStyleFamilies(value: unknown, depth = 0): unknown[] {
  if (depth > 6 || !value || typeof value !== 'object') return [];
  if (Array.isArray(value))
    return value.flatMap((item) => textStyleFamilies(item, depth + 1));
  const families: unknown[] = [];
  for (const [key, item] of Object.entries(value)) {
    if (key === 'textStyles') continue;
    if (
      /Style$/.test(key) &&
      item &&
      typeof item === 'object' &&
      typeof (item as { family?: unknown }).family === 'string'
    )
      families.push((item as { family: string }).family);
    else families.push(...textStyleFamilies(item, depth + 1));
  }
  return families;
}

/**
 * The catalogue families a page uses, each once: the design's first, then
 * each section's in order.
 */
export function pageCatalogueFonts(
  design: PageDesign,
  sections: readonly { props: unknown }[]
): string[] {
  const found = designCatalogueFonts(design);
  for (const section of sections)
    for (const id of sectionCatalogueFonts(section.props))
      if (!found.includes(id)) found.push(id);
  return found;
}

/**
 * The theme to draw a page with (app#1139): designTheme, plus the free
 * fonts its sections name, so @levuche/ui loads them too. The design's own
 * free fonts load from its font settings; a page with no free fonts draws
 * exactly as designTheme.
 */
export function pageTheme(
  design: PageDesign,
  sections: readonly { props: unknown }[]
): PageTheme {
  const theme = designTheme(design);
  const fonts = pageCatalogueFonts(design, sections);
  return fonts.length ? { ...theme, catalogueFonts: fonts } : theme;
}

/**
 * Why a page can't take these fonts, or null when it can: more than
 * MAX_CATALOGUE_FONTS free font families.
 */
export function fontLimitProblem(fonts: readonly string[]): string | null {
  const count = new Set(fonts).size;
  return count > MAX_CATALOGUE_FONTS
    ? `A page can use up to ${MAX_CATALOGUE_FONTS} free font families, and this would make ${count}. Use a font the page already has, or change one elsewhere first.`
    : null;
}
