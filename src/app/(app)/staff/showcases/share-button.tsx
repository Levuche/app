'use client';

import { useActionState } from 'react';
import { buttonClasses } from '@/lib/button';
import { SHARE_HOURS } from '@/lib/showcase';
import { share, type Shared } from './actions';

/**
 * Share on a showcase's row: each press makes a new link that works for
 * SHARE_HOURS (or for good, on a permanent showcase), shown here once to
 * copy. Earlier links keep working until their own time ends.
 */
export function ShareButton({ siteId }: { siteId: string }) {
  const [shared, action, pending] = useActionState<Shared | null, FormData>(
    share,
    null
  );
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="siteId" value={siteId} />
      <button
        type="submit"
        disabled={pending}
        className={buttonClasses('primary', 'self-start whitespace-nowrap')}
      >
        {pending ? 'Making a link…' : 'Make a new link'}
      </button>
      <div role="status" className="flex max-w-80 flex-col gap-1 empty:hidden">
        {shared?.link ? (
          <>
            <input
              readOnly
              value={shared.link}
              aria-label="The new share link"
              onFocus={(event) => event.currentTarget.select()}
              data-share-link
              className="border-lv-field-border bg-lv-bg text-lv-text rounded-tile border-2 p-3 font-[inherit]"
            />
            {shared.permanent ? (
              <span className="text-small">
                Never ends while the showcase is permanent. Use it on
                levuche.com/showcases or anywhere public. It isn&apos;t shown
                again.
              </span>
            ) : (
              <span className="text-small">
                Works for {SHARE_HOURS} hours, until{' '}
                {new Date(shared.endsAt).toLocaleString('en-GB', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                  timeZone: 'UTC',
                })}{' '}
                UTC. Send it only by direct message to the account it was made
                for. It isn&apos;t shown again.
              </span>
            )}
          </>
        ) : shared?.error ? (
          <span className="font-semibold">{shared.error}</span>
        ) : null}
      </div>
    </form>
  );
}
