import { ArrowDownIcon, TrashIcon } from '@/components/app-icons';
import { buttonClasses } from '@/lib/button';
import { RESTORE_DAYS } from '@/lib/db';
import { siteAddress } from '@/lib/handle';
import { deleteSite } from './actions';

const field =
  'min-h-control border-lv-field-border bg-lv-card text-lv-text w-full rounded-tile border-2 px-3 text-base focus-visible:border-lv-primary sm:text-body';

/**
 * Deleting a site (#26), for its admins: closed until opened, and the site's
 * handle has to be typed to confirm. Says what happens to visitors, to the
 * address and to a page that was bought before anything changes.
 */
export function DeleteSite({
  workspaceId,
  handle,
  paid,
  className,
}: {
  workspaceId: string;
  handle: string;
  paid: boolean;
  className: string;
}) {
  const address = siteAddress(handle);
  return (
    <details data-delete-site className={`group/delete ${className}`}>
      <summary className="hover:text-lv-danger text-lead flex cursor-pointer list-none items-center justify-between gap-2 font-semibold transition-colors [&::-webkit-details-marker]:hidden">
        Delete this site
        <ArrowDownIcon className="transition-transform group-open/delete:rotate-180 motion-reduce:transition-none" />
      </summary>
      <form action={deleteSite} className="flex flex-col gap-3">
        <input type="hidden" name="workspaceId" value={workspaceId} />
        <p className="text-lv-text-2 m-0">
          Visitors see straight away that your page was removed. You can bring
          it back as it was for {RESTORE_DAYS} days. After that, its pages,
          versions and pictures are removed for good and {address} is free for
          anyone to take.
        </p>
        {paid ? (
          <p className="text-lv-text-2 m-0">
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
          className={field}
        />
        <button type="submit" className={buttonClasses('danger', 'self-start')}>
          <TrashIcon />
          Delete site
        </button>
      </form>
    </details>
  );
}
