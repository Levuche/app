/**
 * Works a selling section's sale card out (#189), for showing it and again
 * when Put on sale is pressed: the section's product as Buildbase has it
 * now, the fee lines from Levuche's fee rule and the Stripe estimate, the
 * Seller terms version in effect, and the section's latest press. Fails
 * closed: anything it can't read means no card and no Put on sale.
 */
import type { D1Database } from '@cloudflare/workers-types';
import type { SellingSources } from '../selling.ts';
import { versionInEffect } from './current.ts';
import {
  feeRuleHash,
  feeRuleText,
  type FeeSplit,
  feeSplitForNow,
  stripeEstimateFor,
} from './fees.ts';
import { plansOf } from './memberships.ts';
import {
  itemSellOf,
  pageProduct,
  SECTION_ITEM_TYPES,
  SECTION_PRICE_MODES,
} from './products.ts';
import { sellingRecords } from './records.ts';
import {
  distinctPrices,
  isShipped,
  shippingCheck,
  stockTotal,
} from './shipped.ts';
import { presetAmounts, presetsFit, TIP_JAR } from './tips.ts';
import {
  cardOf,
  feePercentWords,
  saleCardState,
  staleByDetails,
  staleByLength,
  type SaleCardView,
} from './sale-card.ts';

export interface SaleCardLoad {
  db: D1Database;
  workspaceId: string;
  siteId: string;
  block: { id: string; type: string; props: Record<string, unknown> };
  sources: Pick<
    SellingSources,
    'item' | 'feeRule' | 'feeLimit' | 'termsVersions' | 'shipping'
  >;
  /**
   * Whether the workspace's item is still a draft, read as its seller
   * (#787: an agent may pick a draft product). Left out, a product buyers
   * can't see reads as gone.
   */
  isDraft?: (itemId: string) => Promise<boolean>;
  /** The deploy's settings: STRIPE_FEE_ESTIMATE. */
  env: Readonly<Record<string, string | undefined>>;
  now?: Date;
}

/**
 * Why there's no card:
 * - `no-product`: no product picked yet.
 * - `product-draft`: the product is still a draft, so buyers can't see it.
 * - `product-gone`: the product, its price or its type no longer fits.
 * - `cant-check`: Buildbase didn't answer.
 * - `no-fees`: the fee lines can't be worked out honestly.
 * - `no-terms`: no Seller terms version is in effect.
 * - `tip-amounts`: a Tip jar's amounts don't all fit its price (#361).
 * - `no-shipping`: no rate can send a shipped product (#349).
 * - `no-weight`: a rate goes by weight and one of its sizes has none.
 */
export type SaleCardMissing =
  | 'no-product'
  | 'product-draft'
  | 'product-gone'
  | 'cant-check'
  | 'no-fees'
  | 'no-terms'
  | 'tip-amounts'
  | 'no-shipping'
  | 'no-weight';

/**
 * The card, with the fee rule it states as `feeRuleText` writes it: kept in
 * the terms archive before a press is recorded (#1550).
 */
export type SaleCardLoaded =
  { ok: SaleCardView; feeRule: string } | { missing: SaleCardMissing };

export async function loadSaleCard(
  load: SaleCardLoad
): Promise<SaleCardLoaded> {
  const { block, workspaceId } = load;
  const sell = itemSellOf(block.props.sell);
  const types =
    SECTION_ITEM_TYPES[block.type as keyof typeof SECTION_ITEM_TYPES];
  const modes =
    SECTION_PRICE_MODES[block.type as keyof typeof SECTION_PRICE_MODES];
  if (!sell || !types || !modes) return { missing: 'no-product' };
  let item, rule, versions, feeLimit;
  try {
    [item, rule, versions, feeLimit] = await Promise.all([
      load.sources.item(sell.itemId),
      load.sources.feeRule(workspaceId),
      load.sources.termsVersions(),
      load.sources.feeLimit?.(workspaceId),
    ]);
  } catch {
    return { missing: 'cant-check' };
  }
  const card =
    pageProduct(item, workspaceId, types, modes) && item
      ? cardOf(sell, item, modes)
      : null;
  if (!item && load.isDraft) {
    try {
      if (await load.isDraft(sell.itemId)) return { missing: 'product-draft' };
    } catch {
      return { missing: 'cant-check' };
    }
  }
  if (!item || !card) return { missing: 'product-gone' };
  // A Tip jar goes on sale only with amounts its buy page takes (#361).
  if (block.type === TIP_JAR && !presetsFit(presetAmounts(block.props), card))
    return { missing: 'tip-amounts' };
  // Something shipped (#349): what the card says about sending it, and the
  // fee lines at each different price of its sizes.
  let ships: SaleCardView['ships'];
  if (isShipped(card.typeKey)) {
    let shipping;
    try {
      shipping = await load.sources.shipping(workspaceId);
    } catch {
      return { missing: 'cant-check' };
    }
    const found = shipping
      ? shippingCheck(shipping, item, card.currency)
      : ({ problem: 'no-rate' } as const);
    if ('problem' in found)
      return {
        missing: found.problem === 'no-weight' ? 'no-weight' : 'no-shipping',
      };
    ships = { ...found.ok, stock: stockTotal(item) };
  }
  // A free claim has no fee and no card fee (#343, decision 4), so it
  // needs no Stripe estimate.
  const split =
    card.priceMode === 'free'
      ? {
          currency: card.currency.toLowerCase(),
          buyerPays: 0,
          fee: 0,
          stripeFee: 0,
          creatorGets: 0,
        }
      : feeSplitForNow(
          card.amount,
          card.currency,
          rule,
          stripeEstimateFor(load.env.STRIPE_FEE_ESTIMATE)
        );
  if (!split) return { missing: 'no-fees' };
  const prices = distinctPrices(card.choices);
  const splits: FeeSplit[] = [];
  if (prices.length > 1)
    for (const amount of prices) {
      const one = feeSplitForNow(
        amount,
        card.currency,
        rule,
        stripeEstimateFor(load.env.STRIPE_FEE_ESTIMATE)
      );
      if (!one) return { missing: 'no-fees' };
      splits.push(one);
    }
  // Pay what you want: the lines at the suggested amount too (#357).
  const suggestedSplit =
    card.priceMode === 'pwyw' &&
    typeof card.suggested === 'number' &&
    card.suggested !== card.amount
      ? feeSplitForNow(
          card.suggested,
          card.currency,
          rule,
          stripeEstimateFor(load.env.STRIPE_FEE_ESTIMATE)
        )
      : null;
  // Custom work (#348): the lines for each package, at its whole price.
  const packages = item.service?.tiers.map((tier) =>
    feeSplitForNow(
      tier.amount,
      card.currency,
      rule,
      stripeEstimateFor(load.env.STRIPE_FEE_ESTIMATE)
    )
  );
  if (packages?.some((one) => !one)) return { missing: 'no-fees' };
  // A membership (#346): the lines of one payment, for each tier and period.
  const plans = [];
  for (const plan of item.membership ? plansOf(item.membership) : []) {
    const one = feeSplitForNow(
      plan.amount,
      card.currency,
      rule,
      stripeEstimateFor(load.env.STRIPE_FEE_ESTIMATE)
    );
    if (!one) return { missing: 'no-fees' };
    plans.push({ plan, split: one });
  }
  const terms = versionInEffect(versions, load.now ?? new Date());
  if (!terms) return { missing: 'no-terms' };
  const latest = await sellingRecords(load.db, workspaceId).latestConfirmation(
    load.siteId,
    block.id
  );
  return {
    ok: {
      state: saleCardState(latest, card, sell),
      title: item.title,
      split,
      ...(suggestedSplit ? { suggestedSplit } : {}),
      ...(splits.length ? { splits } : {}),
      ...(ships ? { ships } : {}),
      feePercent: feePercentWords(rule),
      ...(feeLimit ? { feeLimit } : {}),
      ...(item.call ? { call: item.call } : {}),
      ...(staleByLength(latest, card) ? { lengthChanged: true as const } : {}),
      ...(item.service && packages
        ? { service: { terms: item.service, splits: packages as FeeSplit[] } }
        : {}),
      ...(item.membership
        ? { membership: { terms: item.membership, plans } }
        : {}),
      ...(staleByDetails(latest, card)
        ? { detailsChanged: true as const }
        : {}),
      shown: {
        card,
        feeRuleHash: await feeRuleHash(rule),
        termsVersion: terms.version,
      },
    },
    feeRule: feeRuleText(rule),
  };
}
