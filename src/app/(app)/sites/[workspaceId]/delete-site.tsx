import { TrashIcon } from '@/components/app-icons';
import { PressOnce } from '@/components/press-once';
import { buttonClasses } from '@/lib/button';
import { RESTORE_DAYS } from '@/lib/db';
import { siteAddress } from '@/lib/handle';
import { deleteSite } from './actions';

const field =
  'min-h-app-control border-lv-line-strong bg-lv-surface text-lv-text w-full rounded-app-md border px-3 text-base focus-visible:border-lv-primary sm:text-app-body';

/**
 * Deleting the page (#26), for its owner, last under Settings → More: the
 * page's address has to be typed to confirm. Says what happens to visitors,
 * to the address and to a page that was bought before anything changes.
 */
export function DeleteSite({
  workspaceId,
  handle,
  paid,
}: {
  workspaceId: string;
  handle: string;
  paid: boolean;
}) {
  const address = siteAddress(handle);
  return (
    <form
      action={deleteSite}
      data-delete-site
      className="flex flex-col items-start gap-3"
    >
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <p className="m-0">
        Visitors see straight away that your page was removed. You can bring it
        back as it was for {RESTORE_DAYS} days. After that, its sections,
        versions and pictures are removed for good and {address} is free for
        anyone to take.
      </p>
      {paid ? (
        <p className="m-0">
          Deleting doesn&apos;t refund what you paid for this page. Bring it
          back within {RESTORE_DAYS} days and it&apos;s still bought.
        </p>
      ) : null}
      <label htmlFor="delete-confirm" className="font-semibold">
        Type {handle} to confirm
      </label>
      <input
        id="delete-confirm"
        name="confirm"
        required
        pattern={handle}
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
        className={`${field} max-w-sm`}
      />
      <PressOnce busy="Deleting…" className={buttonClasses('danger')}>
        <TrashIcon />
        Delete page
      </PressOnce>
    </form>
  );
}
