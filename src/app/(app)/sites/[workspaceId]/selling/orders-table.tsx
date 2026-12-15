'use client';

import {
  type PaymentStatus,
  type SaleView,
  sellerMayRefund,
  useRefundSale,
  useSales,
} from '@buildbase/sdk/react';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { LocalTime } from '@/components/local-time';
import { useToast } from '@/components/app-ui/toast';
import {
  Table,
  TableBody,
  TableCell,
  TableEmpty,
  TableFrame,
  TableHead,
  TableHeader,
  TableLoading,
  TableRow,
} from '@/components/data-table/table';
import { DialogActions, Sheet } from '@/components/sheet';
import { formatPrice } from '@/lib/billing';
import { buttonClasses } from '@/lib/button';
import { readSale, readSaleDetail, type SaleDetail } from '@/lib/selling/sales';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';

const WORDS = CREATOR_SELLING_WORDS.ordersTable;
const STANDING = CREATOR_SELLING_WORDS.sales.standing;
const hint = 'text-lv-text-2 text-app-small m-0';
const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';

/** Orders a page of the table holds. */
const PER_PAGE = 25;
const PARAM = 'order';
const FILTERS = ['all', 'paid', 'partially_refunded', 'refunded'] as const;
type Filter = (typeof FILTERS)[number];

const money = (amount: number, currency: string) =>
  formatPrice({ amount, currency });

const standingWords = (standing: string) =>
  STANDING[standing as keyof typeof STANDING] ?? standing;

/** The address with `?order=` set to `id`, or without it. */
function addressFor(id: string | null): string {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set(PARAM, id);
  else url.searchParams.delete(PARAM);
  return `${url.pathname}${url.search}${url.hash}`;
}

/*
 * The seller's orders (#1036), one table on the Sales screen and on
 * Settings > Selling's Orders tab: product, buyer, date, amount and
 * status, newest first, 25 a page, from Buildbase's list of the
 * workspace's sales. Orders never paid aren't sales and don't show
 * (readSale). A row opens an order sheet: what was bought, who it went to,
 * the money and Refund. The sheet's order is in the address (`?order=`).
 *
 * Buyers' names and emails are only for the owner and admins (`seeSales`,
 * checked by the page that shows this); Buildbase checks
 * `workspace:selling:view` on the read and `workspace:selling:manage` on a
 * refund. `canRefund` (`sell`) only hides what they couldn't do anyway.
 */
export function OrdersTable({
  workspaceId,
  canRefund,
}: {
  workspaceId: string;
  canRefund: boolean;
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const [page, setPage] = useState(1);
  const params = useSearchParams();
  const open = params.get(PARAM) || null;
  const pushed = useRef(false);

  const { sales, hasNextPage, loading, error, refetch, replace } = useSales(
    workspaceId,
    {
      page,
      limit: PER_PAGE,
      paymentStatus: filter === 'all' ? undefined : (filter as PaymentStatus),
    }
  );
  const rows = sales.flatMap((sale) => {
    const row = readSale(sale);
    return row ? [row] : [];
  });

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

  const toolbar = (
    <label className="flex min-w-0 items-center gap-2">
      <span className="font-semibold">{WORDS.filter}</span>
      <select
        value={filter}
        onChange={(event) => {
          setFilter(event.target.value as Filter);
          setPage(1);
        }}
        className="border-lv-line bg-lv-surface rounded-app-md min-h-10 border px-3"
        data-orders-filter
      >
        {FILTERS.map((one) => (
          <option key={one} value={one}>
            {WORDS.filters[one]}
          </option>
        ))}
      </select>
    </label>
  );

  const footer =
    page > 1 || hasNextPage ? (
      <div className="flex items-center justify-between gap-2">
        <span className={hint}>{WORDS.page(page)}</span>
        <span className="flex gap-2">
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => setPage((n) => Math.max(1, n - 1))}
            className={buttonClasses('outline')}
          >
            {WORDS.previous}
          </button>
          <button
            type="button"
            disabled={!hasNextPage || loading}
            onClick={() => setPage((n) => n + 1)}
            className={buttonClasses('outline')}
          >
            {WORDS.next}
          </button>
        </span>
      </div>
    ) : null;

  return (
    <div data-orders-table className="flex min-w-0 flex-col gap-3">
      <p className="m-0">{WORDS.lead}</p>
      {/* Buyers' names and emails: never in session recordings. */}
      <div data-clarity-mask="true" className="min-w-0">
        <TableFrame toolbar={toolbar} footer={footer}>
          <Table label={WORDS.label} stack>
            <TableHeader>
              <TableRow>
                <TableHead>{WORDS.columns.product}</TableHead>
                <TableHead>{WORDS.columns.buyer}</TableHead>
                <TableHead>{WORDS.columns.date}</TableHead>
                <TableHead numeric>{WORDS.columns.amount}</TableHead>
                <TableHead>{WORDS.columns.status}</TableHead>
              </TableRow>
            </TableHeader>
            {loading && rows.length === 0 ? (
              <TableLoading columns={5} rows={3} />
            ) : (
              <TableBody>
                {error ? (
                  <TableEmpty
                    colSpan={5}
                    kind="error"
                    title={WORDS.cantLoad}
                    actions={
                      <button
                        type="button"
                        onClick={() => void refetch()}
                        className={buttonClasses('outline')}
                      >
                        {WORDS.tryAgain}
                      </button>
                    }
                  />
                ) : rows.length === 0 ? (
                  <TableEmpty
                    colSpan={5}
                    kind={filter === 'all' ? 'first-use' : 'no-results'}
                    title={filter === 'all' ? WORDS.none : WORDS.noMatch}
                  >
                    {filter === 'all' ? WORDS.noneLead : WORDS.noMatchLead}
                  </TableEmpty>
                ) : (
                  rows.map((row) => {
                    const title = row.title || WORDS.untitled;
                    return (
                      <TableRow key={row.id} data-sale={row.id}>
                        <TableCell>
                          <button
                            type="button"
                            onClick={() => show(row.id)}
                            aria-label={WORDS.open(title)}
                            className="text-lv-text hover:text-lv-accent cursor-pointer text-left font-semibold [overflow-wrap:anywhere] underline-offset-2 hover:underline"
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
                            {row.buyer.email ? (
                              <>
                                <br />
                                <a
                                  className={link}
                                  href={`mailto:${row.buyer.email}`}
                                >
                                  {row.buyer.email}
                                </a>
                              </>
                            ) : null}
                          </span>
                        </TableCell>
                        <TableCell label={WORDS.columns.date}>
                          <LocalTime iso={row.at} />
                        </TableCell>
                        <TableCell label={WORDS.columns.amount} numeric>
                          {money(row.total, row.currency)}
                        </TableCell>
                        <TableCell label={WORDS.columns.status}>
                          {standingWords(row.standing)}
                          {row.refunded && row.standing !== 'refunded' ? (
                            <span className="text-lv-text-2">
                              {', '}
                              {CREATOR_SELLING_WORDS.sales.refundedPart(
                                money(row.refunded, row.currency)
                              )}
                            </span>
                          ) : null}
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            )}
          </Table>
        </TableFrame>
      </div>
      <OrderSheet
        workspaceId={workspaceId}
        canRefund={canRefund}
        id={open}
        listed={sales.find((sale) => sale._id === open) ?? null}
        onClose={close}
        onRefunded={(sale) => {
          replace(sale);
          void refetch();
        }}
      />
    </div>
  );
}

/**
 * One order in a sheet: what was bought, who it went to, the money and
 * Refund. It shows the order as the table listed it; an order opened by
 * its address and not on this page of the table says it can't show it.
 */
function OrderSheet({
  workspaceId,
  canRefund,
  id,
  listed,
  onClose,
  onRefunded,
}: {
  workspaceId: string;
  canRefund: boolean;
  id: string | null;
  listed: SaleView | null;
  onClose: () => void;
  onRefunded: (sale: SaleView) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [kept, setKept] = useState<SaleView | null>(null);
  const sale = listed ?? (kept && kept._id === id ? kept : null);
  const detail = sale ? readSaleDetail(sale) : null;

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
      title={
        detail
          ? WORDS.sheet.title(detail.title || WORDS.untitled)
          : WORDS.sheet.title(WORDS.untitled)
      }
      detail
      onClose={() => {
        if (id) onClose();
      }}
    >
      {!id ? null : !detail || !sale ? (
        <p className={hint} data-order-sheet-missing>
          {WORDS.sheet.cantLoad}
        </p>
      ) : (
        <OrderDetail
          key={detail.id}
          workspaceId={workspaceId}
          canRefund={canRefund}
          sale={sale}
          detail={detail}
          onRefunded={(next) => {
            setKept(next);
            onRefunded(next);
          }}
        />
      )}
    </Sheet>
  );
}

function OrderDetail({
  workspaceId,
  canRefund,
  sale,
  detail,
  onRefunded,
}: {
  workspaceId: string;
  canRefund: boolean;
  sale: SaleView;
  detail: SaleDetail;
  onRefunded: (sale: SaleView) => void;
}) {
  const toast = useToast();
  const { refund, refunding, error } = useRefundSale(workspaceId);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const [failed, setFailed] = useState(false);
  const cur = detail.currency;
  const left = money(detail.refundable, cur);

  const send = async () => {
    setFailed(false);
    const next = await refund(detail.id, {
      ...(reason.trim() ? { reason: reason.trim().slice(0, 500) } : {}),
    });
    if (!next) {
      setFailed(true);
      return;
    }
    setAsking(false);
    toast.show(WORDS.sheet.refunded_toast);
    onRefunded(next);
  };

  const section = 'border-lv-line flex flex-col gap-2 border-t pt-4';
  const head = 'text-app-body m-0 font-semibold';
  const facts = 'm-0 grid gap-x-4 gap-y-2 sm:grid-cols-[auto_1fr]';

  return (
    <div
      data-order-sheet={detail.id}
      data-clarity-mask="true"
      className="flex min-w-0 flex-col gap-4"
    >
      <p className="m-0 font-semibold">{standingWords(detail.standing)}</p>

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
              {line.typeKey === 'download' ? (
                <span className={hint}>{WORDS.sheet.download}</span>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <section className={section}>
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
          <dt className="font-semibold">{WORDS.sheet.paidOn}</dt>
          <dd className="m-0">
            <LocalTime iso={detail.at} />
          </dd>
        </dl>
      </section>

      <section className={section}>
        <h3 className={head}>{WORDS.sheet.money}</h3>
        <dl className={facts}>
          <dt>{WORDS.sheet.total}</dt>
          <dd className="m-0 tabular-nums">{money(detail.total, cur)}</dd>
          <dt>{WORDS.sheet.fee}</dt>
          <dd className="m-0 tabular-nums">{money(detail.appFee, cur)}</dd>
          <dt>{WORDS.sheet.yours}</dt>
          <dd className="m-0 tabular-nums">
            {money(detail.sellerAmount, cur)}
          </dd>
          {detail.refunded ? (
            <>
              <dt>{WORDS.sheet.refunded}</dt>
              <dd className="m-0 tabular-nums">
                {money(detail.refunded, cur)}
              </dd>
            </>
          ) : null}
        </dl>
        {detail.refunds.length ? (
          <>
            <h4 className="text-app-small m-0 font-semibold">
              {WORDS.sheet.refundsMade}
            </h4>
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {detail.refunds.map((one, index) => (
                <li key={index} className="flex justify-between gap-4">
                  {one.at ? <LocalTime iso={one.at} /> : <span />}
                  <span className="tabular-nums">{money(one.amount, cur)}</span>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </section>

      <section className={section} data-order-refund>
        <h3 className={head}>{WORDS.sheet.refund}</h3>
        {detail.refundable <= 0 ? (
          <p className={hint}>{WORDS.sheet.nothingLeft}</p>
        ) : !sellerMayRefund(sale) ? (
          <p className={hint}>{WORDS.sheet.platformRefunds}</p>
        ) : !canRefund ? (
          <p className={hint}>{WORDS.sheet.notYours}</p>
        ) : !asking ? (
          <button
            type="button"
            onClick={() => setAsking(true)}
            className={buttonClasses('outline', 'self-start')}
            data-order-refund-start
          >
            {WORDS.sheet.refundAll(left)}
          </button>
        ) : (
          <div className="flex flex-col gap-3" data-order-refund-confirm>
            <p className="m-0">{WORDS.sheet.refundLead(left)}</p>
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
            {failed ? (
              <p role="alert" className="m-0">
                {WORDS.sheet.cantRefund}
                {error ? ` ${error}` : ''}
              </p>
            ) : null}
            <DialogActions>
              <button
                type="button"
                disabled={refunding}
                onClick={() => setAsking(false)}
                className={buttonClasses('outline')}
              >
                {WORDS.sheet.cancel}
              </button>
              <button
                type="button"
                disabled={refunding}
                onClick={() => void send()}
                className={buttonClasses('danger-fill')}
                data-order-refund-send
              >
                {refunding
                  ? WORDS.sheet.refunding
                  : WORDS.sheet.refundAll(left)}
              </button>
            </DialogActions>
          </div>
        )}
      </section>
    </div>
  );
}
