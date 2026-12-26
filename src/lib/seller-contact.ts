/*
 * How buyers reach the seller of a page: the email they can write to and,
 * when the seller gives one, the address buyers see. With them, who sells
 * by law (#1554): the legal or business name and whether they sell as a
 * person or a business. Buildbase keeps those (and the address) with each
 * order as it is paid (`sellerAtSale`), so a receipt goes on naming who
 * sold it; the app passes them to Start selling and corrects them with
 * `saveSellerDetails` (selling/seller-details.ts). Shown at checkout
 * (/buy) and on the order page, where "Write to {creator}" opens the
 * buyer's email with the order number. Kept beside the policy links in
 * `sites.legal`, under `contact`, so it goes live with the next publish
 * and needs no new column; set in Settings > Selling by the owner and
 * admins (`sell`). A page that sells can't publish without the email
 * (the seller-contact-missing gate).
 *
 * Plain data and functions with no imports but a type, so the app, the
 * sites Worker and node's tests share them.
 */
import type { LegalLinks } from './legal.ts';

/** The seller's contact details as saved. */
export interface SellerContact {
  /** The email buyers can write to. */
  email: string;
  /** The address buyers see, as the seller wrote it; none when not given. */
  address?: string;
  /**
   * Who sells by law (#1554): the name on their ID or their business's
   * registered name. None until given.
   */
  legalName?: string;
  /** They sell as a business (true) or a person (false); none until said. */
  business?: boolean;
}

/**
 * The lengths Buildbase takes for who sells (`SELLER_DETAILS_LIMITS` in
 * @buildbase/sdk, kept equal by seller-contact.test.ts). This file imports
 * nothing so the sites Worker shares it.
 */
export const LEGAL_NAME_MIN = 2;
export const LEGAL_NAME_MAX = 200;

/** The longest email kept (as an email address may be). */
export const MAX_CONTACT_EMAIL = 254;
/** The longest address kept, and its most lines. */
export const MAX_CONTACT_ADDRESS = 300;
export const MAX_CONTACT_ADDRESS_LINES = 6;

// No characters that would change a mailto: link or the page around it.
const EMAIL =
  /^[^\s@<>"'(),;:\\[\]?#&%/]+@[^\s@<>"'(),;:\\[\]?#&%/]+\.[^\s@<>"'(),;:\\[\]?#&%/]+$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** True for an email a buyer's mail app can be opened to. */
export const isContactEmail = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length <= MAX_CONTACT_EMAIL &&
  EMAIL.test(value);

/** An address with its lines trimmed and empty ones dropped. */
const cleanAddress = (value: unknown): string =>
  typeof value === 'string'
    ? value
        .split(/\r?\n/)
        .map((line) => line.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .join('\n')
    : '';

/** A name on one line, its spaces made single. */
const cleanName = (value: unknown): string =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';

/** True for a legal name Buildbase takes. */
const fitsLegalName = (name: string): boolean =>
  name.length >= LEGAL_NAME_MIN && name.length <= LEGAL_NAME_MAX;

/** Person or business, as the form posts it: none when not picked. */
const businessOf = (value: unknown): boolean | undefined =>
  value === true || value === 'business'
    ? true
    : value === false || value === 'person'
      ? false
      : undefined;

/** The who-sells part of a contact, only what is given. */
const whoSells = (
  legalName: string,
  business: boolean | undefined
): Pick<SellerContact, 'legalName' | 'business'> => ({
  ...(legalName ? { legalName } : {}),
  ...(business === undefined ? {} : { business }),
});

/**
 * True for an address that is only an email (#1038): the address field is
 * for a postal or business address, and an email there would read as one.
 */
const isOnlyEmail = (address: string): boolean =>
  !address.includes('\n') && /^\S+@\S+\.\S+$/.test(address);

/**
 * The seller's contact from the page's policy links (`sites.legal`, or a
 * published version's legal), or null when there's no email that passes.
 */
export function readSellerContact(legal: unknown): SellerContact | null {
  if (!isRecord(legal) || !isRecord(legal.contact)) return null;
  const email =
    typeof legal.contact.email === 'string' ? legal.contact.email.trim() : '';
  if (!isContactEmail(email)) return null;
  const address = cleanAddress(legal.contact.address);
  const fits =
    address &&
    !isOnlyEmail(address) &&
    address.length <= MAX_CONTACT_ADDRESS &&
    address.split('\n').length <= MAX_CONTACT_ADDRESS_LINES;
  const legalName = cleanName(legal.contact.legalName);
  return {
    email,
    ...(fits ? { address } : {}),
    ...whoSells(
      fitsLegalName(legalName) ? legalName : '',
      typeof legal.contact.business === 'boolean'
        ? legal.contact.business
        : undefined
    ),
  };
}

/** The fields the contact form can mark. */
export type SellerContactField = 'email' | 'address' | 'legalName';

/**
 * Checks the contact as typed: an email is needed, and an address, when
 * given, is up to MAX_CONTACT_ADDRESS long in up to
 * MAX_CONTACT_ADDRESS_LINES lines. A legal name, when given (or when
 * `needsLegalName`: Buildbase asks sellers for it), is LEGAL_NAME_MIN to
 * LEGAL_NAME_MAX long; person or business is kept when picked. Answers
 * the contact to save, or what to fix, by field.
 */
export function checkSellerContact(typed: {
  email: unknown;
  address: unknown;
  legalName?: unknown;
  business?: unknown;
  needsLegalName?: boolean;
}):
  | { contact: SellerContact; errors?: undefined }
  | {
      contact?: undefined;
      errors: Partial<Record<SellerContactField, string>>;
    } {
  const email = typeof typed.email === 'string' ? typed.email.trim() : '';
  const address = cleanAddress(typed.address);
  const legalName = cleanName(typed.legalName);
  const business = businessOf(typed.business);
  const errors: Partial<Record<SellerContactField, string>> = {};
  if (!email) errors.email = 'Add the email buyers can write to.';
  else if (!isContactEmail(email))
    errors.email = 'Use a full email address, such as you@example.com.';
  if (isOnlyEmail(address))
    errors.address =
      'Use a postal or business address here, or leave it empty. Your email goes above.';
  else if (address.length > MAX_CONTACT_ADDRESS)
    errors.address = `Use up to ${MAX_CONTACT_ADDRESS} characters.`;
  else if (address.split('\n').length > MAX_CONTACT_ADDRESS_LINES)
    errors.address = `Use up to ${MAX_CONTACT_ADDRESS_LINES} lines.`;
  if (!legalName && typed.needsLegalName)
    errors.legalName = 'Add your legal or business name.';
  else if (legalName && legalName.length < LEGAL_NAME_MIN)
    errors.legalName = `Use at least ${LEGAL_NAME_MIN} characters.`;
  else if (legalName.length > LEGAL_NAME_MAX)
    errors.legalName = `Use up to ${LEGAL_NAME_MAX} characters.`;
  if (errors.email || errors.address || errors.legalName) return { errors };
  return {
    contact: {
      email,
      ...(address ? { address } : {}),
      ...whoSells(legalName, business),
    },
  };
}

/**
 * Who sells, as Buildbase's `SellerDetailsInput` takes it (Start selling's
 * `sellerDetails`, `saveSellerDetails`): null until a legal name is given,
 * so Buildbase's own form still asks. An empty address is left out, as the
 * SDK's own form leaves it out.
 */
export function sellerDetailsOf(contact: SellerContact | null | undefined): {
  legalName: string;
  business?: boolean;
  address?: string;
} | null {
  if (!contact?.legalName) return null;
  return {
    legalName: contact.legalName,
    ...(contact.business === undefined ? {} : { business: contact.business }),
    ...(contact.address ? { address: contact.address } : {}),
  };
}

/**
 * The site's policy links with `contact` in place of the old one.
 * Everything else is kept as saved.
 */
export function withSellerContact(
  links: LegalLinks,
  contact: SellerContact
): LegalLinks {
  return { ...links, contact: { ...contact } };
}

/**
 * A mailto: link to the seller, with a subject when given (the order
 * number on the order page). Null when the email doesn't pass.
 */
export function writeToHref(email: string, subject?: string): string | null {
  if (!isContactEmail(email)) return null;
  const query = subject ? `?subject=${encodeURIComponent(subject)}` : '';
  return `mailto:${email}${query}`;
}
