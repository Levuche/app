import type { ChipTone } from '@/lib/app-ui';

/**
 * The chip tone for each status on Selling's tables and sheets, so a
 * product's and an order's status read like every other status in the
 * app (app#840): green for what's selling or paid, amber for drafts, red
 * for what needs the creator, grey for what's over.
 */
const PRODUCT: Record<string, ChipTone> = {
  published: 'ok',
  unlisted: 'info',
  draft: 'draft',
  pending_review: 'info',
  rejected: 'fix',
  archived: 'plain',
};

const ORDER: Record<string, ChipTone> = {
  paid: 'ok',
  'part-paid': 'info',
  'partly-refunded': 'info',
  refunded: 'plain',
  disputed: 'fix',
};

const PARCEL: Record<string, ChipTone> = {
  label_created: 'draft',
  in_transit: 'info',
  out_for_delivery: 'info',
  delivered: 'ok',
  failure: 'fix',
};

export const productTone = (status: string): ChipTone =>
  PRODUCT[status] ?? 'plain';

const REQUEST: Record<string, ChipTone> = {
  new: 'info',
  'in-progress': 'info',
  'due-soon': 'draft',
  late: 'fix',
  delivered: 'ok',
};

/** A request's group (#395). */
export const requestTone = (group: string): ChipTone =>
  REQUEST[group] ?? 'plain';

const MEMBER: Record<string, ChipTone> = {
  active: 'ok',
  trial: 'info',
  'payment-failed': 'fix',
  ending: 'draft',
};

/** A member, by how they stand (#386). */
export const memberTone = (group: string): ChipTone => MEMBER[group] ?? 'plain';

export const orderTone = (standing: string): ChipTone =>
  ORDER[standing] ?? 'plain';

/** A parcel's status (#401), in the order's sheet. */
export const parcelTone = (status: string): ChipTone =>
  PARCEL[status] ?? 'plain';

const FAN: Record<string, ChipTone> = {
  pending: 'draft',
  active: 'ok',
  paused: 'plain',
  banned: 'plain',
};

/** A fan in one of the page's affiliate programs (app#1022). */
export const fanTone = (status: string): ChipTone => FAN[status] ?? 'plain';
