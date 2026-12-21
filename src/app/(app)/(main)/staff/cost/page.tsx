import type { Metadata } from 'next';
import { readAppUsage, readCloudflareUsage } from '@/lib/cloudflare-usage';
import { statsReader } from '@/lib/page-stats-env';
import {
  type CostLine,
  costLines,
  costPerMillionVisits,
  costTotal,
  PRICES,
  thisAndLastMonth,
  type Usage,
} from '@/lib/running-cost';
import { database } from '@/lib/sites';
import { requireStaff } from '@/lib/staff-session';

export const metadata: Metadata = { title: 'Running cost' };

const card =
  'bg-lv-surface border-lv-line rounded-app-lg p-card flex min-w-0 flex-col gap-3 border';

const dollars = (amount: number) =>
  amount.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

function amountOf(value: number, unit: CostLine['unit']) {
  if (unit === 'GB')
    return `${value.toLocaleString('en', { maximumFractionDigits: 2 })} GB`;
  const whole = Math.round(value).toLocaleString('en');
  return unit === 'ms' ? `${whole} ms` : whole;
}

const monthName = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

function Month({
  month,
  usage,
  current,
}: {
  month: string;
  usage: Usage;
  current: boolean;
}) {
  const lines = costLines(usage, month);
  const total = costTotal(lines);
  const perMillion = costPerMillionVisits(total.amount, usage.visits);
  const id = `cost-${month}`;
  return (
    <section
      aria-labelledby={id}
      className={card}
      data-cost-month={current ? 'this' : 'last'}
    >
      <h2 id={id} className="text-app-heading m-0 font-semibold">
        {monthName(month)}
        {current ? ' so far' : ''}
      </h2>
      <dl className="m-0 grid gap-3 sm:grid-cols-3">
        {[
          [
            'total',
            total.complete ? 'Cost' : 'Cost, at least',
            dollars(total.amount),
          ],
          [
            'visits',
            'Visits',
            usage.visits === undefined
              ? 'Can’t read'
              : usage.visits.toLocaleString('en'),
          ],
          [
            'per-million',
            'For each million visits',
            perMillion === null ? 'No visits yet' : dollars(perMillion),
          ],
        ].map(([key, label, value]) => (
          <div key={key} data-cost={key}>
            <dt className="text-lv-text-2 text-app-small font-semibold">
              {label}
            </dt>
            <dd className="text-app-title m-0 font-semibold tabular-nums">
              {value}
            </dd>
          </div>
        ))}
      </dl>
      {/* On a phone the table scrolls sideways, so the keyboard can reach it. */}
      <div
        className="overflow-x-auto"
        role="region"
        aria-label={`${monthName(month)} cost by part`}
        tabIndex={0}
      >
        <table className="w-full border-collapse text-left">
          <thead className="text-lv-text-2 text-app-small">
            <tr>
              <th scope="col" className="py-1 pr-3">
                Part
              </th>
              <th scope="col" className="py-1 pr-3 text-right">
                Used
              </th>
              <th scope="col" className="py-1 pr-3 text-right">
                Included
              </th>
              <th scope="col" className="py-1 text-right">
                Cost
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr
                key={line.id}
                data-cost-line={line.id}
                className="border-lv-line border-t align-top"
              >
                <th scope="row" className="min-w-36 py-1 pr-3 font-normal">
                  {line.label}
                  {line.note ? <sup aria-hidden="true">*</sup> : null}
                </th>
                <td className="py-1 pr-3 text-right whitespace-nowrap tabular-nums">
                  {line.id === 'base'
                    ? ''
                    : line.used === null
                      ? 'Can’t read'
                      : amountOf(line.used, line.unit)}
                </td>
                <td className="py-1 pr-3 text-right whitespace-nowrap tabular-nums">
                  {line.included ? amountOf(line.included, line.unit) : ''}
                </td>
                <td className="py-1 text-right whitespace-nowrap tabular-nums">
                  {line.amount === null ? '' : dollars(line.amount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul
        className="text-lv-text-2 text-app-small m-0 flex list-none flex-col gap-1 p-0"
        data-cost-notes
      >
        {lines
          .filter((line) => line.note)
          .map((line) => (
            <li key={line.id}>
              * {line.label}: {line.note}
            </li>
          ))}
      </ul>
      {usage.workers?.length ? (
        <p className="text-lv-text-2 text-app-small m-0" data-cost-workers>
          Requests by Worker:{' '}
          {usage.workers
            .map(
              (one) =>
                `${one.name || 'unnamed'} ${one.requests.toLocaleString('en')}`
            )
            .join(', ')}
          .
        </p>
      ) : null}
    </section>
  );
}

/**
 * Levuche's running cost on Cloudflare (#549): this month so far and last
 * month, part by part, with cost for each million visits. Staff only;
 * "not found" for anyone else.
 */
export default async function StaffCostPage() {
  await requireStaff();
  const [current, last] = thisAndLastMonth(new Date());
  const [reader, db] = await Promise.all([statsReader(), database()]);
  const read = async (month: string): Promise<Usage> => {
    const [cloudflare, app] = await Promise.all([
      readCloudflareUsage(reader, month),
      readAppUsage(db, month).catch((error) => {
        console.error('Running cost: the database couldn’t be read', error);
        return {};
      }),
    ]);
    return { ...cloudflare, ...app };
  };
  const [now, before] = await Promise.all([read(current), read(last)]);

  return (
    <main className="font-app max-w-app-content mx-auto flex w-full flex-1 flex-col gap-6 p-4 md:p-6">
      <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold">
        Running cost
      </h1>
      <p className="text-lv-text-2 m-0" data-cost-about>
        What Levuche’s Cloudflare account used, at Cloudflare’s prices as read
        on {PRICES.checked}. Workers, the database and pictures count the whole
        account, dev included. Visits are people’s page views up to yesterday.
        Own domains are those set up now. Workers Logs and anything else
        Cloudflare bills are on its Billing page, where the budget alert is set.
      </p>
      <Month month={current} usage={now} current />
      <Month month={last} usage={before} current={false} />
    </main>
  );
}
