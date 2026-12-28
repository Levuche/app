/**
 * The tiers a page has sold (#383), from every Put on sale press it kept:
 * which tier a member's variant is, also one the creator changed or took
 * away since, and which tiers stand above it. Read from the presses, never
 * from Buildbase, so the members area can't open on a half-read item.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { ANY_MEMBER } from './members-only.ts';
import {
  type MembershipPeriod,
  type MembershipTerms,
  readMembershipText,
} from './memberships.ts';
import { tierIdOf } from './membership-draft.ts';

export interface SoldTier {
  itemId: string;
  id: string;
  name: string;
  /** Its monthly price when last confirmed: what puts one above another. */
  amount: number;
  currency: string;
  /** Whether the newest press still sells it. */
  offered: boolean;
}

export interface SoldTiers {
  /** Every tier ever sold here, the lowest price first in each membership. */
  tiers: SoldTier[];
  /** The tier and period a variant is. */
  variant(
    itemId: string,
    variantId: string
  ): { tier: SoldTier; period: MembershipPeriod } | null;
  /** What each membership sells now, as last confirmed. */
  now(itemId: string): { terms: MembershipTerms; currency: string } | null;
}

export interface MembershipPress {
  itemId: string;
  currency: string;
  terms: MembershipTerms;
}

/** The tiers of a page's presses, the newest press first. */
export function soldTiers(presses: readonly MembershipPress[]): SoldTiers {
  const newest = new Map<string, MembershipPress>();
  const tiers = new Map<string, SoldTier>();
  const variants = new Map<
    string,
    { tier: SoldTier; period: MembershipPeriod }
  >();
  for (const press of presses) {
    const { itemId, currency, terms } = press;
    const first = !newest.has(itemId);
    if (first) newest.set(itemId, press);
    for (const one of terms.tiers) {
      const id = tierIdOf(one.id);
      const key = `${itemId} ${id}`;
      const tier = tiers.get(key) ?? {
        itemId,
        id,
        name: one.name,
        amount: one.month.amount,
        currency,
        offered: first,
      };
      tiers.set(key, tier);
      for (const period of ['month', 'year'] as const) {
        const price = one[period];
        const at = price && `${itemId} ${price.variantId}`;
        if (at && !variants.has(at)) variants.set(at, { tier, period });
      }
    }
  }
  return {
    tiers: [...tiers.values()].sort(
      (a, b) =>
        Number(a.itemId > b.itemId) - Number(a.itemId < b.itemId) ||
        a.amount - b.amount
    ),
    variant: (itemId, variantId) =>
      variants.get(`${itemId} ${variantId}`) ?? null,
    now: (itemId) => {
      const press = newest.get(itemId);
      return press ? { terms: press.terms, currency: press.currency } : null;
    },
  };
}

/**
 * Whether these tiers open a section meant for `who`: any member for `all`,
 * else a member of that tier or of one of the same membership that costs as
 * much or more. A tier this page never sold opens for nobody.
 */
export function tiersOpen(
  sold: SoldTiers,
  held: readonly SoldTier[],
  who: string
): boolean {
  if (who === ANY_MEMBER) return true;
  const least = sold.tiers.find((one) => one.id === who);
  if (!least) return false;
  return held.some(
    (one) =>
      one.itemId === least.itemId &&
      (one.id === least.id || one.amount >= least.amount)
  );
}

/** A page's own presses on memberships, the newest first. */
export async function membershipPresses(
  db: D1Database,
  siteId: string
): Promise<MembershipPress[]> {
  const { results } = await db
    .prepare(
      `SELECT item_id AS itemId, currency, membership AS text
       FROM sale_confirmations
       WHERE site_id = ?1 AND membership IS NOT NULL
       ORDER BY confirmed_at DESC, rowid DESC LIMIT 500`
    )
    .bind(siteId)
    .all<{ itemId: string; currency: string; text: string }>();
  return results.flatMap(({ itemId, currency, text }) => {
    const terms = readMembershipText(text);
    return terms ? [{ itemId, currency, terms }] : [];
  });
}
