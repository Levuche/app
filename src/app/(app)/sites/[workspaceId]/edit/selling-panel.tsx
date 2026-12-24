'use client';

import { useItemTypes } from '@buildbase/sdk/react';
import { type ComponentProps, useEffect, useState } from 'react';
import type { ProductBlockType } from '@/lib/blocks';
import { BOOKING_CARD, CALL_TYPE } from '@/lib/selling/calls';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import type { PageProduct } from '@/lib/selling/products';
import { readSellingPanel, type SellingPanelRead } from './actions';
import { type Listed, ProductPicker } from './product-picker';
import { SaleCard, type SaleCardAnswer, type SaleMoved } from './sale-card';

const WORDS = CREATOR_SELLING_WORDS.saleCard;
const hint = 'text-lv-text-2 text-app-small m-0';

type Read = { listed: Listed; card: SaleCardAnswer | null };

/** readSellingPanel's answer, as the panel shows it. */
export function panelRead(
  answer: SellingPanelRead | { error: string } | null
): Read {
  if (!answer || !('products' in answer))
    return { listed: { state: 'cant-check' }, card: null };
  return {
    listed:
      'ok' in answer.products
        ? {
            state: 'listed',
            products: answer.products.ok,
            unlisted: answer.products.unlisted ?? null,
          }
        : { state: 'cant-check' },
    card: answer.card,
  };
}

/**
 * A selling section's product and sale card (#188, #189), at the top of its
 * settings. Both are read in one call when the section opens (#1280): one
 * "Getting your products…" line until then, and nothing that could read as
 * on sale or agreed while it waits. A new pick reads its own card again
 * (SaleCard is keyed by the pick).
 */
export function SellingPanel({
  workspaceId,
  type,
  blockId,
  picked,
  canSell,
  onPick,
  onPutOnSale,
  canMakeCall = false,
}: {
  workspaceId: string;
  type: ProductBlockType;
  blockId: string;
  picked: string | null;
  canSell: boolean;
  onPick: (product: PageProduct | null) => void;
  onPutOnSale?: (moved?: SaleMoved) => void;
  /** A Booking section (#369): the page's owner can make a call. */
  canMakeCall?: boolean;
}) {
  // A Booking section (#369) sells a call or links to a page of its own.
  const call = type === BOOKING_CARD;
  // The product picked when the section opened: the card read with the
  // list is that product's, and so is the name of a pick the list can't
  // offer (#1039). A new pick comes from the list, so it needs no name.
  const [openedWith] = useState(picked);
  const [read, setRead] = useState<Read | null>(null);
  // Once the pick changes, the card read at open is old: every card after
  // reads its own.
  const [moved, setMoved] = useState(false);
  if (!moved && picked !== openedWith) setMoved(true);
  // Asked again by Try again.
  const [asked, setAsked] = useState(0);

  useEffect(() => {
    if (!canSell) return;
    let open = true;
    readSellingPanel(workspaceId, type, blockId, openedWith)
      .then(panelRead)
      .catch(() => panelRead(null))
      .then((next) => {
        if (open) setRead(next);
      });
    return () => {
      open = false;
    };
  }, [canSell, workspaceId, type, blockId, openedWith, asked]);

  if (!canSell)
    return (
      <ProductPicker
        workspaceId={workspaceId}
        listed={null}
        picked={picked}
        canSell={false}
        call={call}
        onPick={onPick}
        onRetry={() => undefined}
      />
    );

  // A Booking section works without a product, so it waits for its calls
  // without a word, and shows nothing when there are none to pick or make.
  if (call && !picked) {
    if (!read) return null;
    const none = read.listed.state === 'listed' && !read.listed.products.length;
    if (none && !canMakeCall) return null;
  }

  if (!read)
    return (
      <p className={hint} role="status" data-product-picker="loading">
        {WORDS.picker.loading}
      </p>
    );

  const initial = !moved && picked && read.card ? read.card : undefined;
  return (
    <>
      <ProductPicker
        workspaceId={workspaceId}
        listed={read.listed}
        picked={picked}
        canSell
        call={call}
        onPick={onPick}
        onRetry={() => {
          setRead(null);
          setAsked((n) => n + 1);
        }}
      />
      {call && !picked ? null : (
        <SaleCard
          key={picked ?? 'none'}
          workspaceId={workspaceId}
          blockId={blockId}
          picked={picked}
          canSell
          initial={initial}
          onPutOnSale={onPutOnSale}
        />
      )}
    </>
  );
}

/**
 * The Booking section's product (#369), above its own link: the page's
 * calls once it has one, and until then a line that leads to Products,
 * only where Levuche has the call product type, so nobody is sent to make
 * a product they can't.
 */
export function CallPanel(
  props: Omit<ComponentProps<typeof SellingPanel>, 'canMakeCall'>
) {
  const { itemTypes } = useItemTypes();
  return (
    <SellingPanel
      {...props}
      canMakeCall={itemTypes.some((one) => one.key === CALL_TYPE)}
    />
  );
}
