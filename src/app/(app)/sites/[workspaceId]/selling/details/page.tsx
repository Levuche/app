import type { Metadata } from 'next';
import { siteStore } from '@/lib/db';
import { readSellerContact } from '@/lib/seller-contact';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { database, getSite } from '@/lib/sites';
import { SellingFrame, sellingScreen } from '../screen';
import { SellerContactForm } from '../seller-contact';

const AREA = CREATOR_SELLING_WORDS.area;

type Props = { params: Promise<{ workspaceId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `${AREA.screens.details.name}: ${site.name}` };
}

/**
 * Selling > Seller details (#1065): the email and address buyers see at
 * checkout and on their order page. Open before the page can sell, since
 * Publish asks for it (seller-contact-missing). Changing it is `sell`'s.
 */
export default async function SellerDetails({ params }: Props) {
  const { workspaceId } = await params;
  const { access } = await sellingScreen(workspaceId, { needsSale: false });
  const contact = readSellerContact(
    await siteStore(await database(), { workspaceId }).legal(access.site.id)
  );
  return (
    <SellingFrame tab="details" wide={false}>
      <SellerContactForm
        workspaceId={workspaceId}
        canManage={access.allows('sell')}
        contact={contact}
      />
    </SellingFrame>
  );
}
