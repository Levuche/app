/**
 * The tabs of Settings > Selling (#1034): one task each, so each fits one
 * screen. The tab is in the address (`?open=selling&tab=orders`), so links
 * from the editor, Publish, agents and emails open the right one.
 */
export const SELLING_TABS = [
  'overview',
  'products',
  'orders',
  'payments',
] as const;

export type SellingTab = (typeof SELLING_TABS)[number];

/** The tab a `?tab=` value names; Overview for anything else. */
export function sellingTabOf(value: string | string[] | undefined): SellingTab {
  const one = Array.isArray(value) ? value[0] : value;
  return (SELLING_TABS as readonly string[]).includes(one ?? '')
    ? (one as SellingTab)
    : 'overview';
}

/** A tab's address under a page; Overview keeps the row's old address. */
export function sellingTabPath(workspaceId: string, tab: SellingTab): string {
  const query = tab === 'overview' ? '' : `&tab=${tab}`;
  return `/sites/${workspaceId}/settings?open=selling${query}#selling`;
}
