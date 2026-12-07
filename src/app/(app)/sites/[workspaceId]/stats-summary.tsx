import Link from 'next/link';
import { buttonClasses } from '@/lib/button';
import type { StatsAnswer } from '@/lib/page-stats-rollup';
import { channelName, clickRate, STATS_WORDS } from '@/lib/stats-words';

const n = (value: number) => value.toLocaleString('en');

/**
 * Home's stats card (#461): the last 7 days' views and link clicks, the
 * channel most visitors came from and the link pressed most, with a link to
 * the Stats tab. Shown once the page has been live.
 */
export function StatsSummary({
  workspaceId,
  answer,
  className,
}: {
  workspaceId: string;
  answer: StatsAnswer | null;
  className: string;
}) {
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
  const topChannel = report?.channels[0];
  return (
    <section
      aria-labelledby="stats-summary"
      data-stats-summary
      className={className}
    >
      <h2 id="stats-summary" className="text-lead m-0 font-semibold">
        Last 7 days
      </h2>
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
              <dt className="text-lv-text-2 text-small">Views</dt>
              <dd className="text-title m-0 font-bold tabular-nums">
                {n(report.totals.views)}
              </dd>
            </div>
            <div data-stat="clicks" className="flex flex-col">
              <dt className="text-lv-text-2 text-small">Link clicks</dt>
              <dd className="text-title m-0 font-bold tabular-nums">
                {n(clicks)}
              </dd>
            </div>
            <div data-stat="rate" className="flex flex-col">
              <dt className="text-lv-text-2 text-small">Click rate</dt>
              <dd className="text-title m-0 font-bold tabular-nums">
                {clickRate(clicks, report.totals.views)}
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
      <Link
        href={`/sites/${workspaceId}/stats?range=7`}
        className={buttonClasses('outline', 'self-start')}
      >
        See all stats
      </Link>
    </section>
  );
}
