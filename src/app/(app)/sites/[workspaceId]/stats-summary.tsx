import Link from 'next/link';
import type { ReactNode } from 'react';
import { Skeleton } from '@/components/app-ui/loading';
import { buttonClasses } from '@/lib/button';
import { visitsOf } from '@/lib/page-stats';
import { siteStats } from '@/lib/page-stats-env';
import { channelName, clickRate, STATS_WORDS } from '@/lib/stats-words';

const n = (value: number) => value.toLocaleString('en');

/** The card, with its heading and its way to the Stats tab always there. */
function Card({
  workspaceId,
  className,
  children,
}: {
  workspaceId: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby="stats-summary"
      data-stats-summary
      className={className}
    >
      <h2 id="stats-summary" className="text-app-heading m-0">
        Last 7 days
      </h2>
      {children}
      <Link
        href={`/sites/${workspaceId}/stats?range=7`}
        className={buttonClasses('outline', 'self-start')}
      >
        See all stats
      </Link>
    </section>
  );
}

/** The card while the numbers are read, the size it will be. */
export function StatsWaiting(props: {
  workspaceId: string;
  className: string;
}) {
  return (
    <Card {...props}>
      <p role="status" className="sr-only">
        Getting your stats…
      </p>
      <div className="grid grid-cols-3 gap-3" data-stats-waiting>
        {['Views', 'Link clicks', 'Click rate'].map((label) => (
          <div key={label} className="flex flex-col gap-1">
            <Skeleton className="h-4 w-16 max-w-full" />
            <Skeleton className="h-7 w-12 max-w-full" />
          </div>
        ))}
      </div>
      <Skeleton className="h-5 w-52 max-w-full" />
      <Skeleton className="h-5 w-44 max-w-full" />
    </Card>
  );
}

/**
 * Home's stats card (#461): the last 7 days' views and link clicks, the
 * channel most visitors came from and the link pressed most, with a link to
 * the Stats tab. Shown once the page has been live. It reads the stats
 * itself, inside a Suspense, so the rest of Home never waits for them; when
 * they can't be read, it says so.
 */
export async function StatsSummary({
  workspaceId,
  siteId,
  className,
}: {
  workspaceId: string;
  siteId: string;
  className: string;
}) {
  const answer = await siteStats(siteId, 7, {
    only: ['channel', 'link', 'short_link'],
  }).catch(() => null);
  const report = answer?.ok ? answer.report : null;
  const clicks = report ? report.totals.links + report.totals.clicks : 0;
  const topLink = report
    ? [
        ...report.links.map((one) => ({
          name: one.label || 'A link',
          count: one.count,
        })),
        ...report.shortLinks.map((one) => ({
          name: `/go/${one.name}`,
          count: one.count,
        })),
      ].sort((a, b) => b.count - a.count)[0]
    : undefined;
  // Where visits came from, not moves between the site's own pages (#22).
  const topChannel = report?.channels.find((one) => one.value !== 'internal');
  return (
    <Card workspaceId={workspaceId} className={className}>
      {!report ? (
        <p className="text-lv-text-2 m-0" data-stats-unavailable>
          {STATS_WORDS.unavailable}
        </p>
      ) : !report.totals.views && !clicks ? (
        <p className="text-lv-text-2 m-0" data-stats-empty>
          {STATS_WORDS.empty}
        </p>
      ) : (
        <>
          <dl className="m-0 grid grid-cols-3 gap-3">
            <div data-stat="views" className="flex flex-col">
              <dt className="text-lv-text-2 text-app-label">
                {report.inner.now ? 'Visits' : 'Views'}
              </dt>
              <dd className="text-app-metric m-0 tabular-nums">
                {n(visitsOf(report).now)}
              </dd>
            </div>
            <div data-stat="clicks" className="flex flex-col">
              <dt className="text-lv-text-2 text-app-label">Link clicks</dt>
              <dd className="text-app-metric m-0 tabular-nums">{n(clicks)}</dd>
            </div>
            <div data-stat="rate" className="flex flex-col">
              <dt className="text-lv-text-2 text-app-label">Click rate</dt>
              <dd className="text-app-metric m-0 tabular-nums">
                {clickRate(clicks, visitsOf(report).now)}
              </dd>
            </div>
          </dl>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {topChannel ? (
              <li data-top-channel={topChannel.value}>
                Most came from <strong>{channelName(topChannel.value)}</strong>
              </li>
            ) : null}
            {topLink ? (
              <li data-top-link className="break-words">
                Pressed most: <strong>{topLink.name}</strong>
              </li>
            ) : null}
          </ul>
        </>
      )}
    </Card>
  );
}
