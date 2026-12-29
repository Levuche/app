import {
  BuyTimes,
  isSafeHref,
  type OrderBooking,
  OrderCancel,
  OrderMove,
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
  isMaskedEmail,
  type OrderView as Order,
  orderFilePath,
  orderInvoicePath,
  orderWorkPath,
  soldByLine,
} from '@/lib/selling/order';
import {
  type CallNote,
  type OrderCall,
  orderChangePath,
} from '@/lib/selling/booking';
import { allZones, lengthWords } from '@/lib/selling/calls';
import { type CallView, SLOT_FIELD, timesHref } from '@/lib/selling/times';
import type { KeptAnswer } from '@/lib/selling/service-orders';
import type {
  ServiceOrder,
  ServiceState,
} from '@/lib/selling/service-progress';
import { BUYER_ACCOUNT_WORDS, BUYER_SELLING_WORDS } from '@/lib/selling-copy';
import { readMembersNote } from '@/lib/selling/memberships';
import { TIP_TYPE } from '@/lib/selling/tips';
import { countryName } from '@/lib/stats-words';

const WORDS = BUYER_SELLING_WORDS.order;

/** The order's number and where its receipt went. */
const receiptLine = (order: Order) =>
  order.email
    ? (order.standing === 'part-paid' ? SERVICE.receiptLater : WORDS.paid.line)(
        shortNumber(order.id),
        order.email
      )
    : undefined;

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
      // Paid for, but from a country it isn't sold in.
      if (order.notSoldThere)
        return {
          title: WORDS.notSoldThere.title,
          line: WORDS.notSoldThere.body(order.seller, refunded),
        };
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
      return { line: receiptLine(order) };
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

/**
 * A booked call as ui draws it (#371): its time in the buyer's zone with
 * the creator's beside it, how long, where to join, and Move and Cancel
 * only while Buildbase says this buyer may.
 */
function bookingOf(
  order: Order,
  call: OrderCall,
  link: OrderLink,
  orderPath: string,
  zone: string
): OrderBooking {
  const minutes = Math.round(
    (Date.parse(call.end) - Date.parse(call.start)) / 60_000
  );
  const join = joinOf(order, call);
  return {
    start: call.start,
    end: call.end,
    timeZone: call.timeZone,
    buyerTimeZone: zone,
    ...(join ? { online: true, joinHref: join } : {}),
    over: call.over,
    length: [
      lengthWords(minutes),
      ...(call.places > 1 ? [WORDS.call.places(call.places)] : []),
    ].join(' · '),
    moved: call.moved,
    moveHref: call.canMove
      ? orderChangePath(orderPath, link, 'move', zone)
      : undefined,
    cancelHref: call.canCancel
      ? orderChangePath(orderPath, link, 'cancel', zone)
      : undefined,
    rule: WORDS.call.rule(
      {
        cancel: call.canCancel,
        move: call.canMove,
        // A free call has nothing to give back.
        refund: order.total.amount ? call.refund : null,
      },
      order.seller
    ),
  };
}

/** Where to join: Buildbase's link for it, else the creator's fixed one. */
const joinOf = (order: Order, call: OrderCall) =>
  call.joinUrl ??
  order.notes.find((note) => note.kind === 'link' && isSafeHref(note.text))
    ?.text;

/** A booking's cancel or move page (#371). */
function ChangeView({
  order,
  call,
  link,
  orderPath,
  zone,
  change,
}: {
  order: Order;
  call: OrderCall;
  link: OrderLink;
  orderPath: string;
  zone: string;
  change: CallChangeView;
}) {
  const shared = {
    title: order.title || order.seller,
    seller: order.seller,
    booking: bookingOf(order, call, link, orderPath, zone),
    action: orderChangePath(orderPath, link, change.kind, zone),
    backHref: orderChangePath(orderPath, link, null, zone),
  };
  if (change.kind === 'cancel') {
    const back = order.total.amount - order.refunded.amount;
    return (
      <OrderCancel
        {...shared}
        refund={
          back <= 0
            ? undefined
            : call.refund === 'full'
              ? WORDS.call.refund.full(
                  formatPrice({ ...order.total, amount: back })
                )
              : WORDS.call.refund.none
        }
      />
    );
  }
  const { times, tooSoon } = change;
  // The rule says what a cancel gives back: not this page's question.
  shared.booking.rule = undefined;
  if (times?.booking)
    return (
      <OrderMove
        {...shared}
        to={{
          start: times.booking.start,
          end: times.booking.end,
          timeZone: times.creatorZone,
          buyerTimeZone: times.zone,
        }}
        fields={{ [SLOT_FIELD]: times.booking.start }}
        pickAgainHref={times.booking.changeHref}
      />
    );
  // The time list's own addresses keep the order, as this page's has it.
  const here = orderChangePath(orderPath, link, 'move');
  const at = (choice: { from?: string; day?: string; slot?: string }) =>
    timesHref(here, { tz: zone, ...choice });
  const pick = times?.pick;
  return (
    <OrderMove
      {...shared}
      times={
        pick ? (
          <>
            {pick.taken || tooSoon ? (
              <p role="status" className="m-0 font-semibold" data-time-taken="">
                {tooSoon ? WORDS.call.tooSoon : BUYER_SELLING_WORDS.call.taken}
              </p>
            ) : null}
            <BuyTimes
              headingAs="h3"
              labels={{ title: WORDS.call.freeTimes }}
              slots={pick.slots}
              zone={times.zone}
              creatorZone={times.creatorZone}
              zones={allZones()}
              day={pick.day}
              dayHref={(day) => at({ from: pick.from, day })}
              slotHref={(slot) => at({ slot })}
              zoneAction={`${orderPath}/move`}
              zoneFields={{
                order: link.orderId,
                token: link.token,
                from: pick.from,
              }}
              earlierHref={
                pick.earlier ? at({ from: pick.earlier }) : undefined
              }
              laterHref={pick.later ? at({ from: pick.later }) : undefined}
            />
          </>
        ) : undefined
      }
    />
  );
}

/** A booking's change, as the sites Worker's OrderChange has it. */
export type CallChangeView =
  { kind: 'cancel' } | { kind: 'move'; times: CallView | null; tooSoon?: true };

/** Custom work (#395), as the Worker read it for this order. */
export interface OrderService {
  state: ServiceState;
  order: ServiceOrder;
  answers: readonly KeptAnswer[];
}

const SERVICE = BUYER_SELLING_WORDS.service.order;

/** A due day as a buyer reads it: in UTC, as the page has no script. */
const dueDay = (at: string | null) =>
  at
    ? new Intl.DateTimeFormat('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(at))
    : '';

/** What ui's OrderSummary takes for custom work: state, words, delivery. */
function serviceParts(
  { state, order, answers }: OrderService,
  link: OrderLink,
  orderPath: string
) {
  const day = dueDay(order.dueAt);
  const delivered = state === 'delivered';
  return {
    state,
    answers: answers.map((one) => ({ label: one.question, value: one.answer })),
    note: (delivered ? order.deliveryNote : order.startNote) ?? undefined,
    downloads:
      delivered && order.file
        ? [{ name: order.file.name, href: orderWorkPath(orderPath, link) }]
        : [],
    deliveries:
      delivered && order.deliveryLink
        ? [
            {
              kind: 'link' as const,
              title: SERVICE.yourLink,
              href: order.deliveryLink,
            },
          ]
        : [],
    detailLabels: day
      ? {
          requestedHint: SERVICE.requested(day),
          inProgressHint: SERVICE.inProgress(day),
          lateHint: SERVICE.late(day),
        }
      : undefined,
  };
}

/** A membership (#382): when it's paid next, and where members go. */
function MembershipPart({
  order: { membership, id, notSoldThere },
  accountHref,
}: {
  order: Order;
  accountHref?: string;
}) {
  // One refused for the buyer's country never began.
  if (!membership || notSoldThere) return null;
  const { price, period, freeUntil, nextOn, endsOn, over } = membership;
  const words = BUYER_SELLING_WORDS.membership;
  const each = words.every[period](formatPrice(price));
  const line = over
    ? words.order.over
    : endsOn
      ? words.order.ends(dueDay(endsOn))
      : freeUntil
        ? words.order.free(dueDay(freeUntil), each)
        : nextOn
          ? words.order.next(dueDay(nextOn), each)
          : '';
  const links = accountHref
    ? [
        ...(over
          ? []
          : [
              {
                href: accountHref.replace(/account$/, 'members'),
                label: words.order.open,
              },
            ]),
        {
          href: `${accountHref}/membership?order=${id}`,
          label: words.order.manage,
        },
      ]
    : [];
  return (
    <section data-order-membership="" className="flex flex-col gap-2">
      <p className="m-0 font-semibold">{words.order.title}</p>
      {line ? <SiteText>{line}</SiteText> : null}
      {links.map((one) => (
        <a
          key={one.href}
          href={one.href}
          className="text-site-link self-start text-sm font-semibold underline underline-offset-2"
        >
          {one.label}
        </a>
      ))}
    </section>
  );
}

/** A membership's welcome and its group's link, apart, as links and words. */
const memberNotes = (notes: Order['notes']): Order['notes'] =>
  notes.flatMap((note) => {
    if (note.kind !== 'message') return [note];
    const { welcome, community } = readMembersNote(note.text);
    return [
      ...(welcome ? [{ ...note, title: '', text: welcome }] : []),
      ...(community
        ? [{ kind: 'link' as const, title: '', text: community }]
        : []),
    ];
  });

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
  summary,
  service,
  zone,
  change,
  callNote,
  contact,
  home,
  accountHref,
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
  /** What was bought, in the seller's short line (#1038). */
  summary?: string;
  /** Custom work (#395): how it's going, the answers and the delivery. */
  service?: OrderService | null;
  /** A call (#371): the zone to show its time in. */
  zone?: string;
  /** Its cancel or move page, in place of the order. */
  change?: CallChangeView;
  /** Why a change wasn't made, said above the order. */
  callNote?: CallNote;
  /** How buyers reach the seller (readSellerContact), from the page. */
  contact?: SellerContact | null;
  /** The creator's page, for Back to the page; none on the neutral page. */
  home?: string;
  /** Everything the buyer bought on this page (#381), if they can sign in. */
  accountHref?: string;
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
  else if (change && order.call)
    body = (
      // The order's token is in its addresses: never recorded (Clarity).
      <div data-clarity-mask="true">
        <ChangeView
          order={order}
          call={order.call}
          link={link}
          orderPath={orderPath}
          zone={zone ?? order.call.timeZone}
          change={change}
        />
      </div>
    );
  else {
    const said = standingWords(order);
    const { call } = order;
    // Called off, with the money back or not: no link to join either way.
    const off =
      call && (call.status === 'cancelled' || order.standing === 'refunded');
    const booking = call
      ? bookingOf(order, call, link, orderPath, zone ?? call.timeZone)
      : undefined;
    const notes = off
      ? []
      : booking?.joinHref && !call?.joinUrl
        ? order.notes.filter((note) => note.text !== booking.joinHref)
        : order.membership
          ? memberNotes(order.notes)
          : order.notes;
    const paid = order.standing !== 'confirming';
    const tip = order.typeKey === TIP_TYPE;
    const work = service ? serviceParts(service, link, orderPath) : null;
    const declined = service?.state === 'refunded' && service.order.declinedAt;
    const cur = order.total.currency;
    const parts = order.standing === 'part-paid' ? order.parts : null;
    // Declined with the rest never paid (#1482): the price says so too.
    const came =
      parts ??
      (declined && order.parts && order.parts.paid < order.total.amount
        ? order.parts
        : null);
    const left = parts
      ? formatPrice({ amount: parts.left, currency: cur })
      : '';
    // A refund in part or a dispute has no state of its own beside how the
    // work is going, so it's said above it.
    const aside =
      work && work.state !== 'refunded' && said.title && said.line
        ? { title: said.title, line: said.line }
        : null;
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
            {fileNote === 'invoice-sent' && order.email
              ? WORDS.invoiceSentTo(order.email)
              : WORDS.file[fileNote]}
          </SiteText>
        ) : null}
        {aside ? (
          <SiteText data-order-aside={order.standing}>
            <strong>{aside.title}.</strong> {aside.line}
          </SiteText>
        ) : null}
        {parts?.payNow ? (
          <SiteText data-order-rest="refused">
            {SERVICE.refused(
              formatPrice({ amount: parts.payNow.amount, currency: cur })
            )}
          </SiteText>
        ) : null}
        {callNote ? (
          <SiteText role="alert" data-order-call-note={callNote}>
            {WORDS.call.note[callNote](order.seller)}
          </SiteText>
        ) : null}
        <OrderSummary
          title={order.title || order.seller}
          price={
            // A free claim (#365) reads "Free", never "$0.00".
            order.total.amount === 0
              ? BUYER_SELLING_WORDS.price.free
              : order.membership
                ? // What it costs each time: a free trial has paid nothing.
                  BUYER_SELLING_WORDS.membership.every[order.membership.period](
                    formatPrice(order.membership.price)
                  )
                : came
                  ? SERVICE.paidOf(
                      formatPrice({ amount: came.paid, currency: cur }),
                      formatPrice(order.total)
                    )
                  : formatPrice(order.total)
          }
          seller={order.seller}
          state={
            order.standing === 'confirming'
              ? 'confirming'
              : off
                ? order.standing === 'refunded'
                  ? 'refunded'
                  : 'cancelled'
                : (work?.state ?? 'paid')
          }
          booking={booking}
          downloads={[
            ...(work?.downloads ?? []),
            ...order.files.map((file) => ({
              name: file.name,
              href: orderFilePath(orderPath, link, file),
            })),
          ]}
          deliveries={work?.deliveries}
          answers={work?.answers.length ? work.answers : undefined}
          note={work?.note}
          balance={
            parts?.payNow
              ? {
                  amount: formatPrice({
                    amount: parts.payNow.amount,
                    currency: cur,
                  }),
                  action: `${orderPath}/pay`,
                  fields: { order: link.orderId, token: link.token },
                }
              : undefined
          }
          detailLabels={work?.detailLabels}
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
                : call
                  ? WORDS.call.title
                  : order.shipped
                    ? WORDS.shipped.title
                    : WORDS.paid.title),
            refunded: order.notSoldThere
              ? WORDS.notSoldThere.title
              : call
                ? WORDS.call.cancelled.title
                : WORDS.refunded.title,
            refundedHint: said.line ?? '',
            cancelled: WORDS.call.cancelled.title,
            cancelledHint: WORDS.call.cancelled.body(order.seller),
            download: `${WORDS.paid.download} {name}`,
            receipt: (aside ? receiptLine(order) : said.line) ?? '',
            ...(declined
              ? {
                  refunded: SERVICE.declined.title(order.seller),
                  refundedHint: SERVICE.declined.body,
                }
              : {}),
            back: BUYER_SELLING_WORDS.backToPage,
          }}
        />
        {order.discount ? (
          <SiteText className="text-sm" data-order-discount="">
            {WORDS.code(
              order.discount.code,
              formatPrice({ amount: order.discount.off, currency: cur })
            )}
          </SiteText>
        ) : null}
        {summary ? (
          // Under the order, as ui's OrderSummary has no place for it.
          <SiteText className="whitespace-pre-line" data-order-about>
            {summary}
          </SiteText>
        ) : null}
        {paid ? (
          <MembershipPart order={order} accountHref={accountHref} />
        ) : null}
        {parts && !parts.payNow && parts.left ? (
          <SiteText data-order-rest="later">
            {SERVICE.left(left, order.seller)}
          </SiteText>
        ) : null}
        {declined && service.order.declineNote ? (
          <SiteText className="whitespace-pre-line" data-order-decline-note>
            {service.order.declineNote}
          </SiteText>
        ) : null}
        {paid && notes.length ? (
          // Links and messages the order gives (ui#160 will draw every kind).
          <ul
            className="m-0 flex list-none flex-col gap-3 p-0"
            data-order-notes
          >
            {notes.map((note, i) => (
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
        {hasInvoice(order) && isMaskedEmail(order.email) ? (
          // Opened by a link a while after paying: the invoice, with the
          // whole address on it, goes to the order's own email instead.
          <form method="post" action={`${orderPath}/invoice-email`}>
            <input type="hidden" name="order" value={link.orderId} />
            <input type="hidden" name="token" value={link.token} />
            <button
              type="submit"
              className="text-site-link cursor-pointer text-sm font-semibold underline underline-offset-2"
              data-order-invoice-email
            >
              {WORDS.invoiceEmail}
            </button>
          </form>
        ) : hasInvoice(order) ? (
          <a
            href={orderInvoicePath(orderPath, link)}
            className="text-site-link self-start text-sm font-semibold underline underline-offset-2"
            data-order-invoice
          >
            {WORDS.invoice}
          </a>
        ) : null}
        {order.soldBy &&
        (order.soldBy.address || soldByLine(order) !== order.soldBy.name) ? (
          // Who sold it as they were the day it was paid (#1554): the
          // legal name beside the shown one, and their address. An order
          // without it is named in the summary's "Sold by" alone.
          <section data-order-sold-by className="flex flex-col gap-1">
            <p className="m-0 font-semibold">{WORDS.soldBy.title}</p>
            <SiteText muted className="text-sm" data-order-sold-by-name>
              {soldByLine(order)}
            </SiteText>
            {order.soldBy.address ? (
              <SiteText
                muted
                className="text-sm whitespace-pre-line"
                data-order-sold-by-address
              >
                {order.soldBy.address}
              </SiteText>
            ) : null}
          </section>
        ) : null}
        {contact ? (
          <OrderContact
            seller={order.seller}
            contact={
              // The same address twice says nothing new.
              contact.address && contact.address === order.soldBy?.address
                ? { email: contact.email }
                : contact
            }
            orderNumber={shortNumber(order.id)}
          />
        ) : null}
      </div>
    );
  }
  // Every order from here, for someone who bought more than once (#381).
  if (accountHref && !change && order?.standing !== 'confirming')
    body = (
      <div className="flex flex-col gap-5">
        {body}
        <a
          href={accountHref}
          className="text-site-link self-start text-sm font-semibold underline underline-offset-2"
          data-order-account=""
        >
          {order && link ? BUYER_ACCOUNT_WORDS.all : BUYER_ACCOUNT_WORDS.find}
        </a>
      </div>
    );
  return (
    <CreatorPage
      frame="column"
      theme={theme}
      footer={footer}
      blocks={[{ id: 'order', kind: 'band', children: body }]}
    />
  );
}
