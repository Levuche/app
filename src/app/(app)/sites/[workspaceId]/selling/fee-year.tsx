import { LocalTime } from '@/components/local-time';
import { formatPrice } from '@/lib/billing';
import { type FeeYear, feeYearState } from '@/lib/selling/fee-year';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';

const WORDS = CREATOR_SELLING_WORDS.area.feeYear;

/**
 * Where the page stands with the most Levuche's fee takes in a year, on
 * Selling > Overview: what it has paid of it, and the day the count starts
 * again. Drawn with the page, only while Buildbase holds a limit.
 */
export function FeeYearCard({ year }: { year: FeeYear }) {
  const state = feeYearState(year);
  const most = formatPrice({ amount: year.limit, currency: year.currency });
  return (
    <section
      data-fee-year={state}
      className="border-lv-line rounded-app-md flex min-w-0 flex-col gap-2 border px-4 py-3"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="text-app-body-strong m-0 font-semibold">
          {WORDS.title}
        </h3>
        <p className="m-0 font-semibold tabular-nums">
          {WORDS.paid(
            formatPrice({ amount: year.paid, currency: year.currency }),
            most
          )}
        </p>
      </div>
      {/* The words above say the same, so the bar is only for the eye. */}
      <div
        aria-hidden
        className="bg-lv-surface-2 h-2 overflow-hidden rounded-full"
      >
        <div
          className="bg-lv-link h-full rounded-full"
          style={{ width: `${(year.paid / year.limit) * 100}%` }}
        />
      </div>
      <p className="text-lv-text-2 m-0">
        {state === 'not-started' || !year.endsAt ? (
          WORDS.notStarted(most)
        ) : (
          <>
            {state === 'reached' ? WORDS.reached : WORDS.counting(most)}{' '}
            <LocalTime iso={year.endsAt} style="date" />.
          </>
        )}{' '}
        {WORDS.stripe}
      </p>
    </section>
  );
}
