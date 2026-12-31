/**
 * The Selling area's screens (#1065): its own place in the menu, with a
 * sub-menu like Settings', one screen each. Each screen has its own
 * address under /sites/<id>/selling, so links from the editor, Publish,
 * agents and emails open the right one. The old Settings > Selling tabs
 * (#1034, `?open=selling&tab=…`) and the Sales tab redirect here.
 * Payouts keeps the balance and payouts; Documents, Bank account and Tax
 * at checkout are screens of their own, so each table has the room.
 * Shipping (#349) is in the menu only where products can be shipped.
 */
export const SELLING_TABS = [
  'overview',
  'products',
  'courses',
  'codes',
  'orders',
  'requests',
  'bookings',
  'members',
  'emails',
  'affiliates',
  'payouts',
  'documents',
  'details',
  'bank',
  'tax',
  'shipping',
  'setup',
] as const;

export type SellingTab = (typeof SELLING_TABS)[number];

/** The screens an old `?tab=` named, under their new names. */
const OLD_TABS: Record<string, SellingTab> = { payments: 'payouts' };

/** The screen a `?tab=` value names; Overview for anything else. */
export function sellingTabOf(value: string | string[] | undefined): SellingTab {
  const one = Array.isArray(value) ? value[0] : value;
  if (one && Object.hasOwn(OLD_TABS, one)) return OLD_TABS[one];
  return (SELLING_TABS as readonly string[]).includes(one ?? '')
    ? (one as SellingTab)
    : 'overview';
}

/** A screen's address under a page; Overview is /selling itself. */
export function sellingTabPath(workspaceId: string, tab: SellingTab): string {
  const base = `/sites/${workspaceId}/selling`;
  return tab === 'overview' ? base : `${base}/${tab}`;
}

/** The screen an address under /sites/<id>/selling is, or null. */
export function sellingTabAt(pathname: string): SellingTab | null {
  // One request has an address of its own, under Requests (#395), and a
  // course has several, under Courses.
  const match =
    /^\/sites\/[^/]+\/selling(?:\/([^/?#]+)(?:(?<=\/requests)\/[^/?#]+|(?<=\/courses)(?:\/[^/?#]+){1,3})?)?\/?$/.exec(
      pathname
    );
  if (!match) return null;
  return match[1] === undefined
    ? 'overview'
    : (SELLING_TABS as readonly string[]).includes(match[1])
      ? (match[1] as SellingTab)
      : null;
}
