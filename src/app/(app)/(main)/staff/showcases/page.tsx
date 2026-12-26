import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { buttonClasses } from '@/lib/button';
import { siteAddress } from '@/lib/handle';
import { cn } from '@levuche/kit';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableEmpty,
  TableFilters,
  TableHead,
  TableHeader,
  RowActions,
  TablePagination,
  TableRow,
  TableSearch,
  type TableFilter,
} from '@/components/data-table';
import { LocalTime } from '@/components/local-time';
import {
  FOREVER,
  SHOWCASE_STATES,
  showcaseName,
  showcaseProfile,
  showcaseState,
  type ShowcaseState,
  showcaseLinkPath,
} from '@/lib/showcase';
import {
  matchesSearch,
  pageOf,
  readTableQuery,
  tableHref,
  type TablePage,
} from '@/lib/table';
import {
  showcaseCandidates,
  showcaseLeftOut,
  showcaseList,
  type ShowcaseListRow,
} from '@/lib/showcase-store';
import { bb } from '@/lib/buildbase';
import { appUrl } from '@/lib/site';
import { database } from '@/lib/sites';
import { requireStaff } from '@/lib/staff-session';
import { isStaffAdmin } from '@/lib/staff';
import { takedownLog, type TakedownLogRow } from '@/lib/showcase-takedowns';
import {
  deleteEmptyWorkspace,
  end,
  make,
  permanent,
  turnOffLinks,
} from './actions';
import { ConfirmAction } from './confirm-action';
import { RestoreButton } from './restore-button';
import { ShareButton } from './share-button';

export const metadata: Metadata = { title: 'Showcase pages' };

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Results of Make it a showcase that change nothing. */
const MAKE_REFUSALS = new Set([
  'no-page',
  'bad-handle',
  'not-made',
  'no-account',
  'not-confirmed',
  'published',
  'removed-before',
  'not-changed',
  'do-not-contact',
  'other-lead',
  'not-member',
]);

const DONE: Record<string, string> = {
  made: 'That page is a showcase now. Press Share to make a link for it.',
  ended:
    'That page is an ordinary page again. Its share links stopped working.',
  'made-new':
    'A new page was made at that address in your account, and it is a showcase now. Fill it in from Your pages, then press Share here.',
  'no-page':
    'That address belongs to a page that is paused or deleted, so it can’t be used.',
  'bad-handle':
    'That address can’t be used: use 3 to 30 lowercase letters and numbers with single hyphens, and not a name Levuche keeps.',
  'not-made':
    'Buildbase didn’t make the new page: your account may be at its page limit, or a page already has that name. Try again in a moment.',
  'no-account':
    'Type the creator’s account as its profile link (Instagram, TikTok, YouTube, X, Threads, LinkedIn, Facebook, a website or an email), or an Instagram @name.',
  'do-not-contact':
    'Not made: this creator is a lead marked Do not contact, so no showcase is made for them.',
  'other-lead':
    'Not made: that page is a lead’s, and the account belongs to another lead. Check the Leads screen.',
  'not-member':
    'That address is a page you can’t edit, so you can’t make it a showcase. Use another address, or ask someone on that page’s team.',
  published:
    'That page has been published, so it is public already and can’t be a showcase. Make a new page for the creator instead.',
  'removed-before':
    'That account asked for a page made for it to come down, so it can’t be a showcase again.',
  emptied: 'The old empty workspace is deleted.',
  'not-owner':
    'Buildbase didn’t delete it: only its owner can. Ask whoever made the page.',
  'not-changed':
    'Nothing changed: someone may have got there first. Reload to see.',
  'not-confirmed':
    'Nothing changed: the page’s address wasn’t typed exactly to confirm.',
  permanent:
    'That showcase is permanent now: nobody can claim or remove it from its link, which can be shown in public, and anyone can make a page like it.',
  'claim-paying':
    'Not made permanent: someone is at the checkout for that page now. Wait until their claim ends, or end the showcase instead.',
  'not-permanent':
    'That showcase isn’t permanent any more: its links stopped working and it can be claimed again. Use Make a link on its row for one to send privately.',
  'links-off':
    'That showcase’s share links stopped working. It’s still a showcase: use Make a link on its row when you want a new one.',
};

const BASE = '/staff/showcases';
const PER_PAGE = 20;

const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';
const card =
  'bg-lv-surface border-lv-line rounded-app-lg p-card flex flex-col gap-4 border';
const field =
  'border-lv-line-strong bg-lv-surface text-lv-text rounded-app-md min-h-app-control border px-3 font-[inherit]';

const TONES = {
  good: 'bg-lv-success-soft text-lv-success border-lv-success',
  busy: 'bg-lv-accent-soft text-lv-on-accent-soft border-lv-accent',
  quiet: 'bg-lv-surface-2 text-lv-text-2 border-lv-line',
  bad: 'bg-lv-danger-soft text-lv-on-danger-soft border-lv-danger-soft',
} as const;

function Pill({
  tone,
  children,
}: {
  tone: keyof typeof TONES;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        'text-app-small inline-flex items-center rounded-full border px-2 py-0.5 font-semibold whitespace-nowrap',
        TONES[tone]
      )}
    >
      {children}
    </span>
  );
}

/** Filters in the order the team works through them. */
const FILTERS: (ShowcaseState | 'refund' | '')[] = [
  '',
  'permanent',
  'waiting',
  'shared',
  'paying',
  'claimed',
  'refund',
  'ended',
  'paused',
  'removed',
];

function filterLabel(key: (typeof FILTERS)[number]) {
  if (key === '') return 'All';
  if (key === 'refund') return 'Needs refund';
  return SHOWCASE_STATES[key].label;
}

type Listed = ShowcaseListRow & { state: ShowcaseState };

const inFilter = (row: Listed, key: string) =>
  key === '' || (key === 'refund' ? row.lost > 0 : row.state === key);

/**
 * The Levuche team's showcase pages (#565): pages made for creators from
 * their public profile, shown only at share links until they're claimed.
 * One table of every showcase, claimed and removed ones too, with search,
 * filters and pages in the address (the shared table,
 * src/components/data-table). "Not found" for anyone who isn't on the team.
 */
export default async function ShowcasesPage({ searchParams }: Props) {
  const user = await requireStaff();
  // Only an admin may override a removal that may be the creator's.
  const admin = isStaffAdmin(user);
  const params = await searchParams;
  const done = typeof params.done === 'string' ? params.done : undefined;
  const query = readTableQuery(params);
  const now = new Date();
  const at = now.toISOString();
  const db = await database();
  const [listed, takedowns, workspaces] = await Promise.all([
    showcaseList(db, now),
    takedownLog(db, 500),
    bb.workspace.list().catch(() => []),
  ]);
  const all: Listed[] = listed.map((row) => ({
    ...row,
    state: showcaseState(row, at),
  }));
  // The latest 500 removals and restores, 15 at a time (?tpage=, #951).
  const log = pageOf(
    takedowns,
    Number.parseInt(query.rest?.tpage ?? '', 10) || 1,
    15
  );
  // The team member's own pages that could be showcases but aren't yet,
  // so a page made for one shows here before it's made one.
  const candidates = await showcaseCandidates(
    db,
    workspaces.map((one) => one._id)
  );
  // Ten at a time, newest first, with their own pages (?cpage=) so the
  // showcases' pages below keep theirs (#941).
  const waiting = pageOf(
    candidates,
    Number.parseInt(query.rest?.cpage ?? '', 10) || 1,
    10
  );
  // A showcase's page opens in the editor only for its members, so Edit the
  // page shows only on the ones this team member is in (app#814).
  const member = new Set(workspaces.map((one) => one._id));
  const picked =
    typeof params.handle === 'string' ? params.handle.trim().toLowerCase() : '';
  const typedAccount =
    typeof params.account === 'string' ? params.account.trim() : '';
  // A refused "Make it a showcase" shows its reason in the form, beside
  // what was typed, not only in the line at the top (9 Dec 2026).
  const refused = done && MAKE_REFUSALS.has(done) ? done : null;
  const found = all.filter((row) =>
    matchesSearch(query.q, [
      row.handle,
      row.handle ? siteAddress(row.handle) : null,
      row.account ? showcaseName(row.account) : null,
      row.by,
      row.claim?.userId,
    ])
  );
  const filters: TableFilter[] = FILTERS.map((key) => ({
    key,
    label: filterLabel(key),
    count: found.filter((row) => inFilter(row, key)).length,
  })).filter(
    (one) => one.key === '' || one.count > 0 || one.key === query.state
  );
  const shown = pageOf(
    found.filter((row) => inFilter(row, query.state)),
    query.page,
    PER_PAGE
  );
  // Read only for the rows on this page of the table (#1508).
  const leftOut = await showcaseLeftOut(
    db,
    shown.rows.map((row) => row.siteId)
  );

  return (
    <main className="font-app max-w-app-content mx-auto flex w-full flex-1 flex-col gap-6 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold">
          Showcase pages
        </h1>
        <Link href="/staff" className={link}>
          Reports and pauses
        </Link>
      </div>
      <p role="status" className="m-0 font-semibold empty:hidden">
        {done && !refused ? (DONE[done] ?? null) : null}
      </p>

      <details
        className={cn(card, 'group/make')}
        open={all.length === 0 || Boolean(picked) || Boolean(refused)}
        data-make-showcase
      >
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
          <h2 id="make" className="text-app-heading m-0 font-semibold">
            Make a page a showcase
          </h2>
          <span
            className={buttonClasses('outline', 'pointer-events-none')}
            aria-hidden="true"
          >
            <span className="group-open/make:hidden">New showcase</span>
            <span className="hidden group-open/make:inline">Close</span>
          </span>
        </summary>
        <p className="m-0">
          Type the creator’s handle as the address. If there’s no page there
          yet, a new one is made in your account; if you made one already and
          never published it, that one is used. It stays a showcase until it’s
          claimed, removed or made ordinary.
        </p>
        {refused ? (
          <div
            role="alert"
            data-make-refused={refused}
            className="border-lv-danger-soft bg-lv-danger-soft text-lv-on-danger-soft flex flex-col gap-1 rounded-md border p-3 font-semibold"
          >
            <p className="m-0">{DONE[refused]}</p>
          </div>
        ) : null}
        <form
          id="make-showcase-form"
          action={make}
          className="grid gap-3 sm:grid-cols-2 sm:items-end"
        >
          <div className="flex flex-col gap-1">
            <label htmlFor="showcase-handle" className="font-semibold">
              The page’s address (its handle)
            </label>
            <input
              id="showcase-handle"
              name="handle"
              defaultValue={picked}
              required
              autoComplete="off"
              className={field}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="showcase-account" className="font-semibold">
              The creator’s account
            </label>
            <input
              id="showcase-account"
              name="account"
              defaultValue={typedAccount}
              required
              autoComplete="off"
              placeholder="Profile link or Instagram @name"
              className={field}
            />
          </div>
        </form>
        {/* Beside the form, not in it: its fields join by `form=`. */}
        <ConfirmAction
          label="Make it a showcase"
          look="primary"
          title="Make this page a showcase?"
          phraseFrom="showcase-handle"
          formId="make-showcase-form"
          confirmLabel="Make it a showcase"
        >
          <ul className="m-0 flex list-disc flex-col gap-1 pl-5">
            <li>
              If there’s no page at that address yet, a new one is made in your
              account, with the usual starting sections.
            </li>
            <li>It can’t be published while it’s a showcase.</li>
            <li>Its address on levuche.page shows nothing.</li>
            <li>
              It opens only at its share link, which doesn’t end until you turn
              it off or make a new one.
            </li>
          </ul>
        </ConfirmAction>
        <details className="text-lv-text-2">
          <summary className="text-lv-link cursor-pointer font-semibold">
            How showcases work
          </summary>
          <p className="mt-2 mb-0">
            A showcase is a page made for a creator who hasn’t signed up, to
            show them before they claim it. It is never public: it can’t be
            published, its address shows nothing, and it opens only at a share
            link, with a “Preview only” badge. The link doesn’t end: it works
            until you turn it off or make a new one, which turns the old one
            off. Share links load no analytics or tags and tell search engines
            to stay away. Forms, Save contact, message buttons and selling are
            left out. Use only what the creator shows in public, and show their
            posts as Instagram posts rather than copies of their pictures. A
            claim pays the page fee and moves the page into the creator’s own
            account. If two people pay, the second is listed under Needs refund:
            refund it in Buildbase.
          </p>
          <p className="mt-2 mb-0">
            Make a showcase permanent to keep it as an example on
            levuche.com/showcases: it never ends, its links never end, its badge
            says “Example page”, nobody can claim or remove it from a link, and
            anyone can make a page as a copy of it. Turn Permanent off before a
            creator claims it.
          </p>
        </details>
      </details>

      {candidates.length > 0 ? (
        <section
          aria-labelledby="not-yet"
          className={card}
          data-showcase-candidates
        >
          <h2 id="not-yet" className="text-app-heading m-0 font-semibold">
            Your pages that aren’t showcases yet ({candidates.length})
          </h2>
          <p className="text-lv-text-2 m-0">
            Pages in your own account that have never been published. A page is
            listed under Showcases once it’s made one.
          </p>
          <Table label="Your pages that aren’t showcases yet" stack>
            <TableCaption>Your pages that aren’t showcases yet</TableCaption>
            <TableHeader>
              <tr>
                <TableHead>Page</TableHead>
                <TableHead>Made</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </tr>
            </TableHeader>
            <TableBody>
              {waiting.rows.map((page) => (
                <TableRow key={page.siteId} data-candidate={page.handle}>
                  <TableCell>
                    <span className="font-semibold break-all">
                      {siteAddress(page.handle)}
                    </span>
                    <br />
                    <Link
                      href={`/sites/${page.workspaceId}`}
                      className={cn(link, 'text-app-small')}
                    >
                      Edit the page
                    </Link>
                  </TableCell>
                  <TableCell
                    label="Made"
                    className="text-lv-text-2 whitespace-nowrap"
                  >
                    <LocalTime iso={page.createdAt} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Link
                      href={`${BASE}?handle=${encodeURIComponent(page.handle)}#make`}
                      className={buttonClasses('outline', 'whitespace-nowrap')}
                    >
                      Make it a showcase
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {waiting.pages > 1 ? (
            <TablePagination
              query={{ ...query, page: waiting.page }}
              href={({ page }) =>
                tableHref(BASE, query, {
                  rest: {
                    ...query.rest,
                    cpage: page && page > 1 ? String(page) : '',
                  },
                })
              }
              shown={waiting}
              noun="pages"
            />
          ) : null}
        </section>
      ) : null}

      <section aria-labelledby="list" className="flex flex-col gap-4">
        <h2 id="list" className="text-app-heading m-0 font-semibold">
          Showcases ({all.length})
        </h2>
        <TableSearch
          query={query}
          label="Search by address, account or person"
          placeholder="maya.makes"
        />
        <TableFilters
          base={BASE}
          query={query}
          filters={filters}
          label="Show showcases that are"
        />
        <Table label="Showcases" data-showcase-table>
          <TableCaption>
            Showcases
            {query.state
              ? `: ${filterLabel(query.state as ShowcaseState)}`
              : ''}
          </TableCaption>
          <TableHeader>
            <tr>
              <TableHead>Page</TableHead>
              <TableHead>Made for</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Share links</TableHead>
              <TableHead>Claimed or removed</TableHead>
              <TableHead>Claimed by</TableHead>
              <TableHead>Actions</TableHead>
            </tr>
          </TableHeader>
          <TableBody>
            {shown.rows.length === 0 ? (
              <TableEmpty colSpan={7}>
                {all.length === 0
                  ? 'No showcases yet. Make one above.'
                  : 'Nothing matches. Try another search or filter.'}
              </TableEmpty>
            ) : (
              shown.rows.map((row) => (
                <ShowcaseRowView
                  key={`${row.siteId}-${row.claim?.id ?? ''}`}
                  row={row}
                  leftOut={leftOut.get(row.siteId) ?? []}
                  admin={admin}
                  canEdit={member.has(row.workspaceId)}
                />
              ))
            )}
          </TableBody>
        </Table>
        <TablePagination
          base={BASE}
          query={query}
          shown={shown}
          noun="showcases"
        />
      </section>

      <TakedownLog
        log={log}
        open={Boolean(query.rest?.tpage)}
        pager={
          log.pages > 1 ? (
            <TablePagination
              query={{ ...query, page: log.page }}
              href={({ page }) =>
                `${tableHref(BASE, query, {
                  rest: {
                    ...query.rest,
                    tpage: page && page > 1 ? String(page) : '',
                  },
                })}#takedown-log`
              }
              shown={log}
              noun="changes"
            />
          ) : null
        }
      />
    </main>
  );
}

const ACTION_NAMES: Record<TakedownLogRow['action'], string> = {
  remove: 'Removed',
  undo: 'Undone',
  restore: 'Restored',
  override: 'Overridden by an admin',
};

/**
 * Every removal from a share link, undo, restore and admin override, newest
 * first (owner, 9 Dec 2026): who, when, the page and why. Folded, as the
 * team opens it only to check.
 */
function TakedownLog({
  log,
  open,
  pager,
}: {
  log: TablePage<TakedownLogRow>;
  open: boolean;
  pager: ReactNode;
}) {
  const rows = log.rows;
  return (
    <details
      id="takedown-log"
      className={cn(card, 'group/log')}
      data-takedown-log
      open={open || undefined}
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
        <h2 className="text-app-heading m-0 font-semibold">
          Removals and restores ({log.total})
        </h2>
        <span
          className={buttonClasses('outline', 'pointer-events-none')}
          aria-hidden="true"
        >
          <span className="group-open/log:hidden">Show</span>
          <span className="hidden group-open/log:inline">Hide</span>
        </span>
      </summary>
      <Table label="Removals and restores">
        <TableCaption>Removals and restores, newest first</TableCaption>
        <TableHeader>
          <tr>
            <TableHead>When</TableHead>
            <TableHead>What</TableHead>
            <TableHead>Page</TableHead>
            <TableHead>Who</TableHead>
            <TableHead>Why</TableHead>
          </tr>
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? (
            <TableEmpty colSpan={5}>Nothing removed yet.</TableEmpty>
          ) : (
            rows.map((row) => (
              <TableRow key={row.id} data-log-action={row.action}>
                <TableCell className="whitespace-nowrap">
                  <LocalTime iso={row.at} />
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {row.action === 'restore' && !row.byTeam
                    ? 'Brought back from its link'
                    : ACTION_NAMES[row.action]}
                </TableCell>
                <TableCell className="break-all">
                  {row.handle ? siteAddress(row.handle) : row.siteId}
                  <br />
                  <span className="text-lv-text-2 text-app-small">
                    {row.account}
                  </span>
                </TableCell>
                <TableCell className="text-app-small max-w-40 break-all">
                  {row.byTeam
                    ? `Team member ${row.userId ?? ''}`
                    : row.userId
                      ? `Signed in, not the team: ${row.userId}`
                      : 'Not signed in'}
                </TableCell>
                <TableCell className="text-app-small max-w-72">
                  {row.reason ?? <span className="text-lv-text-2">–</span>}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
      {pager}
    </details>
  );
}

function ShowcaseRowView({
  row,
  admin,
  leftOut,
  canEdit,
}: {
  row: Listed;
  admin: boolean;
  /** The team member is in the page's workspace, so its editor opens. */
  /** The sections its share link leaves out, by name. */
  leftOut: string[];
  canEdit: boolean;
}) {
  const { label, tone } = SHOWCASE_STATES[row.state];
  const live =
    row.state === 'shared' ||
    row.state === 'waiting' ||
    row.state === 'paying' ||
    row.state === 'permanent';
  // Showcases don't end (owner, 10 Dec 2026): an end date shows only on
  // one that ended before that.
  const doneAt =
    row.claim?.doneAt ??
    row.removedAt ??
    (row.endsAt && row.endsAt < FOREVER ? row.endsAt : null);
  return (
    <TableRow data-showcase={row.handle ?? row.siteId} data-state={row.state}>
      <TableCell>
        {/* Long addresses break so the Actions column fits (app#830). */}
        <span className="font-semibold break-all">
          {row.handle ? siteAddress(row.handle) : 'No address'}
        </span>
        {canEdit ? (
          <>
            <br />
            <Link
              href={`/sites/${row.workspaceId}`}
              className={cn(link, 'text-app-small')}
            >
              Edit the page
            </Link>
          </>
        ) : null}
        {leftOut.length > 0 ? (
          <p className="text-lv-text-2 text-app-small m-0 mt-1">
            Left out of the share link: {leftOut.join(', ')}
          </p>
        ) : null}
      </TableCell>
      <TableCell>
        {row.account ? (
          <a
            href={showcaseProfile(row.account)}
            className={link}
            rel="noreferrer noopener"
            target="_blank"
          >
            {showcaseName(row.account)}
          </a>
        ) : (
          <span className="text-lv-text-2">Unknown</span>
        )}
      </TableCell>
      <TableCell>
        <div className="flex flex-col items-start gap-1">
          <Pill tone={tone}>{label}</Pill>
          {row.state === 'removed' ? (
            <span className="text-app-small text-lv-text-2" data-removed-by>
              {row.removedByTeam ? 'By a team member' : 'Not by the team'}
            </span>
          ) : null}
          {row.lost > 0 ? <Pill tone="bad">Refund {row.lost}</Pill> : null}
        </div>
      </TableCell>
      <TableCell>
        {live ? (
          <>
            <span className="whitespace-nowrap">{row.openLinks} working</span>
            <br />
            <span className="text-lv-text-2 text-app-small">
              Last made{' '}
              {row.lastShared ? <LocalTime iso={row.lastShared} /> : 'never'}
            </span>
          </>
        ) : (
          <span className="text-lv-text-2">None</span>
        )}
      </TableCell>
      <TableCell className="whitespace-nowrap">
        {doneAt ? <LocalTime iso={doneAt} /> : '–'}
      </TableCell>
      <TableCell className="text-app-small max-w-40 break-all">
        {row.claim ? (
          row.claim.userId
        ) : (
          <span className="text-lv-text-2">–</span>
        )}
      </TableCell>
      <TableCell>
        {/* One action shows, the rest wait behind More actions (#941). */}
        <RowActions
          more={[
            (live || row.state === 'ended') && row.handle ? (
              <div key="permanent" data-showcase-permanent>
                {row.permanent ? (
                  <ConfirmAction
                    key="permanent"
                    label="Stop being permanent"
                    title="Stop keeping this showcase permanent?"
                    phrase={row.handle}
                    confirmLabel="Stop being permanent"
                    danger
                    action={permanent}
                    fields={{ siteId: row.siteId, permanent: '0' }}
                  >
                    <p className="m-0 font-semibold break-all">
                      {siteAddress(row.handle)}
                    </p>
                    <ul className="m-0 flex list-disc flex-col gap-1 pl-5">
                      <li>
                        Its share links stop working at once, including any on
                        levuche.com/showcases.
                      </li>
                      <li>
                        It stays a showcase: make a new link to send privately.
                      </li>
                      <li>Anyone with a link can claim or remove it again.</li>
                    </ul>
                  </ConfirmAction>
                ) : (
                  <ConfirmAction
                    label="Make permanent"
                    title="Make this showcase permanent?"
                    phrase={row.handle}
                    confirmLabel="Make permanent"
                    action={permanent}
                    fields={{ siteId: row.siteId, permanent: '1' }}
                  >
                    <p className="m-0 font-semibold break-all">
                      {siteAddress(row.handle)}
                    </p>
                    <ul className="m-0 flex list-disc flex-col gap-1 pl-5">
                      <li>Its share link can be shown in public.</li>
                      <li>Nobody can claim or remove it from a link.</li>
                      <li>Anyone can make a page as a copy of it.</li>
                    </ul>
                  </ConfirmAction>
                )}
              </div>
            ) : null,
            live && row.handle && row.openLinks > 0 ? (
              <div key="turnoff" data-showcase-turn-off>
                <ConfirmAction
                  key="turnoff"
                  label="Turn off links"
                  look="quiet"
                  title="Turn off this showcase’s share links?"
                  phrase={row.handle}
                  confirmLabel="Turn off links"
                  danger
                  action={turnOffLinks}
                  fields={{ siteId: row.siteId }}
                >
                  <p className="m-0 font-semibold break-all">
                    {siteAddress(row.handle)}
                  </p>
                  <ul className="m-0 flex list-disc flex-col gap-1 pl-5">
                    <li>
                      {row.openLinks === 1
                        ? 'Its share link stops working at once'
                        : `Its ${row.openLinks} share links stop working at once`}
                      {row.permanent
                        ? ', including on levuche.com/showcases.'
                        : '.'}
                    </li>
                    <li>
                      It stays a showcase. Use Make a link when you want a new
                      one.
                    </li>
                  </ul>
                </ConfirmAction>
              </div>
            ) : null,
            (live || row.state === 'ended' || row.state === 'paused') &&
            row.handle ? (
              <ConfirmAction
                key="ordinary"
                label="Make ordinary"
                look="quiet"
                title="Make this an ordinary page?"
                phrase={row.handle}
                confirmLabel="Make ordinary"
                danger
                action={end}
                fields={{ siteId: row.siteId }}
              >
                <p className="m-0 font-semibold break-all">
                  {siteAddress(row.handle)}
                </p>
                <ul className="m-0 flex list-disc flex-col gap-1 pl-5">
                  <li>Every share link to it stops working at once.</li>
                  <li>Nobody can claim it any more.</li>
                  <li>
                    It stays in the team’s account as a normal page, with
                    everything on it, and can be published like any other.
                  </li>
                </ul>
              </ConfirmAction>
            ) : null,
            row.claim && row.handle ? (
              <ConfirmAction
                key="deleteold"
                label="Delete old workspace"
                look="quiet"
                title="Delete the old empty workspace?"
                phrase={row.handle}
                confirmLabel="Delete old workspace"
                danger
                action={deleteEmptyWorkspace}
                fields={{ claimId: row.claim.id }}
              >
                <p className="m-0">
                  The team’s workspace this page was made in, before the creator
                  claimed it. The page itself is in their account and stays.
                  Deleting the workspace can’t be undone.
                </p>
              </ConfirmAction>
            ) : null,
          ]}
        >
          {live && row.handle ? (
            <ShareButton
              siteId={row.siteId}
              handle={row.handle}
              permanent={row.permanent}
              current={
                row.link
                  ? {
                      link: `${appUrl}${showcaseLinkPath(row.link.token, row.handle)}`,
                    }
                  : null
              }
              older={!row.link && row.openLinks > 0}
            />
          ) : null}
          {row.state === 'removed' && row.handle ? (
            <RestoreButton
              siteId={row.siteId}
              handle={row.handle}
              byTeam={row.removedByTeam === true}
              admin={admin}
            />
          ) : null}
        </RowActions>
      </TableCell>
    </TableRow>
  );
}
