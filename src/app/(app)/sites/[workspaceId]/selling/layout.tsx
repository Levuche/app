import { buyerEmailsOn } from '@/lib/selling/buyer-news';
import {
  coursesOn,
  discountCodesOn,
  ownerAffiliatesOn,
  sellingVisible,
} from '@/lib/selling/switches';
import { getSite } from '@/lib/sites';
import { SellingMenu } from './selling-menu';

/**
 * The Selling area (#1065): its sub-menu beside each of its screens, for
 * those who see sales (the owner and admins, `seeSales`) where selling
 * shows. Anyone else gets the screen alone, which says what they can do.
 */
export default async function SellingLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  const { site, allows } = await getSite(workspaceId);
  if (!sellingVisible(site, process.env) || !allows('seeSales'))
    return <>{children}</>;
  return (
    <div
      data-selling-area
      className="font-app flex w-full min-w-0 flex-1 flex-col lg:flex-row"
    >
      <SellingMenu
        workspaceId={workspaceId}
        emails={buyerEmailsOn(process.env)}
        codes={discountCodesOn(process.env)}
        courses={coursesOn(process.env)}
        affiliates={ownerAffiliatesOn(process.env)}
      />
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
