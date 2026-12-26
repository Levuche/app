/*
 * Proving to Google that a page is its creator's, so they see in Google
 * Search Console what people search to find it. Google gives them a tag,
 * they paste it in Settings, and the live page's Home carries its code in a
 * tag of our own (sites/src/render.tsx). Google reads it again from time to
 * time, so it stays there until they remove it.
 *
 * Plain functions with no React, so the app and the tests run them.
 */

/** Where creators add their page. */
export const SEARCH_CONSOLE = 'https://search.google.com/search-console';

/** Google's code: letters, digits, hyphens and underscores. */
const CODE = /^[A-Za-z0-9_-]{20,100}$/;

/** What to say when what they pasted isn't Google's HTML tag. */
export const NOT_THE_TAG =
  'That isn’t Google’s HTML tag. In Search Console, open HTML tag, copy all of it and paste it here.';

/**
 * The code in what a creator pasted: the whole tag Google shows, or only
 * the code in it. Null for anything else, such as the DNS record's text,
 * the HTML file's name or another service's tag. Only the code is ever
 * kept, never the pasted words.
 */
export function searchConsoleCode(pasted: unknown): string | null {
  if (typeof pasted !== 'string' || pasted.length > 1000) return null;
  // A phone's keyboard can turn a pasted tag's quotes into curly ones.
  const text = pasted.replace(/[“”„]/g, '"').replace(/[‘’]/g, "'").trim();
  if (!text.includes('<')) return CODE.test(text) ? text : null;
  const tag = /<meta\s[^<>]*>/i.exec(text)?.[0];
  if (!tag || !/\sname=(["'])google-site-verification\1/i.test(tag))
    return null;
  const code = /\scontent=(["'])([^"']*)\1/i.exec(tag)?.[2].trim() ?? '';
  return CODE.test(code) ? code : null;
}
