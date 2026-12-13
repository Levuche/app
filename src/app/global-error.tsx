'use client';

import { useEffect } from 'react';
import { NewRelicBrowser } from '@/components/new-relic-browser';
import { reportError } from '@/lib/new-relic';
import './globals.css';

/**
 * Shown when the root layout itself fails, in place of it, so it brings its
 * own page and New Relic's agent. The details go to the logs and New Relic,
 * not the screen.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
    reportError(error, 'root');
  }, [error]);

  return (
    <html lang="en">
      <body className="bg-lv-canvas text-lv-text font-app antialiased">
        <main className="mx-auto flex max-w-xl flex-col gap-4 px-4 py-16">
          <h1 className="font-app-display text-app-title m-0">
            Something went wrong
          </h1>
          <p className="text-lv-text-2 m-0">
            Please try again. If it keeps happening, tell us at
            levuche.com/contact
            {error.digest ? ` and mention code ${error.digest}` : ''}.
          </p>
          <p className="m-0">
            <button
              type="button"
              onClick={reset}
              className="bg-lv-primary text-lv-on-primary h-app-control-lg rounded-app-md text-app-body px-4 font-semibold"
            >
              Try again
            </button>
          </p>
        </main>
        <NewRelicBrowser />
      </body>
    </html>
  );
}
