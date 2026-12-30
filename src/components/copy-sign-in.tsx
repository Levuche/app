'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { AccountTermsNote } from '@/components/account-terms-note';
import { SignInButton } from '@/components/sign-in';
import { appLanguage, keepLanguage, sayAtStart } from '@/lib/app-words/say';
import { keepMadePage } from '@/lib/home-start-tab';
import {
  cameToCopy,
  COPY_WORDS,
  MADE_WORDS,
  wantsMade,
} from '@/lib/quick-copy';

/** The words of the link back to levuche.com, in the language they came in. */
export function GoToSite({ host }: { host: string }) {
  const language = appLanguage(useSearchParams().get('lang'));
  return sayAtStart(language)('Go to {site}', { site: host });
}

/**
 * The sign-in screen for someone who pressed "Make a page like this" on an
 * example, often from an ad: it says what they get and starts them as a
 * guest in one press (#1108), with signing in beside it. Anyone else sees
 * `children`, the usual screen. Read in the browser and on the server from
 * the address, which unauthorized.tsx isn't given. A page they made on
 * levuche.com is kept in this tab first, for when they come back signed in.
 */
export function CopySignIn({ children }: { children: ReactNode }) {
  const path = usePathname();
  const search = useSearchParams();
  const made = wantsMade(search.get('made'));
  useEffect(() => {
    if (made) keepMadePage();
  }, [made]);
  // The language of the page they came from (`&lang=hi`), kept for the
  // editor they go on to.
  const language = appLanguage(search.get('lang'));
  useEffect(() => {
    if (language) keepLanguage(language);
  }, [language]);
  if (!cameToCopy(path, search)) return children;
  const words = made ? MADE_WORDS : COPY_WORDS;
  const say = sayAtStart(language);
  return (
    <div lang={language ?? undefined} className="contents">
      <h1 className="font-app-display text-app-title text-lv-text m-0 font-semibold">
        {say(words.title)}
      </h1>
      <p className="text-lv-text-2 m-0" data-copy-sign-in>
        {say(words.body)}
      </p>
      <p className="text-lv-text-2 m-0">{say(words.pay)}</p>
      <SignInButton
        guest
        paired
        label={say(words.start)}
        busyLabel={say(words.starting)}
      />
      <AccountTermsNote say={say} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="text-lv-text-2 m-0">{say(words.account)}</p>
        <SignInButton
          paired
          look="secondary"
          label={say('Sign in')}
          busyLabel={say('Signing in…')}
        />
      </div>
    </div>
  );
}
