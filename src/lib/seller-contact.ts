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
 * Who sells, by law, is kept there too: the legal or business name, and
 * whether that's a person or a business. It's asked before payments are set
 * up, so it may be there before an email is, and it goes to Buildbase, which
 * keeps it on each order sold. The buy page never shows it.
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

/** Who sells a page's products, by law. */
export interface WhoSells {
  legalName: string;
  /** Sells as a business; false for a person. */
  business: boolean;
  /** The address buyers see; none when not given. */
  address?: string;
}

/** Everything saved about the seller, for the forms that change it. */
export interface SellerDetails {
  /** '' until it's given. */
  legalName: string;
  /** Null until they said which. */
  business: boolean | null;
  email: string;
  address: string;
}

/** The shortest and longest legal name kept, as Buildbase takes them. */
export const MIN_LEGAL_NAME = 2;
export const MAX_LEGAL_NAME = 200;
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
  const { email, address } = readSellerDetails(legal);
  if (!email) return null;
  return address ? { email, address } : { email };
}

/** All that's saved about the seller, each part only when it passes. */
export function readSellerDetails(legal: unknown): SellerDetails {
  const contact =
    isRecord(legal) && isRecord(legal.contact) ? legal.contact : {};
  const email = typeof contact.email === 'string' ? contact.email.trim() : '';
  const address = cleanAddress(contact.address);
  const legalName = cleanName(contact.legalName);
  return {
    legalName: nameFits(legalName) ? legalName : '',
    business: typeof contact.business === 'boolean' ? contact.business : null,
    email: isContactEmail(email) ? email : '',
    address: addressProblem(address) ? '' : address,
  };
}

const cleanName = (value: unknown): string =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';

const nameFits = (name: string) =>
  name.length >= MIN_LEGAL_NAME && name.length <= MAX_LEGAL_NAME;

/** What to fix in a cleaned address, or null; an empty one is fine. */
function addressProblem(address: string): string | null {
  if (isOnlyEmail(address))
    return 'Use a postal or business address here, or leave it empty. Your email goes above.';
  if (address.length > MAX_CONTACT_ADDRESS)
    return `Use up to ${MAX_CONTACT_ADDRESS} characters.`;
  if (address.split('\n').length > MAX_CONTACT_ADDRESS_LINES)
    return `Use up to ${MAX_CONTACT_ADDRESS_LINES} lines.`;
  return null;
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
  const problem = addressProblem(address);
  if (problem) errors.address = problem;
  if (errors.email || errors.address) return { errors };
  return { contact: address ? { email, address } : { email } };
}

/**
 * Checks who sells as typed: the legal or business name and which of the
 * two it is are needed, the address only has to fit. Answers what to save,
 * or what to fix, by field.
 */
export function checkWhoSells(typed: {
  legalName: unknown;
  /** 'person' or 'business', as the two choices post it. */
  kind: unknown;
  address: unknown;
}):
  | { who: WhoSells; errors?: undefined }
  | {
      who?: undefined;
      errors: Partial<Record<'legalName' | 'kind' | 'address', string>>;
    } {
  const legalName = cleanName(typed.legalName);
  const address = cleanAddress(typed.address);
  const errors: Partial<Record<'legalName' | 'kind' | 'address', string>> = {};
  if (legalName.length > MAX_LEGAL_NAME)
    errors.legalName = `Use up to ${MAX_LEGAL_NAME} characters.`;
  else if (!nameFits(legalName))
    errors.legalName = 'Add your legal or business name.';
  if (typed.kind !== 'person' && typed.kind !== 'business')
    errors.kind = 'Choose a person or a business.';
  const problem = addressProblem(address);
  if (problem) errors.address = problem;
  if (Object.keys(errors).length) return { errors };
  return {
    who: {
      legalName,
      business: typed.kind === 'business',
      ...(address ? { address } : {}),
    },
  };
}

/** `links` with these parts of the contact in place of the old ones. */
function withParts(links: LegalLinks, parts: object): LegalLinks {
  const { address: _was, ...rest } = links.contact ?? {};
  return { ...links, contact: { ...rest, ...parts } };
}

/**
 * The site's policy links with `contact` in place of the old one.
 * Everything else, who sells too, is kept as saved.
 */
export const withSellerContact = (
  links: LegalLinks,
  contact: SellerContact
): LegalLinks => withParts(links, contact);

/** The same with who sells: the email, when there is one, is kept. */
export const withWhoSells = (links: LegalLinks, who: WhoSells): LegalLinks =>
  withParts(links, who);

/**
 * A mailto: link to the seller, with a subject when given (the order
 * number on the order page). Null when the email doesn't pass.
 */
export function writeToHref(email: string, subject?: string): string | null {
  if (!isContactEmail(email)) return null;
  const query = subject ? `?subject=${encodeURIComponent(subject)}` : '';
  return `mailto:${email}${query}`;
}
