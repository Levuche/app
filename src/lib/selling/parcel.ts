/*
 * Mark shipped (#401): what the form in an order's sheet asks, made into
 * the parcel Buildbase keeps. Plain data and functions, for node's test
 * runner; no ui, no fetch. The address never comes here.
 */
import type { SaleDetail, SaleShip } from './sales.ts';

/**
 * The carriers whose tracking page Buildbase makes from the number alone,
 * by the names it knows them by. Any other is typed by hand.
 */
export const CARRIERS = [
  'USPS',
  'UPS',
  'FedEx',
  'DHL',
  'Canada Post',
  'Royal Mail',
  'Australia Post',
] as const;
export const OTHER_CARRIER = 'other';

export type ParcelProblem = 'units' | 'page';

export interface ParcelForm {
  /** One of CARRIERS, OTHER_CARRIER, or '' for none given. */
  carrier: string;
  /** The carrier's name and tracking page, read for OTHER_CARRIER only. */
  name: string;
  page: string;
  number: string;
  /** How many go in it, as typed; null sends everything left. */
  units: string | null;
  left: number;
  lineKey: string;
  confirmAddress: boolean;
}

export interface ParcelInput {
  provider: 'manual';
  carrier: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  lines?: { lineKey: string; quantity: number }[];
  confirmAddress?: true;
}

const httpsPage = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
};

/** The parcel a form asks for, and what's wrong with it. */
export function parcelOf(form: ParcelForm): {
  input: ParcelInput;
  problems: ParcelProblem[];
} {
  const other = form.carrier === OTHER_CARRIER;
  const known = (CARRIERS as readonly string[]).includes(form.carrier);
  const page = other ? form.page.trim() : '';
  const units = form.units === null ? null : Number(form.units.trim() || NaN);
  const problems: ParcelProblem[] = [];
  if (
    units !== null &&
    !(Number.isInteger(units) && units >= 1 && units <= form.left)
  )
    problems.push('units');
  if (page && !httpsPage(page)) problems.push('page');
  return {
    problems,
    input: {
      provider: 'manual',
      carrier: (other ? form.name.trim() : known ? form.carrier : '') || null,
      trackingNumber: form.number.trim() || null,
      trackingUrl: page || null,
      ...(units === null
        ? {}
        : { lines: [{ lineKey: form.lineKey, quantity: units }] }),
      ...(form.confirmAddress ? { confirmAddress: true as const } : {}),
    },
  };
}

/** The order as Buildbase's `orderMayShip` reads it, with its parcels. */
export function shippable<Parcel>(
  detail: Pick<SaleDetail, 'standing' | 'lines'>,
  ship: Pick<SaleShip, 'pickup' | 'refused'>,
  shipments: readonly Parcel[]
) {
  return {
    paymentStatus:
      detail.standing === 'partly-refunded'
        ? 'partially_refunded'
        : detail.standing,
    lines: detail.lines.map((line) => ({
      lineKey: line.key,
      quantity: line.quantity,
      ships: line.ships,
    })),
    shipments,
    shippingRate: { pickup: ship.pickup },
    shippingRefused: ship.refused,
  };
}
