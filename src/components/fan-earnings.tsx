import { SiteText } from '@levuche/ui';
import { formatPrice } from '@/lib/billing';
import type { FanRow } from '@/lib/selling/affiliate-page';
import { FAN_AFFILIATE_WORDS } from '@/lib/selling-copy';

const WORDS = FAN_AFFILIATE_WORDS.joined;

/**
 * What a fan earned from sharing a page, by currency: held, ready to pay
 * and paid. On the page to join (src/app/affiliates/join) and in their
 * account on the creator's own address (#381).
 */
export function FanEarnings({ totals }: { totals: FanRow['totals'] }) {
  if (!totals.length) return <SiteText>{WORDS.none}</SiteText>;
  return totals.map((one) => (
    <dl
      key={one.currency}
      className="m-0 grid grid-cols-1 gap-3 sm:grid-cols-3"
    >
      {(['held', 'ready', 'paid'] as const).map((key) => (
        <div
          key={key}
          className="border-site-border rounded-block-inner flex flex-col gap-1 border p-4"
        >
          <dt className="text-site-text-2 text-sm">{WORDS[key]}</dt>
          <dd className="m-0 text-xl font-bold">
            {formatPrice({ amount: one[key], currency: one.currency })}
          </dd>
        </div>
      ))}
    </dl>
  ));
}
