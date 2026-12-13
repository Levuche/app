'use client';

import { useActionState, useId } from 'react';
import { CopyAddress } from '@/components/copy-address';
import { share, type Shared } from './actions';
import { ConfirmAction } from './confirm-action';

/**
 * Share on a showcase's row. Its working link is kept and shown here with
 * Copy (owner, 10 Dec 2026), so the team sends the same link again rather
 * than making one each time. Links don't end, so Make a new link turns the
 * older one off; Turn off links (on the row) stops it with no new one.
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
  /** The newest working link, or null for none to copy. */
  current: { link: string } | null;
  /** Working links made before they were kept, so they can't be shown. */
  older: boolean;
}) {
  const [shared, action, pending] = useActionState<Shared | null, FormData>(
    share,
    null
  );
  const formId = `share-${useId().replace(/:/g, '')}`;
  const shown = shared?.link
    ? { link: shared.link, fresh: true }
    : current
      ? { ...current, fresh: false }
      : null;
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
              className="border-lv-line-strong bg-lv-surface text-lv-text rounded-app-md h-app-control text-app-small w-full min-w-0 border px-3 font-[inherit]"
            />
            <CopyAddress address={shown.link} url={shown.link} />
            {permanent ? (
              <span className="text-app-small">
                Doesn’t end. The showcase is permanent, so use it on
                levuche.com/showcases or anywhere public.
              </span>
            ) : (
              <span className="text-app-small" data-share-ends="never">
                Doesn’t end: it works until you turn it off or make a new one.
                Send it only by direct message to the account it was made for.
              </span>
            )}
          </>
        ) : (
          <span className="text-app-small text-lv-text-2" data-share-none>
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
            ? 'The link doesn’t end, and the showcase is permanent, so anyone who gets it can open the page.'
            : 'The link doesn’t end. Send it only by direct message to the account it was made for.'}
        </p>
        {shown || older ? (
          <p className="m-0 font-semibold">
            {permanent
              ? 'The link it has now stops working, including on levuche.com/showcases.'
              : 'The link it has now stops working, so anyone you sent it to will need the new one.'}
          </p>
        ) : null}
      </ConfirmAction>
    </div>
  );
}
