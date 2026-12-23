import { ownerAffiliateTerms } from '@/lib/selling/affiliate-terms';
import { sellerTermsVersions } from '@/lib/selling/decisions';
import { sellingRecords } from '@/lib/selling/records';
import { agreementsSkipped } from '@/lib/selling/switches';
import { database, type SiteAccess } from '@/lib/sites';

/**
 * Whether this page's owner agreed to the Seller terms that cover its own
 * affiliate programs (app#1018). Dev's SELLING_SKIP_AGREEMENTS counts them
 * as agreed, as it does the Seller terms.
 */
export async function affiliateTermsFor(site: SiteAccess['site']) {
  if (agreementsSkipped(process.env)) return 'agreed';
  const consents = await sellingRecords(
    await database(),
    site.workspaceId
  ).consents(site.id);
  return ownerAffiliateTerms(
    consents.filter((one) => one.kind === 'seller-terms'),
    sellerTermsVersions(process.env)
  );
}
