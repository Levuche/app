// The floating "Get your own page" badge (#8) and the yearly no-badge
// add-on that lets a page hide it, and the footer's "Made with Levuche"
// with it (#659, owner's yes on 24 Dec 2026). The add-on, its price and its terms are
// set in Buildbase (Billing > Add-ons), never here: its offer is found by
// the feature it grants (NO_BADGE_FEATURE) and its price is read from it.
// Plain functions, no Buildbase client, so Settings and the tests share
// them.
import type { IAddOnOffer } from '@buildbase/sdk';
import {
  addOnOffer,
  NO_BADGE_FEATURE,
  NOT_SOLD_HERE,
  NOT_SOLD_HERE_WORDS,
  PRICE_CHANGED,
  PRICE_CHANGED_WORDS,
  priceWords,
  shownPrice,
} from './billing.ts';
import { paidUntilFrom } from './domains.ts';

/** The no-badge add-on as Settings > Footer shows it. */
export interface BadgeShown {
  /** True or false, or null when Buildbase couldn't say (fail closed). */
  owned: boolean | null;
  /**
   * Its price in words ("$X a year") when it can be bought now: a
   * first year, or, while one is held, the next (Buildbase allows two held,
   * so a page can renew before its year ends).
   */
  price: string | null;
  /** The same as its button sends it (shownPrice), or null with no price. */
  asked: string | null;
  /** When the last year it holds ends, while it holds one. */
  until: string | null;
}

/**
 * Whether the page holds the add-on, when its last year ends, and its
 * price when it can buy (another) year. Nothing is priced while what it
 * holds can't be read.
 */
export function badgeShown(
  owned: boolean | null,
  offers: readonly IAddOnOffer[] | null
): BadgeShown {
  const offer =
    owned !== null && offers ? addOnOffer(offers, NO_BADGE_FEATURE) : null;
  const onSale = offer?.purchasable && offer.price ? offer.price : null;
  const price = offer && onSale ? priceWords(offer) : null;
  const until =
    owned && offers
      ? paidUntilFrom(
          offers
            .filter((one) =>
              one.items.some((item) => item.itemSlug === NO_BADGE_FEATURE)
            )
            .flatMap((one) => one.held ?? []),
          NO_BADGE_FEATURE
        )
      : null;
  return { owned, price, asked: onSale && shownPrice(onSale), until };
}

/**
 * Whether a save may switch the badge `on` or off: showing it is always
 * fine; hiding it needs the add-on, known to be held (fail closed).
 */
export const mayHideBadge = (on: boolean, owned: boolean | null) =>
  on || owned === true;

/** Where the add-on's buy comes back to: Settings, Footer open. */
export const badgePath = (workspaceId: string, outcome?: string) =>
  `/sites/${workspaceId}/settings?open=footer${
    outcome ? `&done=badge-${outcome}` : ''
  }#footer`;

/** What Settings says after the add-on's checkout, from ?done=. */
export function badgeOutcome(
  done: string | undefined,
  owned: boolean | null,
  why?: string
): string | null {
  if (!done?.startsWith('badge-')) return null;
  switch (done) {
    case 'badge-paid':
      return owned
        ? 'Thanks. This page can hide the badge and “Made with Levuche” now.'
        : 'Thanks. Your payment is still being confirmed, so reload this page in a moment.';
    case 'badge-not-paid':
      return 'You didn’t finish paying, so nothing was charged.';
    case 'badge-owned':
      return 'This page can already hide the badge.';
    case 'badge-unknown':
      return 'Your page’s extras can’t be checked right now, so nothing was bought. Try again in a moment.';
    case 'badge-not-allowed':
      return 'Only admins of this page can buy extras for it. Ask one of them.';
    case 'badge-not-for-sale':
      return 'Hiding the badge isn’t on sale right now, so nothing was bought.';
    case `badge-${NOT_SOLD_HERE}`:
      return NOT_SOLD_HERE_WORDS;
    case `badge-${PRICE_CHANGED}`:
      return PRICE_CHANGED_WORDS;
    case 'badge-not-bought': {
      const safe =
        why && /^([A-Z][A-Z0-9_]{0,59}|\d{3})$/.test(why) ? why : null;
      const base = 'The checkout didn’t open, so nothing was bought.';
      return safe
        ? `${base} Reload the page and try again, and if it happens again, send us the code ${safe}.`
        : `${base} Reload the page and try again.`;
    }
    default:
      return null;
  }
}
