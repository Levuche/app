// The app's words for the person on this request. On the server only: it
// holds every pack, and a screen is sent the one it needs.
import { cookies } from 'next/headers';
import { cache } from 'react';
import { gu } from './gu.ts';
import { hi } from './hi.ts';
import {
  type AppLanguage,
  appLanguage,
  LANGUAGE_COOKIE,
  type Say,
  sayFrom,
  type Words,
} from './say.ts';

const PACKS: Record<Exclude<AppLanguage, 'en'>, Words> = { hi, gu };

/** A language's words; null for English, whose words are the keys. */
export const wordsOf = (language: AppLanguage | null): Words | null =>
  language && language !== 'en' ? PACKS[language] : null;

/** The language they chose or came with; null when nothing was ever asked. */
export const languageHere = cache(async (): Promise<AppLanguage | null> =>
  appLanguage((await cookies()).get(LANGUAGE_COOKIE)?.value)
);

/** `say` for a screen drawn on the server. */
export const sayHere = async (): Promise<Say> =>
  sayFrom(wordsOf(await languageHere()));
