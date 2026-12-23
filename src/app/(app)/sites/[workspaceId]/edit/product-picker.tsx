'use client';

import { useId } from 'react';
import { control } from '@/components/settings/parts';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { sellingPaths } from '@/lib/selling/gates';
import { productPriceWords } from '@/lib/selling/service-words';
import type { PageProduct, UnlistedProduct } from '@/lib/selling/products';

const WORDS = CREATOR_SELLING_WORDS.saleCard;
const hint = 'text-lv-text-2 text-app-small m-0';

/** The products a selling section can sell, once read (SellingPanel). */
export type Listed =
  | { state: 'cant-check' }
  | {
      state: 'listed';
      products: PageProduct[];
      /** The picked product, named, when the list can't offer it (#1039). */
      unlisted: UnlistedProduct | null;
    };

/**
 * A selling section's product (#188), at the top of its settings: a list of
 * this page's own products the section can sell, read from Buildbase by
 * SellingPanel when the section opens. Picking one writes the section's
 * `sell` (pickProduct), and its price comes with it, locked. A picked
 * product the list can't offer (a draft, or one off sale) still shows, by
 * name. With no product yet, it leads to Start selling. Only for the page's
 * owner and admins (`canSell`); an editor lays the section out and reads
 * who picks.
 */
export function ProductPicker({
  workspaceId,
  listed,
  picked,
  canSell,
  call = false,
  disabled,
  onPick,
  onRetry,
}: {
  workspaceId: string;
  /** The list as read; null for someone who can't sell. */
  listed: Listed | null;
  /** The item the section sells now, if any. */
  picked: string | null;
  canSell: boolean;
  /** A Booking section (#369): its product is optional, beside its link. */
  call?: boolean;
  disabled?: boolean;
  /** Picks the product, or takes it off with null. */
  onPick: (product: PageProduct | null) => void;
  /** Reads the list again (Try again). */
  onRetry: () => void;
}) {
  const id = useId();

  if (!canSell || !listed)
    return (
      <p className={hint} data-product-picker="owners-pick">
        {WORDS.picker.ownersPick}
      </p>
    );

  if (listed.state === 'cant-check')
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center gap-2"
        data-product-picker="cant-check"
      >
        <p className="m-0">{WORDS.picker.cantCheck}</p>
        <button
          type="button"
          className="text-lv-link text-app-small cursor-pointer border-0 bg-transparent p-0 font-[inherit] font-semibold"
          onClick={onRetry}
        >
          {WORDS.picker.tryAgain}
        </button>
      </div>
    );

  const { products, unlisted } = listed;
  const current = products.find((one) => one.id === picked) ?? null;
  if (!products.length && !picked && call)
    return (
      <p className={hint} data-product-picker="none">
        {WORDS.picker.noCalls}{' '}
        <a
          href={sellingPaths(workspaceId).sellingProducts}
          className="text-lv-link font-semibold"
        >
          {WORDS.picker.makeCall}
        </a>
        .
      </p>
    );
  if (!products.length && !picked)
    return (
      <div className="flex flex-col gap-1" data-product-picker="none">
        <p className="m-0 font-semibold">{WORDS.noProducts.title}</p>
        <p className={hint}>{WORDS.noProducts.body}</p>
        <a
          href={sellingPaths(workspaceId).startSelling}
          className="text-lv-link text-app-small self-start font-semibold"
        >
          {WORDS.noProducts.button}
        </a>
      </div>
    );

  return (
    <div className="flex flex-col gap-1" data-product-picker="list">
      <label htmlFor={`${id}-product`} className="font-semibold">
        {call ? WORDS.picker.call : WORDS.product}
      </label>
      <select
        id={`${id}-product`}
        className={control}
        value={picked ?? ''}
        disabled={disabled}
        aria-describedby={`${id}-product-hint`}
        data-product-field
        onChange={(event) => {
          const value = event.target.value;
          onPick(products.find((one) => one.id === value) ?? null);
        }}
      >
        <option value="">
          {call ? WORDS.picker.chooseCall : WORDS.picker.choose}
        </option>
        {/* A product picked before that can't be listed now still shows,
            by its name and why it isn't listed (#1039): a draft an agent
            picked, or one that's off sale. */}
        {picked && !current ? (
          <option value={picked} disabled data-product-unlisted>
            {unlisted
              ? WORDS.picker.unlisted(unlisted.title, unlisted.draft)
              : WORDS.picker.unlistedUnnamed}
          </option>
        ) : null}
        {products.map((one) => (
          <option key={one.id} value={one.id}>
            {one.title} · {productPriceWords(one, CREATOR_SELLING_WORDS.price)}
          </option>
        ))}
      </select>
      <p id={`${id}-product-hint`} className={hint}>
        {current
          ? `${WORDS.priceLocked(productPriceWords(current, CREATOR_SELLING_WORDS.price))}. ${WORDS.priceSetInProducts}`
          : call && !picked
            ? WORDS.picker.callHint
            : WORDS.priceSetInProducts}
      </p>
    </div>
  );
}
