'use client';

import {
  type SaleView,
  sellerMayRefund,
  useRefundSale,
  useSaaSAuth,
  useSalesApi,
} from '@buildbase/sdk/react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react';
import { LocalTime } from '@/components/local-time';
import { StatusChip } from '@/components/app-ui/status';
import { useToast } from '@/components/app-ui/toast';
import { OpenRow } from '@/components/data-table/open-row';
import {
  Table,
  TableBody,
  TableCell,
  TableFrame,
  TableHeader,
  TableRow,
} from '@/components/data-table/table';
import { GuideLink } from '@/components/guide-link';
import { DialogActions, Sheet } from '@/components/sheet';
import { formatPrice } from '@/lib/billing';
import { buttonClasses } from '@/lib/button';
import { givesFiles } from '@/lib/selling/download-files';
import { mayResendReceipt } from '@/lib/selling/order-receipt';
import {
  type RefundAsk,
  type RefundRace,
  refundOnePayment,
  refundWhatIsLeft,
} from '@/lib/selling/refund-race';
import {
  paymentRefunds,
  readSaleDetail,
  type SaleDetail,
} from '@/lib/selling/sales';
import { ORDER_HELP } from '@/lib/selling/help-places';
import { ORDER_WORDS } from '@/lib/selling/order-words';
import {
  buyerPaid,
  orderNumber,
  sellerGets,
  shownStanding,
} from '@/lib/selling/orders-view';
import { orderTone } from '@/lib/selling/status-tones';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { ResendReceipt } from './order-receipt';
import { OrderShipping } from './order-shipping';

const WORDS = CREATOR_SELLING_WORDS.ordersTable;
const STANDING = CREATOR_SELLING_WORDS.sales.standing;
const hint = 'text-lv-text-2 text-app-small m-0';
const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';

/** The order the sheet shows, in the address. */
export const ORDER_PARAM = 'order';

const money = (amount: number, currency: string) =>
  formatPrice({ amount, currency });

const standingWords = (standing: string) =>
  STANDING[standing as keyof typeof STANDING] ?? standing;

/** The address with `?order=` set to `id`, or without it. */
function addressFor(id: string | null): string {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set(ORDER_PARAM, id);
  else url.searchParams.delete(ORDER_PARAM);
  return `${url.pathname}${url.search}${url.hash}`;
}

/*
 * The rows of Selling > Orders (#1065) and the order sheet. The screen
 * reads every order on the server, searches, filters, sorts and pages them
 * (ordersShown) and draws the toolbar, the sorting headers and the pages;
 * this draws the page of rows it hands over, each one a button that opens
 * the order in a sheet (`?order=`). `opened` is the order the address
 * names, from all of them, so one on another page still opens.
 *
 * Buyers' names and emails are only for the owner and admins (`seeSales`,
 * checked by the screen); Buildbase checks `workspace:selling:view` on the
 * read and `workspace:selling:manage` on a refund and on Send the receipt
 * again (#1553). `canRefund` (`sell`) only hides what they couldn't do
 * anyway. `messages` are fans' messages
 * with tips (#361), by order id, for paid orders only; the sheet shows one
 * only while its order is still paid.
 */
export function OrdersTable({
  workspaceId,
  canRefund,
  rows,
  opened,
  messages = {},
  head,
  toolbar,
  footer,
  empty,
}: {
  workspaceId: string;
  canRefund: boolean;
  rows: SaleDetail[];
  opened: SaleDetail | null;
  messages?: Readonly<Record<string, string>>;
  head: ReactNode;
  toolbar: ReactNode;
  footer: ReactNode;
  /** The row an empty page shows (a TableEmpty), when `rows` is empty. */
  empty: ReactNode;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const open = params.get(ORDER_PARAM) || null;
  const pushed = useRef(false);

  const show = useCallback((id: string) => {
    window.history.pushState(null, '', addressFor(id));
    pushed.current = true;
  }, []);
  const close = useCallback(() => {
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
    } else window.history.replaceState(null, '', addressFor(null));
  }, []);

  const listed =
    rows.find((row) => row.id === open) ??
    (opened && opened.id === open ? opened : null);

  return (
    <div data-orders-table className="flex min-w-0 flex-col gap-3">
      {/* Buyers' names and emails: never in session recordings. */}
      <div data-clarity-mask="true" className="min-w-0">
        <TableFrame toolbar={toolbar} footer={footer}>
          <Table label={WORDS.label} stack>
            <TableHeader>
              <TableRow>{head}</TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0
                ? empty
                : rows.map((row) => {
                    const title = row.title || WORDS.untitled;
                    return (
                      <OpenRow
                        key={row.id}
                        data-sale={row.id}
                        onOpen={() => show(row.id)}
                      >
                        <TableCell
                          label={WORDS.columns.date}
                          className="whitespace-nowrap"
                        >
                          <LocalTime iso={row.at} />
                        </TableCell>
                        <TableCell label={WORDS.columns.order}>
                          <span className="text-lv-text-2 font-mono text-[0.8125rem] tracking-wide">
                            {orderNumber(row.id)}
                          </span>
                        </TableCell>
                        <TableCell>
                          <button
                            type="button"
                            onClick={() => show(row.id)}
                            aria-label={WORDS.open(title)}
                            className="text-lv-text hover:text-lv-link min-w-32 cursor-pointer text-left font-semibold underline-offset-2 hover:underline"
                            data-order-open
                          >
                            {title}
                          </button>
                          {row.more ? (
                            <span className="text-lv-text-2">
                              {' '}
                              {CREATOR_SELLING_WORDS.sales.more(row.more)}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell label={WORDS.columns.buyer}>
                          <span className="[overflow-wrap:anywhere]">
                            {row.buyer.name ??
                              CREATOR_SELLING_WORDS.sales.noName}
                          </span>
                        </TableCell>
                        <TableCell label={WORDS.columns.email}>
                          {row.buyer.email ? (
                            <a
                              className={`${link} font-normal whitespace-nowrap`}
                              href={`mailto:${row.buyer.email}`}
                            >
                              {row.buyer.email}
                            </a>
                          ) : (
                            <span className="text-lv-text-3">
                              {WORDS.sheet.noEmail}
                            </span>
                          )}
                        </TableCell>
                        <TableCell label={WORDS.columns.amount} numeric>
                          {buyerPaid(row, ORDER_WORDS)}
                        </TableCell>
                        <TableCell label={WORDS.columns.yours} numeric>
                          {sellerGets(row, ORDER_WORDS)}
                        </TableCell>
                        <TableCell
                          label={WORDS.columns.status}
                          data-order-status={row.standing}
                        >
                          <StatusChip tone={orderTone(row.standing)}>
                            {standingWords(shownStanding(row))}
                          </StatusChip>
                          {row.refunded && row.standing !== 'refunded' ? (
                            <span className="text-lv-text-2 text-app-small mt-1 block">
                              {CREATOR_SELLING_WORDS.sales.refundedPart(
                                money(row.refunded, row.currency)
                              )}
                            </span>
                          ) : null}
                          {row.ship && row.ship.standing !== 'closed' ? (
                            <span
                              className="text-lv-text-2 text-app-small mt-1 block"
                              data-order-ship={row.ship.standing}
                            >
                              {WORDS.filters[row.ship.standing]}
                            </span>
                          ) : null}
                        </TableCell>
                      </OpenRow>
                    );
                  })}
            </TableBody>
          </Table>
        </TableFrame>
      </div>
      <OrderSheet
        workspaceId={workspaceId}
        canRefund={canRefund}
        id={open}
        listed={listed}
        message={open && Object.hasOwn(messages, open) ? messages[open] : null}
        onClose={close}
        onRefunded={() => router.refresh()}
      />
    </div>
  );
}

/**
 * One order in a sheet: what was bought, who it went to, the money and
 * Refund. It shows the order as the screen read it; an order the
 * address names that the screen didn't read says it can't show it.
 */
function OrderSheet({
  workspaceId,
  canRefund,
  id,
  listed,
  message,
  onClose,
  onRefunded,
}: {
  workspaceId: string;
  canRefund: boolean;
  id: string | null;
  listed: SaleDetail | null;
  /** The fan's message with a tip (#361), read for a paid order. */
  message: string | null;
  onClose: () => void;
  onRefunded: () => void;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  // After a refund or a parcel, the order as Buildbase answered it, until the screen
  // reads them all again.
  const [kept, setKept] = useState<SaleDetail | null>(null);
  const detail = kept && kept.id === id ? kept : listed;

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (id && !el.open) el.showModal();
    if (!id && el.open) el.close();
  }, [id]);

  return (
    <Sheet
      ref={dialog}
      id="order-sheet"
      broad
      title={
        detail
          ? WORDS.sheet.title(detail.title || WORDS.untitled)
          : WORDS.sheet.title(WORDS.untitled)
      }
      help={<GuideLink {...ORDER_HELP} />}
      detail
      onClose={() => {
        if (id) onClose();
      }}
    >
      {!id ? null : !detail ? (
        <p className={hint} data-order-sheet-missing>
          {WORDS.sheet.cantLoad}
        </p>
      ) : (
        <OrderDetail
          key={detail.id}
          workspaceId={workspaceId}
          canRefund={canRefund}
          detail={detail}
          message={message}
          onRefunded={(next) => {
            const read = readSaleDetail(next);
            if (read) setKept(read);
            onRefunded();
          }}
          onRead={(next) => {
            const read = readSaleDetail(next);
            if (read) setKept(read);
          }}
          onChanged={(next) => {
            const read = readSaleDetail(next);
            if (read) setKept(read);
            router.refresh();
          }}
        />
      )}
    </Sheet>
  );
}

/** A payment's day, for a button's name to a screen reader. */
const dayOf = (iso: string) =>
  iso
    ? new Date(iso).toLocaleDateString('en-GB', {
        dateStyle: 'long',
        timeZone: 'UTC',
      })
    : '';

function OrderDetail({
  workspaceId,
  canRefund,
  detail,
  message,
  onRefunded,
  onRead,
  onChanged,
}: {
  workspaceId: string;
  canRefund: boolean;
  detail: SaleDetail;
  message: string | null;
  onRefunded: (sale: SaleView) => void;
  /** The order read on its own, payments and all. */
  onRead: (sale: SaleView) => void;
  /** A parcel was made or moved (#401): the order as it now stands. */
  onChanged: (sale: SaleView) => void;
}) {
  const toast = useToast();
  const { refund, refunding, error, conflict, reset } =
    useRefundSale(workspaceId);
  const sales = useSalesApi();
  // The hook refunds nothing, and says nothing, until the SDK knows who is
  // signed in: a press in the page's first moment would ask for nothing.
  const ready = Boolean(useSaaSAuth().user?.id);
  // What the open question gives back: all that's left, or one payment (#386).
  const [asking, setAsking] = useState<'all' | (string & {}) | null>(null);
  const [reason, setReason] = useState('');
  const [failed, setFailed] = useState(false);
  // Somebody else refunded while the sheet was open (#1553).
  const [raced, setRaced] = useState<RefundRace | null>(null);
  // The whole press, which may be several refunds in a row.
  const [sending, setSending] = useState(false);
  // A membership's payments (#346), which the list leaves out: what can go
  // back is its latest one.
  const unread = detail.renews && !detail.paymentsRead;
  const [unreadable, setUnreadable] = useState(false);
  const ask = useEffectEvent(() =>
    sales.get(workspaceId, detail.id).catch(() => null)
  );
  const took = useEffectEvent((sale: SaleView | null) => {
    if (sale) onRead(sale);
    else setUnreadable(true);
  });
  useEffect(() => {
    if (unread && ready) void ask().then((sale) => took(sale));
  }, [unread, ready]);
  const cur = detail.currency;
  const left = money(detail.refundable, cur);
  // The hook's own word on a race, should the order not read again.
  const race = raced ?? conflict ?? null;

  const send = async () => {
    setFailed(false);
    setRaced(null);
    setSending(true);
    try {
      await sendAll();
    } finally {
      setSending(false);
    }
  };
  const sendAll = async () => {
    // Every refund says what this sheet showed as refunded, so of two
    // people refunding at once only one sends money back. An order paid
    // in parts (#395) goes back one payment at a time, read on its own
    // first, since the list leaves payments out (refund-race.ts).
    const how = {
      shown: detail,
      reason: reason.trim().slice(0, 500) || undefined,
      refund: (ask: RefundAsk) => refund(detail.id, ask),
      read: () => sales.get(workspaceId, detail.id).catch(() => null),
    };
    const run =
      asking && asking !== 'all'
        ? await refundOnePayment<SaleView>({ ...how, paymentId: asking })
        : await refundWhatIsLeft<SaleView>(how);
    // Some of it may have gone back before a payment was refused, or
    // somebody else refunded it: the sheet then shows the order as it
    // stands now, and what is still left to refund.
    if (run.last) onRefunded(run.last);
    if (run.raced) {
      setRaced(run.raced);
      setAsking(null);
      return;
    }
    if (!run.done) {
      setFailed(true);
      return;
    }
    setAsking(null);
    toast.show(WORDS.sheet.refunded_toast);
  };

  const start = (what: string) => {
    setRaced(null);
    setFailed(false);
    reset();
    setAsking(what);
  };
  const mayRefund =
    canRefund &&
    sellerMayRefund({ shape: detail.shape } as Pick<SaleView, 'shape'>);
  const single = mayRefund && !unread ? paymentRefunds(detail) : [];
  /** The question before money goes back, under what was pressed. */
  const confirm = (lead: string, amount: string) => (
    <div className="flex flex-col gap-3" data-order-refund-confirm>
      <p className="m-0">{lead}</p>
      <label className="flex flex-col gap-1">
        <span>{WORDS.sheet.reason}</span>
        <textarea
          value={reason}
          maxLength={500}
          rows={2}
          onChange={(event) => setReason(event.target.value)}
          className="border-lv-line bg-lv-surface rounded-app-md border px-3 py-2"
        />
      </label>
      {failed && !race ? (
        <p role="alert" className="m-0">
          {WORDS.sheet.cantRefund}{' '}
          {/* Always a next step (#1040): the reason when there is
                      one, else what to do. */}
          {error || WORDS.sheet.tryAgain}
        </p>
      ) : null}
      <DialogActions>
        <button
          type="button"
          disabled={refunding || sending}
          onClick={() => setAsking(null)}
          className={buttonClasses('outline')}
        >
          {WORDS.sheet.cancel}
        </button>
        <button
          type="button"
          disabled={refunding || sending || !ready}
          onClick={() => void send()}
          className={buttonClasses('danger-fill')}
          data-order-refund-send
        >
          {refunding || sending
            ? WORDS.sheet.refunding
            : WORDS.sheet.refundAll(amount)}
        </button>
      </DialogActions>
    </div>
  );

  const section = 'flex min-w-0 flex-col gap-2';
  const head = 'text-app-body m-0 font-semibold';
  const facts = 'm-0 grid gap-x-4 gap-y-2 sm:grid-cols-[auto_1fr]';
  /** Money: labels left, amounts right, as the lines bought read. */
  const sums = 'm-0 grid grid-cols-[1fr_auto] gap-x-4 gap-y-2';
  const sum = 'm-0 text-right tabular-nums';

  return (
    <div
      data-order-sheet={detail.id}
      data-clarity-mask="true"
      className="grid min-w-0 items-start gap-x-10 gap-y-8 lg:grid-cols-2"
    >
      <p className="m-0 lg:col-span-2" data-order-sheet-status>
        <StatusChip tone={orderTone(detail.standing)}>
          {standingWords(shownStanding(detail))}
        </StatusChip>
      </p>

      <div className="flex min-w-0 flex-col gap-8">
        <section className={section}>
          <h3 className={head}>{WORDS.sheet.bought}</h3>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {detail.lines.map((line) => (
              <li key={line.key} className="flex flex-col gap-0.5">
                <span className="flex justify-between gap-4">
                  <span className="[overflow-wrap:anywhere]">
                    {line.title || WORDS.untitled}
                    {line.variant ? `, ${line.variant}` : ''}
                    {line.quantity > 1 ? ` × ${line.quantity}` : ''}
                  </span>
                  <span className="tabular-nums">{money(line.total, cur)}</span>
                </span>
                {line.ships && line.options.length ? (
                  <span className={hint}>{line.options.join(', ')}</span>
                ) : null}
                {givesFiles(line.typeKey) ? (
                  <span className={hint}>{WORDS.sheet.download}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>

        {message && detail.standing === 'paid' ? (
          // A fan's message (#361): hidden as soon as the order isn't paid.
          <section className={section} data-order-message>
            <h3 className={head}>{WORDS.sheet.message}</h3>
            <p className="m-0 [overflow-wrap:anywhere] whitespace-pre-line">
              {message}
            </p>
            <p className={hint}>{WORDS.sheet.messageLead}</p>
          </section>
        ) : null}

        <section className={section}>
          <h3 className={head}>{WORDS.sheet.money}</h3>
          <dl className={sums}>
            {detail.discount ? (
              <>
                <dt
                  className="[overflow-wrap:anywhere]"
                  data-order-discount={detail.discount.code}
                >
                  {WORDS.sheet.discount(detail.discount.code)}
                </dt>
                <dd className={sum}>−{money(detail.discount.off, cur)}</dd>
              </>
            ) : null}
            <dt>
              {detail.renews ? WORDS.sheet.member.pays : WORDS.sheet.total}
            </dt>
            <dd className={sum}>{buyerPaid(detail, ORDER_WORDS)}</dd>
            {/* Before the fee and the seller's part, which are what's left. */}
            {detail.refunded ? (
              <>
                <dt>{WORDS.sheet.refunded}</dt>
                <dd className={sum}>{money(detail.refunded, cur)}</dd>
              </>
            ) : null}
            <dt>{WORDS.sheet.fee}</dt>
            <dd className={sum}>
              {detail.renews && detail.appFee
                ? WORDS.firstTime(money(detail.appFee, cur))
                : money(detail.appFee, cur)}
            </dd>
            <dt className="font-semibold">{WORDS.sheet.yours}</dt>
            <dd className={`${sum} font-semibold`}>
              {sellerGets(detail, ORDER_WORDS)}
            </dd>
          </dl>
          {detail.renews ? (
            <div data-order-payments className="flex flex-col gap-2">
              <h4 className="text-app-body border-lv-line m-0 mt-2 border-t pt-3 font-semibold">
                {WORDS.sheet.member.payments}
              </h4>
              {unread ? (
                <p role="status" className={hint}>
                  {unreadable
                    ? WORDS.sheet.member.cantRead
                    : WORDS.sheet.member.reading}
                </p>
              ) : detail.payments.length ? (
                <ul
                  className={`m-0 flex list-none flex-col p-0 ${single.length ? 'divide-lv-line divide-y [&>li]:py-3' : 'gap-1'}`}
                >
                  {detail.payments.toReversed().map((one) => {
                    const back = single.find(({ id }) => id === one.id);
                    const sum = back ? money(back.left, cur) : '';
                    return (
                      <li
                        key={one.id}
                        className="flex flex-col gap-2"
                        data-order-payment={one.id}
                      >
                        <div className="flex justify-between gap-4">
                          <span>
                            {one.at ? <LocalTime iso={one.at} /> : null}
                            {one.kind === 'change' ? (
                              <span className={`${hint} block`}>
                                {WORDS.sheet.member.change}
                              </span>
                            ) : null}
                            {one.refunded ? (
                              <span className={`${hint} block`}>
                                {WORDS.sheet.member.back(
                                  money(one.refunded, cur)
                                )}
                              </span>
                            ) : null}
                          </span>
                          <span className="tabular-nums">
                            {money(one.amount, cur)}
                          </span>
                        </div>
                        {!back ? null : asking === one.id ? (
                          confirm(
                            back.ends === 'no'
                              ? WORDS.sheet.member.oneStays(sum)
                              : back.ends === 'first'
                                ? WORDS.sheet.member.oneFirst(sum)
                                : WORDS.sheet.member.oneEnds(sum),
                            sum
                          )
                        ) : (
                          <button
                            type="button"
                            onClick={() => start(one.id)}
                            disabled={refunding || sending}
                            className={buttonClasses('outline', 'self-start')}
                            aria-label={WORDS.sheet.member.oneOf(
                              sum,
                              dayOf(one.at)
                            )}
                            data-order-payment-refund
                          >
                            {WORDS.sheet.member.one}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className={hint}>{WORDS.sheet.member.none}</p>
              )}
            </div>
          ) : detail.refunds.length ? (
            <>
              <h4 className="text-app-body border-lv-line m-0 mt-2 border-t pt-3 font-semibold">
                {WORDS.sheet.refundsMade}
              </h4>
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {detail.refunds.map((one, index) => (
                  <li key={index} className="flex justify-between gap-4">
                    <span>
                      {one.at ? <LocalTime iso={one.at} /> : null}
                      {one.failed ? (
                        <span
                          className={`${hint} block`}
                          data-order-refund-failed
                        >
                          {WORDS.sheet.refundFailed}
                        </span>
                      ) : null}
                    </span>
                    <span className="tabular-nums">
                      {money(one.amount, cur)}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </section>
      </div>

      <div className="flex min-w-0 flex-col gap-8">
        {detail.ship ? (
          <OrderShipping
            workspaceId={workspaceId}
            canManage={canRefund}
            detail={detail}
            ship={detail.ship}
            onChanged={onChanged}
          />
        ) : null}

        <section className={section}>
          <h3 className={head}>{WORDS.sheet.buyerTitle}</h3>
          <dl className={facts}>
            <dt className="font-semibold">{WORDS.sheet.buyer}</dt>
            <dd className="m-0 [overflow-wrap:anywhere]">
              {detail.buyer.name ?? CREATOR_SELLING_WORDS.sales.noName}
            </dd>
            <dt className="font-semibold">{WORDS.sheet.receipt}</dt>
            <dd className="m-0 [overflow-wrap:anywhere]">
              {detail.buyer.email ? (
                <a className={link} href={`mailto:${detail.buyer.email}`}>
                  {detail.buyer.email}
                </a>
              ) : (
                WORDS.sheet.noEmail
              )}
            </dd>
            <dt className="font-semibold">
              {detail.renews ? WORDS.sheet.member.joined : WORDS.sheet.paidOn}
            </dt>
            <dd className="m-0">
              <LocalTime iso={detail.at} />
            </dd>
          </dl>
          {mayResendReceipt(detail, canRefund) ? (
            <ResendReceipt workspaceId={workspaceId} orderId={detail.id} />
          ) : null}
        </section>

        <section className={section} data-order-refund>
          <h3 className={head}>{WORDS.sheet.refund}</h3>
          {race ? (
            <p role="alert" className="m-0" data-order-refund-raced>
              {race.left > 0
                ? WORDS.sheet.raced(
                    money(race.refunded, cur),
                    money(race.left, cur)
                  )
                : WORDS.sheet.racedAll(money(race.refunded, cur))}
            </p>
          ) : null}
          {unread ? (
            <p className={hint}>
              {unreadable
                ? WORDS.sheet.member.cantRead
                : WORDS.sheet.member.reading}
            </p>
          ) : detail.refundable <= 0 ? (
            <p className={hint}>
              {!detail.renews
                ? WORDS.sheet.nothingLeft
                : detail.payments.length
                  ? WORDS.sheet.member.all
                  : WORDS.sheet.member.none}
            </p>
          ) : !sellerMayRefund({ shape: detail.shape } as Pick<
              SaleView,
              'shape'
            >) ? (
            <p className={hint}>{WORDS.sheet.platformRefunds}</p>
          ) : !canRefund ? (
            <p className={hint}>{WORDS.sheet.notYours}</p>
          ) : asking !== 'all' ? (
            <button
              type="button"
              onClick={() => start('all')}
              className={buttonClasses('outline', 'self-start')}
              data-order-refund-start
            >
              {WORDS.sheet.refundAll(left)}
            </button>
          ) : (
            confirm(
              !detail.ship
                ? detail.renews
                  ? WORDS.sheet.member.refund(left)
                  : WORDS.sheet.refundLead(left)
                : detail.ship.standing === 'to-ship'
                  ? WORDS.sheet.refundUnsent(left)
                  : WORDS.sheet.refundSent(left),
              left
            )
          )}
        </section>
      </div>
    </div>
  );
}
