import { isSafeHref } from '@levuche/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BuyerPreview } from '@/components/buyer-preview';
import { readSellerContact } from '@/lib/seller-contact';
import { currentSessionId } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import { blockPanel } from '@/lib/blocks';
import { siteStore } from '@/lib/db';
import { readDesign } from '@/lib/design';
import { pageTheme } from '@/lib/page-fonts';
import { siteAddress } from '@/lib/handle';
import { readItemForBuyers, sellingSources } from '@/lib/selling';
import { previewPolicyHrefs, previewSeller } from '@/lib/selling/buyer-preview';
import { TIP_TYPE } from '@/lib/selling/tips';
import { asksToRemind, buyerEmailsOn } from '@/lib/selling/buyer-news';
import { buyAmount } from '@/lib/selling/price-terms';
import { productPriceWords } from '@/lib/selling/service-words';
import { itemSellOf, SECTION_ITEM_TYPES } from '@/lib/selling/products';
import {
  loadSaleCard,
  type SaleCardMissing,
} from '@/lib/selling/sale-card-load';
import { sellingPaths } from '@/lib/selling/gates';
import { buildbaseSellerItems, draftCheck } from '@/lib/selling/seller-items';
import { sellingVisible } from '@/lib/selling/switches';
import { NOTHING_PICKED, shipView } from '@/lib/selling/ship-buy';
import { BUYER_SELLING_WORDS, CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { countryName } from '@/lib/stats-words';
import { siteName } from '@/lib/sharing';
import { database, getSite, sitePolicies } from '@/lib/sites';

const WORDS = CREATOR_SELLING_WORDS.buyerPreview;
const CARD = CREATOR_SELLING_WORDS.saleCard.missing;
const MISSING: Record<SaleCardMissing, string> = {
  'no-product': CARD.noProduct,
  'product-draft': CARD.productDraft,
  'product-gone': CARD.productGone,
  'cant-check': CARD.cantCheck,
  'no-fees': CARD.noFees,
  'no-terms': CARD.noTerms,
  'tip-amounts': CARD.tipAmounts,
  'no-shipping': CARD.noShipping,
  'no-weight': CARD.noWeight,
};
const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';

type Props = { params: Promise<{ workspaceId: string; blockId: string }> };

export const metadata: Metadata = { title: WORDS.title };

/**
 * See what buyers see (#189): a selling section's buyer journey, from the
 * draft, with the product and price as Buildbase has them now and the
 * page's own look and policies. Owner and admins only (`sell`), as the
 * sale card it opens from is theirs, and only where selling shows.
 */
export default async function BuyersPage({ params }: Props) {
  const { workspaceId, blockId } = await params;
  const { site, allows } = await getSite(workspaceId);
  if (!allows('sell') || !sellingVisible(site, process.env)) notFound();

  const db = await database();
  const store = siteStore(db, { workspaceId });
  const [draft, written] = await Promise.all([
    store.draft(site.id),
    sitePolicies(workspaceId, site.id),
  ]);
  if (!draft) notFound();
  const page = draft.pages.find((one) =>
    one.blocks.some((block) => block.id === blockId)
  );
  const block = page?.blocks.find((one) => one.id === blockId);
  if (!page || !block || !Object.hasOwn(SECTION_ITEM_TYPES, block.type))
    notFound();
  const props = (block.props ?? {}) as Record<string, unknown>;

  const sessionId = await currentSessionId();
  const sources = sellingSources({
    serverUrl: buildbase.serverUrl,
    sessionId,
  });
  const card = await loadSaleCard({
    db,
    workspaceId,
    siteId: site.id,
    block: { id: block.id, type: block.type, props },
    sources,
    isDraft: draftCheck(
      buildbaseSellerItems({ serverUrl: buildbase.serverUrl, sessionId }),
      workspaceId
    ),
    env: process.env,
  });
  const sell = itemSellOf(props.sell);
  const item =
    'ok' in card && sell
      ? await readItemForBuyers({
          serverUrl: buildbase.serverUrl,
          sessionId,
          itemId: sell.itemId,
          variantId: sell.variantId,
        }).catch(() => null)
      : null;

  // Something shipped (#400): the form a buyer meets first, with its options,
  // the countries the creator's rates reach and what shipping costs.
  const shown = 'ok' in card ? card.ok.shown.card : null;
  const shipping =
    shown && item?.ship
      ? await sources.shipping(workspaceId).catch(() => null)
      : null;
  const ship =
    shown && item?.ship && shipping
      ? shipView(
          {
            live: item.live,
            ship: item.ship,
            sale: shown,
            shipping,
            buyerCountries: item.buyerCountries,
            here: null,
          },
          NOTHING_PICKED,
          BUYER_SELLING_WORDS.checkout.ship,
          countryName
        )
      : undefined;

  const base = `https://${siteAddress(site.handle)}`;
  const pageName = siteName(draft.pages, site.handle);
  const back = sellingPaths(workspaceId).section(blockId);

  return (
    <>
      <main className="font-app max-w-app-content mx-auto flex w-full flex-1 flex-col gap-6 p-4 md:p-6">
        <Link href={back} className={`${link} self-start`}>
          {WORDS.back}
        </Link>
        <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold">
          {WORDS.title}
        </h1>
        {'ok' in card ? (
          <div className="max-w-180">
            <BuyerPreview
              block={{ id: block.id, type: block.type, props }}
              section={blockPanel(block.type)?.label ?? WORDS.title}
              theme={pageTheme(readDesign(draft.theme), [{ props }])}
              product={card.ok.title}
              price={
                ship?.priceLine ??
                productPriceWords(
                  {
                    amount: card.ok.shown.card.amount,
                    currency: card.ok.shown.card.currency,
                    service: card.ok.service?.terms,
                    membership: card.ok.membership?.terms,
                  },
                  CREATOR_SELLING_WORDS.price
                )
              }
              ship={ship}
              amount={{
                amount: card.ok.shown.card.amount,
                currency: card.ok.shown.card.currency,
                choices: card.ok.shown.card.choices,
                service: card.ok.service?.terms,
                membership: card.ok.membership?.terms,
              }}
              buyAmount={buyAmount(card.ok.shown.card)}
              claim={card.ok.shown.card.priceMode === 'free'}
              news={buyerEmailsOn(process.env)}
              remind={asksToRemind(process.env, {
                claim: card.ok.shown.card.priceMode === 'free',
                tip: card.ok.shown.card.typeKey === TIP_TYPE,
                legal: draft.legal,
              })}
              seller={previewSeller(item?.sellerName ?? null, pageName)}
              contact={readSellerContact(draft.legal)}
              refundText={item?.refundPolicy ?? ''}
              policies={previewPolicyHrefs(
                draft.legal,
                written,
                base,
                isSafeHref
              )}
              liveHref={`${base}/`}
              split={card.ok.split}
              plans={card.ok.membership?.plans}
              feePercent={card.ok.feePercent}
            />
          </div>
        ) : (
          <p className="m-0" data-buyer-preview="missing">
            {MISSING[card.missing]}
          </p>
        )}
      </main>
    </>
  );
}
