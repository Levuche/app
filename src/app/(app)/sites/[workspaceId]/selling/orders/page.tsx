import type { Metadata } from 'next';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { getSite } from '@/lib/sites';
import { OrdersTable } from '../orders-table';
import { SellingFrame, sellingScreen } from '../screen';

const AREA = CREATOR_SELLING_WORDS.area;

type Props = { params: Promise<{ workspaceId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `${AREA.screens.orders.name}: ${site.name}` };
}

/**
 * Selling > Orders (#1065), where the Sales tab (#438) and Settings >
 * Selling's Orders tab (#1036) were: what was bought and by whom, each
 * order in a sheet with Refund. Buyers' names and emails are for the
 * owner and admins (`seeSales`, checked by sellingScreen); refunds need
 * `sell`, and Buildbase checks both again.
 */
export default async function SellingOrders({ params }: Props) {
  const { workspaceId } = await params;
  const { access } = await sellingScreen(workspaceId);
  return (
    <SellingFrame tab="orders">
      <OrdersTable
        workspaceId={workspaceId}
        canRefund={access.allows('sell')}
      />
    </SellingFrame>
  );
}
