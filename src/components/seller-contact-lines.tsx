import { SiteText } from '@levuche/ui';
import { type SellerContact, writeToHref } from '@/lib/seller-contact';
import { BUYER_SELLING_WORDS } from '@/lib/selling-copy';

const CHECKOUT = BUYER_SELLING_WORDS.checkout;
const ORDER = BUYER_SELLING_WORDS.order.paid;
const linkClass =
  'text-site-link font-semibold break-all underline underline-offset-2';

/**
 * The seller's contact at checkout, in the buy page's small print above
 * Levuche's own line: "Questions? Write to {seller} at {email}." and the
 * address they see, when given. No script: a plain mailto: link.
 */
export function CheckoutContact({
  seller,
  contact,
}: {
  seller: string;
  contact: SellerContact;
}) {
  const href = writeToHref(contact.email);
  if (!href) return null;
  const words = CHECKOUT.contact(seller);
  return (
    <span data-seller-contact="checkout" className="flex flex-col gap-1">
      <span>
        {words.before}{' '}
        <a href={href} className={linkClass}>
          {contact.email}
        </a>
        {words.after}
      </span>
      {contact.address ? (
        <span>
          {CHECKOUT.address(seller)}{' '}
          <span className="whitespace-pre-line">{contact.address}</span>
        </span>
      ) : null}
    </span>
  );
}

/**
 * The seller's contact on the order page: "Questions or a refund?", a
 * "Write to {seller}" link that opens the buyer's email with the order
 * number as its subject, the email itself to copy, and the address when
 * given.
 */
export function OrderContact({
  seller,
  contact,
  orderNumber,
}: {
  seller: string;
  contact: SellerContact;
  /** The order's number as the buyer reads it, for the email's subject. */
  orderNumber?: string;
}) {
  const href = writeToHref(
    contact.email,
    orderNumber ? ORDER.subject(orderNumber) : undefined
  );
  if (!href) return null;
  return (
    <section data-seller-contact="order" className="flex flex-col gap-1">
      <p className="m-0 font-semibold">{ORDER.questions}</p>
      <a href={href} className={`${linkClass} self-start`}>
        {ORDER.writeTo(seller)}
      </a>
      <SiteText muted className="text-sm break-all">
        {ORDER.email(contact.email)}
      </SiteText>
      {contact.address ? (
        <SiteText muted className="text-sm">
          {ORDER.address(seller)}{' '}
          <span className="whitespace-pre-line">{contact.address}</span>
        </SiteText>
      ) : null}
    </section>
  );
}
