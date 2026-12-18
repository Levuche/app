import Link from 'next/link';
import { bannerToneClasses } from '@/lib/app-ui';
import { buttonClasses } from '@/lib/button';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import type { SellingNotices as Notices } from '@/lib/selling-events';

const WORDS = CREATOR_SELLING_WORDS.homeNotices;

/**
 * What Buildbase's selling events say needs the creator (#351): an order a
 * buyer disputed with their bank, and a payout the bank turned down. Shown
 * on Home to the owner and admins (`seeSales`, like every money notice,
 * docs/ROLES.md), each with a link into the Selling area. A dispute's
 * notice goes once it closes, won or lost; a payout's once a later payout
 * reaches the bank.
 */
export function SellingNotices({
  workspaceId,
  notices,
}: {
  workspaceId: string;
  notices: Notices;
}) {
  const disputes = notices.disputes.length;
  if (!disputes && !notices.payoutFailed) return null;
  return (
    <>
      {disputes ? (
        <section
          aria-labelledby="selling-dispute"
          data-selling-notice="dispute"
          className={`font-app rounded-app-lg flex flex-col gap-3 p-4 ${bannerToneClasses.warn}`}
        >
          <h2 id="selling-dispute" className="text-app-heading m-0">
            {WORDS.dispute.title}
          </h2>
          <p className="m-0">{WORDS.dispute.body(disputes)}</p>
          <Link
            href={`/sites/${workspaceId}/selling/orders`}
            className={buttonClasses('secondary', 'self-start')}
          >
            {WORDS.dispute.link}
          </Link>
        </section>
      ) : null}
      {notices.payoutFailed ? (
        <section
          aria-labelledby="selling-payout"
          data-selling-notice="payout-failed"
          className={`font-app rounded-app-lg flex flex-col gap-3 p-4 ${bannerToneClasses.warn}`}
        >
          <h2 id="selling-payout" className="text-app-heading m-0">
            {WORDS.payoutFailed.title}
          </h2>
          <p className="m-0">{WORDS.payoutFailed.body}</p>
          <Link
            href={`/sites/${workspaceId}/selling/payouts`}
            className={buttonClasses('secondary', 'self-start')}
          >
            {WORDS.payoutFailed.link}
          </Link>
        </section>
      ) : null}
    </>
  );
}
