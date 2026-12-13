'use client';

import { useEffect } from 'react';
import { Button, ButtonLink, ScreenState } from '@/components/app-ui';
import { reportError } from '@/lib/new-relic';

/**
 * A screen that failed (app#842). Inside the app shell the frame stays,
 * so the menu still works, and the screen gives one Try again and the
 * code to mention to support. The details go to the logs and New Relic,
 * not the screen. The words are the ones the app has always used.
 */
export function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
    reportError(error, 'page');
  }, [error]);

  return (
    <ScreenState
      kind="error"
      title="Something went wrong"
      actions={
        <>
          <Button onClick={reset}>Try again</Button>
          <ButtonLink href="/" look="ghost">
            Your pages
          </ButtonLink>
        </>
      }
    >
      <p className="m-0">
        Please try again. If it keeps happening, tell us at levuche.com/contact
        {error.digest ? ` and mention code ${error.digest}` : ''}.
      </p>
    </ScreenState>
  );
}
