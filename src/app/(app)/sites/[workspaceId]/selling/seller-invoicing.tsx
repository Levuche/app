'use client';

import { SellerInvoicing } from '@buildbase/sdk/react';

/*
 * The seller's invoice details (#799): the legal name, address, tax ID and
 * invoice number prefix Buildbase prints on every buyer's invoice. Until
 * they're set, Buildbase refuses the invoice (409 INVOICE_UNAVAILABLE,
 * no_issuer) and the order page's link answers "isn't available".
 * Buildbase checks `workspace:selling:manage` again on every save;
 * `canManage` only hides what the person couldn't do anyway.
 */
export function SellerInvoiceDetails({
  workspaceId,
  canManage,
}: {
  workspaceId: string;
  canManage: boolean;
}) {
  return (
    <div data-seller-invoicing className="min-w-0">
      <SellerInvoicing
        seller={workspaceId}
        canManage={canManage}
        title={null}
        description={null}
      />
    </div>
  );
}
