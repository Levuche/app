import {
  type BuyAmount,
  OrderSummary,
  PreviewMode,
  SALE_SPLIT_LABELS,
  SaleSplit,
  type SiteTheme,
} from '@levuche/ui';
import type { ReactNode } from 'react';
import { BuyView } from '@/components/buy-view';
import { CreatorPage } from '@/components/creator-page';
import { pageBlocks } from '@/components/page-blocks';
import type { Block } from '@/lib/db';
import type { SellerContact } from '@/lib/seller-contact';
import { OrderContact } from '@/components/seller-contact-lines';
import type { FeeSplit } from '@/lib/selling/fees';
import { serviceSummary } from '@/lib/selling/service-buy';
import { membershipSummary } from '@/lib/selling/membership-buy';
import type {
  MembershipPlan,
  MembershipTerms,
} from '@/lib/selling/memberships';
import { planPrice } from '@/lib/selling/membership-words';
import type { ServiceTerms } from '@/lib/selling/services';
import type { ShipView } from '@/lib/selling/ship-buy';
import type { PreviewPolicyKind } from '@/lib/selling/buyer-preview';
import { HONEYPOT_FIELD } from '@/lib/selling/buy';
import { FREE_CLAIM_DELIVERY } from '@/lib/selling/decisions';
import { BUYER_SELLING_WORDS, CREATOR_SELLING_WORDS } from '@/lib/selling-copy';

const WORDS = CREATOR_SELLING_WORDS.buyerPreview;
const SPLIT = CREATOR_SELLING_WORDS.saleSplit;
const EACH = CREATOR_SELLING_WORDS.saleCard.membership;
const hint = 'text-lv-text-2 text-app-small m-0';

/** One step of the journey: its number and name, then what the buyer sees. */
function Step({
  number,
  name,
  id,
  children,
}: {
  number: number;
  name: string;
  id: string;
  children: ReactNode;
}) {
  return (
    <li data-preview-step={id} className="flex flex-col gap-2">
      <h2 className="font-app-display text-app-heading text-lv-text m-0 font-semibold">
        <span className="text-lv-text-2">
          {WORDS.stepLabel} {number}
        </span>{' '}
        {name}
      </h2>
      {children}
    </li>
  );
}

/** A frame around one page the buyer sees, in the page's look. */
const frame =
  'border-lv-line rounded-app-lg overflow-hidden border bg-white text-base';

/**
 * See what buyers see (#189, BuyerPreviewFlow): a selling section's buyer
 * journey in four frames, drawn with the same pieces the live page and its
 * buy page use (pageBlocks, BuyView, ui's OrderSummary) with the page's
 * real look and policies, then what the creator gets from each sale.
 *
 * Nothing in it sells: the section is drawn as a picture (inert), the
 * checkout form is disabled, and Stripe's own page is only a grey frame
 * standing for it, never redrawn.
 */
export function BuyerPreview({
  block,
  section,
  theme,
  product,
  price,
  amount,
  buyAmount,
  seller,
  contact,
  refundText,
  policies,
  liveHref,
  split,
  plans,
  feePercent,
  claim = false,
  ship,
  news = false,
  remind = false,
}: {
  /** The selling section as the draft has it. */
  block: Pick<Block, 'id' | 'type' | 'props'>;
  /** What the editor calls the section, as Featured product. */
  section: string;
  theme?: SiteTheme;
  /** The product's name, as Buildbase has it. */
  product: string;
  /** The price as it will be charged, written by the app. */
  price: string;
  /** The same price, for the section's own price line. */
  amount: {
    amount: number;
    currency: string;
    choices?: string | null;
    service?: ServiceTerms;
    membership?: MembershipTerms;
  };
  /** Pay what you want: the buy page's amount box, shown disabled. */
  buyAmount?: BuyAmount;
  seller: string;
  /** How buyers reach the seller, from the draft (readSellerContact). */
  contact?: SellerContact | null;
  refundText: string;
  policies: Partial<Record<PreviewPolicyKind, string>>;
  /** The live page's address, for Back to the page. */
  liveHref: string;
  split: FeeSplit;
  /** A membership's prices (#346), each with what it leaves. */
  plans?: readonly { plan: MembershipPlan; split: FeeSplit }[];
  feePercent: string;
  /**
   * A Free download (#365): the claim page, no payment step, and the
   * page a claim ends on (FREE_CLAIM_DELIVERY).
   */
  claim?: boolean;
  /** Something shipped (#400): the buy page's options, country and shipping. */
  ship?: ShipView;
  /** Buyers are asked whether the seller may email them (#279). */
  news?: boolean;
  /** And whether to remind them if they don't finish paying (#279). */
  remind?: boolean;
}) {
  const buyPath = `/buy/${block.id}`;
  const shownPrice = claim ? BUYER_SELLING_WORDS.price.free : price;
  const labels = {
    buyerPays: SPLIT.buyerPays,
    fee: SPLIT.levucheFee(feePercent),
    stripeFee: SPLIT.cardFee,
    creatorGets: SPLIT.youGet,
    free: SALE_SPLIT_LABELS.free,
  };
  return (
    <div data-buyer-preview className="flex flex-col gap-6">
      <p className="m-0">{WORDS.lead(section)}</p>
      <ol className="m-0 flex list-none flex-col gap-8 p-0">
        <Step number={1} name={WORDS.steps.onPage} id="on-page">
          <div className={frame} aria-hidden inert data-preview-frame>
            <PreviewMode>
              <CreatorPage
                blocks={pageBlocks([block], undefined, {
                  forVisitors: true,
                  sales: { [block.id]: { ...amount, buyHref: buyPath } },
                })}
                frame="column"
                theme={theme}
                preview
              />
            </PreviewMode>
          </div>
        </Step>
        <Step number={2} name={WORDS.steps.checkout} id="checkout">
          <fieldset
            disabled
            className={`${frame} m-0 min-w-0 p-0`}
            data-preview-frame
          >
            <BuyView
              state="open"
              claim={claim ? { honeypot: HONEYPOT_FIELD } : undefined}
              title={product}
              price={price}
              amount={buyAmount}
              service={
                amount.service
                  ? serviceSummary(
                      amount.service,
                      amount.currency,
                      {},
                      BUYER_SELLING_WORDS.service.buy
                    )
                  : undefined
              }
              membership={
                amount.membership
                  ? membershipSummary(
                      amount.membership,
                      amount.currency,
                      BUYER_SELLING_WORDS.membership,
                      seller
                    )
                  : undefined
              }
              seller={seller}
              contact={contact}
              refundText={refundText}
              termsHref={policies.terms}
              refundHref={policies.refund}
              privacyHref={policies.privacy}
              ship={ship}
              shippingHref={policies.shipping}
              action={buyPath}
              news={news}
              remind={remind}
              home={liveHref}
              theme={theme}
            />
          </fieldset>
        </Step>
        {claim ? null : (
          <Step number={3} name={WORDS.steps.payment} id="payment">
            <div
              className="border-lv-line rounded-app-lg bg-lv-surface-2 flex flex-col gap-1 border p-4"
              data-preview-payment
            >
              <p className="m-0 font-semibold">{WORDS.paymentFrame.title}</p>
              <p className="m-0">{seller}</p>
              <p className="m-0 font-semibold tabular-nums">{price}</p>
              {refundText ? (
                <p className={hint}>{WORDS.paymentFrame.refunds(refundText)}</p>
              ) : null}
              <p className={hint}>{WORDS.paymentFrame.note}</p>
            </div>
          </Step>
        )}
        <Step number={claim ? 3 : 4} name={WORDS.steps.order} id="order">
          <div className={frame} data-preview-frame>
            <CreatorPage
              frame="column"
              theme={theme}
              blocks={[
                {
                  id: 'order',
                  kind: 'band',
                  children: (
                    <div className="flex flex-col gap-5">
                      <OrderSummary
                        title={product}
                        price={shownPrice}
                        seller={seller}
                        state={
                          claim && FREE_CLAIM_DELIVERY === 'email'
                            ? 'check-email'
                            : 'paid'
                        }
                        headingAs="h2"
                        backHref={liveHref}
                      />
                      {contact ? (
                        <OrderContact seller={seller} contact={contact} />
                      ) : null}
                    </div>
                  ),
                },
              ]}
            />
          </div>
          <p className={hint}>{WORDS.receipt}</p>
        </Step>
      </ol>
      <section
        aria-labelledby="what-you-get"
        className="bg-lv-surface border-lv-line rounded-app-lg p-card flex flex-col gap-2 border"
        data-what-you-get
      >
        <h2
          id="what-you-get"
          className="font-app-display text-app-heading text-lv-text m-0 font-semibold"
        >
          {WORDS.whatYouGet.title}
        </h2>
        <p className="m-0">
          {plans
            ? WORDS.whatYouGet.forEachPayment(product)
            : WORDS.whatYouGet.forEachSale(product)}
        </p>
        {plans ? (
          plans.map(({ plan, split: each }) => (
            <div key={plan.variantId} className="flex flex-col gap-1">
              <p className={hint} data-plan-split={plan.period}>
                {EACH.planSplit(
                  plan.tier.name,
                  planPrice(plan, each.currency, BUYER_SELLING_WORDS.membership)
                )}
              </p>
              <SaleSplit split={{ ...each, free: false }} labels={labels} />
            </div>
          ))
        ) : (
          <SaleSplit split={{ ...split, free: claim }} labels={labels} />
        )}
        {claim ? null : (
          <>
            <p className={hint}>{SPLIT.payout}</p>
            <p className={hint}>{WORDS.whatYouGet.refunds}</p>
          </>
        )}
      </section>
    </div>
  );
}
