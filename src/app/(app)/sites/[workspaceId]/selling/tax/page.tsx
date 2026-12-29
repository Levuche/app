import type { Metadata } from 'next';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { getSite } from '@/lib/sites';
import { SellingFrame, SetupPending, sellingScreen } from '../screen';
import { SellerTax } from '../seller-screens';

const AREA = CREATOR_SELLING_WORDS.area;

type Props = { params: Promise<{ workspaceId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `${AREA.screens.tax.name}: ${site.name}` };
}

/**
 * Selling > Tax at checkout: Buildbase's own choice of whether Stripe Tax
 * adds tax when a buyer pays. A one-time choice, so it sits with setting
 * up. The owner changes it (`connectPayouts`); an admin reads it and is
 * told to ask. Buildbase checks again.
 */
export default async function SellingTax({ params }: Props) {
  const { workspaceId } = await params;
  const { access, start, pending } = await sellingScreen(workspaceId);
  if (pending && start)
    return (
      <SellingFrame tab="tax" workspaceId={workspaceId} start={start}>
        <SetupPending workspaceId={workspaceId} tab="tax" start={start} />
      </SellingFrame>
    );
  return (
    <SellingFrame
      tab="tax"
      workspaceId={workspaceId}
      start={start}
      wide={false}
    >
      <SellerTax
        workspaceId={workspaceId}
        canManage={access.allows('connectPayouts')}
      />
    </SellingFrame>
  );
}
