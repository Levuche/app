'use client';

import {
  SellerHome,
  SellerItems,
  SellerSales,
  SellerStats,
} from '@buildbase/sdk/react';

/*
 * Buildbase's own seller screens (#187), for the page's workspace: the
 * seller's status, Stripe onboarding and payouts (SellerHome), its products
 * (SellerItems) and its orders and refunds (SellerSales). Buildbase checks
 * the person's permissions again on every call; `canManage` only hides
 * what they couldn't do anyway. Stripe's own screens load through the
 * provider's loadConnectAndInitialize (buildbase-provider.tsx).
 */

/** The payments step: Stripe onboarding, then the seller's status. */
export function SellerPayments({
  workspaceId,
  canManage,
  showStats = false,
  pageName,
}: {
  workspaceId: string;
  canManage: boolean;
  showStats?: boolean;
  /**
   * The page's name, as the name buyers see when selling starts (#1038).
   * Without it, the name can come from the payments account and be cut
   * short, in capitals, on the buy page, order page and receipt.
   */
  pageName?: string;
}) {
  return (
    <div data-seller-home className="min-w-0">
      <SellerHome
        subject={workspaceId}
        canManage={canManage}
        defaultDisplayName={pageName?.trim() || undefined}
        showStats={showStats}
        title={null}
        description={null}
      />
    </div>
  );
}

/** The products step: the page's products, made and put out here. */
export function SellerProducts({
  workspaceId,
  canManage,
}: {
  workspaceId: string;
  canManage: boolean;
}) {
  return (
    <div data-seller-items className="min-w-0">
      <SellerItems
        subject={workspaceId}
        canManage={canManage}
        title={null}
        description={null}
      />
    </div>
  );
}

/** Orders and refunds, in Settings > Selling. */
export function SellerOrders({
  workspaceId,
  canManage,
}: {
  workspaceId: string;
  canManage: boolean;
}) {
  return (
    <div data-seller-sales className="min-w-0">
      <SellerSales
        subject={workspaceId}
        canManage={canManage}
        title={null}
        description={null}
      />
    </div>
  );
}

/** The seller's own sales figures, on Settings > Selling's Overview (#1034). */
export function SellerFigures({ workspaceId }: { workspaceId: string }) {
  return (
    <div data-seller-stats className="min-w-0">
      <SellerStats subject={workspaceId} title={null} />
    </div>
  );
}
