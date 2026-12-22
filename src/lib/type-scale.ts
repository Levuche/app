import {
  CATALOGUE_CATEGORIES,
  CATALOGUE_SCRIPTS,
  FONT_CATALOGUE,
  FONT_PAIRS,
  MAX_CATALOGUE_FONTS,
  MAX_SCALE_SIZE,
  SITE_FONTS,
  TEXT_STYLE_FIELDS,
  TYPE_ROLE_LABELS,
  TYPE_ROLES,
  type CatalogueCategory,
  type CatalogueScript,
  type SettingField,
  type TextStyle,
  type TypeRole,
} from '@levuche/ui';
import { fieldProblems } from './blocks.ts';
import { ownFontNames, type PageDesign } from './design.ts';

/*
 * The page's own text styles in the app (ui#465, app#1142): a title,
 * subtitle, body, small and button style, each a text style (font, size,
 * weight, letter spacing, line height, case, italic, colour) that every
 * section's words of that kind take unless the section sets its own. The
 * Design tab edits them and set_design takes them as type_scale; ui draws
 * them (theme.typeScale) and checks them (typeScaleIssues).
 */

/** One text style's fields, with the larger size a page style allows. */
const SCALE_STYLE_FIELDS = TEXT_STYLE_FIELDS.map((field) =>
  field.name === 'size' ? { ...field, max: MAX_SCALE_SIZE } : field
) as unknown as SettingField[];

/** The page's text styles as setting groups, one per role, in order. */
export const TYPE_SCALE_SETTINGS: SettingField[] = TYPE_ROLES.map((role) => ({
  name: role,
  label: TYPE_ROLE_LABELS[role].label,
  type: 'group',
  fields: SCALE_STYLE_FIELDS,
  help: TYPE_ROLE_LABELS[role].help,
})) as SettingField[];

/** A type scale as sent: a style or null for each role it changes. */
export type SentTypeScale = Partial<Record<TypeRole, TextStyle | null>>;

/**
 * What's wrong with a type scale a program sends: a role the page doesn't
 * have, or a field that doesn't fit. Null for a role takes it off.
 */
export const typeScaleProblems = (sent: unknown): string[] =>
  fieldProblems(TYPE_SCALE_SETTINGS, sent, 'type_scale');

/** The design's own text styles as get_design shows them, by role. */
export function designTypeScale(
  design: PageDesign
): Record<TypeRole, TextStyle | null> {
  return Object.fromEntries(
    TYPE_ROLES.map((role) => [role, design.typeScale?.[role] ?? null])
  ) as Record<TypeRole, TextStyle | null>;
}

/** A font list_fonts gives: what to send, its name, and how it draws. */
export type ListedFont = {
  /** What a font setting takes: a device font's id, "g:<id>" or an own font's name. */
  font: string;
  name: string;
  /** Where it comes from. */
  from: 'device' | 'free' | 'own';
  /** sans, serif, display, handwriting or mono, where known. */
  category?: string;
  /** The letters it has, where known. */
  letters?: readonly string[];
  weights?: readonly number[];
  italic?: boolean;
  /** Ready-made pairs it heads or sits in. */
  pairs?: string[];
};

/** The device fonts' kinds, in the catalogue's words. */
const DEVICE_CATEGORY: Record<string, CatalogueCategory> = {
  sans: 'sans',
  serif: 'serif',
  mono: 'mono',
};

export type FontFilter = {
  /** Only fonts with these letters, as "devanagari" or "japanese". */
  script?: CatalogueScript;
  /** Only fonts of this kind. */
  category?: CatalogueCategory;
  /** Only device, free or own fonts. */
  from?: ListedFont['from'];
  /** Only fonts whose name has these words. */
  search?: string;
};

export const FONT_SCRIPTS = CATALOGUE_SCRIPTS;
export const FONT_CATEGORIES = CATALOGUE_CATEGORIES;
export const FONT_SOURCES = ['device', 'free', 'own'] as const;

/**
 * Every font a page can use (list_fonts): the device fonts, the free
 * catalogue and the site's own uploaded fonts, filtered. A device font's
 * letters aren't known, so a script filter leaves device fonts out; an
 * own font's letters and kind aren't known either.
 */
export function listFonts(
  design: PageDesign,
  filter: FontFilter = {}
): ListedFont[] {
  const words = filter.search?.trim().toLowerCase();
  const pairsOf = (id: string) =>
    FONT_PAIRS.filter((pair) => pair.heading === id || pair.text === id).map(
      (pair) => pair.id
    );
  const all: ListedFont[] = [
    ...SITE_FONTS.map((font): ListedFont => ({
      font: font.id,
      name: font.label,
      from: 'device',
      category: DEVICE_CATEGORY[font.kind] ?? font.kind,
    })),
    ...FONT_CATALOGUE.map((family): ListedFont => ({
      font: `g:${family.id}`,
      name: family.family,
      from: 'free',
      category: family.category,
      letters: family.scripts,
      weights: family.weights,
      italic: family.italic,
      ...(pairsOf(family.id).length ? { pairs: pairsOf(family.id) } : {}),
    })),
    ...ownFontNames(design).map((name): ListedFont => ({
      font: name,
      name,
      from: 'own',
    })),
  ];
  return all.filter(
    (font) =>
      (!filter.from || font.from === filter.from) &&
      (!filter.category || font.category === filter.category) &&
      (!filter.script || (font.letters ?? []).includes(filter.script)) &&
      (!words || font.name.toLowerCase().includes(words))
  );
}

/** What list_fonts says about the limit, for its answer. */
export const FREE_FONT_LIMIT = MAX_CATALOGUE_FONTS;
