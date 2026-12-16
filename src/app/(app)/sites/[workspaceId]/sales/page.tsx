import { redirect } from 'next/navigation';
import { sellingTabPath } from '@/lib/selling/tabs';

type Props = { params: Promise<{ workspaceId: string }> };

/**
 * The Sales tab's old address (#438): its orders are Selling > Orders now
 * (#1065), the same table with search, filters and Refund.
 */
export default async function SalesPage({ params }: Props) {
  redirect(sellingTabPath((await params).workspaceId, 'orders'));
}
