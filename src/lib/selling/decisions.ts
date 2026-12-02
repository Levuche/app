/**
 * The owner's selling decisions the code depends on, in one place (#186),
 * so a decision still open is a change here and nowhere else. No fee and no
 * price is ever written in code: fees live in the fee schedule on
 * levuche.com, and a sale card records only the hash of the fee rule it
 * stated (sale_confirmations.fee_rule_hash).
 *
 * Settled in the plan (D4, D10, D11): the Seller terms are accepted once
 * per page per version; agents never accept or confirm anything; selling
 * sits behind three switches.
 *
 * Open, for the owner: the seller of record, who the seller is, and the
 * fee (D2, read from Buildbase's fee rule, never written here). The values
 * below are the plan's proposals, marked OPEN, until decided.
 */

/**
 * Who sells on a page: its Buildbase workspace, with a pinned account
 * holder (D3). OPEN until the owner signs off; a person seller later is a
 * data change (sites.seller_ref), not a code change.
 */
export const SELLER_SUBJECT = 'workspace' as const;

/**
 * The seller of record: who a buyer is told they buy from, on every buyer
 * screen ("Sold by …"). OPEN until the owner signs off; 'creator' is the
 * plan's proposal (D1, Storefront).
 */
export const SELLER_OF_RECORD: 'creator' | 'levuche' = 'creator';

/**
 * The agreements a creator accepts for a page (consents.kind), each with
 * the levuche.com page it's shown from (consents.doc_slug). The fee
 * schedule and Creator rules are part of the Seller terms (plan section 7),
 * so their versions travel with it.
 */
export const CREATOR_AGREEMENTS = {
  'seller-terms': { docSlug: 'seller-terms' },
} as const;

export type CreatorAgreement = keyof typeof CREATOR_AGREEMENTS;

/**
 * What a buyer agrees to on /buy (buyer_consents.kind): the EU
 * digital-content waiver, by its wording version.
 */
export const BUYER_CONSENTS = ['digital-content-waiver'] as const;

export type BuyerConsentKind = (typeof BUYER_CONSENTS)[number];

export const isCreatorAgreement = (value: unknown): value is CreatorAgreement =>
  typeof value === 'string' && Object.hasOwn(CREATOR_AGREEMENTS, value);

export const isBuyerConsentKind = (value: unknown): value is BuyerConsentKind =>
  typeof value === 'string' &&
  (BUYER_CONSENTS as readonly string[]).includes(value);

/**
 * The Seller terms versions levuche.com publishes (website, Levuche/website
 * #139: each legal doc's version, effective date and text hash), for
 * pageTermsCurrent. Empty until the first version is published and Start
 * selling (#187) can show it: until then no page has agreed to a version
 * in effect, so the terms-stale publish check holds every selling page.
 */
export const SELLER_TERMS_VERSIONS: readonly {
  version: string;
  effectiveAt: string;
  textHash: string;
}[] = [];
