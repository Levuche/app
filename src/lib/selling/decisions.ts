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
import { CALL_TYPE } from './calls.ts';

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
 * The Seller terms' own section for each kind of product, by Buildbase
 * type key: levuche.com gives each one a heading anchor
 * (`/seller-terms#downloads`, website `SELLER_TERMS_ANCHORS`). Add a kind
 * here only once levuche.com has its section.
 */
export const SELLER_TERMS_SECTIONS: Readonly<Record<string, string>> = {
  download: 'downloads',
  /**
   * Free claims (#365, #343 decision 5): a free price, whatever its item
   * type, opens this section. Its words on levuche.com are the website's
   * to add (Levuche/website), like every Seller terms section.
   */
  free: 'free',
  // A free download (#365) is always free, so it opens the same section.
  'free-download': 'free',
  // Tips (#361): levuche.com's `#tips` section is still to be written
  // (website), so until then the link opens the Seller terms at the top
  // of the page, as a browser does for an anchor it can't find.
  tip: 'tips',
  // Shipped products (#349): `#goods`, with the prohibited list, comes with
  // Seller terms 1.3, so the link opens the top until then.
  physical: 'goods',
  // Calls (#369), free ones included: `#bookings` comes with 1.3 too.
  call: 'bookings',
  // Custom work (#348): its section comes with Seller terms 1.3.
  service: 'services',
  // Memberships (#346): `#memberships` comes with 1.5, so the link opens the
  // top until then.
  membership: 'memberships',
};

/**
 * The Seller terms on levuche.com, at the section for what the sale card
 * sells (#189): `free` for a free claim (#365), else its `typeKey`'s when
 * it has one, else at the top.
 */
export function sellerTermsHref(
  websiteUrl: string,
  typeKey?: string,
  priceMode?: string
): string {
  const page = `${websiteUrl}/${CREATOR_AGREEMENTS['seller-terms'].docSlug}`;
  // A free call is still a booking, with the bookings section's rules.
  const key = priceMode === 'free' && typeKey !== CALL_TYPE ? 'free' : typeKey;
  const section =
    key && Object.hasOwn(SELLER_TERMS_SECTIONS, key)
      ? SELLER_TERMS_SECTIONS[key]
      : null;
  return section ? `${page}#${section}` : page;
}

/**
 * What a visitor sees after claiming a free product (#365, OPEN 3.a in
 * #343, the owner's call):
 * - `email`: "Check your email". The download is only in the receipt's
 *   link to the order page, which proves the address and keeps the
 *   creator's list real; the claim page never shows the order's token.
 * - `right-away`: the claim page goes straight to the order page, as a
 *   paid order does.
 * Email only until the owner decides; both are built and tested.
 */
export type FreeClaimDelivery = 'email' | 'right-away';
export const FREE_CLAIM_DELIVERY: FreeClaimDelivery = 'email';

/**
 * What a buyer agrees to on /buy (buyer_consents.kind), by its wording
 * version: the EU digital-content waiver, emails from the seller (#279,
 * buyer-news.ts), their card kept for the rest of a deposit (#348,
 * service-buy.ts), and custom work starting before their 14 days to cancel
 * are over (service-buy.ts), and a membership's payments going on until they
 * cancel (membership-buy.ts).
 */
export const BUYER_CONSENTS = [
  'digital-content-waiver',
  'seller-news',
  'checkout-reminder',
  'card-on-file',
  'start-now',
  'renews',
] as const;

export type BuyerConsentKind = (typeof BUYER_CONSENTS)[number];

export const isCreatorAgreement = (value: unknown): value is CreatorAgreement =>
  typeof value === 'string' && Object.hasOwn(CREATOR_AGREEMENTS, value);

export const isBuyerConsentKind = (value: unknown): value is BuyerConsentKind =>
  typeof value === 'string' &&
  (BUYER_CONSENTS as readonly string[]).includes(value);

/**
 * What a new Seller terms version changes, for the short list on the
 * Home card's sheet (#198). The words are in selling-copy.ts
 * (CREATOR_SELLING_WORDS.termsChange.changes).
 */
export const TERMS_CHANGES = [
  'fee-rise',
  'fee-cut',
  'seller-terms',
  'creator-rules',
] as const;

export type TermsChange = (typeof TERMS_CHANGES)[number];

/**
 * How many days before a fee rise takes effect it must be announced.
 * PROPOSAL (#198), counsel to confirm: the plan's 30 days' notice.
 */
export const FEE_RISE_NOTICE_DAYS = 30;

/**
 * One Seller terms version as levuche.com publishes it (Levuche/website
 * #139, #142: each legal doc's version, effective date and text hash). The
 * fee schedule and Creator rules travel with it (plan section 7).
 */
export interface SellerTermsVersion {
  version: string;
  /** When it takes effect (ISO). */
  effectiveAt: string;
  /** sha256 of its text, lower-case hex. */
  textHash: string;
  /** When it was published (ISO): the notice runs from here. */
  announcedAt: string;
  /** What it changes, for the sheet's short list. */
  changes: readonly TermsChange[];
  /**
   * It has the section on a page's own affiliate program (app#1018), so a
   * page that agreed to it may run one (affiliate-terms.ts).
   */
  affiliates?: boolean;
  /**
   * The version of the fee rule (the sha256 of Buildbase's rule, as
   * `feeRuleHash` in fees.ts works it out) that applies from effectiveAt,
   * when the version changes the fee. Never the fee itself.
   */
  feeRuleHash?: string;
}

/**
 * The Seller terms versions published, for pageTermsCurrent. Start selling
 * (#187) shows the version in effect, and a page that hasn't agreed to it
 * is held by the terms-stale publish check. A new version is a row here,
 * with its effective date and hash, never a fee.
 *
 * 1.1 is the first version creators agree to: published in Buildbase dev
 * and production on 11 Dec 2026 (`legal/seller-terms`, front matter
 * `version: 1.1`, `effective: 2026-12-11`), with the hash levuche.com lists
 * (website content/legal-versions.json). 1.0 was replaced the same day,
 * before anyone could agree to it, so it isn't listed.
 *
 * 1.2 names the buyer countries closed in Dec 2026 (#1454): India, Brazil,
 * Mexico, Cuba, Iran and North Korea. In effect the day it was announced,
 * by the owner's call.
 *
 * 1.3 adds the sections for custom work (#348), shipped goods (#349) and
 * calls (#344). Its day has come before the release that brings it, by the
 * owner's call, so it's in effect as soon as this row is live. Publish the
 * doc right after that release, not before: until the doc says 1.3, nobody
 * can agree.
 *
 * 1.4 says where buyers can be by what is sold (tips and free products
 * almost everywhere, custom work in the UK), closes Syria, Russia, Belarus
 * and three regions of Ukraine, and gives a UK buyer 14 days to cancel
 * custom work. The owner's call of 2026-12-26. Its doc follows the release
 * that brings this row, as for 1.3.
 *
 * 1.5 adds the Memberships section (#346). In effect as soon as this row is
 * live, by the owner's call of 2026-12-30, before a lawyer has read it. Its
 * doc follows the release that brings this row, as for 1.3.
 *
 * 1.6 says in Fees and Memberships that our fee stops for the year once the
 * page has paid the limit on the Fees page. The owner's call of 2026-12-30,
 * before a lawyer has read it, and its doc follows the release that brings
 * this row. Its time is later in the day than 1.5's: of two versions with the
 * same effectiveAt, the first one listed stays in effect (versionInEffect).
 */
export const SELLER_TERMS_VERSIONS: readonly SellerTermsVersion[] = [
  {
    version: '1.1',
    effectiveAt: '2026-12-11T00:00:00.000Z',
    textHash:
      '711032794bc5f41a995737f264c95201b1f5bd2d3b781e0da3744a4c79f68562',
    announcedAt: '2026-12-11T00:00:00.000Z',
    changes: ['seller-terms'],
  },
  {
    version: '1.2',
    effectiveAt: '2026-12-24T00:00:00.000Z',
    textHash:
      '690ac29df534ea02f15d005d41a73fcf1d860db9629dff3ddf08a01bc57c7be0',
    announcedAt: '2026-12-24T00:00:00.000Z',
    changes: ['seller-terms'],
  },
  {
    version: '1.3',
    effectiveAt: '2026-12-26T00:00:00.000Z',
    textHash:
      '8479637db786cd6e277816ccd41e9dc9dcea9c654e62c6a47d997019dce92f40',
    announcedAt: '2026-12-26T00:00:00.000Z',
    changes: ['seller-terms'],
  },
  {
    version: '1.4',
    effectiveAt: '2026-12-27T00:00:00.000Z',
    textHash:
      '22c38d689e7bf509b2261b76f250243a83c96e4903a077af3003bd399003c87e',
    announcedAt: '2026-12-26T00:00:00.000Z',
    changes: ['seller-terms'],
  },
  {
    version: '1.5',
    effectiveAt: '2026-12-30T00:00:00.000Z',
    textHash:
      'ea94b229b1de6d3d185fd2dca0c5ed3c0731d218baf81cf2386fdaea533f3946',
    announcedAt: '2026-12-30T00:00:00.000Z',
    changes: ['seller-terms'],
  },
  {
    version: '1.6',
    effectiveAt: '2026-12-30T13:00:00.000Z',
    textHash:
      '45f65ab9bd1b92b00d6b0b39ab9f4c86ea627e0e7fef29eef7e4333684ee812b',
    announcedAt: '2026-12-30T13:00:00.000Z',
    changes: ['seller-terms'],
  },
];

/**
 * The versions of levuche.com's "Buying from a creator"
 * (`legal/buying-from-a-creator`), as its list has them (website
 * content/legal-versions.json): the buy page links to it, and each order
 * keeps the version in effect that day (order-origins.ts). Add a version
 * here before its doc is published, with its own day and hash: an order's
 * row never changes, so one sold under a version missing here names the
 * wrong one for good.
 */
export const BUYING_TERMS_VERSIONS: readonly {
  version: string;
  effectiveAt: string;
  textHash: string;
}[] = [
  {
    version: '1.1',
    effectiveAt: '2026-12-11T00:00:00.000Z',
    textHash:
      'b0bce64e4f8a5c797960d0fa456cb59ce48e5eddf016a23059ba81cd3ddfec3c',
  },
  {
    version: '1.2',
    effectiveAt: '2026-12-24T00:00:00.000Z',
    textHash:
      '1eb8608fefb0362b1800d4a38be8e76aefe37e91f3f4dc059f851bc4fd4efb8b',
  },
  {
    version: '1.3',
    effectiveAt: '2026-12-26T00:00:00.000Z',
    textHash:
      'a38660eb67da421a2fb2fb883045743bd9129fc619e9df4c22fc08e85d1548a2',
  },
  {
    version: '1.4',
    effectiveAt: '2026-12-27T00:00:00.000Z',
    textHash:
      '2a0bad8582d0ee21a7b8a8fb4ca74331fa080306edb02e50c00c8df6ca2bbbfd',
  },
  {
    version: '1.5',
    effectiveAt: '2026-12-30T00:00:00.000Z',
    textHash:
      'c091da2ba260ae1f5be2dc4498ba124beec31f368d70573e17134b91b6ee33a6',
  },
];

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
const HASH = /^[0-9a-f]{64}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * What's wrong with a list of versions, as lines for a log; none when it
 * can be used. A fee rise announced fewer than FEE_RISE_NOTICE_DAYS before
 * it takes effect is wrong: it can't be given that notice any more.
 */
export function termsVersionProblems(list: unknown): string[] {
  if (!Array.isArray(list)) return ['not a list'];
  const problems: string[] = [];
  const seen = new Set<string>();
  list.forEach((one: unknown, at) => {
    if (!isRecord(one)) return void problems.push(`${at}: not a version`);
    const name = typeof one.version === 'string' ? one.version : `${at}`;
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/.test(name))
      problems.push(`${at}: version`);
    if (seen.has(name)) problems.push(`${name}: listed twice`);
    seen.add(name);
    for (const key of ['effectiveAt', 'announcedAt'])
      if (typeof one[key] !== 'string' || !ISO.test(one[key] as string))
        problems.push(`${name}: ${key}`);
    if (typeof one.textHash !== 'string' || !HASH.test(one.textHash))
      problems.push(`${name}: textHash`);
    if (one.feeRuleHash !== undefined)
      if (typeof one.feeRuleHash !== 'string' || !HASH.test(one.feeRuleHash))
        problems.push(`${name}: feeRuleHash`);
    const changes = Array.isArray(one.changes) ? one.changes : null;
    if (
      !changes ||
      !changes.every((change: unknown) =>
        (TERMS_CHANGES as readonly unknown[]).includes(change)
      )
    )
      problems.push(`${name}: changes`);
    if (
      changes?.includes('fee-rise') &&
      typeof one.effectiveAt === 'string' &&
      typeof one.announcedAt === 'string' &&
      Date.parse(one.effectiveAt) - Date.parse(one.announcedAt) <
        FEE_RISE_NOTICE_DAYS * DAY_MS
    )
      problems.push(
        `${name}: a fee rise needs ${FEE_RISE_NOTICE_DAYS} days' notice`
      );
    if (
      changes?.some(
        (change: unknown) => change === 'fee-rise' || change === 'fee-cut'
      ) &&
      one.feeRuleHash === undefined
    )
      problems.push(`${name}: a fee change names its feeRuleHash`);
  });
  return problems;
}

/**
 * The Seller terms versions in effect for this deploy: SELLER_TERMS_VERSIONS,
 * or, in a test build, the JSON list in its `SELLER_TERMS_VERSIONS` setting
 * (e2e/e2e.env). Production leaves that setting unset. Throws when the list
 * has a problem, so the selling checks fail closed.
 */
export function sellerTermsVersions(
  env: Readonly<Record<string, string | undefined>>
): readonly SellerTermsVersion[] {
  const list: unknown = env.SELLER_TERMS_VERSIONS
    ? JSON.parse(env.SELLER_TERMS_VERSIONS)
    : SELLER_TERMS_VERSIONS;
  const problems = termsVersionProblems(list);
  if (problems.length)
    throw new Error(`Seller terms versions: ${problems.join('; ')}`);
  return list as readonly SellerTermsVersion[];
}
