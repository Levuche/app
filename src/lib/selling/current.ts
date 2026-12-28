/**
 * Whether what a creator accepted still holds (#186, plan D4). Pure: the
 * caller reads the records and Buildbase, these only compare. Staleness is
 * always worked out, never stored.
 *
 * - A sale card's Put on sale press holds while the section sells the same
 *   thing at the same price: item, variant, price, amount, currency, type
 *   and, for pay what you want (#357), its mode, minimum, suggested amount
 *   and maximum, for a shipped product (#349) every size's price, for a
 *   call (#369) its length, and for custom work (#348) its packages,
 *   deposit, delivery time and questions, and for a membership (#346) its
 *   tiers, prices, perks and trial. Nothing else makes it stale, a new
 *   terms or fee version included.
 * - The page's Seller terms hold while the version in effect is the one
 *   accepted, with the same text.
 */

/** What a sale card showed when its Put on sale was pressed. */
export interface SaleCard {
  itemId: string;
  variantId: string;
  priceId: string;
  /** Minor units (cents): the price, or pay what you want's minimum. */
  amount: number;
  currency: string;
  typeKey: string;
  /**
   * Pay what you want (#357): 'pwyw', with its minimum, suggested amount
   * and maximum (null when none). A press from before them, with none of
   * these, is a fixed price. 'free' is a free claim (#365), amount 0,
   * kept in sale_confirmations as fixed at 0 (storedMode).
   */
  priceMode?: 'fixed' | 'pwyw' | 'free';
  minimum?: number | null;
  suggested?: number | null;
  maximum?: number | null;
  /**
   * A shipped product (#349): every price it sells at, one for each size
   * or colour, as shipped.ts's choicesText writes them. The card shows
   * their range, so a change to any of them asks for a new press. Null or
   * left out for anything not shipped.
   */
  choices?: string | null;
  /**
   * How long one booking lasts, in minutes, for a call (#369): the card
   * shows it, so a new length asks for a new press, as a new price does.
   * Null or left out for anything not booked by time.
   */
  minutes?: number | null;
  /**
   * Custom work (#348): its packages, deposit, delivery time and questions
   * as one text (services.ts serviceText). Null or left out for anything
   * else.
   */
  service?: string | null;
  /**
   * A membership (#346): its tiers, their monthly and yearly prices, what
   * members get and the free trial, as one text (memberships.ts
   * membershipText). Null or left out for anything else.
   */
  membership?: string | null;
}

/** The keys a press is held to, and nothing else. */
export const CARD_KEYS = [
  'itemId',
  'variantId',
  'priceId',
  'amount',
  'currency',
  'typeKey',
  'priceMode',
  'minimum',
  'suggested',
  'maximum',
  'choices',
  'minutes',
  'service',
  'membership',
] as const satisfies readonly (keyof SaleCard)[];

/**
 * How a card is paid: no mode is fixed, and a fixed price of 0 is a free
 * claim (#365). A page never sells a fixed price of 0 (priceTerms), so a
 * free claim's press is kept as fixed at 0: sale_confirmations' CHECK
 * (0035) takes only fixed and pwyw, and the table is insert-only, so it
 * isn't rebuilt for a third mode.
 */
export const modeOf = (card: {
  priceMode?: 'fixed' | 'pwyw' | 'free' | null;
  amount: number;
}): 'fixed' | 'pwyw' | 'free' =>
  card.priceMode === 'free' ||
  ((card.priceMode ?? 'fixed') === 'fixed' && card.amount === 0)
    ? 'free'
    : (card.priceMode ?? 'fixed');

/** The mode a press is kept as in sale_confirmations.price_mode. */
export const storedMode = (card: SaleCard): 'fixed' | 'pwyw' =>
  modeOf(card) === 'pwyw' ? 'pwyw' : 'fixed';

/** A key as compared: no mode is fixed, no amount is none. */
const compared = (card: SaleCard, key: (typeof CARD_KEYS)[number]) =>
  key === 'currency'
    ? card.currency.toLowerCase()
    : key === 'priceMode'
      ? modeOf(card)
      : key === 'minimum' ||
          key === 'suggested' ||
          key === 'maximum' ||
          key === 'choices' ||
          key === 'minutes' ||
          key === 'service' ||
          key === 'membership'
        ? (card[key] ?? null)
        : card[key];

/**
 * A saved Put on sale press as the publish checks hold it: its id, when it
 * was pressed and every card key, read from a sale_confirmations row. The
 * card keys come from CARD_KEYS, so pay what you want's mode, minimum,
 * suggested amount and maximum (#357) are never dropped: without them the
 * press reads as a fixed price and every pay what you want section says
 * its price changed.
 */
export function pressedCard<
  Row extends SaleCard & { id: string; confirmedAt: string },
>(row: Row): SaleCard & { id: string; confirmedAt: string } {
  const card = Object.fromEntries(
    CARD_KEYS.map((key) => [key, row[key]])
  ) as unknown as SaleCard;
  return { id: row.id, confirmedAt: row.confirmedAt, ...card };
}

/**
 * Whether a section's Put on sale press still holds for what the section
 * sells now. False when it was never pressed (no card), or the section has
 * nothing on sale (no section), or any key differs. Currencies compare
 * without case, as Buildbase writes them in lower case.
 */
export function cardCurrent(
  card: SaleCard | null | undefined,
  section: SaleCard | null | undefined
): boolean {
  if (!card || !section) return false;
  return CARD_KEYS.every(
    (key) => compared(card, key) === compared(section, key)
  );
}

/**
 * Whether only a call's length changed since the press (#369): the same
 * thing at the same price, so the line says the length, not the price.
 */
export const onlyLengthChanged = (
  card: SaleCard | null | undefined,
  section: SaleCard | null | undefined
): boolean =>
  Boolean(card && section) &&
  !cardCurrent(card, section) &&
  cardCurrent({ ...card!, minutes: null }, { ...section!, minutes: null });

/**
 * Whether only a service's packages, deposit, delivery time or questions
 * changed since the press (#348): its own price is the same, so the line
 * says the details changed, not the price.
 */
export const onlyServiceChanged = (
  card: SaleCard | null | undefined,
  section: SaleCard | null | undefined
): boolean =>
  Boolean(card && section) &&
  !cardCurrent(card, section) &&
  cardCurrent({ ...card!, service: null }, { ...section!, service: null });

/**
 * Whether only a membership's tiers, other prices, perks or trial changed
 * since the press (#346): its first price is the same, so the line says the
 * membership changed, not the price.
 */
export const onlyMembershipChanged = (
  card: SaleCard | null | undefined,
  section: SaleCard | null | undefined
): boolean =>
  Boolean(card && section) &&
  !cardCurrent(card, section) &&
  cardCurrent(
    { ...card!, membership: null },
    { ...section!, membership: null }
  );

/** One published version of an agreement, as levuche.com publishes it. */
export interface AgreementVersion {
  version: string;
  /** When it takes effect (ISO); a version not yet in effect doesn't count. */
  effectiveAt: string;
  /** sha256 of its text, lower-case hex. */
  textHash: string;
}

/** What the page's creator accepted (a consents row). */
export interface Acceptance {
  version: string;
  textHash: string;
}

export type TermsState =
  /** The version in effect, with the text that was shown. */
  | { current: true; version: string }
  | {
      current: false;
      reason:
        | 'not-accepted'
        /** A newer version is in effect: accept it once for the page. */
        | 'new-version'
        /**
         * The accepted version's text differs from what was shown: fail
         * closed and tell staff (plan section 7).
         */
        | 'text-changed'
        /** No version is in effect: nothing can be accepted yet. */
        | 'no-version';
      /** The version to accept now, when there is one. */
      version: string | null;
    };

/** The version in effect at `now`: the newest whose effectiveAt has come. */
export function versionInEffect<V extends AgreementVersion>(
  versions: readonly V[],
  now: Date = new Date()
): V | null {
  const at = now.toISOString();
  return (
    versions
      .filter((one) => one.effectiveAt <= at)
      .sort((a, b) =>
        a.effectiveAt === b.effectiveAt
          ? 0
          : a.effectiveAt < b.effectiveAt
            ? 1
            : -1
      )[0] ?? null
  );
}

const listOf = (
  acceptances: Acceptance | readonly Acceptance[] | null | undefined
): readonly Acceptance[] =>
  !acceptances
    ? []
    : Array.isArray(acceptances)
      ? acceptances
      : [acceptances as Acceptance];

/**
 * Whether the page's accepted terms are the ones in effect at `now`. The
 * version in effect is the newest whose effectiveAt has come. The page is
 * current when one of its acceptances (oldest first, as the records list
 * them) is of that version, with its text; agreeing early to the next
 * version keeps the one in effect agreed (#198). The page's latest
 * acceptance of a known version whose text hash differs is never current,
 * even if it isn't the newest.
 */
export function pageTermsCurrent(
  acceptances: Acceptance | readonly Acceptance[] | null | undefined,
  versions: readonly AgreementVersion[],
  now: Date = new Date()
): TermsState {
  const inEffect = versionInEffect(versions, now);
  if (!inEffect) return { current: false, reason: 'no-version', version: null };
  const all = listOf(acceptances);
  const latest = all.at(-1);
  if (!latest)
    return {
      current: false,
      reason: 'not-accepted',
      version: inEffect.version,
    };
  const changed = (one: Acceptance) => {
    const known = versions.find((version) => version.version === one.version);
    return Boolean(known && known.textHash !== one.textHash);
  };
  const ofInEffect = all.filter((one) => one.version === inEffect.version);
  if (changed(latest) || (ofInEffect.length && ofInEffect.every(changed)))
    return {
      current: false,
      reason: 'text-changed',
      version: inEffect.version,
    };
  if (!ofInEffect.length)
    return {
      current: false,
      reason: 'new-version',
      version: inEffect.version,
    };
  return { current: true, version: inEffect.version };
}

/**
 * The Seller terms version a page that sells should agree to next, for the
 * Home card (#198), or null when there's none: the version in effect when
 * the page hasn't agreed to it, else the newest announced version still to
 * come that it hasn't agreed to. A page that never agreed to any version
 * gets none here: Start selling (#187) asks it.
 */
export function nextTermsToAgree<
  V extends AgreementVersion & { announcedAt?: string },
>(
  acceptances: readonly Acceptance[],
  versions: readonly V[],
  now: Date = new Date()
): { version: V; inEffect: boolean } | null {
  if (!acceptances.length) return null;
  const agreed = (version: V) =>
    acceptances.some(
      (one) =>
        one.version === version.version && one.textHash === version.textHash
    );
  const inEffect = versionInEffect(versions, now);
  if (inEffect && !agreed(inEffect))
    return { version: inEffect, inEffect: true };
  const at = now.toISOString();
  const coming = versions
    .filter(
      (one) =>
        one.effectiveAt > at && (one.announcedAt ?? one.effectiveAt) <= at
    )
    .sort((a, b) => (a.effectiveAt < b.effectiveAt ? 1 : -1))[0];
  return coming && !agreed(coming)
    ? { version: coming, inEffect: false }
    : null;
}
