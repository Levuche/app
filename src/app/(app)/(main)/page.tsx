import Link from 'next/link';
import { LocalTime } from '@/components/local-time';
import { redirect } from 'next/navigation';
import { ExternalIcon, EyeIcon, PencilIcon } from '@/components/app-icons';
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
  'inline-flex items-center rounded-full px-3 py-1 text-app-small font-semibold';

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
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold">
          Your pages
        </h1>
        <GuideLink guide="sites" />
      </div>
      <InvitationsWaiting />
      <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3">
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
              className="bg-lv-surface border-lv-line rounded-app-lg p-card flex flex-col gap-3 border"
            >
              <div className="flex flex-col gap-2">
                <h2 className="text-app-heading m-0 font-semibold break-words">
                  <Link
                    href={home}
                    className="text-lv-text underline-offset-4 hover:underline"
                  >
                    {site.name}
                  </Link>
                </h2>
                <p className="m-0 flex flex-wrap gap-2">
                  <span
                    data-status={site.status}
                    className={
                      live
                        ? `${badge} bg-lv-success-bg text-lv-success`
                        : `${badge} bg-lv-surface-2 text-lv-text`
                    }
                  >
                    {site.status === 'deleted'
                      ? 'Deleted'
                      : SITE_STATUS[site.status].label}
                  </span>
                  {changes ? (
                    <span
                      className={`${badge} bg-lv-accent-soft text-lv-on-accent-soft`}
                    >
                      Changes not live yet
                    </span>
                  ) : null}
                  {site.isOwner || !site.role ? null : (
                    <span
                      data-card-role={site.role}
                      className={`${badge} bg-lv-surface-2 text-lv-text`}
                    >
                      {roleName(site.role)}
                    </span>
                  )}
                </p>
                {site.isOwner ? null : (
                  <p className="text-lv-text-2 text-app-small m-0">
                    Shared with you
                  </p>
                )}
                {deleted ? null : (
                  <p className="text-small m-0 empty:hidden">
                    <WaitingCount
                      count={waiting.get(site.workspaceId) ?? 0}
                      href={`${home}#agent-requests`}
                    />
                  </p>
                )}
              </div>
              <p className="text-app-small m-0 break-all">
                {live ? (
                  <a
                    href={ownVisitHref(address)}
                    target="_blank"
                    rel="noopener"
                    className="text-lv-link inline-flex items-center gap-1 font-semibold underline-offset-4 hover:underline"
                  >
                    {address}
                    <ExternalIcon />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                ) : (
                  <span className="text-lv-text-2">{address}</span>
                )}
              </p>
              <p className="text-lv-text-2 text-app-small m-0">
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
              </p>
              {deleted ? null : (
                <Link
                  href={`${home}/edit`}
                  aria-label={`${site.canEdit ? 'Edit' : 'View'} ${site.name}`}
                  className={buttonClasses('quiet', 'mt-auto self-start')}
                >
                  {site.canEdit ? <PencilIcon /> : <EyeIcon />}
                  {site.canEdit ? 'Edit' : 'View'}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
      <Link
        href="/new"
        className="text-lv-link self-start font-semibold underline-offset-4 hover:underline"
      >
        Make another page
      </Link>
    </main>
  );
}
