import type { Metadata } from 'next';
import Link from 'next/link';
import { billingEventLog, OUTCOME_WORDS } from '@/lib/billing-events';
import { buttonClasses } from '@/lib/button';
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
import {
  readKillSwitch,
  sellingBuilt,
  sellingPages,
  sellingSwitchLog,
} from '@/lib/selling/switches';
import { STAFF_SELLING_WORDS as SELLING } from '@/lib/selling-copy';
import { database } from '@/lib/sites';
import { requireStaff } from '@/lib/staff-session';
import { allowSelling, close, pause, setSelling, unpause } from './actions';

export const metadata: Metadata = { title: 'Reports and pauses' };

type Props = { searchParams: Promise<{ done?: string }> };

const DONE: Record<string, string> = {
  paused: 'The site is paused. Its creator sees why.',
  unpaused: 'The site is back as it was before the pause.',
  closed: 'Those reports are closed. The site stays up.',
  'no-reason': 'Choose a reason to pause the site.',
  ...SELLING.done,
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

const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';
const card =
  'bg-lv-surface border-lv-line rounded-app-lg p-card flex flex-col gap-4 border';
const field =
  'border-lv-line-strong bg-lv-bg text-lv-text rounded-app-md border p-3 font-[inherit]';

const reasonWords = (reason: ReportReason | null) =>
  reason ? REPORT_REASONS[reason] : 'No reason given';

/**
 * The Levuche team's screen (#33): open reports by site, with the copy each
 * report was made against, pausing and unpausing, and the log of what was
 * done. "Not found" for anyone who isn't staff (src/lib/staff.ts).
 */
export default async function StaffPage({ searchParams }: Props) {
  await requireStaff();
  const { done } = await searchParams;
  const db = await database();
  const [reported, paused, log, sellingOn, pilot, flips, billing] =
    await Promise.all([
      openReports(db),
      pausedSites(db),
      moderationLog(db),
      readKillSwitch(db),
      sellingPages(db),
      sellingSwitchLog(db),
      billingEventLog(db),
    ]);
  const built = sellingBuilt(process.env);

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
        </div>
      </div>
      <p role="status" className="m-0 font-semibold empty:hidden">
        {done ? (DONE[done] ?? null) : null}
      </p>

      <section aria-labelledby="reported" className="flex flex-col gap-4">
        <h2 id="reported" className="text-app-heading m-0 font-semibold">
          Open reports
        </h2>
        {reported.length === 0 ? (
          <p className="m-0">No open reports.</p>
        ) : (
          reported.map((site) => (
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
                <button
                  type="submit"
                  className={buttonClasses('primary', 'self-start')}
                >
                  Pause {site.handle}
                </button>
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
                <button
                  type="submit"
                  className={buttonClasses('outline', 'self-start')}
                >
                  Close reports, keep it up
                </button>
              </form>
            </article>
          ))
        )}
      </section>

      <section aria-labelledby="paused" className="flex flex-col gap-4">
        <h2 id="paused" className="text-app-heading m-0 font-semibold">
          Paused sites
        </h2>
        {paused.length === 0 ? (
          <p className="m-0">No sites are paused.</p>
        ) : (
          paused.map((site) => (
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
                <button
                  type="submit"
                  className={buttonClasses('outline', 'self-start')}
                >
                  Unpause {site.handle}
                </button>
              </form>
            </article>
          ))
        )}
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
          <button
            type="submit"
            className={buttonClasses(
              sellingOn ? 'primary' : 'outline',
              'self-start'
            )}
          >
            {sellingOn ? SELLING.killSwitch.turnOff : SELLING.killSwitch.turnOn}
          </button>
        </form>
        <div className={card}>
          <h3 className="text-app-heading m-0 font-semibold">
            {SELLING.pilot.title}
          </h3>
          {pilot.length === 0 ? (
            <p className="m-0">{SELLING.pilot.empty}</p>
          ) : (
            <ul className="m-0 flex flex-col gap-3 pl-5">
              {pilot.map((site) => (
                <li key={site.id} data-pilot={site.handle}>
                  <form
                    action={allowSelling}
                    className="flex flex-wrap items-center gap-3"
                  >
                    <span className="break-all">
                      {SELLING.pilot.row(
                        siteAddress(site.handle),
                        site.status,
                        Boolean(site.sellerRef)
                      )}
                    </span>
                    <input type="hidden" name="siteId" value={site.id} />
                    <input type="hidden" name="allowed" value="0" />
                    <button type="submit" className={buttonClasses('outline')}>
                      {SELLING.pilot.takeOut(site.handle)}
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
          <form action={allowSelling} className="flex flex-col gap-3">
            <input type="hidden" name="allowed" value="1" />
            <div className="flex flex-col gap-2">
              <label htmlFor="pilot-handle" className="font-semibold">
                {SELLING.pilot.addLabel}
              </label>
              <input
                id="pilot-handle"
                name="handle"
                required
                autoComplete="off"
                className={field}
              />
            </div>
            <button
              type="submit"
              className={buttonClasses('outline', 'self-start')}
            >
              {SELLING.pilot.add}
            </button>
          </form>
        </div>
        {flips.length === 0 ? null : (
          <ol className="m-0 flex flex-col gap-2 pl-5">
            {flips.map((flip) => (
              <li key={`${flip.at}-${flip.switch}-${flip.handle ?? ''}`}>
                {flip.switch === 'ops_flags.selling'
                  ? SELLING.log.selling(Boolean(flip.value))
                  : SELLING.log.pilot(flip.handle ?? null, Boolean(flip.value))}
                , {when(flip.at)}, by {flip.actor}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="billing" className="flex flex-col gap-4">
        <h2 id="billing" className="text-app-heading m-0 font-semibold">
          Billing events
        </h2>
        <p className="m-0">
          What Buildbase sent about page payments and section packs (#282), and
          what Levuche did with each. A page whose payment was refunded,
          disputed or ended goes offline, and its creator sees why.
        </p>
        {billing.length === 0 ? (
          <p className="m-0">Nothing yet.</p>
        ) : (
          <ol className="m-0 flex flex-col gap-2 pl-5">
            {billing.map((entry) => (
              <li key={entry.eventId} data-billing-event={entry.outcome}>
                <span className="font-semibold">{entry.event}</span>{' '}
                {entry.handle ? siteAddress(entry.handle) : 'no page'}
                {entry.feature ? `, ${entry.feature}` : ''}
                {entry.reason ? ` (${entry.reason})` : ''}:{' '}
                {OUTCOME_WORDS[entry.outcome]}, {when(entry.receivedAt)}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="log" className="flex flex-col gap-4">
        <h2 id="log" className="text-app-heading m-0 font-semibold">
          Log
        </h2>
        {log.length === 0 ? (
          <p className="m-0">Nothing yet.</p>
        ) : (
          <ol className="m-0 flex flex-col gap-2 pl-5">
            {log.map((entry) => (
              <li key={entry.id} data-log={entry.action}>
                <span className="font-semibold">{ACTIONS[entry.action]}</span>{' '}
                {entry.handle || 'a removed site'}
                {entry.reason ? ` (${REPORT_REASONS[entry.reason]})` : ''},{' '}
                {when(entry.at)}, by {entry.actor}
                {entry.note ? `: ${entry.note}` : ''}
              </li>
            ))}
          </ol>
        )}
      </section>
    </main>
  );
}
