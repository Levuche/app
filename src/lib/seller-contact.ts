/*
 * How buyers reach the seller of a page: the email they can write to and,
 * when the seller gives one, the address buyers see. Shown at checkout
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
}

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
  return fits ? { email, address } : { email };
}

/**
 * Checks the contact as typed: an email is needed, and an address, when
 * given, is up to MAX_CONTACT_ADDRESS long in up to
 * MAX_CONTACT_ADDRESS_LINES lines. Answers the contact to save, or what
 * to fix, by field.
 */
export function checkSellerContact(typed: {
  email: unknown;
  address: unknown;
}):
  | { contact: SellerContact; errors?: undefined }
  | {
      contact?: undefined;
      errors: Partial<Record<'email' | 'address', string>>;
    } {
  const email = typeof typed.email === 'string' ? typed.email.trim() : '';
  const address = cleanAddress(typed.address);
  const errors: Partial<Record<'email' | 'address', string>> = {};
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
  if (errors.email || errors.address) return { errors };
  return { contact: address ? { email, address } : { email } };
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
