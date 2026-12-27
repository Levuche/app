import Link from 'next/link';
import { buttonClasses } from '@/lib/button';
import { EmptyState } from '@/components/app-ui/empty-state';
import {
  RANGES,
  reportCsv,
  visitsOf,
  type Count,
  type Range,
  type StatsReport,
} from '@/lib/page-stats';
import type { StatsAnswer } from '@/lib/page-stats-rollup';
import {
  changeWords,
  channelName,
  clickRate,
  countryName,
  daysIn,
  DEVICE_NAMES,
  pageName,
  RANGE_NAMES,
  sectionName,
  STATS_WORDS,
  targetName,
} from '@/lib/stats-words';
import { cn } from '@levuche/kit';
import { statsHref } from './stats-href';
import { ViewsChart } from './views-chart';
import { ZoneSwitch } from './zone-switch';

const card =
  'bg-lv-surface border-lv-line rounded-app-lg p-card flex flex-col gap-3 border min-w-0';

/** How much of the whole a count is, as a whole percentage. */
const share = (count: number, total: number) =>
  total ? `${Math.round((count / total) * 100)}%` : '0%';

const n = (value: number) => value.toLocaleString('en');

/** The range picker: plain links, so it works before any script loads. */
function RangePicker({
  workspaceId,
  range,
  chosenZone,
}: {
  workspaceId: string;
  range: Range;
  chosenZone?: string;
}) {
  return (
    <nav
      aria-label="Range"
      data-stats-range
      className="max-w-full overflow-x-auto"
    >
      {/* One segmented row, as the Stats board draws it (#914). */}
      <ul className="bg-lv-surface-2 rounded-app-md m-0 inline-flex list-none gap-0.5 p-0.5">
        {RANGES.map((one) => (
          <li key={one}>
            <Link
              href={statsHref(workspaceId, one, chosenZone)}
              aria-current={one === range ? 'page' : undefined}
              data-range={one}
              className="text-app-label text-lv-text-2 rounded-app-sm aria-[current=page]:bg-lv-surface aria-[current=page]:text-lv-text aria-[current=page]:shadow-app-xs focus-visible:outline-lv-focus inline-flex h-7 items-center px-3 whitespace-nowrap no-underline focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:min-h-11"
            >
              {RANGE_NAMES[one]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function TopNumber({
  id,
  label,
  value,
  before,
  shown,
  range,
}: {
  id: string;
  label: string;
  value: number;
  before: number;
  shown?: string;
  range: Range;
}) {
  const moved = changeWords(value, before, range);
  return (
    <div
      data-stat={id}
      className="bg-lv-surface border-lv-line rounded-app-lg p-card flex min-w-0 flex-col gap-1 border"
    >
      <dt className="text-lv-text-2 text-app-small font-semibold">{label}</dt>
      <dd className="m-0 flex flex-wrap items-baseline gap-x-2">
        <span
          className="font-app-display text-app-metric font-semibold tabular-nums"
          data-value
        >
          {shown ?? n(value)}
        </span>
        {moved ? (
          <span className="text-lv-text-2 text-app-small" data-change>
            {moved}
          </span>
        ) : null}
      </dd>
    </div>
  );
}

/**
 * A ranked list with each value's count and share, a bar under each name
 * showing its share. The first ten show; the rest open under "Show all".
 */
function Ranked({
  id,
  title,
  rows,
  total,
  name = (value) => value,
  hint,
}: {
  id: string;
  title: string;
  rows: Count[];
  total: number;
  name?: (value: string) => string;
  hint?: string;
}) {
  const item = (row: Count) => (
    <li
      key={row.value}
      data-row={row.value}
      className="flex min-w-0 flex-col gap-1"
    >
      <div className="flex min-w-0 items-baseline justify-between gap-3">
        <span className="min-w-0 truncate">{name(row.value)}</span>
        <span className="text-lv-text-2 shrink-0 tabular-nums">
          {n(row.count)} · {share(row.count, total)}
        </span>
      </div>
      <span aria-hidden className="bg-lv-line block h-1.5 rounded-full">
        <span
          className="bg-lv-primary block h-1.5 rounded-full"
          style={{
            width: share(row.count, Math.max(...rows.map((r) => r.count))),
          }}
        />
      </span>
    </li>
  );
  return (
    <section
      aria-labelledby={`stats-${id}`}
      data-stats-list={id}
      className={card}
    >
      <h2 id={`stats-${id}`} className="text-app-heading m-0 font-semibold">
        {title}
      </h2>
      {hint ? (
        <p className="text-lv-text-2 text-app-small m-0">{hint}</p>
      ) : null}
      {rows.length ? (
        <>
          <ol className="m-0 flex list-none flex-col gap-3 p-0">
            {rows.slice(0, 10).map(item)}
          </ol>
          {rows.length > 10 ? (
            <details>
              <summary className="text-lv-link cursor-pointer">
                Show all {rows.length}
              </summary>
              <ol
                start={11}
                className="m-0 mt-3 flex list-none flex-col gap-3 p-0"
              >
                {rows.slice(10).map(item)}
              </ol>
            </details>
          ) : null}
        </>
      ) : (
        <p className="text-lv-text-2 m-0">Nothing yet.</p>
      )}
    </section>
  );
}

interface PressedLink {
  id: string;
  label: string;
  section: string;
  /** The page it's on, in words; empty on a site with one page. */
  page: string;
  to: string;
  count: number;
  short: boolean;
  sources: string;
}

/**
 * Pressed links as a table. Its columns have fixed shares, so the rest of
 * the list (`more`), a table of its own under "Show all", lines up with the
 * first ten; its headings are there for screen readers.
 */
function LinkTable({
  rows,
  total,
  more = false,
}: {
  rows: PressedLink[];
  total: number;
  more?: boolean;
}) {
  return (
    <table
      aria-label={more ? 'The rest of what visitors press' : undefined}
      aria-labelledby={more ? undefined : 'stats-links'}
      className="w-full min-w-140 table-fixed border-collapse text-left"
    >
      <colgroup>
        <col className="w-[31%]" />
        <col className="w-[21%]" />
        <col className="w-[26%]" />
        <col className="w-[12%]" />
        <col className="w-[10%]" />
      </colgroup>
      <thead className={more ? 'sr-only' : 'text-lv-text-2 text-app-small'}>
        <tr>
          <th scope="col" className="py-2 pr-3 font-semibold">
            Link
          </th>
          <th scope="col" className="py-2 pr-3 font-semibold">
            Section
          </th>
          <th scope="col" className="py-2 pr-3 font-semibold">
            Goes to
          </th>
          <th scope="col" className="py-2 pr-3 text-right font-semibold">
            Clicks
          </th>
          <th scope="col" className="py-2 text-right font-semibold">
            Share
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr
            key={row.id}
            data-link-row={row.id}
            className="border-lv-line border-t"
          >
            <th
              scope="row"
              className="py-2 pr-3 align-top font-semibold break-words"
            >
              {row.label}
              {row.short ? (
                <span className="bg-lv-accent-soft text-lv-on-accent-soft text-app-small ml-2 inline-flex rounded-full px-2 font-semibold">
                  Short link
                </span>
              ) : null}
              {row.sources ? (
                <span className="text-lv-text-2 text-app-small block font-normal">
                  From {row.sources}
                </span>
              ) : null}
            </th>
            <td className="py-2 pr-3 align-top break-words">
              {row.section}
              {row.page ? (
                <span
                  data-link-page
                  className="text-lv-text-2 text-app-small block"
                >
                  on {row.page}
                </span>
              ) : null}
            </td>
            <td className="py-2 pr-3 align-top break-all">{row.to}</td>
            <td className="py-2 pr-3 text-right align-top tabular-nums">
              {n(row.count)}
            </td>
            <td className="py-2 text-right align-top tabular-nums">
              {share(row.count, total)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Links({ report }: { report: StatsReport }) {
  const total =
    report.links.reduce((sum, one) => sum + one.count, 0) +
    report.shortLinks.reduce((sum, one) => sum + one.count, 0);
  // Which page a link is on (#1502), once visitors opened more than one.
  const several = report.pages.length > 1;
  const rows: PressedLink[] = [
    ...report.links.map((one) => ({
      id: one.key,
      page: several && one.page ? pageName(one.page) : '',
      label: one.label || 'A link',
      section: sectionName(one.blockType),
      to: targetName(one.targetHost, one.targetPath),
      count: one.count,
      short: false,
      sources: '',
    })),
    ...report.shortLinks.map((one) => ({
      id: `go/${one.name}`,
      page: '',
      label: `/go/${one.name}`,
      section: 'Short link',
      to: '',
      count: one.count,
      short: true,
      sources: one.channels
        .map((c) => `${channelName(c.value)} ${n(c.count)}`)
        .join(', '),
    })),
  ].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  return (
    <section
      aria-labelledby="stats-links"
      data-stats-list="links"
      className={card}
    >
      <h2 id="stats-links" className="text-app-heading m-0 font-semibold">
        What visitors press
      </h2>
      <p className="text-lv-text-2 text-app-small m-0">
        {STATS_WORDS.shortLinksExact}
      </p>
      {rows.length ? (
        // It scrolls sideways on a phone, so a keyboard can reach it.
        <div
          role="group"
          aria-label="Links by clicks"
          tabIndex={0}
          className="focus-visible:outline-lv-focus overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <LinkTable rows={rows.slice(0, 10)} total={total} />
          {rows.length > 10 ? (
            <details className="border-lv-line min-w-140 border-t">
              <summary className="text-lv-link sticky left-0 w-fit cursor-pointer py-2">
                Show all {rows.length}
              </summary>
              <LinkTable rows={rows.slice(10)} total={total} more />
            </details>
          ) : null}
        </div>
      ) : (
        <p className="text-lv-text-2 m-0">No clicks yet.</p>
      )}
    </section>
  );
}

export function StatsView({
  workspaceId,
  handle,
  range,
  answer,
  zone,
  chosenZone,
  published,
}: {
  workspaceId: string;
  handle: string;
  range: Range;
  answer: StatsAnswer;
  /** The time zone asked for; the report says the one it got. */
  zone: string;
  /** Set when it was chosen in the address, so the ranges keep it. */
  chosenZone?: string;
  /** The days (YYYY-MM-DD) a version went live. */
  published: string[];
}) {
  if (!answer.ok)
    return (
      <>
        <RangePicker
          workspaceId={workspaceId}
          range={range}
          chosenZone={chosenZone}
        />
        <p role="status" data-stats-unavailable className={card}>
          {STATS_WORDS.unavailable} Try again in a few minutes.
        </p>
      </>
    );
  const { report } = answer;
  const { totals, previous } = report;
  // Going from page to page isn't a new visit (#22): a site with several
  // pages shows both numbers, one with a single page its views, as before.
  const visits = visitsOf(report);
  const moves = report.inner.now > 0;
  const base = moves ? visits : { now: totals.views, before: previous.views };
  const empty =
    !totals.views && !totals.links && !totals.clicks && !report.self;
  const csv = `data:text/csv;charset=utf-8,${encodeURIComponent(reportCsv(report))}`;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <RangePicker
          workspaceId={workspaceId}
          range={range}
          chosenZone={chosenZone}
        />
        {empty ? null : (
          <a
            href={csv}
            download={`${handle}-stats-${report.from}-to-${report.days.at(-1)?.day ?? report.to}.csv`}
            data-stats-csv
            className={buttonClasses('quiet')}
          >
            Download as a spreadsheet
          </a>
        )}
      </div>
      {answer.history ? (
        <p role="status" data-stats-history className="text-lv-text-2 m-0">
          {STATS_WORDS.history}
        </p>
      ) : null}
      {report.sampled ? (
        <p data-stats-sampled className="text-lv-text-2 m-0">
          {STATS_WORDS.sampled}
        </p>
      ) : null}
      {empty ? (
        <section
          data-stats-empty
          className="bg-lv-surface border-lv-line rounded-app-lg border"
          aria-labelledby="stats-empty"
        >
          <EmptyState
            kind="first-use"
            title={<span id="stats-empty">{STATS_WORDS.empty}</span>}
            actions={
              <>
                <Link
                  href={`/sites/${workspaceId}/settings?open=bio-links#bio-links`}
                  className={buttonClasses('primary')}
                >
                  Links for your bios
                </Link>
                <Link
                  href={`/sites/${workspaceId}/settings?open=links#links`}
                  className={buttonClasses('outline')}
                >
                  Short links and QR codes
                </Link>
              </>
            }
          >
            <p className="m-0">
              Put a tagged link in each of your bios, or make a short link with
              a QR code, and visits show here within a few minutes.
            </p>
          </EmptyState>
        </section>
      ) : (
        <>
          <dl
            className={cn(
              'm-0 grid gap-3',
              moves ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'
            )}
            data-stats-top
          >
            {moves ? (
              <TopNumber
                id="visits"
                range={range}
                label="Visits"
                value={visits.now}
                before={visits.before}
              />
            ) : null}
            <TopNumber
              id="views"
              range={range}
              label={moves ? 'Pages opened' : 'Views'}
              value={totals.views}
              before={previous.views}
            />
            <TopNumber
              id="clicks"
              range={range}
              label="Link clicks"
              value={totals.links + totals.clicks}
              before={previous.links + previous.clicks}
            />
            <TopNumber
              id="rate"
              range={range}
              label="Click rate"
              value={base.now ? (totals.links + totals.clicks) / base.now : 0}
              before={
                base.before
                  ? (previous.links + previous.clicks) / base.before
                  : 0
              }
              shown={clickRate(totals.links + totals.clicks, base.now)}
            />
          </dl>
          <ViewsChart days={report.days} range={range} published={published} />
          <div className="grid gap-5 lg:grid-cols-2">
            <Ranked
              id="channels"
              title="Where visitors come from"
              rows={report.channels.filter((one) => one.value !== 'internal')}
              total={base.now}
              name={channelName}
              hint={
                moves
                  ? `Not counted here: ${n(report.inner.now)} times someone went on to another of your pages.`
                  : undefined
              }
            />
            <Ranked
              id="referrers"
              title="Sites that sent visitors"
              rows={report.referrers}
              total={totals.views}
            />
          </div>
          <Ranked
            id="campaigns"
            title="Links you labelled"
            hint="From the labels on the links you share: where you shared it / what kind of place / what it’s for."
            rows={report.campaigns.map((c) => ({
              value: [c.source || '–', c.medium || '–', c.campaign || '–'].join(
                ' / '
              ),
              count: c.count,
            }))}
            total={totals.views}
          />
          <Links report={report} />
          <div className="grid gap-5 lg:grid-cols-3">
            <Ranked
              id="pages"
              title="Pages"
              rows={report.pages}
              total={totals.views}
              name={pageName}
            />
            <Ranked
              id="countries"
              title="Countries"
              rows={report.countries}
              total={totals.views}
              name={countryName}
            />
            <Ranked
              id="devices"
              title="Devices"
              rows={report.devices}
              total={totals.views}
              name={(value) => DEVICE_NAMES[value] ?? value}
            />
          </div>
          <section
            aria-labelledby="stats-self"
            data-stats-self
            className={cn(card, 'gap-1')}
          >
            <h2 id="stats-self" className="text-app-heading m-0 font-semibold">
              Your own visits
            </h2>
            <p className="m-0">
              {n(report.self)} {report.self === 1 ? 'view' : 'views'} from
              Levuche’s own links to your page, not in the numbers above.
            </p>
          </section>
        </>
      )}
      <p data-stats-explainer className="text-lv-text-2 text-app-small m-0">
        {STATS_WORDS.explainer}{' '}
        <span data-stats-zone={report.zone}>{daysIn(report.zone, range)}</span>
      </p>
      {range === 365 || answer.history ? null : (
        <ZoneSwitch workspaceId={workspaceId} range={range} zone={zone} />
      )}
    </>
  );
}
