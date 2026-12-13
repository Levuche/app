import type { DayTotals, Range } from '@/lib/page-stats';

/** One bar: a day, or a month on the 12-month view. */
interface Bar {
  key: string;
  label: string;
  views: number;
  clicks: number;
  published: boolean;
}

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** 2026-12-06 → 6 Dec; 2026-12 → Dec 2026. Plain words, UTC days. */
const dayLabel = (day: string) =>
  `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
const monthLabel = (month: string) =>
  `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

/** Days as they are up to 90 days; months for the 12-month view. */
export function chartBars(
  days: DayTotals[],
  range: Range,
  published: string[]
): Bar[] {
  const live = new Set(published);
  if (range !== 365)
    return days.map((one) => ({
      key: one.day,
      label: dayLabel(one.day),
      views: one.views,
      clicks: one.links + one.clicks,
      published: live.has(one.day),
    }));
  const months = new Map<string, Bar>();
  for (const one of days) {
    const key = one.day.slice(0, 7);
    const bar = months.get(key) ?? {
      key,
      label: monthLabel(key),
      views: 0,
      clicks: 0,
      published: false,
    };
    bar.views += one.views;
    bar.clicks += one.links + one.clicks;
    bar.published ||= live.has(one.day);
    months.set(key, bar);
  }
  return [...months.values()];
}

const n = (value: number) => value.toLocaleString('en');

/**
 * Views over the range as one series of bars in the brand colour (so no
 * legend: the heading names it), anchored to the baseline with rounded
 * tops and a small gap. A dot under a bar marks a day a version went live.
 * Each bar shows its numbers on hover; the same numbers are in the table
 * under "Show as a table", which is what keyboards and screen readers use.
 */
export function ViewsChart({
  days,
  range,
  published,
}: {
  days: DayTotals[];
  range: Range;
  published: string[];
}) {
  const bars = chartBars(days, range, published);
  const top = Math.max(1, ...bars.map((bar) => bar.views));
  const unit = range === 365 ? 'month' : 'day';
  const anyPublished = bars.some((bar) => bar.published);
  return (
    <section
      aria-labelledby="stats-chart"
      data-stats-chart={unit}
      className="bg-lv-surface border-lv-line rounded-app-lg p-card flex min-w-0 flex-col gap-3 border"
    >
      <h2 id="stats-chart" className="text-app-heading m-0 font-semibold">
        Views by {unit}
      </h2>
      <div className="flex min-w-0 gap-2">
        <div
          aria-hidden
          className="text-lv-text-2 text-app-small flex h-40 shrink-0 flex-col justify-between text-right tabular-nums"
        >
          <span>{n(top)}</span>
          <span>0</span>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div
            role="img"
            aria-label={`Views by ${unit}, ${bars[0]?.label ?? ''} to ${bars.at(-1)?.label ?? ''}, highest ${n(top)}.`}
            className="border-lv-line relative flex h-40 items-end gap-[2px] border-t border-b border-dashed"
          >
            {bars.map((bar, at) => (
              <div
                key={bar.key}
                data-bar={bar.key}
                data-views={bar.views}
                className="group/bar relative flex h-full min-w-0 flex-1 items-end"
              >
                <span
                  className="bg-lv-primary group-hover/bar:bg-lv-primary-hover block w-full rounded-t-[4px]"
                  style={{
                    height: bar.views
                      ? `max(2px, ${(bar.views / top) * 100}%)`
                      : 0,
                  }}
                />
                <span
                  aria-hidden
                  className={`bg-lv-tooltip text-lv-on-tooltip text-app-small pointer-events-none absolute bottom-full z-30 mb-2 rounded-md px-2 py-1 whitespace-nowrap opacity-0 shadow-md transition-opacity group-hover/bar:opacity-100 motion-reduce:transition-none ${
                    at < bars.length / 3
                      ? 'left-0'
                      : at > (bars.length * 2) / 3
                        ? 'right-0'
                        : 'left-1/2 -translate-x-1/2'
                  }`}
                >
                  <span className="block font-semibold">{bar.label}</span>
                  {n(bar.views)} views · {n(bar.clicks)} clicks
                  {bar.published ? (
                    <span className="block">New version went live</span>
                  ) : null}
                </span>
              </div>
            ))}
          </div>
          {anyPublished ? (
            <div aria-hidden className="flex h-2 gap-[2px]">
              {bars.map((bar) => (
                <span key={bar.key} className="flex flex-1 justify-center">
                  {bar.published ? (
                    <span
                      data-published={bar.key}
                      className="bg-lv-text block size-2 rounded-full"
                    />
                  ) : null}
                </span>
              ))}
            </div>
          ) : null}
          <div
            aria-hidden
            className="text-lv-text-2 text-app-small flex justify-between gap-3"
          >
            <span>{bars[0]?.label}</span>
            <span>{bars.at(-1)?.label}</span>
          </div>
        </div>
      </div>
      {anyPublished ? (
        <p className="text-lv-text-2 text-app-small m-0 flex items-center gap-2">
          <span aria-hidden className="bg-lv-text block size-2 rounded-full" />A
          new version went live that {unit}.
        </p>
      ) : null}
      <details data-stats-table>
        <summary className="text-lv-link cursor-pointer">
          Show as a table
        </summary>
        <div
          className="mt-3 max-h-80 overflow-y-auto"
          tabIndex={0}
          aria-label={`Views by ${unit}, as a table`}
          role="region"
        >
          <table className="w-full border-collapse text-left">
            <thead className="text-lv-text-2 text-app-small">
              <tr>
                <th scope="col" className="py-1 pr-3 font-semibold">
                  {unit === 'day' ? 'Day' : 'Month'}
                </th>
                <th scope="col" className="py-1 pr-3 text-right font-semibold">
                  Views
                </th>
                <th scope="col" className="py-1 text-right font-semibold">
                  Clicks
                </th>
              </tr>
            </thead>
            <tbody>
              {bars.map((bar) => (
                <tr key={bar.key} className="border-lv-line border-t">
                  <th scope="row" className="py-1 pr-3 font-normal">
                    {bar.label}
                    {bar.published ? ' (new version)' : ''}
                  </th>
                  <td className="py-1 pr-3 text-right tabular-nums">
                    {n(bar.views)}
                  </td>
                  <td className="py-1 text-right tabular-nums">
                    {n(bar.clicks)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
