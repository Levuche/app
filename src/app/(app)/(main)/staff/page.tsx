import type { Metadata } from 'next';
import Link from 'next/link';
import { cn } from '@levuche/kit';
import { billingEventLog, OUTCOME_WORDS } from '@/lib/billing-events';
import { buttonClasses } from '@/lib/button';
import { CANCEL_DAYS, payBackBy, purchaseName } from '@/lib/cancel';
import { openCancellations } from '@/lib/cancel-store';
import { dayWords } from '@/lib/domains';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableEmpty,
  TableHead,
  TableHeader,
  TablePagination,
  TableRow,
  TableSearch,
} from '@/components/data-table';
import { Checkbox } from '@/components/app-ui/choice';
import { PressOnce } from '@/components/press-once';
import {
  matchesSearch,
  pageOf,
  readTableQuery,
  tableHref,
  type TablePage,
} from '@/lib/table';
import { siteAddress } from '@/lib/handle';
import {
  EXAMPLE_VERSION,
  MAX_NOTE,
  moderationLog,
  openReports,
  pausedSites,
  REPORT_REASONS,
  type ReportReason,
} from '@/lib/moderation';
import { pagesWithMembers, takenDownAt } from '@/lib/selling/member-stops';
import {
  readKillSwitch,
  sellingBuilt,
  sellingOffPages,
  sellingSwitchLog,
} from '@/lib/selling/switches';
import { STAFF_SELLING_WORDS as SELLING } from '@/lib/selling-copy';
import { database } from '@/lib/sites';
import { requireStaff } from '@/lib/staff-session';
import {
  allowSelling,
  close,
  closeCancelled,
  endMemberships,
  pause,
  setSelling,
  testAlert,
  unpause,
} from './actions';

export const metadata: Metadata = { title: 'Reports and pauses' };

/**
 * A button whose words carry a page's address, which can run to 30
 * letters: it wraps inside the card instead of running wider than a phone
 * (a 390 px screen then scrolled sideways and covered the tab bar).
 */
const namedButton =
  'h-auto min-h-app-control max-w-full py-1.5 text-start whitespace-normal [overflow-wrap:anywhere]';

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const DONE: Record<string, string> = {
  paused: 'The site is paused. Its creator sees why.',
  unpaused: 'The site is back as it was before the pause.',
  closed: 'Those reports are closed. The site stays up.',
  'cancel-closed': 'Marked as sorted. Nothing was paid back by this.',
  'no-reason': 'Choose a reason to pause the site.',
  ...SELLING.done,
  'alert-sent': 'Test alert sent. The email can take a few minutes.',
  'alert-failed': 'That didn’t send. Try again.',
  'not-changed':
    'Nothing changed: someone may have got there first. Reload to see.',
};

const ACTIONS = {
  pause: 'Paused',
  unpause: 'Unpaused',
  close: 'Closed reports',
  appeal: 'Creator asked to look again',
};

const when = (iso: string | null) =>
  iso
    ? `${new Date(iso).toLocaleString('en-GB', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'UTC',
      })} UTC`
    : 'unknown';

const BASE = '/staff';
const PAGE_KEYS = ['rpage', 'ppage', 'cpage', 'bpage', 'lpage'];

const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';
const card =
  'bg-lv-surface border-lv-line rounded-app-lg p-card flex flex-col gap-4 border';
const field =
  'border-lv-line-strong bg-lv-surface text-lv-text rounded-app-md border p-3 font-[inherit]';

const reasonWords = (reason: ReportReason | null) =>
  reason ? REPORT_REASONS[reason] : 'No reason given';

/**
 * The Levuche team's screen (#33): open reports by site, with the copy each
 * report was made against, pausing and unpausing, and the log of what was
 * done. "Not found" for anyone who isn't staff (src/lib/staff.ts).
 */
export default async function StaffPage({ searchParams }: Props) {
  await requireStaff();
  const params = await searchParams;
  const done = typeof params.done === 'string' ? params.done : undefined;
  const query = readTableQuery(params);
  const db = await database();
  const [
    reported,
    paused,
    log,
    sellingOn,
    sellingOff,
    flips,
    billing,
    cancelled,
  ] = await Promise.all([
    openReports(db),
    pausedSites(db),
    moderationLog(db, 500),
    readKillSwitch(db),
    sellingOffPages(db),
    sellingSwitchLog(db),
    billingEventLog(db, 500),
    openCancellations(db),
  ]);
  const built = sellingBuilt(process.env);
  // One search for every list by page address, and pages for each list on
  // its own (#944), so a busy week stays readable.
  const find = <T,>(rows: T[], handle: (row: T) => string | null) =>
    rows.filter((row) =>
      matchesSearch(query.q, [handle(row), siteAddress(handle(row) ?? '')])
    );
  const at = (key: string) => Number.parseInt(query.rest?.[key] ?? '', 10) || 1;
  const reports = pageOf(
    find(reported, (site) => site.handle),
    at('rpage'),
    10
  );
  const pausedShown = pageOf(
    find(paused, (site) => site.handle),
    at('ppage'),
    10
  );
  // The pages shown that ever sold a membership, and those the team ended.
  const withMembers = await pagesWithMembers(
    db,
    [...reports.rows, ...pausedShown.rows].map((site) => site.siteId)
  );
  const endedAt = await takenDownAt({ DB: db }, [...withMembers]);
  const cancelledShown = pageOf(
    find(cancelled, (one) => one.handle),
    at('cpage'),
    10
  );
  const billingShown = pageOf(
    find(billing, (entry) => entry.handle),
    at('bpage')
  );
  const logShown = pageOf(
    find(log, (entry) => entry.handle),
    at('lpage')
  );
  const pager = <T,>(key: string, shown: TablePage<T>, noun: string) =>
    shown.pages > 1 || query.q ? (
      <TablePagination
        query={{ ...query, page: shown.page }}
        href={({ page }) =>
          tableHref(BASE, query, {
            rest: {
              ...query.rest,
              [key]: page && page > 1 ? String(page) : '',
            },
          })
        }
        shown={shown}
        noun={noun}
      />
    ) : null;
  // A new search starts every list at its first page.
  const searchQuery = {
    ...query,
    rest: Object.fromEntries(
      Object.entries(query.rest ?? {}).filter(
        ([key]) => !PAGE_KEYS.includes(key)
      )
    ),
  };

  return (
    <main className="font-app max-w-app-content mx-auto flex w-full flex-1 flex-col gap-6 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold">
          Reports and pauses
        </h1>
        <div className="flex flex-wrap gap-4">
          <Link href="/staff/showcases" className={link}>
            Showcase pages
          </Link>
          <Link href="/staff/stats" className={link}>
            Growth
          </Link>
          <Link href="/staff/tools" className={link}>
            Tools on pages
          </Link>
          <Link href="/staff/cost" className={link}>
            Running cost
          </Link>
        </div>
      </div>
      <p role="status" className="m-0 font-semibold empty:hidden">
        {done ? (DONE[done] ?? null) : null}
      </p>
      <TableSearch
        query={searchQuery}
        label="Search every list by page address"
        placeholder="maya.makes"
      />

      <section aria-labelledby="reported" className="flex flex-col gap-4">
        <h2 id="reported" className="text-app-heading m-0 font-semibold">
          Open reports
        </h2>
        {reported.length === 0 ? (
          <p className="m-0">No open reports.</p>
        ) : (
          reports.rows.map((site) => (
            <article
              key={site.siteId}
              data-reported={site.handle}
              aria-labelledby={`site-${site.siteId}`}
              className={card}
            >
              <h3
                id={`site-${site.siteId}`}
                className="text-app-heading m-0 font-semibold break-all"
              >
                {siteAddress(site.handle)}{' '}
                <span className="text-lv-text-2 text-app-small font-normal">
                  {site.reports.length === 1
                    ? '1 report'
                    : `${site.reports.length} reports`}
                  , {site.status}
                </span>
              </h3>
              <ul className="m-0 flex flex-col gap-3 pl-5">
                {site.reports.map((report) => (
                  <li key={report.id}>
                    <span className="font-semibold">
                      {REPORT_REASONS[report.reason]}
                    </span>{' '}
                    on {report.path ? `/${report.path}` : 'the home page'},{' '}
                    {when(report.createdAt)}.{' '}
                    <Link href={`/staff/reports/${report.id}`} className={link}>
                      {report.version === EXAMPLE_VERSION
                        ? 'See the showcase as reported'
                        : `See version ${report.version} as reported`}
                    </Link>
                    {report.details ? (
                      <p
                        className="m-0 mt-1 break-words whitespace-pre-line"
                        data-clarity-mask="true"
                      >
                        {report.details}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
              <form action={pause} className="flex flex-col gap-3">
                <input type="hidden" name="siteId" value={site.siteId} />
                <div className="flex flex-col gap-2">
                  <label
                    htmlFor={`reason-${site.siteId}`}
                    className="font-semibold"
                  >
                    Reason the creator sees
                  </label>
                  <select
                    id={`reason-${site.siteId}`}
                    name="reason"
                    required
                    defaultValue={site.reports[0]?.reason}
                    className={field}
                  >
                    {Object.entries(REPORT_REASONS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-2">
                  <label
                    htmlFor={`pause-note-${site.siteId}`}
                    className="font-semibold"
                  >
                    Note to the creator (optional)
                  </label>
                  <textarea
                    id={`pause-note-${site.siteId}`}
                    name="note"
                    rows={2}
                    maxLength={MAX_NOTE}
                    className={field}
                  />
                </div>
                {withMembers.has(site.siteId) ? (
                  <Checkbox
                    name="endMembers"
                    value="yes"
                    label={SELLING.members.withPause}
                    hint={SELLING.members.about}
                  />
                ) : null}
                <PressOnce
                  busy="Pausing…"
                  className={buttonClasses(
                    'primary',
                    cn('self-start', namedButton)
                  )}
                >
                  Pause {site.handle}
                </PressOnce>
              </form>
              <form action={close} className="flex flex-col gap-3">
                <input type="hidden" name="siteId" value={site.siteId} />
                <div className="flex flex-col gap-2">
                  <label
                    htmlFor={`close-note-${site.siteId}`}
                    className="font-semibold"
                  >
                    Why it stays up (for the log, optional)
                  </label>
                  <input
                    id={`close-note-${site.siteId}`}
                    name="note"
                    maxLength={MAX_NOTE}
                    className={field}
                  />
                </div>
                <PressOnce
                  busy="Closing…"
                  className={buttonClasses('outline', 'self-start')}
                >
                  Close reports, keep it up
                </PressOnce>
              </form>
            </article>
          ))
        )}
        {pager('rpage', reports, 'reported pages')}
      </section>

      <section aria-labelledby="paused" className="flex flex-col gap-4">
        <h2 id="paused" className="text-app-heading m-0 font-semibold">
          Paused sites
        </h2>
        {paused.length === 0 ? (
          <p className="m-0">No sites are paused.</p>
        ) : (
          pausedShown.rows.map((site) => (
            <article
              key={site.siteId}
              data-paused={site.handle}
              aria-labelledby={`paused-${site.siteId}`}
              className={card}
            >
              <h3
                id={`paused-${site.siteId}`}
                className="text-app-heading m-0 font-semibold break-all"
              >
                {siteAddress(site.handle)}
              </h3>
              <p className="m-0">
                {reasonWords(site.reason)}, paused {when(site.pausedAt)}.
                {site.note ? ` Note: ${site.note}` : ''}
              </p>
              {site.appeal ? (
                <p
                  data-appeal
                  className="bg-lv-surface-2 rounded-app-md m-0 p-3 break-words whitespace-pre-line"
                >
                  <span className="font-semibold">
                    The creator asked to look again, {when(site.appeal.at)}:
                  </span>{' '}
                  {site.appeal.note}
                </p>
              ) : null}
              <form action={unpause} className="flex flex-col gap-3">
                <input type="hidden" name="siteId" value={site.siteId} />
                <div className="flex flex-col gap-2">
                  <label
                    htmlFor={`unpause-note-${site.siteId}`}
                    className="font-semibold"
                  >
                    Why (for the log, optional)
                  </label>
                  <input
                    id={`unpause-note-${site.siteId}`}
                    name="note"
                    maxLength={MAX_NOTE}
                    className={field}
                  />
                </div>
                <PressOnce
                  busy="Unpausing…"
                  className={buttonClasses(
                    'outline',
                    cn('self-start', namedButton)
                  )}
                >
                  Unpause {site.handle}
                </PressOnce>
              </form>
              {!withMembers.has(site.siteId) ? null : endedAt.has(
                  site.siteId
                ) ? (
                <p className="m-0" data-members-ended>
                  <span className="font-semibold">
                    {SELLING.members.title}:
                  </span>{' '}
                  {SELLING.members.ended(
                    when(endedAt.get(site.siteId) ?? null)
                  )}
                </p>
              ) : (
                <form
                  action={endMemberships}
                  className="flex flex-col gap-3"
                  data-end-members
                >
                  <input type="hidden" name="siteId" value={site.siteId} />
                  <h4 className="text-app-body m-0 font-semibold">
                    {SELLING.members.title}
                  </h4>
                  <p className="m-0">{SELLING.members.left}</p>
                  <p className="text-lv-text-2 m-0">{SELLING.members.about}</p>
                  <Checkbox
                    name="sure"
                    value="yes"
                    required
                    label={SELLING.members.sure}
                  />
                  <PressOnce
                    busy={SELLING.members.ending}
                    className={buttonClasses('danger-fill', 'self-start')}
                  >
                    {SELLING.members.end}
                  </PressOnce>
                </form>
              )}
            </article>
          ))
        )}
        {pager('ppage', pausedShown, 'paused sites')}
      </section>

      <section aria-labelledby="selling" className="flex flex-col gap-4">
        <h2 id="selling" className="text-app-heading m-0 font-semibold">
          {SELLING.heading}
        </h2>
        {built ? null : <p className="m-0">{SELLING.notBuilt}</p>}
        <form
          action={setSelling}
          data-kill-switch={sellingOn ? 'on' : 'off'}
          className={card}
        >
          <p className="m-0">
            <span className="font-semibold">
              {sellingOn ? SELLING.killSwitch.on : SELLING.killSwitch.off}
            </span>{' '}
            {SELLING.killSwitch.about}
          </p>
          <input type="hidden" name="on" value={sellingOn ? '0' : '1'} />
          <PressOnce
            busy="Saving…"
            className={buttonClasses(
              sellingOn ? 'primary' : 'outline',
              'self-start'
            )}
          >
            {sellingOn ? SELLING.killSwitch.turnOff : SELLING.killSwitch.turnOn}
          </PressOnce>
        </form>
        <div className={card}>
          <h3 className="text-app-heading m-0 font-semibold">
            {SELLING.off.title}
          </h3>
          {sellingOff.length === 0 ? (
            <p className="m-0">{SELLING.off.empty}</p>
          ) : (
            <ul className="m-0 flex flex-col gap-3 pl-5">
              {sellingOff.map((site) => (
                <li key={site.id} data-selling-off={site.handle}>
                  <form
                    action={allowSelling}
                    className="flex flex-wrap items-center gap-3"
                  >
                    <span className="break-all">
                      {SELLING.off.row(
                        siteAddress(site.handle),
                        site.status,
                        Boolean(site.sellerRef)
                      )}
                    </span>
                    <input type="hidden" name="siteId" value={site.id} />
                    <input type="hidden" name="allowed" value="1" />
                    <PressOnce
                      busy="Saving…"
                      className={buttonClasses('outline', namedButton)}
                    >
                      {SELLING.off.turnOn(site.handle)}
                    </PressOnce>
                  </form>
                </li>
              ))}
            </ul>
          )}
          <form action={allowSelling} className="flex flex-col gap-3">
            <input type="hidden" name="allowed" value="0" />
            <div className="flex flex-col gap-2">
              <label htmlFor="selling-off-handle" className="font-semibold">
                {SELLING.off.addLabel}
              </label>
              <input
                id="selling-off-handle"
                name="handle"
                required
                autoComplete="off"
                className={field}
              />
            </div>
            <PressOnce
              busy="Saving…"
              className={buttonClasses('outline', 'self-start')}
            >
              {SELLING.off.add}
            </PressOnce>
          </form>
        </div>
        {flips.length === 0 ? null : (
          <ol className="m-0 flex flex-col gap-2 pl-5">
            {flips.map((flip) => (
              <li key={`${flip.at}-${flip.switch}-${flip.handle ?? ''}`}>
                {flip.switch === 'ops_flags.selling'
                  ? SELLING.log.selling(Boolean(flip.value))
                  : flip.switch === 'ops_flags.courses'
                    ? SELLING.log.courses(Boolean(flip.value))
                    : SELLING.log.page(
                        flip.handle ?? null,
                        Boolean(flip.value)
                      )}
                , {when(flip.at)}, by {flip.actor}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="cancellations" className="flex flex-col gap-4">
        <h2 id="cancellations" className="text-app-heading m-0 font-semibold">
          Money to pay back
        </h2>
        <p className="m-0">
          What creators cancelled within {CANCEL_DAYS} days of paying, the
          oldest first. In Buildbase, open Billing, then Grants, find the
          purchase, press Refund and take the add-on back too. It then leaves
          this list by itself. Mark one as sorted only when you pay it back
          another way or it was asked too late.
        </p>
        {cancelled.length === 0 ? (
          <p className="m-0">Nothing to pay back.</p>
        ) : (
          <>
            <Table label="Money to pay back" stack>
              <TableCaption>Money to pay back</TableCaption>
              <TableHeader>
                <tr>
                  <TableHead>Bought</TableHead>
                  <TableHead>Page</TableHead>
                  <TableHead>Paid</TableHead>
                  <TableHead>Cancelled</TableHead>
                  <TableHead>Pay back by</TableHead>
                  <TableHead>Sorted</TableHead>
                </tr>
              </TableHeader>
              <TableBody>
                {cancelledShown.rows.length === 0 ? (
                  <TableEmpty colSpan={6}>
                    Nothing matches. Try another search.
                  </TableEmpty>
                ) : (
                  cancelledShown.rows.map((one) => (
                    <TableRow key={one.id} data-cancellation={one.feature}>
                      <TableCell className="font-semibold">
                        {purchaseName(one.feature)} ({one.offerSlug})
                      </TableCell>
                      <TableCell label="Page" className="break-all">
                        {one.handle ? siteAddress(one.handle) : 'no page'}
                      </TableCell>
                      <TableCell label="Paid">
                        {one.paidAt
                          ? when(one.paidAt)
                          : 'Not known: check it in Buildbase'}
                      </TableCell>
                      <TableCell label="Cancelled">
                        {when(one.askedAt)}
                      </TableCell>
                      <TableCell label="Pay back by">
                        {dayWords(payBackBy(one.askedAt))}
                      </TableCell>
                      <TableCell label="Sorted">
                        <form action={closeCancelled}>
                          <input type="hidden" name="id" value={one.id} />
                          <PressOnce
                            busy="Saving…"
                            aria-label={`Mark as sorted: ${purchaseName(one.feature)}, ${one.handle ? siteAddress(one.handle) : 'no page'}`}
                            className={buttonClasses('outline', namedButton)}
                          >
                            Mark as sorted
                          </PressOnce>
                        </form>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
            {pager('cpage', cancelledShown, 'cancellations')}
          </>
        )}
      </section>

      <section aria-labelledby="billing" className="flex flex-col gap-4">
        <h2 id="billing" className="text-app-heading m-0 font-semibold">
          Billing events
        </h2>
        <p className="m-0">
          What Buildbase sent about page payments (#282), and what Levuche did
          with each. A page whose payment was refunded, disputed or ended goes
          offline, and its creator sees why.
        </p>
        {billing.length === 0 ? (
          <p className="m-0">Nothing yet.</p>
        ) : (
          <>
            <Table label="Billing events" stack>
              <TableCaption>Billing events</TableCaption>
              <TableHeader>
                <tr>
                  <TableHead>Event</TableHead>
                  <TableHead>Page</TableHead>
                  <TableHead>What Levuche did</TableHead>
                  <TableHead>When</TableHead>
                </tr>
              </TableHeader>
              <TableBody>
                {billingShown.rows.length === 0 ? (
                  <TableEmpty colSpan={4}>
                    Nothing matches. Try another search.
                  </TableEmpty>
                ) : (
                  billingShown.rows.map((entry) => (
                    <TableRow
                      key={entry.eventId}
                      data-billing-event={entry.outcome}
                    >
                      <TableCell className="font-semibold">
                        {entry.event}
                      </TableCell>
                      <TableCell label="Page" className="break-all">
                        {entry.handle ? siteAddress(entry.handle) : 'no page'}
                        {entry.feature ? `, ${entry.feature}` : ''}
                        {entry.reason ? ` (${entry.reason})` : ''}
                      </TableCell>
                      <TableCell label="What Levuche did">
                        {OUTCOME_WORDS[entry.outcome]}
                      </TableCell>
                      <TableCell
                        label="When"
                        className="text-lv-text-2 whitespace-nowrap"
                      >
                        {when(entry.receivedAt)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
            {pager('bpage', billingShown, 'billing events')}
          </>
        )}
      </section>

      <section aria-labelledby="test-alert" className="flex flex-col gap-4">
        <h2 id="test-alert" className="text-app-heading m-0 font-semibold">
          Test alert
        </h2>
        <form action={testAlert} className={card}>
          <p className="m-0">
            It writes one made-up error, so an alert email should come. The
            email can take a few minutes.
          </p>
          <PressOnce
            busy="Sending…"
            className={buttonClasses('outline', 'self-start')}
          >
            Send a test alert
          </PressOnce>
        </form>
      </section>

      <section aria-labelledby="log" className="flex flex-col gap-4">
        <h2 id="log" className="text-app-heading m-0 font-semibold">
          Log
        </h2>
        {log.length === 0 ? (
          <p className="m-0">Nothing yet.</p>
        ) : (
          <>
            <Table label="Log" stack>
              <TableCaption>Log</TableCaption>
              <TableHeader>
                <tr>
                  <TableHead>What</TableHead>
                  <TableHead>Page</TableHead>
                  <TableHead>When</TableHead>
                  <TableHead>By</TableHead>
                  <TableHead>Note</TableHead>
                </tr>
              </TableHeader>
              <TableBody>
                {logShown.rows.length === 0 ? (
                  <TableEmpty colSpan={5}>
                    Nothing matches. Try another search.
                  </TableEmpty>
                ) : (
                  logShown.rows.map((entry) => (
                    <TableRow key={entry.id} data-log={entry.action}>
                      <TableCell className="font-semibold" data-log-what>
                        {ACTIONS[entry.action]}
                      </TableCell>
                      <TableCell label="Page" className="break-all">
                        {entry.handle || 'a removed site'}
                        {entry.reason
                          ? ` (${REPORT_REASONS[entry.reason]})`
                          : ''}
                      </TableCell>
                      <TableCell
                        label="When"
                        className="text-lv-text-2 whitespace-nowrap"
                      >
                        {when(entry.at)}
                      </TableCell>
                      <TableCell label="By" className="break-all">
                        {entry.actor}
                      </TableCell>
                      <TableCell
                        label="Note"
                        className="text-lv-text-2 break-words"
                      >
                        {entry.note || '–'}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
            {pager('lpage', logShown, 'log entries')}
          </>
        )}
      </section>
    </main>
  );
}
