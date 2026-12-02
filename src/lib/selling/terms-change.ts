/**
 * A new Seller terms or fee version (#198), as the Home card and its sheet
 * show it: which version the page should agree to next, by when, what
 * changes, and each live section's net before and after ("you get about
 * $X, from [date] $Y"). Pure: the caller reads the records, Buildbase's fee
 * rule and the live version's sales; this only works it out.
 *
 * Agreeing is once per page (plan D4): one consents row. Nothing here ever
 * makes a sale card stale: a press holds while the section sells the same
 * thing at the same price (cardCurrent), whatever the terms or the fee do.
 *
 * The amounts: "before" is the fee rule the page agreed to last (kept with
 * its consent since 0018), or Buildbase's rule now when none was kept and
 * the rule hasn't moved to the new version's yet. "After" is the rule the
 * new version names by its hash (feeRuleHash), once the app has read that
 * rule from Buildbase; until then the sheet says the new amount shows once
 * the new fee is set. A version that doesn't change the fee keeps "before".
 */
import { formatPrice } from '../billing.ts';
import { CREATOR_SELLING_WORDS } from '../selling-copy.ts';
import { nextTermsToAgree } from './current.ts';
import type { SellerTermsVersion, TermsChange } from './decisions.ts';
import {
  type BuildbaseFeeRule,
  feeRises,
  feeRuleText,
  feeSplitForNow,
  parseFeeRule,
  type StripeFeeEstimate,
} from './fees.ts';
import { dayWords } from './gates.ts';

/** A seller-terms consent as the card needs it (records.ts Consent). */
export interface AgreedTerms {
  version: string;
  textHash: string;
  feeRuleHash: string | null;
  feeRule: string | null;
}

/** A section on sale in the live version (its pinned Put on sale press). */
export interface LiveSale {
  blockId: string;
  /** Its name, as the editor shows it. */
  section: string;
  amount: number;
  currency: string;
}

export interface TermsChangeInput {
  /** The page's seller-terms consents, oldest first. */
  acceptances: readonly AgreedTerms[];
  versions: readonly SellerTermsVersion[];
  now: Date;
  /** Buildbase's fee rule now and its hash, or null when it wasn't read. */
  live: { rule: BuildbaseFeeRule | null; hash: string } | null;
  estimate: StripeFeeEstimate | null;
  sales: readonly LiveSale[];
}

/** One live section's line on the sheet. */
export interface SectionNet {
  blockId: string;
  section: string;
  line: string;
}

export interface TermsChangeCard {
  version: string;
  textHash: string;
  effectiveAt: string;
  /** The date in words, as the card and the sheet write it. */
  date: string;
  /** The date has come: selling changes wait for Agree. */
  inEffect: boolean;
  changes: readonly TermsChange[];
  /** The new version raises the fee: the card says so (PROPOSAL). */
  feeRise: boolean;
  /**
   * The fee rule the sheet's "after" amounts come from, kept with the
   * consent on Agree; null when it isn't known yet.
   */
  fee: { hash: string; rule: string } | null;
  /** One line per live section, or null when no amount can be shown. */
  sections: SectionNet[] | null;
  /**
   * Agree is offered: false while the version changes the fee and the new
   * rule hasn't been read yet, so no one agrees to a fee they can't see.
   */
  ready: boolean;
}

/** The fee rule kept with a consent, when one was. */
function keptRule(one: AgreedTerms | undefined) {
  if (!one?.feeRule || !one.feeRuleHash) return null;
  const rule = parseFeeRule(one.feeRule);
  return rule ? { rule, hash: one.feeRuleHash } : null;
}

/**
 * The Home card for a page that sells, or null when there's nothing to
 * agree to: the page never agreed to any version (Start selling asks), or
 * it agreed to the newest one already.
 */
export function termsChangeCard(
  input: TermsChangeInput
): TermsChangeCard | null {
  const next = nextTermsToAgree(input.acceptances, input.versions, input.now);
  if (!next) return null;
  const { version } = next;
  const changesFee = version.feeRuleHash !== undefined;
  const kept = [...input.acceptances].reverse().map(keptRule).find(Boolean);
  const live = input.live;

  // Before: what the page agreed to, else the rule now while it's still
  // the old one.
  const before =
    kept ??
    (live && (!changesFee || live.hash !== version.feeRuleHash) ? live : null);
  // After: the new version's rule once it's been read, else the same.
  const after = !changesFee
    ? before
    : live && live.hash === version.feeRuleHash
      ? live
      : kept && kept.hash === version.feeRuleHash
        ? kept
        : null;

  const date = dayWords(version.effectiveAt);
  const words = CREATOR_SELLING_WORDS.termsChange;
  const sections: SectionNet[] | null =
    before && input.estimate
      ? input.sales.map((sale) => {
          const now = feeSplitForNow(
            sale.amount,
            sale.currency,
            before.rule,
            input.estimate
          );
          const then = after
            ? feeSplitForNow(
                sale.amount,
                sale.currency,
                after.rule,
                input.estimate
              )
            : null;
          const money = (amount: number) =>
            formatPrice({ amount, currency: sale.currency });
          const line = !now
            ? words.cantShow
            : !then
              ? words.netLater(money(now.creatorGets))
              : then.creatorGets === now.creatorGets
                ? words.netSame(money(now.creatorGets))
                : words.net(
                    money(now.creatorGets),
                    date,
                    money(then.creatorGets)
                  );
          return { blockId: sale.blockId, section: sale.section, line };
        })
      : null;

  return {
    version: version.version,
    textHash: version.textHash,
    effectiveAt: version.effectiveAt,
    date,
    inEffect: next.inEffect,
    changes: version.changes,
    feeRise:
      version.changes.includes('fee-rise') ||
      Boolean(before && after && feeRises(before.rule, after.rule)),
    fee: after ? { hash: after.hash, rule: feeRuleText(after.rule) } : null,
    sections,
    ready: !changesFee || after !== null,
  };
}
