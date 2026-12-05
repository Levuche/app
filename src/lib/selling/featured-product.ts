/*
 * How a Featured product section (ui's `featured-pack`, #188) is drawn, on
 * the live page and in the editor. Plain createElement, not JSX, so the
 * sites Worker's tests can draw it (sites/src/first-paint.test.ts).
 *
 * Live: the version's price (withLivePrices, from the pinned Put on sale
 * press) and a plain link to `/buy/<section id>` through ui's `renderBuy`
 * (plan D7). The link carries nothing about what it sells: no `data-sell`
 * and no item, variant or price id, since /buy reads the section from the
 * version itself. A section with no product or no live price isn't drawn.
 *
 * Editor: the product's price now, from the page's products, or "Not on
 * sale yet" before one is picked; the buy button is a pill that does
 * nothing, and the price is locked to the product (a click on it opens the
 * product picker).
 */
import {
  type BuyRender,
  cleanItemSell,
  FeaturedPack,
  SiteLinkButton,
  siteButtonClasses,
} from '@levuche/ui';
import { type ComponentProps, createElement, type ReactNode } from 'react';
import { CREATOR_SELLING_WORDS } from '../selling-copy.ts';
import { buyPath } from './live-price.ts';
import { type Product, productOf } from './products.ts';

type Props = Record<string, unknown>;

const isRecord = (value: unknown): value is Props =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The live buy control: a link to the section's buy page, nothing more. */
export function liveBuy(blockId: string) {
  return function LiveBuy(buy: BuyRender): ReactNode {
    return createElement(
      SiteLinkButton,
      {
        href: buyPath(blockId),
        newTab: false,
        action: buy.action,
        fullWidth: true,
      },
      buy.label
    );
  };
}

/** The editor's buy control: the button's words, pressing it does nothing. */
const editorBuy = (buy: BuyRender): ReactNode =>
  createElement(
    'span',
    { className: siteButtonClasses({ fullWidth: true }) },
    buy.label
  );

/**
 * A Featured product section on the live page, from its saved settings as
 * the version holds them (`saved`) and what readyProps let through
 * (`shown`); null when it has no product or no live price.
 */
export function liveFeaturedProduct(
  blockId: string,
  saved: unknown,
  shown: Props
): ReactNode | null {
  const props = isRecord(saved) ? saved : {};
  const sell = cleanItemSell(props.sell);
  const price = typeof props.price === 'string' ? props.price.trim() : '';
  if (!sell || !price) return null;
  return createElement(FeaturedPack, {
    ...(shown as ComponentProps<typeof FeaturedPack>),
    price,
    sell,
    renderBuy: liveBuy(blockId),
  });
}

/**
 * A Featured product section in the editor: the product's price now when
 * its product is one of the page's `products`, "Not on sale yet" before.
 */
export function editorFeaturedProduct(
  saved: unknown,
  shown: Props,
  products: readonly Product[] | null | undefined
): ReactNode {
  const props = isRecord(saved) ? saved : {};
  const product = productOf(props.sell, products);
  const sell = product ? cleanItemSell(props.sell) : null;
  return createElement(FeaturedPack, {
    ...(shown as ComponentProps<typeof FeaturedPack>),
    price: product?.price ?? CREATOR_SELLING_WORDS.saleCard.notOnSaleYet,
    headingAs: 'p',
    ...(sell ? { sell, renderBuy: editorBuy } : {}),
  });
}
