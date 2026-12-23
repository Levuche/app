import { loadPageWords, pageWordsLanguage, type PageWords } from '@levuche/ui';

/**
 * ui's built-in words in a page's language (#1335), for CreatorPage's
 * `words`: await it before drawing a page on the server or in the sites
 * Worker (the editor uses usePageLanguageWords). Undefined for English and
 * for a language ui has no words for, so those pages draw as they did.
 */
export async function wordsForPage(theme?: {
  language?: string;
}): Promise<PageWords | undefined> {
  if (pageWordsLanguage(theme?.language) === 'en') return undefined;
  return loadPageWords(theme?.language);
}
