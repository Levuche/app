'use client';

import { useActionState, useId } from 'react';
import { CopyAddress } from '@/components/copy-address';
import { FOREVER, SHARE_FOR } from '@/lib/showcase';
import { share, type Shared } from './actions';
import { ConfirmAction } from './confirm-action';

/** A share link's end, as the team reads it: a date and time in UTC. */
const until = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  });

/**
 * Share on a showcase's row. The working link that ends last is kept and
 * shown here with Copy (owner, 10 Dec 2026), so the team sends the same
 * link again rather than making one each time. Make a new link makes
 * another that works for SHARE_FOR (or for good, on a permanent
 * showcase); earlier links keep working until their own time ends.
 */
export function ShareButton({
  siteId,
  handle,
  permanent,
  current,
  older,
}: {
  siteId: string;
  handle: string;
  permanent: boolean;
  /** The working link that ends last, or null for none to copy. */
  current: { link: string; endsAt: string } | null;
  /** Working links made before they were kept, so they can't be shown. */
  older: boolean;
}) {
  const [shared, action, pending] = useActionState<Shared | null, FormData>(
    share,
    null
  );
  const formId = `share-${useId().replace(/:/g, '')}`;
  const shown = shared?.link
    ? { link: shared.link, endsAt: shared.endsAt, fresh: true }
    : current
      ? { ...current, fresh: false }
      : null;
  const forever = shown ? shown.endsAt >= FOREVER : false;
  return (
    // The sheet sits beside the form, not in it (a form can't hold the
    // sheet's own Close form); its fields join the form by `form=`.
    <div className="flex flex-col gap-2">
      <div
        role="status"
        className="flex max-w-80 flex-col gap-1"
        data-share-current={shown ? (shown.fresh ? 'new' : 'kept') : 'none'}
      >
        {shown ? (
          <>
            <input
              readOnly
              value={shown.link}
              aria-label={
                shown.fresh ? 'The new share link' : 'The current share link'
              }
              onFocus={(event) => event.currentTarget.select()}
              data-share-link
              className="border-lv-field-border bg-lv-bg text-lv-text rounded-tile border-2 p-3 font-[inherit]"
            />
            <CopyAddress address={shown.link} url={shown.link} />
            {forever ? (
              <span className="text-small">
                Never ends while the showcase is permanent. Use it on
                levuche.com/showcases or anywhere public.
              </span>
            ) : (
              <span className="text-small" data-share-ends={shown.endsAt}>
                Works until {until(shown.endsAt)} UTC. Send it only by direct
                message to the account it was made for.
              </span>
            )}
          </>
        ) : (
          <span className="text-small text-lv-text-2" data-share-none>
            {older
              ? 'Its working link was made before links were kept, so it can’t be shown. Make a new one to copy.'
              : 'No working link. Make one to send.'}
          </span>
        )}
        {shared?.error ? (
          <span className="font-semibold">{shared.error}</span>
        ) : null}
      </div>
      <form id={formId} action={action} hidden>
        <input type="hidden" name="siteId" value={siteId} />
      </form>
      <ConfirmAction
        label={
          pending ? 'Making a link…' : shown ? 'Make a new link' : 'Make a link'
        }
        look={shown ? 'outline' : 'primary'}
        title="Make a new share link?"
        phrase={handle}
        formId={formId}
        confirmLabel="Make a new link"
      >
        <p className="m-0">
          {permanent
            ? 'The link never ends while the showcase is permanent, so anyone who gets it can open the page.'
            : `The link works for ${SHARE_FOR}, or until the showcase ends if that’s sooner. Send it only by direct message to the account it was made for.`}
        </p>
        {shown && !forever ? (
          <p className="m-0">
            The link above still works until {until(shown.endsAt)} UTC, and
            keeps working.
          </p>
        ) : null}
      </ConfirmAction>
    </div>
  );
}
