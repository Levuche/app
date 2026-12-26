'use client';

import { useActionState, useId } from 'react';
import { ExternalIcon } from '@/components/app-icons';
import { CopyAddress } from '@/components/copy-address';
import { buttonClasses } from '@/lib/button';
import { SEARCH_CONSOLE } from '@/lib/search-console';
import { saveSearchConsole } from './actions';

const control =
  'min-h-app-control border-lv-line-strong bg-lv-surface text-lv-text hover:border-lv-link w-full rounded-app-md border px-3 text-base transition-colors focus-visible:border-lv-primary motion-reduce:transition-none sm:text-app-body';

/**
 * Google Search Console's code, in Settings > More > Your
 * searches on Google: the
 * steps to get it, a box to paste it in, and, once it's on the page, a way
 * to take it off. For the owner and admins (`verifySearch`; the server
 * checks again). It changes the live page at once.
 */
export function SearchConsoleSetting({
  workspaceId,
  address,
  live,
  code,
  hidden,
}: {
  workspaceId: string;
  /** The page's main address, on its own domain when that's live. */
  address: string;
  live: boolean;
  code: string | null;
  /** Hidden from search: Google keeps no searches for it. */
  hidden: boolean;
}) {
  const id = useId();
  const [saved, save, saving] = useActionState(saveSearchConsole, null);
  const status = (
    <p
      id={`${id}-status`}
      role="status"
      data-search-console-status
      className={`text-app-small m-0 empty:hidden ${saved?.ok === false ? 'text-lv-danger' : ''}`}
    >
      {saved?.message ?? ''}
    </p>
  );

  if (code)
    return (
      <form action={save} className="flex flex-col gap-3">
        <input type="hidden" name="workspaceId" value={workspaceId} />
        <input type="hidden" name="remove" value="true" />
        <p data-search-console-state className="m-0">
          Google’s code is on your page. Leave it there: Google checks it again
          from time to time, and you lose your searches without it.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <a
            href={SEARCH_CONSOLE}
            target="_blank"
            rel="noopener"
            className={buttonClasses('outline')}
          >
            Open Search Console
            <ExternalIcon />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
          <button
            type="submit"
            disabled={saving}
            aria-busy={saving || undefined}
            className={buttonClasses('outline')}
          >
            {saving ? 'Taking it off…' : 'Take the code off'}
          </button>
          {status}
        </div>
      </form>
    );

  return (
    <form action={save} className="flex flex-col gap-3">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <p data-search-console-state className="m-0">
        See what people type into Google to find your page, and how often it
        shows. It’s in Search Console, Google’s own free tool.
      </p>
      {!live ? (
        <p className="m-0 font-semibold">
          Publish your page first: Google looks for its code on your live page.
        </p>
      ) : hidden ? (
        <p className="m-0 font-semibold">
          Your page is hidden from search, so Google has nothing to show you
          until you choose Show in search above.
        </p>
      ) : null}
      <ol className="m-0 flex list-decimal flex-col gap-2 ps-5">
        <li>
          Open{' '}
          <a
            href={SEARCH_CONSOLE}
            target="_blank"
            rel="noopener"
            className="text-lv-link underline underline-offset-4"
          >
            Search Console
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
          , choose <strong>URL prefix</strong> and type your page’s address.
          <span className="mt-2 flex flex-wrap items-center gap-3">
            <code data-search-console-address className="break-all">
              {`https://${address}/`}
            </code>
            <CopyAddress
              address={address}
              url={`https://${address}/`}
              label="Copy address"
            />
          </span>
        </li>
        <li>
          Open <strong>HTML tag</strong> and copy the tag it shows.
        </li>
        <li>
          Paste it here and save, then go back and choose{' '}
          <strong>Verify</strong>.
        </li>
      </ol>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-code`} className="font-semibold">
          Google’s HTML tag
        </label>
        <input
          id={`${id}-code`}
          name="code"
          type="text"
          required
          maxLength={1000}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder='<meta name="google-site-verification" …'
          aria-describedby={saved?.ok === false ? `${id}-status` : undefined}
          aria-invalid={saved?.ok === false || undefined}
          className={control}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={saving}
          aria-busy={saving || undefined}
          className={buttonClasses('outline')}
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
        {status}
      </div>
    </form>
  );
}
