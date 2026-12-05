// Section packs (#196): the paid packs of sections, each bought once for one
// page, as a Buildbase add-on on that page's workspace that switches on the
// pack's feature (`pack-growth` and so on). The add-ons, their prices and
// their terms are set in Buildbase (Billing > Add-ons), never here: an offer
// is found by the feature it grants (addOnOffer) and its price is read from
// it. Plain functions with no Buildbase client and no @levuche/ui, so the
// dashboard (the editor's client code too), the agents' tools and the tests
// share them.
import type { IAddOnOffer } from '@buildbase/sdk';
import {
  addOnOffer,
  formatPrice,
  priceWords,
  SITE_FEATURE,
} from './billing.ts';

/** The paid packs, in the order the Packs board lists them. Core is free. */
export const PACKS = ['growth', 'media', 'feeds', 'developer'] as const;
export type Pack = (typeof PACKS)[number];

/** Each pack's name, as the Packs board writes it. */
export const PACK_NAMES: Record<Pack, string> = {
  growth: 'Growth pack',
  media: 'Media pack',
  feeds: 'Feeds pack',
  developer: 'Developer pack',
};

export const isPack = (value: unknown): value is Pack =>
  (PACKS as readonly unknown[]).includes(value);

/**
 * The packs the app sells now (#197): Growth and Developer go on sale
 * first. Media and Feeds join only once their players and feeds work on
 * live pages, which run no script and fetch nothing yet (app-sites): until
 * then neither shows a price, neither can be bought, here or by an AI
 * agent, whatever Buildbase offers. Adding one here is the whole switch.
 */
export const PACKS_ON_SALE: readonly Pack[] = ['growth', 'developer'];

/** Whether the app sells the pack now (PACKS_ON_SALE). */
export const packOnSale = (pack: Pack) => PACKS_ON_SALE.includes(pack);

/** The Buildbase feature a pack's add-on switches on: `pack-<pack>`. */
export const packFeature = (pack: Pack) => `pack-${pack}`;

/** The pack a feature belongs to, or null for any other feature. */
export function packOfFeature(feature: string): Pack | null {
  const pack = feature.startsWith('pack-') ? feature.slice(5) : '';
  return isPack(pack) ? pack : null;
}

/**
 * The features the app sells as add-ons: the page itself (`site`) and each
 * section pack. buyAddOn refuses anything else, whatever a form sends.
 */
export const isAddOnFeature = (feature: unknown): feature is string =>
  typeof feature === 'string' &&
  (feature === SITE_FEATURE || packOfFeature(feature) !== null);

/**
 * The packs a page owns, read from its workspace's entitlement with
 * `strictAbsent` (ownedPacks in src/lib/owned-packs.ts, server only). When
 * that can't be read the answer is `known: false`, and callers fail closed:
 * nothing is owned, nothing is sold, and the creator reads that it can't be
 * checked now.
 */
export type OwnedPacks =
  { known: true; owned: ReadonlySet<Pack> } | { known: false };

/** Whether the page owns the pack; false when that can't be told. */
export const ownsPack = (packs: OwnedPacks, pack: Pack) =>
  packs.known && packs.owned.has(pack);

/** A pack as the editor's lock and Settings > Section packs show it. */
export interface PackShown {
  pack: Pack;
  name: string;
  /** True or false, or null when Buildbase couldn't say (fail closed). */
  owned: boolean | null;
  /** The price from its add-on, in words, when it can be bought now. */
  price: string | null;
  /** Why it can't be bought now, when it's not owned and can't. */
  notForSale: boolean;
}

/**
 * A pack's price in words from its add-on: "$X" for one bought once for
 * good (the lock adds "for this page"), else priceWords' "$X a month".
 */
export function packPrice(
  offer: Pick<IAddOnOffer, 'price' | 'shape' | 'validityDays'>
) {
  if (!offer.price) return null;
  return offer.shape === 'lifetime'
    ? formatPrice(offer.price)
    : priceWords(offer);
}

/**
 * Every pack for a page: owned or not, and the price of each one it can
 * buy, from Buildbase's offers (null when they couldn't be listed: then no
 * price shows and nothing can be bought).
 */
export function packsShown(
  packs: OwnedPacks,
  offers: readonly IAddOnOffer[] | null
): PackShown[] {
  return PACKS.map((pack) => {
    const owned = packs.known ? packs.owned.has(pack) : null;
    const offer =
      owned === false && offers && packOnSale(pack)
        ? addOnOffer(offers, packFeature(pack))
        : null;
    const forSale = Boolean(offer?.purchasable && offer.price);
    return {
      pack,
      name: PACK_NAMES[pack],
      owned,
      price: forSale && offer ? packPrice(offer) : null,
      notForSale: owned === false && !forSale,
    };
  });
}

/**
 * The line on a locked section in Add a section (PackLockFlow):
 * "Media pack · $X for this page", or the pack's name alone while it has
 * no price to show.
 */
export function packLockLine(
  shown: Pick<PackShown, 'name' | 'owned' | 'price'>
) {
  if (shown.owned) return `${shown.name} · on this page`;
  return shown.price
    ? `${shown.name} · ${shown.price} for this page`
    : shown.name;
}

/** The note under a pack sections' list in Add a section. */
export function packNote(shown: Pick<PackShown, 'name' | 'owned' | 'price'>) {
  if (shown.owned === null)
    return 'Section packs can’t be checked right now. Try again in a moment.';
  if (shown.owned) return `This page has the ${shown.name}.`;
  if (shown.price)
    return `Buy the ${shown.name} for this page in Settings, under Section packs. Everything without a lock is free.`;
  return `The ${shown.name} isn’t on sale yet. Everything without a lock is free.`;
}

/**
 * Whether the page may try the pack's sections in its draft (#197): it
 * owns the pack, or the pack is on sale with a price to show, so the
 * creator knows what going live costs before building with it. A pack
 * that can't be bought (not on sale yet, or not readable) isn't tried:
 * the page couldn't publish it.
 */
export const canTryPack = (shown: Pick<PackShown, 'owned' | 'price'>) =>
  shown.owned === true || (shown.owned === false && shown.price !== null);

/** Each pack's price in words, for the Publish checks' Buy buttons. */
export const packPrices = (
  shown: readonly PackShown[]
): Partial<Record<Pack, string>> =>
  Object.fromEntries(
    shown.flatMap((one) => (one.price ? [[one.pack, one.price]] : []))
  );

/** What Settings says after a pack's checkout, from ?done= and ?pack=. */
export function packOutcome(
  done: string | undefined,
  pack: string | undefined,
  packs: OwnedPacks,
  why?: string | undefined
): string | null {
  if (done === 'pack-unknown')
    return 'Section packs can’t be checked right now, so nothing was bought. Try again in a moment.';
  if (done === 'pack-not-allowed')
    return 'Only admins of this page can buy section packs. Ask one of them.';
  if (!done?.startsWith('pack-') || !isPack(pack)) return null;
  const name = PACK_NAMES[pack];
  if (done === 'pack-paid')
    return ownsPack(packs, pack)
      ? `Thanks, the ${name} is yours for this page.`
      : 'Thanks. Your payment is still being confirmed, so reload this page in a moment.';
  if (done === 'pack-not-paid')
    return 'You didn’t finish paying, so nothing was charged.';
  if (done === 'pack-owned') return `This page already has the ${name}.`;
  if (done === 'pack-not-for-sale')
    return `The ${name} isn’t on sale right now, so nothing was bought.`;
  if (done === 'pack-not-bought') return packCheckoutRefused(why);
  return null;
}

/** The line when Buildbase didn't open a pack's checkout. */
function packCheckoutRefused(why: string | undefined) {
  const safe = why && /^([A-Z][A-Z0-9_]{0,59}|\d{3})$/.test(why) ? why : null;
  const base = 'The checkout didn’t open, so nothing was bought.';
  return safe
    ? `${base} Reload the page and try again, and if it happens again, send us the code ${safe}.`
    : `${base} Reload the page and try again.`;
}

/**
 * Where a pack's buy comes back to, in the app: Settings, Section packs
 * open, saying what happened (packOutcome).
 */
export const packsPath = (workspaceId: string, outcome?: string, pack?: Pack) =>
  `/sites/${workspaceId}/settings?open=packs${
    outcome ? `&done=pack-${outcome}${pack ? `&pack=${pack}` : ''}` : ''
  }#packs`;
