import { ScreenHeader } from '@/components/app-ui/screen-header';
import Link from 'next/link';
import { LocalTime } from '@/components/local-time';
import { redirect } from 'next/navigation';
import {
  ExternalIcon,
  EyeIcon,
  PencilIcon,
  PlusIcon,
} from '@/components/app-icons';
import { Avatar } from '@/components/app-ui/list-row';
import { chipToneClasses } from '@/lib/app-ui';
import { cn } from '@levuche/kit';
import { GuideLink } from '@/components/guide-link';
import {
  InvitationsWaiting,
  NoPagesYet,
} from '@/components/invitations-waiting';
import { buttonClasses } from '@/lib/button';
import { hasDraftChanges } from '@/lib/db';
import { siteAddress } from '@/lib/handle';
import { SITE_STATUS } from '@/lib/site-status';
import { roleName } from '@/lib/permissions';
import { requireUser } from '@/lib/buildbase';
import { finishPaidClaims } from '@/lib/claims';
import { pendingClaim } from '@/lib/pending-claim';
import { hasInvitationsWaiting, listSites } from '@/lib/sites';
import { WaitingCount } from '@/components/waiting-requests';
import { countsByPage, waitingRequests } from '@/lib/waiting-requests';
import { ownVisitHref } from '@/lib/visit-marks';

const badge =
  'inline-flex h-[22px] items-center gap-1.5 rounded-full px-2 text-app-small font-medium whitespace-nowrap';

/**
 * Where signing in lands: someone claiming a showcase goes back to the
 * claim, a new creator goes on to make a site, and someone
 * with one site goes straight to it. With more, each site's card (#25) says
 * whether it's up, which version visitors see and whether there are changes
 * they don't see yet, with its live link and a way into the editor. Deleted
 * sites are listed until they go for good (#26), so they can be brought
 * back from their own Home.
 *
 * Invitations come first (#435): someone with no pages sees the ones
 * waiting for them before making their own, and Your pages lists them
 * above the cards. An invitation link (`?bb=action:invite,…`) stays on this
 * screen, so Buildbase's invitation screen opens over it.
 */
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ bb?: string | string[] }>;
}) {
  const bb = (await searchParams).bb;
  const joining = [bb].flat().some((one) => one?.includes('invite'));
  // A showcase they paid for and left before it opened (#566) becomes
  // theirs now.
  const claimed = await finishPaidClaims((await requireUser()).id);
  if (claimed) redirect(`/sites/${claimed}/publish?done=claimed`);
  // A showcase they pressed Claim on before signing in or signing up comes
  // before anything else, even making a first page: Buildbase can bring
  // them back here rather than to /claim. "Not now" there lets it go.
  if (await pendingClaim()) redirect('/claim');
  const sites = await listSites();
  if (sites.length === 0) {
    // Decided here, not in the browser, which would know only after its
    // own ask of Buildbase came back.
    const waiting = await hasInvitationsWaiting();
    if (!waiting && !joining) redirect('/new');
    return (
      <main className="font-app max-w-app-content mx-auto flex w-full flex-1 flex-col gap-5 p-4 md:p-6">
        <NoPagesYet waiting={waiting} />
      </main>
    );
  }
  if (sites.length === 1 && !joining)
    redirect(`/sites/${sites[0].workspaceId}`);
  // Agents' requests that wait on them, counted on each page's card (#786).
  const waiting = countsByPage(
    await waitingRequests(
      sites.map((site) => ({
        workspaceId: site.workspaceId,
        seat: { isOwner: site.isOwner, canSell: site.canSell },
      }))
    )
  );

  return (
    <main className="font-app max-w-app-content mx-auto flex w-full flex-1 flex-col gap-5 p-4 md:p-6">
      <ScreenHeader
        title="Your pages"
        actions={
          <>
            <GuideLink guide="sites" />
            <Link href="/new" className={buttonClasses('primary')}>
              <PlusIcon />
              Make another page
            </Link>
          </>
        }
      />
      <InvitationsWaiting />
      <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-2 xl:grid-cols-3">
        {sites.map((site) => {
          const home = `/sites/${site.workspaceId}`;
          const address = siteAddress(site.handle);
          const deleted = site.status === 'deleted';
          const live = site.status === 'live';
          const changes =
            site.liveVersion !== null && !deleted && hasDraftChanges(site);
          return (
            <li
              key={site.workspaceId}
              data-site-card={site.workspaceId}
              className="bg-lv-surface border-lv-line rounded-app-lg flex flex-col gap-2 border p-4"
            >
              <div className="flex items-start gap-3">
                <Avatar name={site.name} square large />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <h2 className="text-app-body-strong m-0 font-semibold break-words">
                    <Link
                      href={home}
                      className="text-lv-text underline-offset-4 hover:underline"
                    >
                      {site.name}
                    </Link>
                  </h2>
                  <p className="text-app-small m-0 break-all">
                    {live ? (
                      <a
                        href={ownVisitHref(address)}
                        target="_blank"
                        rel="noopener"
                        className="text-lv-link inline-flex items-center gap-1 underline-offset-4 hover:underline"
                      >
                        {address}
                        <ExternalIcon />
                        <span className="sr-only">(opens in a new tab)</span>
                      </a>
                    ) : (
                      <span className="text-lv-text-2">{address}</span>
                    )}
                  </p>
                </div>
                <p className="m-0 flex shrink-0 flex-col items-end gap-1">
                  <span
                    data-status={site.status}
                    className={cn(
                      badge,
                      chipToneClasses[
                        live
                          ? 'live'
                          : site.status === 'unpublished'
                            ? 'draft'
                            : 'plain'
                      ]
                    )}
                  >
                    {live ? (
                      <span
                        aria-hidden
                        className="size-1.5 rounded-full bg-current"
                      />
                    ) : null}
                    {site.status === 'deleted'
                      ? 'Deleted'
                      : SITE_STATUS[site.status].label}
                  </span>
                  {changes ? (
                    <span className={cn(badge, chipToneClasses.draft)}>
                      Changes not live yet
                    </span>
                  ) : null}
                </p>
              </div>
              <div className="text-lv-text-2 text-app-small flex flex-wrap items-center gap-x-3 gap-y-1 ps-13">
                {site.isOwner || !site.role ? null : (
                  <span
                    data-card-role={site.role}
                    className={cn(badge, chipToneClasses.plain)}
                  >
                    {roleName(site.role)}
                  </span>
                )}
                {site.isOwner ? null : <span>Shared with you</span>}
                <span>
                  {deleted ? (
                    'Bring it back from its page before it goes for good.'
                  ) : site.liveVersion !== null && site.livePublishedAt ? (
                    <>
                      Version {site.liveVersion}, published{' '}
                      <LocalTime iso={site.livePublishedAt} style="date" />
                    </>
                  ) : (
                    'Not published yet'
                  )}
                </span>
                {deleted ? null : (
                  <span className="text-small empty:hidden">
                    <WaitingCount
                      count={waiting.get(site.workspaceId) ?? 0}
                      href={`${home}#agent-requests`}
                    />
                  </span>
                )}
                {deleted ? null : (
                  <Link
                    href={`${home}/edit`}
                    aria-label={`${site.canEdit ? 'Edit' : 'View'} ${site.name}`}
                    className={buttonClasses('quiet', 'ms-auto -me-2 h-8 px-2')}
                  >
                    {site.canEdit ? <PencilIcon /> : <EyeIcon />}
                    {site.canEdit ? 'Edit' : 'View'}
                  </Link>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
