import type { Metadata } from 'next';
import {
  TableEmpty,
  TableFilters,
  TablePagination,
  TableSearch,
  TableSortHead,
  type TableFilter,
} from '@/components/data-table';
import { buildbase } from '@/lib/buildbase-config';
import { currentSessionId } from '@/lib/buildbase';
import { buttonClasses } from '@/lib/button';
import { readAllSales } from '@/lib/selling';
import {
  ORDER_COLUMNS,
  ORDER_STATES,
  ORDERS_READ_MAX,
  type OrderColumn,
  ordersShown,
  SHIP_STATES,
} from '@/lib/selling/orders-view';
import { ORDER_WORDS } from '@/lib/selling/order-words';
import type { SaleDetail } from '@/lib/selling/sales';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { tipMessageStore, tipMessagesShown } from '@/lib/selling/tips';
import { sellingDb } from '@/lib/selling/db';
import { databases, getSite } from '@/lib/sites';
import { readTableQuery, tableHref } from '@/lib/table';
import { ORDER_PARAM, OrdersTable } from '../orders-table';
import { SellingFrame, SetupPending, sellingScreen } from '../screen';

const AREA = CREATOR_SELLING_WORDS.area;
const WORDS = CREATOR_SELLING_WORDS.ordersTable;

/** Columns whose first press sorts largest or newest first. */
const FIRST_DESC: ReadonlySet<OrderColumn> = new Set([
  'date',
  'amount',
  'yours',
]);
const NUMERIC: ReadonlySet<OrderColumn> = new Set(['amount', 'yours']);

type Props = {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `${AREA.screens.orders.name}: ${site.name}` };
}

/**
 * Selling > Orders (#1065), where the Sales tab (#438) and Settings >
 * Selling's Orders tab (#1036) were: every order in the app's own table,
 * searched by any field (buyer, email, order number, product, amount,
 * status, date), filtered by where it stands, sorted by any column, 25 a
 * page and downloadable as CSV, all in the address. Buildbase's list of
 * sales takes no search, so the screen reads them whole (up to
 * ORDERS_READ_MAX). Buyers' names and emails are for the owner and admins
 * (`seeSales`, checked by sellingScreen); refunds need `sell`, and
 * Buildbase checks both again. So are fans' messages with tips (#361),
 * read from tip_messages for the orders shown, and only beside an order
 * that's paid now: a refunded or disputed order shows none.
 */
export default async function SellingOrders({ params, searchParams }: Props) {
  const { workspaceId } = await params;
  const { access, start, pending } = await sellingScreen(workspaceId);
  if (pending && start)
    return (
      <SellingFrame tab="orders" workspaceId={workspaceId} start={start}>
        <SetupPending workspaceId={workspaceId} tab="orders" start={start} />
      </SellingFrame>
    );
  const asked = readTableQuery(await searchParams);
  const { [ORDER_PARAM]: openId = null, ...rest } = asked.rest ?? {};
  // The sheet's order stays out of every link the table makes.
  const query = { ...asked, rest };
  const base = `/sites/${workspaceId}/selling/orders`;

  let read: { orders: SaleDetail[]; more: boolean } | null = null;
  try {
    read = await readAllSales({
      serverUrl: buildbase.serverUrl,
      sessionId: await currentSessionId(),
      workspaceId,
      max: ORDERS_READ_MAX,
    });
  } catch (error) {
    console.error('selling orders: read', error);
  }

  if (!read)
    return (
      <SellingFrame tab="orders" workspaceId={workspaceId} start={start}>
        <div className="border-lv-line rounded-app-lg border">
          <table className="w-full">
            <tbody>
              <TableEmpty
                colSpan={1}
                kind="error"
                title={WORDS.cantLoad}
                actions={
                  <a
                    href={tableHref(base, query)}
                    className={buttonClasses('outline')}
                  >
                    {WORDS.tryAgain}
                  </a>
                }
              />
            </tbody>
          </table>
        </div>
      </SellingFrame>
    );

  const shown = ordersShown(read.orders, query, ORDER_WORDS);
  const opened = read.orders.find((order) => order.id === openId) ?? null;
  const messages = await fansMessages(workspaceId, [
    ...shown.page.rows,
    ...(opened ? [opened] : []),
  ]);
  const filters: TableFilter[] = [
    { key: '', label: WORDS.filters.all, count: shown.counts[''] },
    // Orders to send (#401), once the page has sold something that ships.
    ...(read.orders.some((order) => order.ship)
      ? SHIP_STATES.map((state) => ({
          key: state,
          label: WORDS.filters[state],
          count: shown.counts[state],
        }))
      : []),
    ...ORDER_STATES.filter(
      (state) => state !== 'disputed' || shown.counts.disputed > 0
    ).map((state) => ({
      key: state,
      label: WORDS.filters[state],
      count: shown.counts[state],
    })),
  ];
  // The filter in the address, when it's one of ours.
  const kept = { ...query, state: shown.state };
  const searched = Boolean(query.q || shown.state);
  const download = new URLSearchParams();
  if (query.q) download.set('q', query.q);
  if (shown.state) download.set('state', shown.state);
  if (rest.sort) download.set('sort', rest.sort);
  const downloadHref = `/api/sites/${workspaceId}/orders${
    download.size ? `?${download}` : ''
  }`;

  const toolbar = (
    <div className="flex w-full flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TableSearch
          query={kept}
          label={WORDS.search}
          placeholder={WORDS.searchHint}
        />
        {shown.matched.length ? (
          <a
            href={downloadHref}
            download
            className={buttonClasses('outline')}
            data-orders-download
          >
            {WORDS.download}
          </a>
        ) : null}
      </div>
      <TableFilters
        base={base}
        query={kept}
        filters={filters}
        label={WORDS.filtersLabel}
      />
    </div>
  );

  const footer = (
    <div className="flex flex-col gap-1">
      <TablePagination
        base={base}
        query={kept}
        shown={shown.page}
        noun={WORDS.noun}
      />
      {read.more ? (
        <p className="text-lv-text-2 text-app-small m-0" data-orders-more>
          {WORDS.more(read.orders.length)}
        </p>
      ) : null}
    </div>
  );

  const head = ORDER_COLUMNS.map((column) => (
    <TableSortHead
      key={column}
      label={WORDS.columns[column]}
      column={column}
      sort={shown.sort}
      base={base}
      query={kept}
      numeric={NUMERIC.has(column)}
      firstDesc={FIRST_DESC.has(column)}
    />
  ));

  const empty =
    read.orders.length === 0 ? (
      <TableEmpty
        colSpan={ORDER_COLUMNS.length}
        kind="first-use"
        title={WORDS.none}
      >
        {WORDS.noneLead}
      </TableEmpty>
    ) : (
      <TableEmpty
        colSpan={ORDER_COLUMNS.length}
        kind="no-results"
        title={WORDS.noMatch}
      >
        {searched ? WORDS.noMatchLead : null}
      </TableEmpty>
    );

  return (
    <SellingFrame tab="orders" workspaceId={workspaceId} start={start}>
      <OrdersTable
        workspaceId={workspaceId}
        canRefund={access.allows('sell')}
        rows={shown.page.rows}
        opened={opened}
        messages={messages}
        head={head}
        toolbar={toolbar}
        footer={footer}
        empty={empty}
      />
    </SellingFrame>
  );
}

/**
 * The fans' messages for these orders (#361), paid ones only. A read that
 * fails shows none: the orders still show.
 */
async function fansMessages(
  workspaceId: string,
  orders: readonly Pick<SaleDetail, 'id' | 'standing'>[]
): Promise<Record<string, string>> {
  const paid = orders.filter((order) => order.standing === 'paid');
  if (!paid.length) return {};
  try {
    const { site } = await getSite(workspaceId);
    const kept = await tipMessageStore(sellingDb(await databases())).read(
      site.id,
      paid.map((order) => order.id)
    );
    return tipMessagesShown(paid, kept);
  } catch (error) {
    console.error(
      'selling orders: tip messages',
      error instanceof Error ? error.name : 'unknown'
    );
    return {};
  }
}
