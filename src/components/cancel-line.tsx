'use client';

import { cn } from '@levuche/kit';
import { useSay } from '@/components/app-words';
import { CANCEL_LINE, REFUND_POLICY_URL } from '@/lib/cancel';

/**
 * Beside every button that buys something from Levuche: that it can be
 * cancelled within 14 days and where. The EU's rules want it said before
 * paying, and Levuche's Refund policy gives it to everyone. Settings has the
 * button itself (cancel-purchases.tsx).
 */
export function CancelLine({ className }: { className?: string }) {
  const say = useSay();
  return (
    <p
      data-cancel-line=""
      className={cn('text-lv-text-2 text-app-small m-0', className)}
    >
      {say(CANCEL_LINE)}{' '}
      <a
        href={REFUND_POLICY_URL}
        target="_blank"
        rel="noopener"
        className="text-lv-link font-semibold underline-offset-4 hover:underline"
      >
        {say('Refund policy')}
        <span className="sr-only"> {say('(opens in a new tab)')}</span>
      </a>
    </p>
  );
}
