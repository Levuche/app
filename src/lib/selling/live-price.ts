/*
 * A selling section's price on the live page (#188). A creator's page runs
 * no script and the sites Worker never asks Buildbase anything for it
 * (levuche-selling rule 10), so the price a live section shows is written
 * into the version when it's published: the price of the section's Put on
 * sale press that the version pins (version_sales), which the publish
 * checks just found is still the product's price in Buildbase (rule 4:
 * price shown = price charged). /buy checks it again on every visit.
 *
 * The draft never holds a selling section's price (savedProps leaves it
 * out, and agents can't send it), so a section with no pinned press has
 * none in its version and stays off the live page.
 *
 * Free of @levuche/ui, so db.ts (and the sites Worker's tests) can use it.
 */
import type { SiteSnapshot } from '../db.ts';

/**
 * The selling sections (#186, #188): Featured product is ui's
 * `featured-pack`, a code name a creator never reads.
 */
export const SELLING_BLOCKS = ['featured-pack'] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The snapshot with each selling section's price as it goes live: from
 * `prices` (section id to the price in words) for a section whose sale the
 * version pins, and none for every other selling section.
 */
export function withLivePrices(
  snapshot: SiteSnapshot,
  prices: Readonly<Record<string, string>>
): SiteSnapshot {
  const selling: readonly string[] = SELLING_BLOCKS;
  return {
    ...snapshot,
    pages: snapshot.pages.map((page) => ({
      ...page,
      blocks: page.blocks.map((block) => {
        if (!selling.includes(block.type)) return block;
        const props = isRecord(block.props) ? { ...block.props } : {};
        delete props.price;
        if (Object.hasOwn(prices, block.id)) props.price = prices[block.id];
        return { ...block, props };
      }),
    })),
  };
}

/** The path of a selling section's buy page on the creator's address. */
export const buyPath = (blockId: string) =>
  `/buy/${encodeURIComponent(blockId)}`;
