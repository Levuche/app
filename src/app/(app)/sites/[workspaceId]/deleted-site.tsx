import Link from 'next/link';
import { PlusIcon } from '@/components/app-icons';
import { buttonClasses } from '@/lib/button';
import { canRestore, restoreUntil } from '@/lib/db';
import { siteAddress } from '@/lib/handle';
import type { CreatorSite } from '@/lib/sites';
import { restoreSite } from './actions';

const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', {
    dateStyle: 'long',
    timeZone: 'UTC',
  });

/**
 * The overview of a deleted site (#26): when it goes for good, and a way
 * for its admins to bring it back as it was until then.
 */
export function DeletedSite({
  site,
  isAdmin,
}: {
  site: CreatorSite;
  isAdmin: boolean;
}) {
  const address = siteAddress(site.handle);
  const restorable = canRestore(site);
  const until = site.deletedAt ? restoreUntil(site.deletedAt) : null;
  return (
    <main
      data-deleted-site
      className="px-gutter max-w-form py-page mx-auto flex w-full flex-1 flex-col gap-5"
    >
      <h1 className="text-title m-0 break-words">{site.name} is deleted</h1>
      {restorable && until ? (
        <>
          <p className="text-lead m-0">
            Visitors to {address} see that the page was removed. You can bring
            it back as it was until <time dateTime={until}>{day(until)}</time>.
            After that, it&apos;s removed for good and the address is freed.
          </p>
          {isAdmin ? (
            <form action={restoreSite}>
              <input
                type="hidden"
                name="workspaceId"
                value={site.workspaceId}
              />
              <button type="submit" className={buttonClasses('primary')}>
                Bring it back
              </button>
            </form>
          ) : (
            <p className="text-lv-text-2 m-0">
              Only the site&apos;s admins can bring it back.
            </p>
          )}
        </>
      ) : (
        <p className="text-lead m-0">
          It&apos;s past the date it could be brought back, so it&apos;s being
          removed for good.
        </p>
      )}
      <Link href="/new" className={buttonClasses('quiet', '-ms-4 self-start')}>
        <PlusIcon />
        Make another site
      </Link>
    </main>
  );
}
