/*
 * The buyer's emails come from the seller (#279): the name and reply address
 * Buildbase puts on every email about an order (its receipt, shipping, a
 * refund, a booking), and the address a mailbox's own unsubscribe button
 * posts to for a seller's news. Relative imports only, for the sites Worker.
 */
import { readSellerContact } from '../seller-contact.ts';
import { BUYER_SELLING_WORDS } from '../selling-copy.ts';

export interface MailFromSellerEnv {
  /**
   * "on" once the environment's Buildbase takes `mailFrom` on a checkout and
   * `unsubscribeUrl` on an email. One that doesn't refuses the checkout or
   * the email for them, so nobody could buy.
   */
  MAIL_FROM_SELLER?: string;
}

/** Whether Buildbase is told who the buyer's emails are from. */
export const mailFromSellerOn = (env: MailFromSellerEnv) =>
  env.MAIL_FROM_SELLER?.trim() === 'on';

/** "{seller} via Levuche", within the length Buildbase takes. */
export const senderName = (seller: string) =>
  BUYER_SELLING_WORDS.newsEmail.from(seller.slice(0, 100));

/**
 * Who an order's emails are from: the seller as the buy page names them, and
 * the contact email of the published page, the one the buyer reads there.
 * With no contact that passes, the name alone.
 */
export function orderMailFrom(
  seller: string,
  legal: unknown
): { fromName: string; replyTo?: string } | null {
  if (!seller.trim()) return null;
  const contact = readSellerContact(legal);
  return {
    fromName: senderName(seller.trim()),
    ...(contact ? { replyTo: contact.email } : {}),
  };
}
