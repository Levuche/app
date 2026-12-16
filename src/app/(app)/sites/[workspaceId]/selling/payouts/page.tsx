import type { Metadata } from 'next';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { getSite } from '@/lib/sites';
import { SellingFrame, SetupPending, sellingScreen } from '../screen';
import { SellerPayments } from '../seller-screens';

const AREA = CREATOR_SELLING_WORDS.area;

type Props = { params: Promise<{ workspaceId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `${AREA.screens.payouts.name}: ${site.name}` };
}

/**
 * Selling > Payouts (#1065): the payments account, its balance, payouts
 * and documents, in Buildbase's own screen. Stripe stays the owner's
 * (`connectPayouts`); Buildbase checks again.
 */
export default async function SellingPayouts({ params }: Props) {
  const { workspaceId } = await params;
  const { access, start, pending } = await sellingScreen(workspaceId);
  if (pending && start)
    return (
      <SellingFrame tab="payouts">
        <SetupPending workspaceId={workspaceId} tab="payouts" start={start} />
      </SellingFrame>
    );
  return (
    <SellingFrame tab="payouts">
      <SellerPayments
        workspaceId={workspaceId}
        canManage={access.allows('connectPayouts')}
        showStats={false}
        pageName={access.site.name}
      />
    </SellingFrame>
  );
}
