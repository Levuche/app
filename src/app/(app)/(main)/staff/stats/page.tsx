import type { Metadata } from 'next';
import Link from 'next/link';
import { DateField } from '@/components/app-ui';
import { PressOnce } from '@/components/press-once';
import type { Day } from '@/lib/app-dates';
import { buttonClasses } from '@/lib/button';
import { siteAddress } from '@/lib/handle';
import type { Count } from '@/lib/page-stats';
import { utcDay } from '@/lib/page-stats';
import { statsReader } from '@/lib/page-stats-env';
import { database } from '@/lib/sites';
import { requireStaff } from '@/lib/staff-session';
import {
  ACTIVATION,
  FOLD_BELOW,
  isStaffRange,
  readStaffStats,
  STAFF_RANGES,
  type StaffRange,
} from '@/lib/staff-stats';
import { channelName, sectionName } from '@/lib/stats-words';
import { rerunRollup } from './actions';

export const metadata: Metadata = { title: 'Growth' };

type Props = {
  searchParams: Promise<{ range?: string; done?: string; day?: string }>;
};

const card =
  'bg-lv-surface border-lv-line rounded-app-lg p-card flex min-w-0 flex-col gap-3 border';
const n = (value: number) => value.toLocaleString('en');

function List({
  id,
  title,
  rows,
  name = (v) => v,
}: {
  id: string;
  title: string;
  rows: Count[];
  name?: (value: string) => string;
}) {
  return (
    <section
      aria-labelledby={`growth-${id}`}
      data-growth-list={id}
      className={card}
    >
      <h2 id={`growth-${id}`} className="text-app-heading m-0 font-semibold">
        {title}
      </h2>
      {rows.length ? (
        <ol className="m-0 flex list-none flex-col gap-1 p-0">
          {rows.slice(0, 20).map((row) => (
            <li
              key={row.value}
              data-row={row.value}
              className="flex justify-between gap-3"
            >
              <span className="min-w-0 break-all">
                {row.value === '(other)' ? 'Others' : name(row.value)}
              </span>
              <span className="shrink-0 tabular-nums">{n(row.count)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-lv-text-2 m-0">Nothing yet.</p>
      )}
    </section>
  );
}

/**
 * The Levuche team's growth view (#464): every page's visits together,
 * activation as docs/FUNNEL.md defines it, the pages growing fastest, and
 * where visitors come from and go. Staff only; "not found" for anyone else.
 */
export default async function StaffStatsPage({ searchParams }: Props) {
  await requireStaff();
  const query = await searchParams;
  const range: StaffRange = isStaffRange(query.range)
    ? (Number(query.range) as StaffRange)
    : 30;
  const stats = await readStaffStats(
    await statsReader(),
    await database(),
    range
  );
  const said =
    query.done === 'rerun'
      ? `The totals for ${query.day} were summed again.`
      : query.done === 'rerun-failed'
        ? `Analytics Engine couldn’t be read for ${query.day}. Nothing changed; try again later.`
        : query.done === 'bad-day'
          ? 'Pick a day in the last 90 days, before today.'
          : '';
  const totals = stats.days.reduce(
    (t, d) => ({ views: t.views + d.views, clicks: t.clicks + d.clicks }),
    { views: 0, clicks: 0 }
  );

  return (
    <main className="font-app max-w-app-content mx-auto flex w-full flex-1 flex-col gap-6 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold">
          Growth
        </h1>
        <Link href="/staff" className="text-lv-link font-semibold">
          Reports and pauses
        </Link>
      </div>
      <p role="status" className="m-0 font-semibold empty:hidden">
        {said}
      </p>
      <nav aria-label="Range">
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
          {STAFF_RANGES.map((one) => (
            <li key={one}>
              <Link
                href={`/staff/stats?range=${one}`}
                aria-current={one === range ? 'page' : undefined}
                className={buttonClasses(one === range ? 'primary' : 'outline')}
              >
                Last {one} days
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <p className="text-lv-text-2 m-0" data-growth-through>
        {stats.from} to {stats.through}, UTC.{' '}
        {stats.todayRead
          ? 'Today is from Analytics Engine, the rest from the nightly totals.'
          : 'Today can’t be read right now, so this ends yesterday.'}{' '}
        Deleted pages never show. In the lists, anything seen fewer than{' '}
        {FOLD_BELOW} times is under Others.
      </p>

      <dl
        className="m-0 grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
        data-growth-top
      >
        {[
          ['views', 'Views', totals.views],
          ['clicks', 'Link clicks', totals.clicks],
          ['live', 'Live pages now', stats.livePages],
          ['published', 'First published', stats.published],
          ['activated', 'Activated', stats.activated],
        ].map(([id, label, value]) => (
          <div key={id} data-stat={id} className={card}>
            <dt className="text-lv-text-2 text-app-small font-semibold">
              {label}
            </dt>
            <dd className="text-app-title m-0 font-semibold tabular-nums">
              {n(Number(value))}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-lv-text-2 text-app-small m-0">
        Activated: first published in the range, with at least{' '}
        {ACTIVATION.views} views and {ACTIVATION.clicks} link click within{' '}
        {ACTIVATION.days} days (docs/FUNNEL.md).
      </p>

      <p data-missed-clicks className="m-0">
        {stats.missedClicks === null
          ? 'Whether every short link click was counted can’t be read right now.'
          : stats.missedClicks === 0
            ? 'Every short link click in the range was counted.'
            : `${n(stats.missedClicks)} short link ${stats.missedClicks === 1 ? 'click' : 'clicks'} in the range couldn’t be counted, so creators see too few. The sites Worker’s logs name the pages and links.`}
      </p>

      <section aria-labelledby="growth-days" className={card}>
        <h2 id="growth-days" className="text-app-heading m-0 font-semibold">
          By day
        </h2>
        <div
          className="max-h-96 overflow-auto"
          tabIndex={0}
          role="region"
          aria-label="By day, as a table"
        >
          <table className="w-full border-collapse text-left" data-growth-days>
            <thead className="text-lv-text-2 text-app-small">
              <tr>
                <th scope="col" className="py-1 pr-3">
                  Day
                </th>
                <th scope="col" className="py-1 pr-3 text-right">
                  Views
                </th>
                <th scope="col" className="py-1 pr-3 text-right">
                  Link clicks
                </th>
                <th scope="col" className="py-1 text-right">
                  Pages with views
                </th>
              </tr>
            </thead>
            <tbody>
              {[...stats.days].reverse().map((day) => (
                <tr
                  key={day.day}
                  data-day={day.day}
                  className="border-lv-line border-t"
                >
                  <th scope="row" className="py-1 pr-3 font-normal">
                    {day.day}
                  </th>
                  <td className="py-1 pr-3 text-right tabular-nums">
                    {n(day.views)}
                  </td>
                  <td className="py-1 pr-3 text-right tabular-nums">
                    {n(day.clicks)}
                  </td>
                  <td className="py-1 text-right tabular-nums">
                    {n(day.activePages)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section
        aria-labelledby="growth-growing"
        className={card}
        data-growth-growing
      >
        <h2 id="growth-growing" className="text-app-heading m-0 font-semibold">
          Growing pages
        </h2>
        <p className="text-lv-text-2 text-app-small m-0">
          Views in the last 7 full days against the 7 before.
        </p>
        {stats.growing.length ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead className="text-lv-text-2 text-app-small">
                <tr>
                  <th scope="col" className="py-1 pr-3">
                    Page
                  </th>
                  <th scope="col" className="py-1 pr-3 text-right">
                    This week
                  </th>
                  <th scope="col" className="py-1 pr-3 text-right">
                    Week before
                  </th>
                  <th scope="col" className="py-1 pr-3 text-right">
                    Growth
                  </th>
                  <th scope="col" className="py-1">
                    Most from
                  </th>
                </tr>
              </thead>
              <tbody>
                {stats.growing.map((page) => (
                  <tr
                    key={page.siteId}
                    data-growing={page.handle}
                    className="border-lv-line border-t"
                  >
                    <th scope="row" className="py-1 pr-3 font-normal">
                      <a
                        href={`https://${siteAddress(page.handle)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-lv-link break-all"
                      >
                        {page.handle}
                      </a>
                    </th>
                    <td className="py-1 pr-3 text-right tabular-nums">
                      {n(page.views)}
                    </td>
                    <td className="py-1 pr-3 text-right tabular-nums">
                      {n(page.viewsBefore)}
                    </td>
                    <td className="py-1 pr-3 text-right">{page.growth}</td>
                    <td className="py-1">
                      {page.topChannel ? channelName(page.topChannel) : '–'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-lv-text-2 m-0">Nothing yet.</p>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <List
          id="channels"
          title="Where visitors come from"
          rows={stats.channels}
          name={channelName}
        />
        <List id="referrers" title="Referring sites" rows={stats.referrers} />
        <List
          id="destinations"
          title="Where creators send visitors"
          rows={stats.destinations}
        />
        <List
          id="sections"
          title="Sections pressed"
          rows={stats.blockTypes}
          name={sectionName}
        />
      </div>
      <List
        id="levuche"
        title="Levuche’s own links on pages"
        rows={stats.levucheLinks}
        name={(slot) => slot.replace(/_/g, ' ')}
      />
      <p className="text-lv-text-2 text-app-small m-0">
        Presses counted by ping on the pages. What those visitors do next on
        levuche.com and the app is in Google Analytics, session source
        levuche_page (docs/FUNNEL.md).
      </p>

      <section aria-labelledby="growth-rerun" className={card}>
        <h2 id="growth-rerun" className="text-app-heading m-0 font-semibold">
          Sum a day again
        </h2>
        <p className="m-0">
          If a night’s job missed a day, sum it again from Analytics Engine.
          Safe to repeat. Only the last 90 days can be.
        </p>
        <form action={rerunRollup} className="flex flex-wrap items-end gap-3">
          <DateField
            id="rerun-day"
            label="Day (UTC)"
            name="day"
            required
            defaultValue={utcDay(new Date(), 1) as Day}
            today={utcDay(new Date()) as Day}
            min={utcDay(new Date(), 90) as Day}
            max={utcDay(new Date()) as Day}
            className="w-auto min-w-60"
          />
          <PressOnce busy="Summing…" className={buttonClasses('outline')}>
            Sum it again
          </PressOnce>
        </form>
      </section>
    </main>
  );
}
