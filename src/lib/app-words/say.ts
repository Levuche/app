/*
 * The app's own words in the language someone started in (30 Dec 2026).
 *
 * The English words stay where they are drawn and are the key: `say('Save')`
 * gives them in the person's language, or in English when a pack has none.
 * So a screen that isn't in a pack yet reads as it always did, and nothing
 * can be left blank. This file holds no pack, so the browser can import it:
 * the server sends the one pack a person needs (app-words.tsx).
 *
 * The language is asked for by the address they came with (`&lang=hi`, from
 * levuche.com/india/hi) and kept in a cookie, which the switch in the menu
 * changes. It is the language of the app's buttons, not of their page: a
 * page keeps its own language, under Design.
 */
import { START } from './start.ts';

/** The languages, each by its own name. English is every key. */
export const APP_LANGUAGES = {
  en: 'English',
  hi: 'हिन्दी',
  gu: 'ગુજરાતી',
  mr: 'मराठी',
  bn: 'বাংলা',
  ta: 'தமிழ்',
} as const;
export type AppLanguage = keyof typeof APP_LANGUAGES;

/** Where the choice is kept, on this device. */
export const LANGUAGE_COOKIE = 'lv-app-language';

export type Words = Readonly<Record<string, string>>;
export type Values = Readonly<Record<string, string | number>>;
export type Say = (text: string, values?: Values) => string;

/** One of ours, or null for none asked and for anything else. */
export const appLanguage = (value: unknown): AppLanguage | null =>
  typeof value === 'string' && Object.hasOwn(APP_LANGUAGES, value)
    ? (value as AppLanguage)
    : null;

/** `{name}` in the words, filled in. One with no value stays as written. */
export const fillIn = (text: string, values: Values = {}): string =>
  text.replace(/\{(\w+)\}/g, (whole, name: string) =>
    Object.hasOwn(values, name) ? String(values[name]) : whole
  );

/** Says things from one pack; with none, in English. */
export const sayFrom =
  (words: Words | null): Say =>
  (text, values) =>
    fillIn(words && Object.hasOwn(words, text) ? words[text] : text, values);

/** A price as `priceWords` says it ("₹900, paid once"), in the language. */
export const sayPrice = (price: string, say: Say) =>
  price.endsWith(', paid once')
    ? say('{price}, paid once', {
        price: price.slice(0, -', paid once'.length),
      })
    : price;

/** The first screen's words, before a pack can be sent. */
export const sayAtStart = (language: AppLanguage | null): Say =>
  sayFrom(language && language !== 'en' ? START[language] : null);

/** Keeps the choice for a year on this device. In the browser only. */
export function keepLanguage(language: AppLanguage) {
  document.cookie = `${LANGUAGE_COOKIE}=${language}; path=/; max-age=31536000; samesite=lax`;
}

/** The words around `{name}` marks, for a sentence with a link in it. */
export const partsOf = (text: string): { text: string; slot: boolean }[] =>
  text
    .split(/(\{\w+\})/)
    .filter(Boolean)
    .map((part) =>
      /^\{\w+\}$/.test(part)
        ? { text: part.slice(1, -1), slot: true }
        : { text: part, slot: false }
    );
