import { ScreenHeader } from '@/components/app-ui/screen-header';
import Link from 'next/link';
import { LocalTime } from '@/components/local-time';
import { redirect } from 'next/navigation';
import {
  BulletListIcon,
  ExternalIcon,
  EyeIcon,
  GridIcon,
  PencilIcon,
  PlusIcon,
} from '@/components/app-icons';
import {
  ListControls,
  type ListView,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TablePagination,
  TableRow,
  type TableFilter,
} from '@/components/data-table';
import { matchesSearch, pageOf, readTableQuery, readView } from '@/lib/table';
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
import { isGuest } from '@/lib/guest';
import { MOVE_COOKIE, movedNote } from '@/lib/move-ticket';
import { cookies } from 'next/headers';
import { hasInvitationsWaiting, listSites } from '@/lib/sites';
import { LinkPending } from '@/components/link-pending';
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
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const bb = params.bb;
  const joining = [bb].flat().some((one) => one?.includes('invite'));
  const user = await requireUser();
  // Why a guest page didn't come along (#1112), from /move.
  const moved = movedNote([params.moved].flat()[0]);
  // A guest page waiting to come into this account (#1112) goes first:
  // Buildbase can bring them back here rather than to /move.
  if (!moved && !isGuest(user) && (await cookies()).get(MOVE_COOKIE)?.value)
    redirect('/move');
  // A showcase they paid for and left before it opened (#566) becomes
  // theirs now.
  const claimed = await finishPaidClaims(user.id);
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
    if (!waiting && !joining && !moved) redirect('/new');
    return (
      <main className="font-app max-w-app-content mx-auto flex w-full flex-1 flex-col gap-5 p-4 md:p-6">
        <NoPagesYet waiting={waiting} note={moved} />
      </main>
    );
  }
  if (sites.length === 1 && !joining && !moved)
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

  // Search, filter and pages (#940): many pages stay easy to find, as
  // cards or as a table, all in the address.
  const query = readTableQuery(params);
  // An invitation link's ?bb= has done its work once; links don't repeat it.
  delete query.rest?.bb;
  // So is /move's note: a search or a filter doesn't say it again.
  delete query.rest?.moved;
  const view = readView(query, VIEWS);
  const counts = new Map<string, number>();
  for (const site of sites)
    counts.set(site.status, (counts.get(site.status) ?? 0) + 1);
  const filters: TableFilter[] = [
    { key: '', label: 'All', count: sites.length },
    ...STATES.filter((state) => counts.get(state)).map((state) => ({
      key: state,
      label: stateLabel(state),
      count: counts.get(state) ?? 0,
    })),
  ];
  const found = sites.filter(
    (site) =>
      (!query.state || site.status === query.state) &&
      matchesSearch(query.q, [site.name, site.handle, siteAddress(site.handle)])
  );
  const shown = pageOf(found, query.page, PER_PAGE);
  const rows = shown.rows.map((site) => ({
    site,
    waiting: waiting.get(site.workspaceId) ?? 0,
  }));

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
      {moved ? (
        <p role="status" className="m-0" data-moved-note>
          {moved}
        </p>
      ) : null}
      <InvitationsWaiting />
      <section aria-label="Your pages" className="flex flex-col gap-4">
        <ListControls
          query={query}
          base="/"
          search={{
            label: 'Search by name or address',
            placeholder: 'Name or address',
          }}
          filters={{ label: 'Show pages that are', items: filters }}
          views={{ items: VIEW_LIST, current: view }}
        />
        {rows.length === 0 ? (
          <p
            data-pages-none
            className="text-lv-text-2 bg-lv-surface border-lv-line rounded-app-lg m-0 border px-4 py-8 text-center"
          >
            Nothing matches. Try another search or filter.
          </p>
        ) : view === 'table' ? (
          <PagesTable rows={rows} />
        ) : (
          <PageCards rows={rows} />
        )}
        {shown.pages > 1 || query.q || query.state ? (
          <TablePagination base="/" query={query} shown={shown} noun="pages" />
        ) : null}
      </section>
    </main>
  );
}

const PER_PAGE = 24;
const VIEWS = ['cards', 'table'] as const;
type View = (typeof VIEWS)[number];
const VIEW_LIST: ListView<View>[] = [
  { key: 'cards', label: 'Cards', icon: <GridIcon /> },
  { key: 'table', label: 'Table', icon: <BulletListIcon /> },
];
type Site = Awaited<ReturnType<typeof listSites>>[number];
type Row = { site: Site; waiting: number };
const STATES = ['live', 'unpublished', 'offline', 'paused', 'deleted'] as const;
const stateLabel = (state: Site['status']) =>
  state === 'deleted' ? 'Deleted' : SITE_STATUS[state].label;

/** The page's state, and whether it has changes visitors don't see yet. */
function StatusChips({ site }: { site: Site }) {
  const live = site.status === 'live';
  const changes =
    site.liveVersion !== null &&
    site.status !== 'deleted' &&
    hasDraftChanges(site);
  return (
    <>
      <span
        data-status={site.status}
        className={cn(
          badge,
          chipToneClasses[
            live ? 'live' : site.status === 'unpublished' ? 'draft' : 'plain'
          ]
        )}
      >
        {live ? (
          <span aria-hidden className="size-1.5 rounded-full bg-current" />
        ) : null}
        {stateLabel(site.status)}
      </span>
      {changes ? (
        <span className={cn(badge, chipToneClasses.draft)}>
          Changes not live yet
        </span>
      ) : null}
    </>
  );
}

/** The page's address, a link to it while it's live. */
function Address({ site }: { site: Site }) {
  const address = siteAddress(site.handle);
  return site.status === 'live' ? (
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
  );
}

function Published({ site }: { site: Site }) {
  return site.status === 'deleted' ? (
    'Bring it back from its page before it goes for good.'
  ) : site.liveVersion !== null && site.livePublishedAt ? (
    <>
      Version {site.liveVersion}, published{' '}
      <LocalTime iso={site.livePublishedAt} style="date" />
    </>
  ) : (
    'Not published yet'
  );
}

function RoleChip({ site }: { site: Site }) {
  return site.isOwner || !site.role ? null : (
    <span
      data-card-role={site.role}
      className={cn(badge, chipToneClasses.plain)}
    >
      {roleName(site.role)}
    </span>
  );
}

function OpenLink({ site, className }: { site: Site; className?: string }) {
  if (site.status === 'deleted') return null;
  return (
    <Link
      href={`/sites/${site.workspaceId}/edit`}
      aria-label={`${site.canEdit ? 'Edit' : 'View'} ${site.name}`}
      className={buttonClasses('quiet', cn('h-8 px-2', className))}
    >
      {site.canEdit ? <PencilIcon /> : <EyeIcon />}
      {site.canEdit ? 'Edit' : 'View'}
    </Link>
  );
}

function Waiting({ row }: { row: Row }) {
  if (row.site.status === 'deleted') return null;
  return (
    <span className="text-small empty:hidden">
      <WaitingCount
        count={row.waiting}
        href={`/sites/${row.site.workspaceId}#agent-requests`}
      />
    </span>
  );
}

function PageCards({ rows }: { rows: Row[] }) {
  return (
    <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-2 xl:grid-cols-3">
      {rows.map((row) => {
        const { site } = row;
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
                    href={`/sites/${site.workspaceId}`}
                    prefetch={false}
                    className="text-lv-text inline-flex max-w-full items-center gap-2 underline-offset-4 hover:underline"
                  >
                    <span className="min-w-0 break-words">{site.name}</span>
                    <LinkPending />
                  </Link>
                </h2>
                <p className="text-app-small m-0 break-all">
                  <Address site={site} />
                </p>
              </div>
              <p className="m-0 flex shrink-0 flex-col items-end gap-1">
                <StatusChips site={site} />
              </p>
            </div>
            <div className="text-lv-text-2 text-app-small flex flex-wrap items-center gap-x-3 gap-y-1 ps-13">
              <RoleChip site={site} />
              {site.isOwner ? null : <span>Shared with you</span>}
              <span>
                <Published site={site} />
              </span>
              <Waiting row={row} />
              <OpenLink site={site} className="ms-auto -me-2" />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function PagesTable({ rows }: { rows: Row[] }) {
  return (
    <Table label="Your pages" stack data-pages-table>
      <TableCaption>Your pages</TableCaption>
      <TableHeader>
        <tr>
          <TableHead>Page</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Published</TableHead>
          <TableHead>Access</TableHead>
          <TableHead>
            <span className="sr-only">Actions</span>
          </TableHead>
        </tr>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const { site } = row;
          return (
            <TableRow key={site.workspaceId} data-site-row={site.workspaceId}>
              <TableCell>
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={site.name} square />
                  <div className="flex min-w-0 flex-col">
                    <Link
                      href={`/sites/${site.workspaceId}`}
                      prefetch={false}
                      className="text-lv-text inline-flex max-w-full items-center gap-2 font-semibold underline-offset-4 hover:underline"
                    >
                      <span className="min-w-0 break-words">{site.name}</span>
                      <LinkPending />
                    </Link>
                    <span className="text-app-small break-all">
                      <Address site={site} />
                    </span>
                  </div>
                </div>
              </TableCell>
              <TableCell label="Status">
                <span className="flex flex-wrap gap-1">
                  <StatusChips site={site} />
                </span>
              </TableCell>
              <TableCell
                label="Published"
                className="text-lv-text-2 text-app-small"
              >
                <Published site={site} />
              </TableCell>
              <TableCell
                label="Access"
                className="text-lv-text-2 text-app-small"
              >
                <span className="flex flex-wrap items-center gap-2">
                  <RoleChip site={site} />
                  {site.isOwner ? 'Yours' : 'Shared with you'}
                  <Waiting row={row} />
                </span>
              </TableCell>
              <TableCell className="text-right">
                <OpenLink site={site} />
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
