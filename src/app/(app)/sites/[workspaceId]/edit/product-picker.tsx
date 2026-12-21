'use client';

import { useEffect, useId, useState } from 'react';
import { control } from '@/components/settings/parts';
import type { SellingBlockType } from '@/lib/blocks';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { sellingPaths } from '@/lib/selling/gates';
import { priceWords } from '@/lib/selling/price-terms';
import type { PageProduct, UnlistedProduct } from '@/lib/selling/products';
import { listProducts } from './actions';

const WORDS = CREATOR_SELLING_WORDS.saleCard;
const hint = 'text-lv-text-2 text-app-small m-0';

type Listed =
  | { state: 'loading' }
  | { state: 'cant-check' }
  | {
      state: 'listed';
      products: PageProduct[];
      /** The picked product, named, when the list can't offer it. */
      unlisted: UnlistedProduct | null;
    };

/**
 * A selling section's product (#188), at the top of its settings: a list of
 * this page's own products the section can sell, read from Buildbase when
 * the section opens. Picking one writes the section's `sell` (pickProduct),
 * and its price comes with it, locked. A picked product the list can't
 * offer (a draft, or one off sale) still shows, by name. With no product
 * yet, it leads to Start selling. Only for the page's owner and admins (`canSell`); an
 * editor lays the section out and reads who picks.
 */
export function ProductPicker({
  workspaceId,
  type,
  picked,
  canSell,
  disabled,
  onPick,
}: {
  workspaceId: string;
  type: SellingBlockType;
  /** The item the section sells now, if any. */
  picked: string | null;
  canSell: boolean;
  disabled?: boolean;
  /** Picks the product, or takes it off with null. */
  onPick: (product: PageProduct | null) => void;
}) {
  const id = useId();
  const [listed, setListed] = useState<Listed>({ state: 'loading' });

  // Asked again by Try again.
  const [asked, setAsked] = useState(0);

  // Read when the section opens (and on Try again); the list is set only
  // once Buildbase answers.
  useEffect(() => {
    if (!canSell) return;
    let open = true;
    listProducts(workspaceId, type, picked)
      .then((answer) =>
        'ok' in answer
          ? ({
              state: 'listed',
              products: answer.ok,
              unlisted: answer.unlisted ?? null,
            } as const)
          : ({ state: 'cant-check' } as const)
      )
      .catch(() => ({ state: 'cant-check' }) as const)
      .then((next) => {
        if (open) setListed(next);
      });
    return () => {
      open = false;
    };
  }, [canSell, workspaceId, type, picked, asked]);

  if (!canSell)
    return (
      <p className={hint} data-product-picker="owners-pick">
        {WORDS.picker.ownersPick}
      </p>
    );

  if (listed.state === 'loading')
    return (
      <p className={hint} role="status" data-product-picker="loading">
        {WORDS.picker.loading}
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
          onClick={() => {
            setListed({ state: 'loading' });
            setAsked((n) => n + 1);
          }}
        >
          {WORDS.picker.tryAgain}
        </button>
      </div>
    );

  const { products, unlisted } = listed;
  const current = products.find((one) => one.id === picked) ?? null;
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
        {WORDS.product}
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
        <option value="">{WORDS.picker.choose}</option>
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
            {one.title} · {priceWords(one, CREATOR_SELLING_WORDS.price)}
          </option>
        ))}
      </select>
      <p id={`${id}-product-hint`} className={hint}>
        {current
          ? `${WORDS.priceLocked(priceWords(current, CREATOR_SELLING_WORDS.price))}. ${WORDS.priceSetInProducts}`
          : WORDS.priceSetInProducts}
      </p>
    </div>
  );
}
