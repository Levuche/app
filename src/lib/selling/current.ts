/**
 * Whether what a creator accepted still holds (#186, plan D4). Pure: the
 * caller reads the records and Buildbase, these only compare. Staleness is
 * always worked out, never stored.
 *
 * - A sale card's Put on sale press holds while the section sells the same
 *   thing at the same price: item, variant, price, amount, currency and
 *   type. Nothing else makes it stale, a new terms or fee version included.
 * - The page's Seller terms hold while the version in effect is the one
 *   accepted, with the same text.
 */

/** What a sale card showed when its Put on sale was pressed. */
export interface SaleCard {
  itemId: string;
  variantId: string;
  priceId: string;
  /** Minor units (cents). */
  amount: number;
  currency: string;
  typeKey: string;
}

/** The keys a press is held to, and nothing else. */
export const CARD_KEYS = [
  'itemId',
  'variantId',
  'priceId',
  'amount',
  'currency',
  'typeKey',
] as const satisfies readonly (keyof SaleCard)[];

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
  return CARD_KEYS.every((key) =>
    key === 'currency'
      ? card.currency.toLowerCase() === section.currency.toLowerCase()
      : card[key] === section[key]
  );
}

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

/**
 * Whether the page's accepted terms are the ones in effect at `now`. The
 * version in effect is the newest whose effectiveAt has come. A known
 * version whose text hash differs from the accepted one is never current,
 * even if it isn't the newest.
 */
export function pageTermsCurrent(
  acceptance: Acceptance | null | undefined,
  versions: readonly AgreementVersion[],
  now: Date = new Date()
): TermsState {
  const at = now.toISOString();
  const inEffect = versions
    .filter((one) => one.effectiveAt <= at)
    .sort((a, b) =>
      a.effectiveAt === b.effectiveAt
        ? 0
        : a.effectiveAt < b.effectiveAt
          ? 1
          : -1
    )[0];
  if (!inEffect) return { current: false, reason: 'no-version', version: null };
  if (!acceptance)
    return {
      current: false,
      reason: 'not-accepted',
      version: inEffect.version,
    };
  const accepted = versions.find((one) => one.version === acceptance.version);
  if (accepted && accepted.textHash !== acceptance.textHash)
    return {
      current: false,
      reason: 'text-changed',
      version: inEffect.version,
    };
  if (acceptance.version !== inEffect.version)
    return {
      current: false,
      reason: 'new-version',
      version: inEffect.version,
    };
  return { current: true, version: inEffect.version };
}
