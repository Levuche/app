'use client';

import { SALE_SPLIT_LABELS, SaleSplit } from '@levuche/ui';
import { useEffect, useId, useState } from 'react';
import { useToast } from '@/components/app-ui/toast';
import { formatPrice } from '@/lib/billing';
import { buttonClasses } from '@/lib/button';
import { lengthWords } from '@/lib/selling/calls';
import { sellerTermsHref } from '@/lib/selling/decisions';
import { planPrice } from '@/lib/selling/membership-words';
import { BUYER_SELLING_WORDS, CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import type { SaleCardView } from '@/lib/selling/sale-card';
import type {
  SaleCardLoaded,
  SaleCardMissing,
} from '@/lib/selling/sale-card-load';
import { site } from '@/lib/site';
import { payNow } from '@/lib/selling/services';
import { productPriceWords } from '@/lib/selling/service-words';
import { isShipped } from '@/lib/selling/shipped';
import { countryName } from '@/lib/stats-words';
import { TIP_TYPE } from '@/lib/selling/tips';
import { readSaleCard } from './actions';

const WORDS = CREATOR_SELLING_WORDS.saleCard;
const SPLIT = CREATOR_SELLING_WORDS.saleSplit;
const hint = 'text-lv-text-2 text-app-small m-0';
const link = 'text-lv-link font-semibold';

const MISSING: Record<SaleCardMissing, string> = {
  'no-product': WORDS.missing.noProduct,
  'product-draft': WORDS.missing.productDraft,
  'product-gone': WORDS.missing.productGone,
  'cant-check': WORDS.missing.cantCheck,
  'no-fees': WORDS.missing.noFees,
  'no-terms': WORDS.missing.noTerms,
  'tip-amounts': WORDS.missing.tipAmounts,
  'no-shipping': WORDS.missing.noShipping,
  'no-weight': WORDS.missing.noWeight,
};

type Read =
  | { state: 'loading' }
  | { state: 'missing'; message: string }
  | { state: 'card'; card: SaleCardView };

/** readSaleCard's answer, as the card shows it. */
export type SaleCardAnswer = SaleCardLoaded | { error: string };

/**
 * A press that moved the section to its product's price now (#1444): the
 * section's new `sell` and saved time, as pickProduct answers a pick.
 */
export interface SaleMoved {
  sell: Record<string, unknown>;
  updatedAt: string;
}

function cardRead(answer: SaleCardAnswer): Read {
  if ('ok' in answer) return { state: 'card', card: answer.ok };
  if ('missing' in answer)
    return { state: 'missing', message: MISSING[answer.missing] };
  return { state: 'missing', message: answer.error };
}

/**
 * A selling section's sale card (#189, SaleCardFlow version B), under its
 * product: the price, what a sale splits into, the download facts and the
 * small print, an unticked "I confirm the above" box and Put on sale.
 * Put on sale works only once the box is ticked, and records one press
 * for the card as shown. A card whose price, fee or terms changed after
 * the press reads as stale and asks for the box and a press again.
 * Only for the page's owner and admins (`canSell`) and a picked product.
 */
export function SaleCard({
  workspaceId,
  blockId,
  picked,
  canSell,
  initial,
  onPutOnSale,
}: {
  workspaceId: string;
  blockId: string;
  /**
   * The card as SellingPanel read it with the product list, for the
   * product picked then (#1280): shown at once, with no read of its own.
   */
  initial?: SaleCardAnswer;
  /**
   * The item the section sells. The editor keys the card by it, so a new
   * pick starts a fresh card: read again, box unticked.
   */
  picked: string | null;
  canSell: boolean;
  /**
   * After a press is recorded (#803): the editor reads the page's selling
   * checks again, so its Publish sheet knows the section is on sale. With
   * `moved`, the press also changed which price the section names (#1444).
   */
  onPutOnSale?: (moved?: SaleMoved) => void;
}) {
  const id = useId();
  const toast = useToast();
  const [read, setRead] = useState<Read>(() =>
    initial ? cardRead(initial) : { state: 'loading' }
  );
  // Read here only when the panel didn't: after a new pick.
  const [readOwn] = useState(!initial);
  const [ticked, setTicked] = useState(false);
  const [pressing, setPressing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!canSell || !picked || !readOwn) return;
    let open = true;
    readSaleCard(workspaceId, blockId)
      .then(cardRead)
      .catch((): Read => ({
        state: 'missing',
        message: WORDS.missing.cantCheck,
      }))
      .then((next) => {
        if (open) setRead(next);
      });
    return () => {
      open = false;
    };
  }, [canSell, picked, workspaceId, blockId, readOwn]);

  if (!canSell || !picked) return null;

  if (read.state === 'loading')
    return (
      <p className={hint} role="status" data-sale-card="loading">
        {WORDS.cardLoading}
      </p>
    );

  if (read.state === 'missing')
    return (
      <p className={hint} data-sale-card="missing">
        {read.message}
      </p>
    );

  const { card } = read;
  // Custom work (#348): its packages, delivery time and questions.
  const { service, membership } = card;
  const price = productPriceWords(
    {
      ...card.shown.card,
      service: service?.terms,
      membership: membership?.terms,
    },
    CREATOR_SELLING_WORDS.price
  );
  const money = (amount: number) =>
    formatPrice({ amount, currency: card.shown.card.currency });
  const pwyw = card.shown.card.priceMode === 'pwyw';
  // A tip (#361): its own facts and Seller terms heading.
  const tip = card.shown.card.typeKey === TIP_TYPE;
  // Something shipped (#349): its stock, where it goes and what sending it
  // costs, and the fee lines at each different price of its sizes.
  const shipped = isShipped(card.shown.card.typeKey);
  // A Free download (#365): "Free. No fee." in place of the four lines.
  const free = card.shown.card.priceMode === 'free';
  // A call (#369): its length, zone and the buyer's rules.
  const { call } = card;
  const minutes = card.shown.card.minutes;
  const labels = {
    buyerPays: SPLIT.buyerPays,
    fee: SPLIT.levucheFee(card.feePercent),
    stripeFee: SPLIT.cardFee,
    creatorGets: SPLIT.youGet,
    free: SALE_SPLIT_LABELS.free,
  };
  const stale = card.state === 'stale';
  const confirmed = card.state === 'confirmed';
  const small = free
    ? WORDS.free.smallPrint
    : WORDS.smallPrint(
        card.feePercent,
        card.feeLimit ? formatPrice(card.feeLimit) : undefined
      );
  // The Creator rules are part of the Seller terms (plan section 7); the
  // link opens the section for what this card sells (#189), `#free` for a
  // free claim (#365).
  const termsHref = sellerTermsHref(
    site.websiteUrl,
    card.shown.card.typeKey,
    card.shown.card.priceMode
  );

  const press = async () => {
    if (!ticked || pressing) return;
    setPressing(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/sites/${workspaceId}/sale-card`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ blockId, confirmed: true, shown: card.shown }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        card?: SaleCardView;
        message?: string;
        moved?: SaleMoved;
      };
      if (body.card) setRead({ state: 'card', card: body.card });
      if (!res.ok) {
        setMessage(body.message ?? WORDS.press.failed);
        // The section was saved even so: the editor keeps its saved time.
        if (body.moved) onPutOnSale?.(body.moved);
      } else {
        // The press confirms itself (#1040), with the step that's left:
        // it reaches buyers when the page is published.
        toast.show(WORDS.goesOnSale);
        onPutOnSale?.(body.moved);
      }
      setTicked(false);
    } catch {
      setMessage(WORDS.press.failed);
    } finally {
      setPressing(false);
    }
  };

  return (
    <section
      aria-labelledby={`${id}-status`}
      className="flex flex-col gap-2"
      data-sale-card={card.state}
    >
      <p id={`${id}-status`} className="m-0 font-semibold">
        {confirmed ? WORDS.goesOnSale : WORDS.notOnSaleYet}
      </p>
      {stale ? (
        <p className="m-0" role="alert" data-sale-card-stale>
          {shipped
            ? WORDS.shipped.changed
            : card.detailsChanged
              ? membership
                ? WORDS.membership.changed
                : WORDS.service.changed
              : card.lengthChanged && minutes
                ? WORDS.lengthChanged(lengthWords(minutes))
                : WORDS.priceChanged(price)}
        </p>
      ) : null}
      {service ? (
        <ul
          className="m-0 flex list-none flex-col gap-1 p-0"
          data-sale-card-service
        >
          {service.terms.tiers.map((tier) => {
            const { now, later } = payNow(tier);
            return (
              <li key={tier.variantId} data-sale-card-package>
                {WORDS.service.packageSplit(tier.name, money(tier.amount))}
                {later ? (
                  <span className={`${hint} block`}>
                    {WORDS.service.deposit(money(now), money(later))}
                  </span>
                ) : null}
              </li>
            );
          })}
          <li className={hint}>
            {WORDS.service.delivery(service.terms.days)}.{' '}
            {WORDS.service.questions(service.terms.questions.length)}
            {service.terms.questions.length ? ':' : '.'}
          </li>
          {service.terms.questions.map((one) => (
            <li key={one.key} className={hint} data-sale-card-question>
              {one.label}
            </li>
          ))}
        </ul>
      ) : null}
      {membership ? (
        <ul
          className="m-0 flex list-none flex-col gap-1 p-0"
          data-sale-card-membership
        >
          {membership.terms.tiers.map((tier) => (
            <li key={tier.id} data-sale-card-tier>
              {tier.name}
              {tier.perks.length ? (
                <span className={`${hint} block`}>
                  {tier.perks.join(' · ')}
                </span>
              ) : null}
            </li>
          ))}
          <li className={hint}>
            {membership.terms.trialDays
              ? `${WORDS.membership.trial(membership.terms.trialDays)}. `
              : null}
            {WORDS.membership.renews}
          </li>
        </ul>
      ) : null}
      {call && minutes ? (
        <p className={hint} data-sale-card-call>
          {[
            WORDS.call.length(minutes, call.timeZone),
            call.seats > 1 ? WORDS.call.seats(call.seats) : '',
            WORDS.call.rules(call, free),
          ]
            .filter(Boolean)
            .join(' ')}
        </p>
      ) : null}
      {pwyw || card.splits ? (
        <p className="m-0" data-sale-card-price>
          {price}
        </p>
      ) : null}
      {pwyw ? (
        <p className={hint} data-sale-card-split="least">
          {WORDS.atLeast(formatPrice(card.shown.card))}
        </p>
      ) : null}
      {card.ships ? (
        <p className={hint} data-sale-card-ships>
          {card.ships.stock === null
            ? ''
            : `${WORDS.shipped.stock(card.ships.stock)} `}
          {WORDS.shipped.ships(
            card.ships.countries.map(countryName).join(', '),
            card.ships.cheapest
              ? formatPrice({
                  amount: card.ships.cheapest,
                  currency: card.shown.card.currency,
                })
              : null
          )}
        </p>
      ) : null}
      {/* Folded once on sale (#1037); open while the box still asks the
          creator to confirm it, since the split is part of what they confirm. */}
      <details
        key={card.state}
        open={!confirmed}
        data-sale-card-split-details
        className="flex flex-col gap-2"
      >
        <summary className="cursor-pointer font-semibold">
          {WORDS.howItSplits}
        </summary>
        <div className="mt-2 flex flex-col gap-2">
          {card.splits ? (
            card.splits.map((split) => (
              <div
                key={split.buyerPays}
                className="flex flex-col gap-2"
                data-sale-card-split={split.buyerPays}
              >
                <p className={hint}>
                  {WORDS.shipped.at(
                    formatPrice({
                      amount: split.buyerPays,
                      currency: split.currency,
                    })
                  )}
                </p>
                <SaleSplit split={{ ...split, free: false }} labels={labels} />
              </div>
            ))
          ) : membership ? (
            <>
              <p className={hint}>{WORDS.membership.eachPayment}</p>
              {membership.plans.map(({ plan, split }) => (
                <div key={plan.variantId} className="flex flex-col gap-1">
                  <p className={hint} data-sale-card-split={plan.period}>
                    {WORDS.membership.planSplit(
                      plan.tier.name,
                      planPrice(
                        plan,
                        split.currency,
                        BUYER_SELLING_WORDS.membership
                      )
                    )}
                  </p>
                  <SaleSplit
                    split={{ ...split, free: false }}
                    labels={labels}
                  />
                </div>
              ))}
            </>
          ) : service && service.splits.length > 1 ? (
            service.splits.map((split, at) => (
              <div
                key={service.terms.tiers[at].variantId}
                className="flex flex-col gap-1"
              >
                <p className={hint} data-sale-card-split="package">
                  {WORDS.service.packageSplit(
                    service.terms.tiers[at].name,
                    money(service.terms.tiers[at].amount)
                  )}
                </p>
                <SaleSplit split={{ ...split, free: false }} labels={labels} />
              </div>
            ))
          ) : (
            <SaleSplit split={{ ...card.split, free }} labels={labels} />
          )}
          {pwyw && card.suggestedSplit && card.shown.card.suggested ? (
            <>
              <p className={hint} data-sale-card-split="suggested">
                {WORDS.atSuggested(
                  formatPrice({
                    amount: card.shown.card.suggested,
                    currency: card.shown.card.currency,
                  })
                )}
              </p>
              <SaleSplit
                split={{ ...card.suggestedSplit, free: false }}
                labels={labels}
              />
            </>
          ) : null}
          {!free && card.feeLimit ? (
            <p className={hint} data-fee-yearly-limit>
              {SPLIT.yearlyLimit(formatPrice(card.feeLimit))}
            </p>
          ) : null}
          {free ? null : <p className={hint}>{SPLIT.payout}</p>}
        </div>
      </details>
      <a
        // sellingPaths(…).buyers, written out to keep gates.ts off the client.
        href={`/sites/${workspaceId}/buyers/${blockId}`}
        className={`${link} self-start`}
        data-sale-card-buyers
      >
        {WORDS.seeWhatBuyersSee}
      </a>
      {confirmed ? (
        <p className={hint}>
          {shipped
            ? WORDS.shipped.confirmAgain
            : membership
              ? WORDS.membership.confirmAgain
              : WORDS.confirmAgain}
        </p>
      ) : (
        <>
          <p className="m-0 font-semibold">
            {call
              ? WORDS.call.termsHeading
              : free
                ? WORDS.free.termsHeading
                : tip
                  ? WORDS.tipTermsHeading
                  : shipped
                    ? WORDS.shipped.termsHeading
                    : service
                      ? WORDS.service.termsHeading
                      : membership
                        ? WORDS.membership.termsHeading
                        : WORDS.termsHeading}
          </p>
          <p className={hint}>
            {call
              ? free
                ? WORDS.call.freeFacts
                : WORDS.call.facts
              : free
                ? WORDS.free.facts
                : tip
                  ? WORDS.tipFacts
                  : shipped
                    ? WORDS.shipped.facts
                    : service
                      ? WORDS.service.facts
                      : membership
                        ? WORDS.membership.facts
                        : WORDS.downloadFacts}
          </p>
          <p className={hint}>
            {small.before}{' '}
            <a href={termsHref} target="_blank" rel="noopener" className={link}>
              {small.link}
            </a>
            {small.after}
          </p>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={ticked}
              disabled={pressing}
              onChange={(event) => setTicked(event.target.checked)}
              data-sale-card-confirm
            />
            {WORDS.confirmBox}
          </label>
          <button
            type="button"
            className={buttonClasses('primary', 'self-start')}
            disabled={!ticked || pressing}
            onClick={press}
            data-sale-card-press
          >
            {stale
              ? shipped
                ? WORDS.shipped.confirm
                : card.detailsChanged
                  ? membership
                    ? WORDS.membership.confirmNew
                    : WORDS.service.confirmNew
                  : card.lengthChanged
                    ? WORDS.confirmNewLength
                    : WORDS.confirmNewPrice
              : WORDS.putOnSale}
          </button>
        </>
      )}
      {message ? (
        <p className="m-0" role="alert">
          {message}
        </p>
      ) : null}
    </section>
  );
}
