'use client';

import type { PageWords } from '@levuche/ui';
import { useEffect, useState } from 'react';
import { wordsForPage } from '@/lib/page-words';

/**
 * ui's built-in words in the language of a page drawn in the browser
 * (#1335): the editor and the small previews. Only the language the page is
 * in is downloaded, so a page shows English words for a moment first, and
 * keeps them if the download fails. Undefined for English.
 */
export function usePageLanguageWords(
  language: string | undefined
): PageWords | undefined {
  const [loaded, setLoaded] = useState<{
    language: string | undefined;
    words: PageWords | undefined;
  }>();
  useEffect(() => {
    let wanted = true;
    wordsForPage({ language }).then(
      (words) => {
        if (wanted) setLoaded({ language, words });
      },
      () => {}
    );
    return () => {
      wanted = false;
    };
  }, [language]);
  // Never the last language's words while the next one's load.
  return loaded?.language === language ? loaded?.words : undefined;
}
