/*
 * How a setting names one of the page's own uploaded fonts (C11), outside
 * the page's three fonts for words, headings and words set apart:
 *
 * - A section's own `font` and `headingFont` save the font's list, as
 *   "'Inter Tight', system-ui, ..." (siteFontStack), the way they save a
 *   device font's list.
 * - A text style's `family` and a rich text font mark save "u:<name>"
 *   (@levuche/ui's ownFontRefName).
 *
 * The page writes every uploaded font's @font-face rules, so the family's
 * name alone finds it. A name the page no longer has draws in the fonts
 * after it in the list. Plain functions, for the editor, the checks and
 * agents.
 */
import {
  firstFontFamily,
  isRichDocText,
  isSafeFontFamily,
  ownFontRefName,
  siteFontStack,
} from '@levuche/ui';

/** The section settings that hold a font: a section's own and its headings'. */
const SECTION_FONT_KEYS = ['font', 'headingFont'] as const;

/**
 * The family of an uploaded font a section's font names, when the value is
 * exactly that font's list; null for a device font's list, a `g:` free
 * font or anything else.
 */
export function ownFontStackName(value: unknown): string | null {
  const family = firstFontFamily(value);
  return family && isSafeFontFamily(family) && value === siteFontStack(family)
    ? family
    : null;
}

/** What a section saves for one of the page's own fonts. */
export const ownFontStack = (name: string) => siteFontStack(name);

/** What a text style or a rich text font mark saves for one. */
export const ownFontRef = (name: string) => `u:${name}`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** A rich text document a setting holds, as text or already an object. */
function richDoc(value: unknown): unknown {
  if (isRichDocText(value)) {
    try {
      return JSON.parse(value as string);
    } catch {
      return null;
    }
  }
  return isRecord(value) && value.v === 1 && Array.isArray(value.blocks)
    ? value
    : null;
}

/** Every font mark's font in a rich text document, as it was written. */
function richDocFonts(node: unknown, found: string[] = [], depth = 0) {
  if (depth > 40 || !node || typeof node !== 'object') return found;
  if (Array.isArray(node)) {
    for (const one of node) richDocFonts(one, found, depth + 1);
    return found;
  }
  const record = node as Record<string, unknown>;
  if (record.type === 'font' && typeof record.font === 'string')
    found.push(record.font);
  for (const key of ['blocks', 'lines', 'items', 'children'])
    if (key in record) richDocFonts(record[key], found, depth + 1);
  return found;
}

/**
 * A section's settings with the page's own fonts named the way each
 * setting saves them, so a program can send an uploaded font by its name
 * or as "u:<name>" everywhere: a section's `font` and `headingFont` get the
 * font's list, and a text style's `family` (at any depth) gets "u:<name>".
 * Only a name in `own` is changed; everything else is left as sent, for
 * the checks to judge.
 */
export function withOwnFontsNamed(
  settings: Record<string, unknown>,
  own: readonly string[]
): Record<string, unknown> {
  if (!own.length) return settings;
  const named = (value: unknown) => {
    if (typeof value !== 'string') return null;
    if (own.includes(value)) return value;
    const ref = ownFontRefName(value);
    return ref && own.includes(ref) ? ref : null;
  };
  const families = (value: unknown, depth = 0): unknown => {
    if (depth > 6 || !value || typeof value !== 'object') return value;
    if (Array.isArray(value))
      return value.map((item) => families(item, depth + 1));
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => {
        if (key === 'family') {
          const name = named(item);
          return [key, name ? ownFontRef(name) : item];
        }
        return [key, families(item, depth + 1)];
      })
    );
  };
  const next = families(settings) as Record<string, unknown>;
  for (const key of SECTION_FONT_KEYS) {
    const name = named(settings[key]);
    if (name) next[key] = ownFontStack(name);
  }
  return next;
}

/**
 * What's wrong with the uploaded fonts a section's settings name, for a
 * program: a font the page doesn't have, in the section's `font` or
 * `headingFont`, a text style's `family` or a rich text font mark, and a
 * font mark that isn't a font reference at all (a bare name), which the
 * page would draw in the words' own font without saying so.
 */
export function ownFontProblems(
  settings: Record<string, unknown>,
  own: readonly string[],
  /** Whether a font mark's value is a reference the page can draw. */
  isFontRef: (value: string) => boolean
): string[] {
  const problems: string[] = [];
  const list = own.length
    ? `This page’s own fonts are ${own.map((name) => `“${name}”`).join(', ')}.`
    : 'This page has no fonts of its own yet: upload_font adds one.';
  const missing = (name: string, where: string) =>
    problems.push(
      `${where} names “${name}”, which isn’t one of this page’s own fonts. ${list}`
    );
  for (const key of SECTION_FONT_KEYS) {
    const name = ownFontStackName(settings[key]);
    if (name && !own.includes(name)) missing(name, `“${key}”`);
  }
  const families = (value: unknown, depth = 0) => {
    if (depth > 6 || !value || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      for (const item of value) families(item, depth + 1);
      return;
    }
    for (const [key, item] of Object.entries(value)) {
      if (key === 'family') {
        const name = ownFontRefName(item);
        if (name && !own.includes(name)) missing(name, 'A text style’s font');
      } else families(item, depth + 1);
    }
  };
  families(settings);
  const marks = (value: unknown, depth = 0) => {
    if (depth > 6) return;
    const doc = richDoc(value);
    if (doc) {
      for (const font of new Set(richDocFonts(doc))) {
        const name = ownFontRefName(font);
        if (name) {
          if (!own.includes(name)) missing(name, 'A font on some words');
        } else if (!isFontRef(font)) {
          problems.push(
            `A font on some words is “${font.slice(0, 60)}”, which isn’t a font reference. Use "u:" and the name of one of the page’s own fonts (as "u:${own[0] ?? 'Inter Tight'}"), "g:" and a free font’s id, a device font’s id, "heading" or "text".`
          );
        }
      }
      return;
    }
    if (!value || typeof value !== 'object') return;
    for (const item of Object.values(value)) marks(item, depth + 1);
  };
  marks(settings);
  return problems;
}
