'use client';

import { useTracking } from '@buildbase/sdk/tracking';
import { useActionState, useEffect, useRef } from 'react';
import { useTrackOnce } from '@/hooks/use-track-event';
import { buttonClasses } from '@/lib/button';
import { quickCopy } from './actions';
import { ReferralFields } from './new-site-form';

/**
 * A quick copy of a permanent showcase (#1110): sent once as the screen
 * opens, so the visitor lands in the editor on their copy with no form to
 * fill. The button is there for a browser without script, or to try again
 * after a problem. A guest (#1108) who came this way is counted once
 * (`guest_started`), with no props.
 */
export function QuickCopyForm({
  token,
  name,
  guest,
  userId,
}: {
  token: string;
  name: string;
  guest: boolean;
  userId: string;
}) {
  const { track } = useTracking();
  const [state, action, pending] = useActionState(quickCopy, {});
  const form = useRef<HTMLFormElement>(null);
  const sent = useRef(false);
  useTrackOnce(
    guest ? 'guest_started' : undefined,
    undefined,
    guest ? `${userId}:guest_started` : null
  );
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    form.current?.requestSubmit();
  }, []);

  return (
    <form
      ref={form}
      action={action}
      data-quick-copy
      className="flex flex-col items-start gap-3"
      onSubmit={() => track('create_from_showcase')}
    >
      <input type="hidden" name="showcase" value={token} />
      <ReferralFields />
      <p className="m-0" role="status">
        {state.error ?? `Making your copy of ${name}…`}
      </p>
      <button
        type="submit"
        disabled={pending}
        className={buttonClasses('primary')}
      >
        {state.error ? 'Try again' : 'Make my page'}
      </button>
    </form>
  );
}
