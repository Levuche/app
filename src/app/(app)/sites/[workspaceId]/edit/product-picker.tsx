'use client';

import type { SettingField } from '@levuche/ui';
import Link from 'next/link';
import { useId } from 'react';
import { control, FieldRow, partIds } from '@/components/settings/parts';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { sellingPaths } from '@/lib/selling/gates';
import { type Product, productOf } from '@/lib/selling/products';

const WORDS = CREATOR_SELLING_WORDS.saleCard;

/** The rows' fields, for FieldRow: the product, and its locked price. */
const PRODUCT_FIELD = {
  name: 'sell',
  label: WORDS.product,
  type: 'text',
} as const satisfies SettingField;
const PRICE_FIELD = {
  name: 'price',
  label: WORDS.price,
  type: 'text',
  help: WORDS.priceSetInProducts,
} as const satisfies SettingField;

/**
 * A selling section's product (#188), first in its settings: a list of
 * the page's own products from Buildbase, and the price that comes with
 * the one picked, locked (levuche-selling rule 2). With no product yet the
 * list gives way to "No products yet" and a link to Start selling; when
 * Buildbase can't answer, it says so with Try again (rule 8). Picking
 * saves at once through pickProduct; the title follows the product unless
 * the creator wrote their own. `products` is undefined while it's read.
 */
export function ProductPicker({
  workspaceId,
  sell,
  products,
  disabled,
  busy,
  onPick,
  onRetry,
}: {
  workspaceId: string;
  /** The section's saved `sell`. */
  sell: unknown;
  products: readonly Product[] | null | undefined;
  disabled?: boolean;
  /** A pick is saving. */
  busy?: boolean;
  onPick: (itemId: string | null) => void;
  onRetry: () => void;
}) {
  const id = useId();
  const product = productOf(sell, products);
  const picked = sell !== undefined && sell !== null;

  let body;
  if (products === undefined) {
    body = (
      <p role="status" className="text-lv-text-2 m-0">
        {WORDS.picker.reading}
      </p>
    );
  } else if (products === null) {
    body = (
      <div role="alert" className="flex flex-col items-start gap-2">
        <p className="m-0">{CREATOR_SELLING_WORDS.publish.cantCheck.line}</p>
        <button
          type="button"
          onClick={onRetry}
          className="text-lv-link min-h-10 cursor-pointer bg-transparent p-0 font-[inherit] font-semibold underline-offset-4 hover:underline"
        >
          {CREATOR_SELLING_WORDS.publish.cantCheck.button}
        </button>
      </div>
    );
  } else if (products.length === 0) {
    body = (
      <div data-no-products className="flex flex-col items-start gap-1">
        <p className="m-0 font-semibold">{WORDS.noProducts.title}</p>
        <p className="text-lv-text-2 m-0">{WORDS.noProducts.body}</p>
        <Link
          href={sellingPaths(workspaceId).startSelling}
          className="text-lv-link min-h-10 content-center font-semibold underline-offset-4 hover:underline"
        >
          {WORDS.noProducts.button}
        </Link>
      </div>
    );
  } else {
    body = (
      <select
        id={`${id}-product`}
        className={control}
        value={product?.itemId ?? ''}
        disabled={disabled || busy}
        aria-busy={busy || undefined}
        aria-describedby={picked && !product ? partIds(id).error : undefined}
        onChange={(event) => onPick(event.target.value || null)}
      >
        <option value="">{WORDS.picker.choose}</option>
        {products.map((one) => (
          <option key={one.itemId} value={one.itemId}>
            {one.title} · {one.price}
          </option>
        ))}
      </select>
    );
  }

  return (
    <div
      data-setting="sell"
      data-product-picker={product?.itemId ?? ''}
      className="@container flex flex-col gap-3"
    >
      <FieldRow
        id={id}
        field={PRODUCT_FIELD}
        layout={products?.length ? 'inline' : 'stacked'}
        labelFor={products?.length ? `${id}-product` : undefined}
        after={
          picked && products && !product ? (
            <p id={partIds(id).error} className="text-lv-danger m-0">
              {WORDS.picker.gone}
            </p>
          ) : null
        }
      >
        {body}
      </FieldRow>
      {product ? (
        <FieldRow id={`${id}-price`} field={PRICE_FIELD}>
          <p data-locked-price className="m-0">
            {WORDS.priceLocked(product.price)}
          </p>
        </FieldRow>
      ) : null}
    </div>
  );
}
