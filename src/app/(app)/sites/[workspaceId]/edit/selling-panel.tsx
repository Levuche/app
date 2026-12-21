'use client';

import { useEffect, useState } from 'react';
import type { SellingBlockType } from '@/lib/blocks';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import type { PageProduct } from '@/lib/selling/products';
import { readSellingPanel, type SellingPanelRead } from './actions';
import { type Listed, ProductPicker } from './product-picker';
import { SaleCard, type SaleCardAnswer } from './sale-card';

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
}: {
  workspaceId: string;
  type: SellingBlockType;
  blockId: string;
  picked: string | null;
  canSell: boolean;
  onPick: (product: PageProduct | null) => void;
  onPutOnSale?: () => void;
}) {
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
        onPick={onPick}
        onRetry={() => undefined}
      />
    );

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
        onPick={onPick}
        onRetry={() => {
          setRead(null);
          setAsked((n) => n + 1);
        }}
      />
      <SaleCard
        key={picked ?? 'none'}
        workspaceId={workspaceId}
        blockId={blockId}
        picked={picked}
        canSell
        initial={initial}
        onPutOnSale={onPutOnSale}
      />
    </>
  );
}
