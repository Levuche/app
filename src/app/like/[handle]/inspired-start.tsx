'use client';

import { useSaaSAuth } from '@buildbase/sdk/react';
import { useTracking } from '@buildbase/sdk/tracking';
import { useId, useState } from 'react';
import { keepSignInReturn } from '@/components/sign-in';
import { buttonClasses } from '@/lib/button';
import { newPageAddress } from '@/lib/inspired';

const field =
  'min-h-app-control border-lv-line-strong bg-lv-surface text-lv-text w-full rounded-app-md border px-3 text-base focus-visible:border-lv-primary sm:text-app-body';

/**
 * The public screen's form (#8): the page's name, then sign-in (which makes
 * the account for someone new), coming back to Make a page with the name,
 * the source page and the link's campaign tags kept. Without a script it's a
 * plain form that comes back here with the name filled in.
 */
export function InspiredStart({
  like,
  name: typed = '',
}: {
  like: string | null;
  name?: string;
}) {
  const auth = useSaaSAuth();
  const { track } = useTracking();
  const id = useId();
  const [busy, setBusy] = useState(false);

  const start = (name: string, withLook: boolean) => {
    // The page it came from is a public address; nothing about the visitor.
    track(withLook ? 'start_from_page' : 'start_fresh_from_page');
    setBusy(true);
    const back = newPageAddress(window.location.search, {
      name,
      like,
      fresh: !withLook,
    });
    keepSignInReturn(back);
    void auth.signIn(back);
  };

  return (
    <form
      method="get"
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const name = new FormData(event.currentTarget).get('name');
        start(String(name ?? '').trim(), true);
      }}
    >
      {like && <input type="hidden" name="like" value={like} />}
      <label htmlFor={`${id}-name`} className="font-semibold">
        Your page&apos;s name
      </label>
      <input
        id={`${id}-name`}
        name="name"
        maxLength={60}
        autoComplete="name"
        placeholder="Your name or brand"
        defaultValue={typed}
        className={field}
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="submit"
          data-inspired-start
          disabled={busy || auth.isLoading}
          aria-busy={busy || undefined}
          className={buttonClasses('primary', 'max-sm:w-full')}
        >
          {busy
            ? 'Signing in…'
            : like
              ? 'Start with this look'
              : 'Make my page'}
        </button>
        {like && (
          <button
            type="button"
            data-inspired-fresh
            disabled={busy || auth.isLoading}
            onClick={(event) => {
              const form = event.currentTarget.form;
              const name = form ? new FormData(form).get('name') : '';
              start(String(name ?? '').trim(), false);
            }}
            className="text-lv-link cursor-pointer font-semibold underline-offset-4 hover:underline"
          >
            Start fresh instead
          </button>
        )}
      </div>
      <p className="text-lv-text-2 text-app-small m-0">
        Signing in makes your free account. Nothing goes live until you publish.
      </p>
    </form>
  );
}
