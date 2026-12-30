'use client';

import { useTracking } from '@buildbase/sdk/tracking';
import { useActionState, useEffect, useRef } from 'react';
import { useSay } from '@/components/app-words';
import { useTrackOnce } from '@/hooks/use-track-event';
import { buttonClasses } from '@/lib/button';
import { madePage, markMadePage } from '@/lib/home-start-tab';
import { quickCopy } from './actions';
import { ReferralFields } from './new-site-form';

/**
 * A quick copy of a permanent showcase (#1110): sent once as the screen
 * opens, so the visitor lands in the editor on their copy with no form to
 * fill. The button is there for a browser without script, or to try again
 * after a problem. A guest (#1108) who came this way is counted once
 * (`guest_started`), with no props.
 *
 * With `made`, they made the page on levuche.com: it is in this browser, not
 * in the address the server saw, so it goes along with the form. The same
 * page a second time (Back, or another press) opens the one already made.
 */
export function QuickCopyForm({
  token,
  name,
  made = false,
  language,
  guest,
  userId,
}: {
  /** The example to copy; none for a page made on levuche.com without one. */
  token?: string;
  name: string;
  made?: boolean;
  /** The language they came in, for the editor to keep (app-words). */
  language?: string;
  guest: boolean;
  userId: string;
}) {
  const { track } = useTracking();
  const say = useSay();
  const [state, action, pending] = useActionState(quickCopy, {});
  const form = useRef<HTMLFormElement>(null);
  const page = useRef<HTMLInputElement>(null);
  const again = useRef<HTMLInputElement>(null);
  const sent = useRef(false);
  useTrackOnce(
    guest ? 'guest_started' : undefined,
    undefined,
    guest ? `${userId}:guest_started` : null
  );
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    const kept = made ? madePage() : null;
    if (kept && page.current && again.current) {
      page.current.value = kept.made;
      if (kept.sent) again.current.value = '1';
      markMadePage(true);
    }
    form.current?.requestSubmit();
  }, [made]);
  // It wasn't made after all, so a reload may try again.
  useEffect(() => {
    if (state.error && page.current?.value) markMadePage(false);
  }, [state]);

  return (
    <form
      ref={form}
      action={action}
      data-quick-copy
      className="flex flex-col items-start gap-3"
      onSubmit={() => track('create_from_showcase')}
    >
      {token ? <input type="hidden" name="showcase" value={token} /> : null}
      {made ? (
        <>
          <input ref={page} type="hidden" name="made" defaultValue="" />
          <input ref={again} type="hidden" name="again" defaultValue="" />
        </>
      ) : null}
      {language ? <input type="hidden" name="lang" value={language} /> : null}
      <ReferralFields />
      <p className="m-0" role="status">
        {state.error
          ? say(state.error)
          : made
            ? say('Making your page…')
            : say('Making your copy of {name}…', { name })}
      </p>
      <button
        type="submit"
        disabled={pending}
        className={buttonClasses('primary')}
      >
        {say(state.error ? 'Try again' : 'Make my page')}
      </button>
    </form>
  );
}
