'use client';

import {
  createContext,
  Fragment,
  type ReactNode,
  useContext,
  useMemo,
} from 'react';
import {
  type AppLanguage,
  partsOf,
  type Say,
  sayFrom,
  type Words,
} from '@/lib/app-words/say';

type Spoken = { language: AppLanguage | null; say: Say };

const Speaking = createContext<Spoken>({ language: null, say: sayFrom(null) });

/**
 * Gives the screens in it the app's words in one language (app-words/say.ts):
 * the pack comes from the server, so the browser holds one, or none for
 * English.
 */
export function AppWords({
  language,
  words,
  children,
}: {
  language: AppLanguage | null;
  words: Words | null;
  children: ReactNode;
}) {
  const spoken = useMemo(
    () => ({ language, say: sayFrom(words) }),
    [language, words]
  );
  return <Speaking.Provider value={spoken}>{children}</Speaking.Provider>;
}

/** `say('Saved')`: the words in the person's language. */
export const useSay = (): Say => useContext(Speaking).say;

/** The language chosen, or null when they were never asked. */
export const useAppLanguage = () => useContext(Speaking).language;

/** A sentence with links in it: `{terms}` in the words is `slots.terms`. */
export function Sentence({
  text,
  slots,
}: {
  text: string;
  slots: Readonly<Record<string, ReactNode>>;
}) {
  return partsOf(text).map((part, at) => (
    <Fragment key={at}>{part.slot ? slots[part.text] : part.text}</Fragment>
  ));
}
