/*
 * A page's language, for code that can't load the whole design
 * (src/lib/design.ts reads @levuche/ui; the buy page's tests don't).
 */

/** A language tag a page can be in, as "hi" or "pt-BR" (#252). */
export const isLanguageTag = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length <= 35 &&
  /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(value);

/**
 * The language a page with this stored theme is drawn in: pageLanguage
 * (src/lib/design.ts) of its design.
 */
export const themeLanguage = (theme: Record<string, unknown>): string =>
  isLanguageTag(theme.language) ? theme.language : 'en';
