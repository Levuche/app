import type { Metadata } from 'next';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { getSite } from '@/lib/sites';
import { productsOnPage } from '../load';
import { ProductsTable } from '../products-table';
import { SellingFrame, SetupPending, sellingScreen } from '../screen';

const AREA = CREATOR_SELLING_WORDS.area;

type Props = { params: Promise<{ workspaceId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `${AREA.screens.products.name}: ${site.name}` };
}

/**
 * Selling > Products (#1065): the page's products and the files their
 * downloads give (#1035), as wide as the screen allows. Changing them is
 * the owner's and admins' (`sell`); Buildbase checks each again.
 */
export default async function SellingProducts({ params }: Props) {
  const { workspaceId } = await params;
  const { access, start, pending } = await sellingScreen(workspaceId);
  if (pending && start)
    return (
      <SellingFrame tab="products">
        <SetupPending workspaceId={workspaceId} tab="products" start={start} />
      </SellingFrame>
    );
  return (
    <SellingFrame tab="products">
      <ProductsTable
        workspaceId={workspaceId}
        canManage={access.allows('sell')}
        onPage={await productsOnPage(access)}
      />
    </SellingFrame>
  );
}
