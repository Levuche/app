import { bannerToneClasses } from '@/lib/app-ui';
import Link from 'next/link';
import { PowerIcon } from '@/components/app-icons';
import { PressOnce } from '@/components/press-once';
import { type BillingHold, holdWords } from '@/lib/billing-events';
import { buttonClasses } from '@/lib/button';
import { setSiteOffline } from './actions';

const when = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', {
    dateStyle: 'long',
    timeZone: 'UTC',
  });

/**
 * Why Levuche took this page offline (#282): Buildbase took its payment
 * back (a refund, a dispute) or the time it was bought for ended. Once it
 * is bought again (Buy on the Publish screen), an admin puts it back online
 * here, which clears the notice; nothing is deleted meanwhile.
 */
export function BillingHoldNotice({
  workspaceId,
  hold,
  paid,
  canManage,
  canBuy,
}: {
  workspaceId: string;
  hold: BillingHold;
  /** Bought again since: Buildbase grants the `site` feature. */
  paid: boolean;
  canManage: boolean;
  canBuy: boolean;
}) {
  return (
    <section
      aria-labelledby="billing-hold"
      data-billing-hold={hold.reason}
      className={`font-app rounded-app-lg flex flex-col gap-3 p-4 ${bannerToneClasses.warn}`}
    >
      <h2 id="billing-hold" className="text-app-heading m-0">
        Your page was taken offline
      </h2>
      <p className="m-0">
        {holdWords(hold.reason, hold.cancelled)}
        {hold.at ? ` This happened on ${when(hold.at)}.` : ''} Visitors see that
        it isn’t available. Your draft, versions and link are all kept.
      </p>
      {paid ? (
        canManage ? (
          <form action={setSiteOffline} className="flex flex-col gap-3">
            <input type="hidden" name="workspaceId" value={workspaceId} />
            <input type="hidden" name="offline" value="false" />
            <p className="m-0">It’s bought again, so you can put it back.</p>
            <PressOnce
              busy="Putting it back…"
              className={buttonClasses('primary', 'self-start')}
            >
              <PowerIcon />
              Put back online
            </PressOnce>
          </form>
        ) : (
          <p className="m-0">
            It’s bought again, so an admin of this page can put it back online.
          </p>
        )
      ) : canBuy ? (
        <>
          <p className="m-0">
            Buy the page again to put it back online, at the same link.
          </p>
          <Link
            href={`/sites/${workspaceId}/publish#buy`}
            className={buttonClasses('primary', 'self-start')}
          >
            Buy your page
          </Link>
        </>
      ) : (
        <p className="m-0">
          An admin of this page can buy it again to put it back online.
        </p>
      )}
    </section>
  );
}
