'use client';

import {
  ShippingRatesEditor,
  useItemTypes,
  useSellerShippingRates,
} from '@buildbase/sdk/react';
import {
  rateReach,
  readRates,
  readTypeShipping,
  SHIPPED_TYPE,
} from '@/lib/selling/shipped';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { countryName } from '@/lib/stats-words';

const WORDS = CREATOR_SELLING_WORDS.area.shipping;

/**
 * The creator's shipping rates (#399): Buildbase's own editor, with what
 * decides where a product can go said above it, and the countries buyers
 * can really order from worked out under it. A buyer picks a rate on the
 * payment page, so a country counts only when every rate in that currency
 * covers it: the line says so before Publish does.
 *
 * The editor keeps its own copy of the rates, so this one is read again
 * when its form closes and focus comes back to the page.
 */
export function ShippingRates({
  workspaceId,
  canManage,
}: {
  workspaceId: string;
  canManage: boolean;
}) {
  const { itemTypes, loading } = useItemTypes();
  const rates = useSellerShippingRates(workspaceId);
  const type = itemTypes.find((one) => one.key === SHIPPED_TYPE);
  if (loading && !type) return <div data-shipping aria-busy />;
  if (!type)
    return (
      <p className="m-0" data-shipping="not-offered">
        {WORDS.notOffered}
      </p>
    );
  const rules = readTypeShipping(type);
  const list = readRates({ docs: rates.data }) ?? [];
  const reach = rateReach({
    countries: rules?.countries ?? [],
    packagingGrams: 0,
    rates: list,
  });
  return (
    <div
      data-shipping="rates"
      className="flex min-w-0 flex-col gap-5"
      onFocus={(event) => {
        if (!event.target.closest('[role="dialog"], [role="alertdialog"]'))
          void rates.refetch();
      }}
    >
      <p className="text-lv-text-2 m-0">{WORDS.lead}</p>
      {canManage ? null : (
        <p className="text-lv-text-2 m-0">{WORDS.readOnly}</p>
      )}
      <ShippingRatesEditor
        subject={workspaceId}
        canManage={canManage}
        title={null}
        description={null}
        settings={false}
      />
      <div role="status" className="flex flex-col gap-2" data-shipping-reach>
        {rates.error ? (
          <p className="m-0">{WORDS.cantLoad}</p>
        ) : rates.loading && !list.length ? null : !reach.length ? (
          <p className="m-0">{WORDS.addFirst}</p>
        ) : (
          reach.map((one) => (
            <p
              key={one.currency}
              className="m-0"
              data-shipping-currency={one.currency}
            >
              {reach.length > 1
                ? `${WORDS.inCurrency(one.currency.toUpperCase())} `
                : ''}
              {one.countries.length
                ? WORDS.countries(one.countries.map(countryName).join(', '))
                : WORDS.none}
            </p>
          ))
        )}
        <p className="text-lv-text-2 text-app-small m-0">{WORDS.duties}</p>
      </div>
    </div>
  );
}
