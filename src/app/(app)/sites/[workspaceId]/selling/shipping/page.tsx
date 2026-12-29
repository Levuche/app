import type { Metadata } from 'next';
import { emailFirst } from '@/lib/guest';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { getSite } from '@/lib/sites';
import { SellingFrame, SetupPending, sellingScreen } from '../screen';
import { ShippingRates } from './shipping-rates';

const AREA = CREATOR_SELLING_WORDS.area;

type Props = { params: Promise<{ workspaceId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `${AREA.screens.shipping.name}: ${site.name}` };
}

/**
 * Selling > Shipping (#349, #399): the creator's own rates, for every
 * product they ship. The owner and admins change them (`sell`); Buildbase
 * checks `workspace:selling:manage` again on every save. The browser saves
 * them with the person's own session, and no agent tool reaches them.
 */
export default async function SellingShipping({ params }: Props) {
  const { workspaceId } = await params;
  const { access, start, pending } = await sellingScreen(workspaceId);
  if (pending && start)
    return (
      <SellingFrame tab="shipping" workspaceId={workspaceId} start={start}>
        <SetupPending workspaceId={workspaceId} tab="shipping" start={start} />
      </SellingFrame>
    );
  return (
    <SellingFrame
      tab="shipping"
      workspaceId={workspaceId}
      start={start}
      wide={false}
    >
      <ShippingRates
        workspaceId={workspaceId}
        // A guest gives an email first, as on Products (#1275).
        canManage={access.allows('sell') && !emailFirst(access, 'sell')}
      />
    </SellingFrame>
  );
}
