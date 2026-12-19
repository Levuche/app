/*
 * Product in a list (`pack-row`, #1192): a selling section drawn as ui's
 * PackRow, a compact row (small square picture, title, price and a small
 * buy link), not as a second Featured product.
 *
 * PackRow draws its buy layout only when it is given `sell`. The app keeps
 * the section's product to itself (APP_OWNED_SETTINGS), so the row gets
 * ROW_SELLS in its place: it only switches the row to that layout. The
 * press is a plain link to the section's buy page (BuyLink, from
 * `buyHref`), or in the editor a button that does nothing, so these ids
 * never reach the page.
 */
import { createElement, type ReactNode } from 'react';
import { siteButtonClasses, type BuyRender, type ItemSell } from '@levuche/ui';
import { PRODUCT_PRICE_SHOWN } from './products.ts';

/** Stands in for the section's product, so PackRow draws its buy link. */
export const ROW_SELLS: ItemSell = {
  itemId: 'row',
  variantId: 'row',
  priceId: 'row',
};

/** The editor's buy button, in the section's words: it does nothing. */
const deadButton = (buy: BuyRender): ReactNode =>
  createElement(
    'span',
    { 'data-part': 'button', className: siteButtonClasses({ size: 'sm' }) },
    buy.label
  );

/** The section's own words on its button, or none for ui's "Buy". */
const ownLabel = (label: unknown) =>
  typeof label === 'string' && label.trim() ? label : undefined;

/**
 * PackRow's props for a Product in a list section. With `sale` (on sale, on
 * a live page) the price is the one its Put on sale press confirmed, given
 * here as `price`, and the button links to its buy page. Without it (the
 * editor, a preview) the price is the picked product's, or `notOnSale`
 * before one is picked, and the button does nothing.
 */
export function packRowProps(
  {
    [PRODUCT_PRICE_SHOWN]: shown,
    buttonLabel,
    ...props
  }: Record<string, unknown>,
  sale: { price: string; buyHref: string } | null,
  notOnSale: string
): Record<string, unknown> {
  return {
    ...props,
    price: sale ? sale.price : typeof shown === 'string' ? shown : notOnSale,
    buttonLabel: ownLabel(buttonLabel),
    sell: ROW_SELLS,
    ...(sale ? { buyHref: sale.buyHref } : { renderBuy: deadButton }),
  };
}
