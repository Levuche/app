/*
 * The exact words of each box a buyer can tick, for the hash kept with
 * their yes (buyer_consents.text_hash). The seller's name and an amount are
 * left as `{seller}` and `{later}`: the hash is then of Levuche's own
 * sentence, the same for every page, and names nobody.
 *
 * BOX_TEXTS lists every wording a buyer can be shown, so the deploy keeps
 * each one in the terms archive before the code that shows it goes out
 * (src/lib/text-archive.ts, scripts/archive-terms.ts). A new box, or new
 * words with their raised version, comes with its row here.
 */
import { BUYER_SELLING_WORDS } from '../selling-copy.ts';
import {
  RENEWS_CONSENT,
  RENEWS_WORDING_VERSION,
  trialFor,
} from './membership-buy.ts';
import { type MembershipTerms, plansOf } from './memberships.ts';
import {
  NEWS_CONSENT,
  NEWS_WORDING_VERSION,
  REMINDER_CONSENT,
  REMINDER_WORDING_VERSION,
} from './buyer-news.ts';
import type { BuyerConsentKind } from './decisions.ts';
import {
  CARD_CONSENT,
  CARD_WORDING_VERSION,
  type LaterCharge,
  laterCharge,
  START_CONSENT,
  START_WORDING_VERSION,
} from './service-buy.ts';
import type { ServiceTerms } from './services.ts';

const SELLER = '{seller}';
const LATER = '{later}';
const PRICE = '{price}';
const DAYS = '{days}';

/** The box for the seller's emails. */
export const newsText = () => BUYER_SELLING_WORDS.checkout.news(SELLER);

/** The box for one reminder of an unpaid checkout. */
export const reminderText = () => BUYER_SELLING_WORDS.checkout.remind(SELLER);

/** The card box's words for one way the later charge is said. */
const cardWords = (charge: LaterCharge) =>
  BUYER_SELLING_WORDS.service.buy.card(SELLER, charge);

/** The box for the later charge, as this service's buy page words it. */
export function cardText(terms: ServiceTerms): string {
  const charge = laterCharge(terms, () => LATER);
  if (!charge) throw new Error('This service charges nothing later');
  return cardWords(charge);
}

/** The box's words for custom work that starts now. */
export const startText = () => BUYER_SELLING_WORDS.service.buy.start(SELLER);

/** The membership box's words for one way the renewal is said. */
const renewsWords = (price: string | null, days: number | string) =>
  BUYER_SELLING_WORDS.membership.buy.agree(SELLER, price, days);

/** The box for a membership's renewals, as its buy page words it. */
export function renewsText(terms: MembershipTerms, noTrial = false): string {
  const days = trialFor(terms, noTrial);
  return renewsWords(
    plansOf(terms).length === 1 ? PRICE : null,
    days > 1 ? DAYS : days
  );
}

/** One wording of a box, as the archive keeps it. */
export interface BoxText {
  kind: BuyerConsentKind;
  version: string;
  text: string;
}

/**
 * Every wording a buyer can tick. The card box has three: one package with
 * a deposit names the amount left (`{later}`); several packages say "the
 * rest of the price", with "If my package takes a deposit" when only some
 * take one (laterCharge). A membership's says its price when there is one to
 * join at, and the free days when it has them.
 */
export const BOX_TEXTS: readonly BoxText[] = [
  { kind: NEWS_CONSENT, version: NEWS_WORDING_VERSION, text: newsText() },
  {
    kind: REMINDER_CONSENT,
    version: REMINDER_WORDING_VERSION,
    text: reminderText(),
  },
  { kind: START_CONSENT, version: START_WORDING_VERSION, text: startText() },
  ...[
    { later: LATER, sometimes: false },
    { later: null, sometimes: false },
    { later: null, sometimes: true },
  ].map((charge) => ({
    kind: CARD_CONSENT,
    version: CARD_WORDING_VERSION,
    text: cardWords(charge),
  })),
  ...[PRICE, null].flatMap((price) =>
    [0, 1, DAYS].map((days) => ({
      kind: RENEWS_CONSENT,
      version: RENEWS_WORDING_VERSION,
      text: renewsWords(price, days),
    }))
  ),
];
