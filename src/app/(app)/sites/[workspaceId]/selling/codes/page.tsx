import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { siteStore } from '@/lib/db';
import { emailFirst } from '@/lib/guest';
import { siteAddress } from '@/lib/handle';
import { takesCodes } from '@/lib/selling/codes';
import { serviceOf } from '@/lib/selling/services';
import { discountCodesOn } from '@/lib/selling/switches';
import { sellingTabPath } from '@/lib/selling/tabs';
import { TIP_TYPE } from '@/lib/selling/tips';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { database, getSite, type SiteAccess } from '@/lib/sites';
import { SellingFrame, SetupPending, sellingScreen } from '../screen';
import { DiscountCodes } from './discount-codes';

const AREA = CREATOR_SELLING_WORDS.area;

type Props = { params: Promise<{ workspaceId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `${AREA.screens.codes.name}: ${site.name}` };
}

/**
 * The buy pages of the live page that take a code, by product, for links
 * with one typed in. None while it isn't live, or when they can't be read.
 */
async function buyPages({ site }: Pick<SiteAccess, 'site'>) {
  if (site.status !== 'live' || !site.liveVersion) return [];
  try {
    const sales = await siteStore(await database(), {
      workspaceId: site.workspaceId,
    }).selling.pinnedSales(site.id, site.liveVersion);
    return sales
      .filter(
        (one) =>
          one.typeKey !== TIP_TYPE &&
          takesCodes({ mode: one.priceMode ?? 'fixed' }) &&
          !serviceOf(one)?.tiers.every((tier) => tier.depositBps !== null)
      )
      .map((one) => ({
        itemId: one.itemId,
        url: `https://${siteAddress(site.handle)}/buy/${encodeURIComponent(one.blockId)}`,
      }));
  } catch {
    return [];
  }
}

/**
 * Selling > Discount codes (#263): the page's own codes, kept by its
 * workspace in Buildbase. Those who see sales see them; the owner and
 * admins who sell change them (`sell`), and Buildbase checks the person on
 * every save. While codes are switched off, the address leads to Selling.
 */
export default async function SellingCodes({ params }: Props) {
  const { workspaceId } = await params;
  if (!discountCodesOn(process.env))
    redirect(sellingTabPath(workspaceId, 'overview'));
  const { access, start, pending } = await sellingScreen(workspaceId);
  if (pending && start)
    return (
      <SellingFrame tab="codes">
        <SetupPending workspaceId={workspaceId} tab="codes" start={start} />
      </SellingFrame>
    );
  return (
    <SellingFrame tab="codes">
      <DiscountCodes
        workspaceId={workspaceId}
        siteId={access.site.id}
        // A guest gives an email first (#1275).
        canManage={access.allows('sell') && !emailFirst(access, 'sell')}
        buyPages={await buyPages(access)}
      />
    </SellingFrame>
  );
}
