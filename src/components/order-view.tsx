import {
  isSafeHref,
  OrderSummary,
  SiteHeading,
  SiteText,
  type SiteTheme,
} from '@levuche/ui';
import type { ReactNode } from 'react';
import { CreatorPage } from '@/components/creator-page';
import { OrderContact } from '@/components/seller-contact-lines';
import { formatPrice } from '@/lib/billing';
import type { SellerContact } from '@/lib/seller-contact';
import {
  type FileNote,
  type OrderLink,
  hasInvoice,
  type OrderView as Order,
  orderFilePath,
  orderInvoicePath,
} from '@/lib/selling/order';
import { BUYER_SELLING_WORDS } from '@/lib/selling-copy';
import { TIP_TYPE } from '@/lib/selling/tips';
import { countryName } from '@/lib/stats-words';

const WORDS = BUYER_SELLING_WORDS.order;

/** The words a standing puts in place of thanks and the receipt line. */
function standingWords(order: Order): { title?: string; line?: string } {
  const refunded = formatPrice(order.refunded);
  // Paid for, but to somewhere the seller doesn't ship or sell to (#400).
  if (order.shipped?.outside)
    return {
      title: WORDS.shipped.outside.title,
      line: WORDS.shipped.outside.body(order.seller, refunded),
    };
  switch (order.standing) {
    case 'refunded':
      return {
        title: WORDS.refunded.title,
        line: WORDS.refunded.body(refunded),
      };
    case 'partly-refunded':
      return {
        title: WORDS.partlyRefunded.title,
        line: WORDS.partlyRefunded.body(refunded),
      };
    case 'disputed':
      return {
        title: WORDS.disputed.title,
        line: order.shipped ? WORDS.shipped.disputed : WORDS.disputed.body,
      };
    default:
      return {
        line: order.email
          ? WORDS.paid.line(shortNumber(order.id), order.email)
          : undefined,
      };
  }
}

/** The order's number as the buyer reads it: the end of its id. */
const shortNumber = (id: string) => id.slice(-8).toUpperCase();

/**
 * What ui's OrderSummary draws of a shipped order (#400): each line with
 * its options, how it ships, the city and country, and the parcels.
 */
function shippedParts(order: Order) {
  const { shipped } = order;
  if (!shipped) return {};
  const money = (amount: number) =>
    formatPrice({ amount, currency: order.total.currency });
  return {
    items: shipped.items.map((item) => ({
      name: item.name,
      options: item.options,
      quantity: item.quantity,
      price: money(item.amount),
    })),
    shippingMethod: shipped.method
      ? WORDS.shipped.method(
          shipped.method.name,
          shipped.method.amount ? money(shipped.method.amount) : null
        )
      : undefined,
    shipsTo:
      shipped.to && !shipped.outside
        ? {
            city: shipped.to.city || undefined,
            country: countryName(shipped.to.country),
          }
        : undefined,
    shipments: shipped.parcels.map((parcel) => ({
      status: parcel.status,
      // The number shows with the carrier when there's no page to link.
      carrier: parcel.trackingHref
        ? parcel.carrier || undefined
        : [parcel.carrier, parcel.trackingNumber].filter(Boolean).join(' ') ||
          undefined,
      trackingHref: parcel.trackingHref ?? undefined,
      items: parcel.items.length ? parcel.items : undefined,
    })),
  };
}

/** A plain page that says why there's no order to show. */
function Said({
  title,
  body,
  home,
}: {
  title: string;
  body: string;
  home?: string;
}) {
  return (
    // The buyer's email and order: never in session recordings (Clarity).
    <section
      data-checkout="order"
      data-clarity-mask="true"
      className="flex flex-col gap-3"
    >
      <SiteHeading as="h1" size="lg">
        {title}
      </SiteHeading>
      <SiteText muted>{body}</SiteText>
      {home ? (
        <a
          href={home}
          className="text-site-link self-start text-sm font-semibold"
        >
          <span aria-hidden="true">← </span>
          {BUYER_SELLING_WORDS.backToPage}
        </a>
      ) : null}
    </section>
  );
}

/**
 * The order page (#191), at /order on a creator's page, in the page's
 * look: @levuche/ui's OrderSummary for one guest order read by its token,
 * with a download for each file the order gives now. No script: while
 * the payment is confirming, the Worker's Refresh header reloads it.
 * Refunds and disputes are said in place of thanks. Under the order, a
 * way to write to the seller, when the page has their contact. A tip
 * (#361) thanks the fan for their support and shows the creator's
 * thank-you message from the order. With no order (a
 * wrong link), or one never paid, it says so plainly.
 */
export function OrderView({
  order,
  link,
  orderPath,
  consent = false,
  fileNote,
  contact,
  home,
  theme,
  footer,
}: {
  /** The order, or null when the link opens none. */
  order: Order | null;
  link: OrderLink | null;
  /** The order page's own path on this address, such as "/order". */
  orderPath: string;
  /** The buyer ticked the EU box at /buy for this order. */
  consent?: boolean;
  /** A download that wasn't given, said above the order (#357). */
  fileNote?: FileNote;
  /** How buyers reach the seller (readSellerContact), from the page. */
  contact?: SellerContact | null;
  /** The creator's page, for Back to the page; none on the neutral page. */
  home?: string;
  theme?: SiteTheme;
  footer?: ReactNode;
}) {
  let body: ReactNode;
  if (!order || !link)
    body = (
      <Said
        title={WORDS.notFound.title}
        body={WORDS.notFound.body}
        home={home}
      />
    );
  else if (order.standing === 'not-completed')
    body = (
      <Said
        title={WORDS.notCompleted.title}
        body={WORDS.notCompleted.body}
        home={home}
      />
    );
  else {
    const said = standingWords(order);
    const paid = order.standing !== 'confirming';
    const tip = order.typeKey === TIP_TYPE;
    // A tip's thank-you is headed with who it's from, unless the message
    // has a title of its own: the item's name, which a message with no
    // title of its own carries, is already the order's heading above it.
    const tipThanks = (note: Order['notes'][number]) =>
      tip &&
      note.kind === 'message' &&
      (!note.title || note.title === order.title);
    body = (
      <div className="flex flex-col gap-5">
        {fileNote ? (
          <SiteText role="alert" data-order-file-note={fileNote}>
            {WORDS.file[fileNote]}
          </SiteText>
        ) : null}
        <OrderSummary
          title={order.title || order.seller}
          price={
            // A free claim (#365) reads "Free", never "$0.00".
            order.total.amount === 0
              ? BUYER_SELLING_WORDS.price.free
              : formatPrice(order.total)
          }
          seller={order.seller}
          state={order.standing === 'confirming' ? 'confirming' : 'paid'}
          downloads={order.files.map((file) => ({
            name: file.name,
            href: orderFilePath(orderPath, link, file),
          }))}
          consentLine={consent ? WORDS.paid.waiverGiven : undefined}
          {...shippedParts(order)}
          backHref={home}
          labels={{
            confirming: WORDS.confirming.title,
            confirmingHint: WORDS.confirming.body,
            thanks:
              said.title ??
              (tip
                ? WORDS.tip.title
                : order.shipped
                  ? WORDS.shipped.title
                  : WORDS.paid.title),
            download: `${WORDS.paid.download} {name}`,
            receipt: said.line ?? '',
            back: BUYER_SELLING_WORDS.backToPage,
          }}
        />
        {paid && order.notes.length ? (
          // Links and messages the order gives (ui#160 will draw every kind).
          <ul
            className="m-0 flex list-none flex-col gap-3 p-0"
            data-order-notes
          >
            {order.notes.map((note, i) => (
              <li key={i} className="flex flex-col gap-1">
                {note.title || (tip && note.kind === 'message') ? (
                  <p className="m-0 font-semibold">
                    {tipThanks(note)
                      ? WORDS.tip.fromCreator(order.seller)
                      : note.title}
                  </p>
                ) : null}
                {note.kind === 'link' ? (
                  isSafeHref(note.text) ? (
                    <a
                      href={note.text}
                      className="text-site-link font-semibold break-all underline underline-offset-2"
                    >
                      {note.text}
                    </a>
                  ) : null
                ) : (
                  <SiteText className="whitespace-pre-line">
                    {note.text}
                  </SiteText>
                )}
              </li>
            ))}
          </ul>
        ) : null}
        {hasInvoice(order) ? (
          <a
            href={orderInvoicePath(orderPath, link)}
            className="text-site-link self-start text-sm font-semibold underline underline-offset-2"
            data-order-invoice
          >
            {WORDS.invoice}
          </a>
        ) : null}
        {contact ? (
          <OrderContact
            seller={order.seller}
            contact={contact}
            orderNumber={shortNumber(order.id)}
          />
        ) : null}
      </div>
    );
  }
  return (
    <CreatorPage
      frame="column"
      theme={theme}
      footer={footer}
      blocks={[{ id: 'order', kind: 'band', children: body }]}
    />
  );
}
