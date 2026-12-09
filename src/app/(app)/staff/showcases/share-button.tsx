'use client';

import { useActionState, useId } from 'react';
import { SHARE_HOURS } from '@/lib/showcase';
import { share, type Shared } from './actions';
import { ConfirmAction } from './confirm-action';

/**
 * Share on a showcase's row: each press makes a new link that works for
 * SHARE_HOURS (or for good, on a permanent showcase), shown here once to
 * copy. Earlier links keep working until their own time ends.
 */
export function ShareButton({
  siteId,
  handle,
  permanent,
}: {
  siteId: string;
  handle: string;
  permanent: boolean;
}) {
  const [shared, action, pending] = useActionState<Shared | null, FormData>(
    share,
    null
  );
  const formId = `share-${useId().replace(/:/g, '')}`;
  return (
    // The sheet sits beside the form, not in it (a form can't hold the
    // sheet's own Close form); its fields join the form by `form=`.
    <div className="flex flex-col gap-2">
      <form id={formId} action={action} hidden>
        <input type="hidden" name="siteId" value={siteId} />
      </form>
      <ConfirmAction
        label={pending ? 'Making a link…' : 'Make a new link'}
        look="primary"
        title="Make a new share link?"
        phrase={handle}
        formId={formId}
        confirmLabel="Make a new link"
      >
        <p className="m-0">
          {permanent
            ? 'The link never ends while the showcase is permanent, so anyone who gets it can open the page.'
            : `The link works for ${SHARE_HOURS} hours. Send it only by direct message to the account it was made for.`}
        </p>
      </ConfirmAction>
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
    </div>
  );
}
