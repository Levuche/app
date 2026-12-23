import Link from 'next/link';
import { PlusIcon } from '@/components/app-icons';
import { PressOnce } from '@/components/press-once';
import { buttonClasses } from '@/lib/button';
import { canRestore, restoreUntil } from '@/lib/db';
import { siteAddress } from '@/lib/handle';
import { WHO_CAN } from '@/lib/permissions';
import type { CreatorSite } from '@/lib/sites';
import { restoreSite } from './actions';

const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', {
    dateStyle: 'long',
    timeZone: 'UTC',
  });

/**
 * Home for a deleted page (#26): when it goes for good, and a way
 * for its owner to bring it back as it was until then.
 */
export function DeletedSite({
  site,
  isOwner,
}: {
  site: CreatorSite;
  isOwner: boolean;
}) {
  const address = siteAddress(site.handle);
  const restorable = canRestore(site);
  const until = site.deletedAt ? restoreUntil(site.deletedAt) : null;
  return (
    <main
      data-deleted-site
      className="font-app max-w-app-form mx-auto flex w-full flex-1 flex-col gap-4 p-4 md:p-6"
    >
      <h1 className="font-app-display text-app-title m-0 break-words">
        {site.name} is deleted
      </h1>
      {restorable && until ? (
        <>
          <p className="text-app-body m-0">
            Visitors to {address} see that the page was removed. You can bring
            it back as it was until <time dateTime={until}>{day(until)}</time>.
            After that, it&apos;s removed for good and the address is freed.
          </p>
          {isOwner ? (
            <form action={restoreSite}>
              <input
                type="hidden"
                name="workspaceId"
                value={site.workspaceId}
              />
              <PressOnce
                busy="Bringing it back…"
                className={buttonClasses('primary')}
              >
                Bring it back
              </PressOnce>
            </form>
          ) : (
            <p className="text-lv-text-2 m-0">{WHO_CAN.delete}</p>
          )}
        </>
      ) : (
        <p className="text-app-body m-0">
          It&apos;s past the date it could be brought back, so it&apos;s being
          removed for good.
        </p>
      )}
      <Link href="/new" className={buttonClasses('quiet', '-ms-4 self-start')}>
        <PlusIcon />
        Make another page
      </Link>
    </main>
  );
}
