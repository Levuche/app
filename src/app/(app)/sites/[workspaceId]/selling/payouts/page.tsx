import type { Metadata } from 'next';
import { sellingTabPath } from '@/lib/selling/tabs';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { getSite } from '@/lib/sites';
import { SellingFrame, SetupPending, sellingScreen } from '../screen';
import { PayoutsAccount, SellerStripeScreen } from '../seller-screens';

const AREA = CREATOR_SELLING_WORDS.area;

type Props = { params: Promise<{ workspaceId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `${AREA.screens.payouts.name}: ${site.name}` };
}

/**
 * Selling > Payouts (#1065): the payments account's line, then the
 * balance and every payout, the width of the room. Bank account, Tax at
 * checkout and Documents are screens of their own. Stripe stays the
 * owner's (`connectPayouts`); Buildbase checks again.
 */
export default async function SellingPayouts({ params }: Props) {
  const { workspaceId } = await params;
  const { access, start, pending } = await sellingScreen(workspaceId);
  if (pending && start)
    return (
      <SellingFrame tab="payouts" workspaceId={workspaceId} start={start}>
        <SetupPending workspaceId={workspaceId} tab="payouts" start={start} />
      </SellingFrame>
    );
  return (
    <SellingFrame tab="payouts" workspaceId={workspaceId} start={start}>
      <PayoutsAccount
        workspaceId={workspaceId}
        bankHref={
          access.allows('connectPayouts')
            ? sellingTabPath(workspaceId, 'bank')
            : null
        }
      />
      <SellerStripeScreen workspaceId={workspaceId} screen="payouts" />
    </SellingFrame>
  );
}
