'use client';

import { useEffect } from 'react';
import { Button, EmptyState } from '@/components/app-ui';
import { PageShell } from '@/components/page-shell';
import { reportError } from '@/lib/new-relic';

/**
 * Shown when a page outside the app shell fails. The details go to the
 * logs and New Relic, not the screen. Inside the shell, AppError keeps
 * the menu instead.
 */
export default function ErrorPage({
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
    <PageShell>
      <EmptyState
        kind="error"
        title="Something went wrong"
        headingLevel={1}
        className="bg-lv-surface border-lv-line rounded-app-lg border"
        actions={<Button onClick={reset}>Try again</Button>}
      >
        <p className="m-0">
          Please try again. If it keeps happening, tell us at
          levuche.com/contact
          {error.digest ? ` and mention code ${error.digest}` : ''}.
        </p>
      </EmptyState>
    </PageShell>
  );
}
