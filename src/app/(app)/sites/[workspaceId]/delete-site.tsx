import { TrashIcon } from '@/components/app-icons';
import { buttonClasses } from '@/lib/button';
import { RESTORE_DAYS } from '@/lib/db';
import { siteAddress } from '@/lib/handle';
import { deleteSite } from './actions';

const field =
  'min-h-control border-lv-field-border bg-lv-card text-lv-text w-full rounded-tile border-2 px-3 text-base focus-visible:border-lv-primary sm:text-body';

/**
 * Deleting the page (#26), for its admins, last under Settings → More: the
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
      <button type="submit" className={buttonClasses('danger')}>
        <TrashIcon />
        Delete page
      </button>
    </form>
  );
}
