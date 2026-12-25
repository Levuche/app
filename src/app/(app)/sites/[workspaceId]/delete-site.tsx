'use client';

import { useActionState } from 'react';
import { TrashIcon } from '@/components/app-icons';
import { Banner } from '@/components/app-ui/banner';
import { PressOnce } from '@/components/press-once';
import { buttonClasses } from '@/lib/button';
import { CONTACT_URL } from '@/lib/fonts';
import { siteAddress } from '@/lib/handle';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { deleteSite } from './actions';

const field =
  'min-h-app-control border-lv-line-strong bg-lv-surface text-lv-text w-full rounded-app-md border px-3 text-base focus-visible:border-lv-primary sm:text-app-body';

const WORDS = CREATOR_SELLING_WORDS.deletePage;

/**
 * In place of Delete on a page that sold: why it stays, and what to do
 * instead. `just` when the order came while the owner was deleting it.
 */
export function SoldPage({ just = false }: { just?: boolean }) {
  return (
    <div data-sold-page>
      <Banner title={just ? WORDS.justSold : WORDS.sold}>
        {just ? WORDS.justSoldNext : WORDS.soldNext}{' '}
        <a href={CONTACT_URL} className="underline">
          levuche.com/contact
        </a>
        .
      </Banner>
    </div>
  );
}

/**
 * Deleting the page (#26), for its owner, last under Settings → More: the
 * page's address has to be typed to confirm. Says what happens to visitors,
 * to the address and to a page that was bought before anything changes.
 */
export function DeleteSite({
  workspaceId,
  handle,
  paid,
  restoreDays,
}: {
  workspaceId: string;
  handle: string;
  paid: boolean;
  /** How long it can be brought back. */
  restoreDays: number;
}) {
  const address = siteAddress(handle);
  const [result, remove] = useActionState(deleteSite, null);
  if (result?.why === 'sold' || result?.why === 'just-sold')
    return <SoldPage just={result.why === 'just-sold'} />;
  return (
    <form
      action={remove}
      data-delete-site
      className="flex flex-col items-start gap-3"
    >
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <p className="m-0">
        Visitors see straight away that your page was removed. You can bring it
        back as it was for {restoreDays} days. After that, its sections,
        versions and pictures are removed for good and {address} is free for
        anyone to take.
      </p>
      {paid ? (
        <p className="m-0">
          Deleting doesn&apos;t refund what you paid for this page. Bring it
          back within {restoreDays} days and it&apos;s still bought.
        </p>
      ) : null}
      <label htmlFor="delete-confirm" className="font-semibold">
        Type {handle} to confirm
      </label>
      <input
        id="delete-confirm"
        name="confirm"
        required
        defaultValue={result?.typed}
        pattern={handle}
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
        className={`${field} max-w-sm`}
      />
      {result ? (
        <p role="alert" className="text-lv-danger m-0 font-semibold">
          {result.message}
        </p>
      ) : null}
      <PressOnce busy="Deleting…" className={buttonClasses('danger')}>
        <TrashIcon />
        {result?.why === 'busy' ? WORDS.tryAgain : 'Delete page'}
      </PressOnce>
    </form>
  );
}
