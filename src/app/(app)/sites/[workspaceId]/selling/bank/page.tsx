import type { Metadata } from 'next';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { getSite } from '@/lib/sites';
import { SellingFrame, SetupPending, sellingScreen } from '../screen';
import { SellerStripeScreen } from '../seller-screens';

const AREA = CREATOR_SELLING_WORDS.area;

type Props = { params: Promise<{ workspaceId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `${AREA.screens.bank.name}: ${site.name}` };
}

/**
 * Selling > Bank account: Stripe's own account screen, with the business
 * details and the bank account payouts go to. The owner's alone
 * (`connectPayouts`); an admin is told who to ask. Buildbase checks again.
 */
export default async function SellingBank({ params }: Props) {
  const { workspaceId } = await params;
  const { access, start, pending } = await sellingScreen(workspaceId);
  if (pending && start)
    return (
      <SellingFrame tab="bank" workspaceId={workspaceId} start={start}>
        <SetupPending workspaceId={workspaceId} tab="bank" start={start} />
      </SellingFrame>
    );
  return (
    <SellingFrame tab="bank" workspaceId={workspaceId} start={start}>
      {access.allows('connectPayouts') ? (
        <SellerStripeScreen workspaceId={workspaceId} screen="bank" />
      ) : (
        <p className="text-lv-text-2 m-0" data-selling-owner-only="bank">
          {AREA.ownerOnly.bank}
          {access.ownerName ? ` ${AREA.ownerOnly.ask(access.ownerName)}` : ''}
        </p>
      )}
    </SellingFrame>
  );
}
