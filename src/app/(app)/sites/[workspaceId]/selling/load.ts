import { after } from 'next/server';
import { currentSessionId } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import { siteStore } from '@/lib/db';
import type { SellerDetails } from '@/lib/seller-contact';
import { sellerTermsVersions } from '@/lib/selling/decisions';
import {
  sellerTermsDoc,
  type ShownTerms,
  termsChangedAlert,
} from '@/lib/selling/seller-terms-text';
import {
  buildbaseStartSelling,
  loadStartSelling,
  type StartSelling,
  type WhoAsked,
} from '@/lib/selling/start-selling';
import {
  readKnownDetails,
  withKnownDetails,
} from '@/lib/selling/seller-details';
import { keepSellerRef } from '@/lib/selling/switches';
import { type PageSection, sectionsByItem } from '@/lib/selling/product-rows';
import { appUrl } from '@/lib/site';
import { database, type SiteAccess, sitePolicies } from '@/lib/sites';
import { emailConfig, sendTransactionalEmail } from '@/lib/transactional-email';

/**
 * Tells the team when the published Seller terms no longer match their
 * version's hash (seller-terms-text.ts), to the same inbox as reports
 * (REPORT_ALERT_TO). Once per version and text: Buildbase's idempotency
 * key keeps a reload from sending it again within a day.
 */
async function tellStaff(terms: ShownTerms) {
  const email = emailConfig(process.env);
  const to = process.env.REPORT_ALERT_TO?.trim();
  if (!email || !to) return;
  await sendTransactionalEmail(
    email,
    { to, ...termsChangedAlert(terms, appUrl) },
    `seller-terms-changed-${terms.version ?? 'none'}-${terms.textHash ?? 'none'}`,
    'Seller terms alert not sent'
  );
}

/**
 * Start selling for the page `access` loaded (#187), worked out from
 * Buildbase (as the signed-in creator's session), the published Seller
 * terms and the page's own policies. Null when anything didn't answer.
 */
export async function startSellingFor({
  site,
  paid,
  memberNames,
}: Pick<
  SiteAccess,
  'site' | 'paid' | 'memberNames'
>): Promise<StartSelling | null> {
  const { workspaceId } = site;
  const db = await database();
  const [legal, written] = await Promise.all([
    siteStore(db, { workspaceId }).legal(site.id),
    sitePolicies(workspaceId, site.id),
  ]);
  return loadStartSelling({
    db,
    workspaceId,
    site,
    paid,
    members: new Set(memberNames.keys()),
    legal,
    written,
    env: process.env,
    sources: {
      ...buildbaseStartSelling({
        serverUrl: buildbase.serverUrl,
        sessionId: await currentSessionId(),
      }),
      termsVersions: () => sellerTermsVersions(process.env),
      termsDoc: sellerTermsDoc({
        serverUrl: buildbase.serverUrl,
        token: process.env.BUILDBASE_API_TOKEN,
      }),
    },
    onTermsChanged: tellStaff,
    // Who sells here is kept once, after the answer: the page never waits.
    onSeller: (sellerId) => {
      if (!site.sellerRef)
        after(() =>
          keepSellerRef(db, site.id, sellerId).catch((error: unknown) =>
            console.error(
              JSON.stringify({
                message: 'Could not keep the seller of a page',
                error: error instanceof Error ? error.message : 'unknown',
              })
            )
          )
        );
    },
  });
}

/**
 * The seller's details for the form that changes them: as saved here, and
 * while Buildbase asks who sells (#1554), as it has them, since the invoice
 * details may have been changed there since.
 */
export async function sellerDetailsFor(
  workspaceId: string,
  saved: SellerDetails,
  who: Pick<WhoAsked, 'asked' | 'started'> | undefined
) {
  if (!who?.asked) return { saved, details: saved, known: null };
  const { shown, known } = withKnownDetails(
    saved,
    who.started
      ? await readKnownDetails({
          serverUrl: buildbase.serverUrl,
          sessionId: await currentSessionId(),
          workspaceId,
        })
      : {}
  );
  return { saved, details: shown, known };
}

/**
 * The page's sections that show each product, by item id (#1035), from
 * its draft: what the Products table's "On your page" says. Empty when the
 * draft can't be read, so the table says "Not on your page" rather than
 * failing.
 */
export async function productsOnPage(
  access: SiteAccess
): Promise<Record<string, PageSection[]>> {
  try {
    const { site } = access;
    const draft = await siteStore(await database(), {
      workspaceId: site.workspaceId,
    }).draft(site.id);
    return sectionsByItem(draft);
  } catch {
    return {};
  }
}
