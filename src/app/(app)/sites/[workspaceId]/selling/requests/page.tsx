import type { Metadata } from 'next';
import Link from 'next/link';
import { StatusChip } from '@/components/app-ui/status';
import {
  TableEmpty,
  TableFilters,
  type TableFilter,
} from '@/components/data-table';
import {
  Table,
  TableBody,
  TableCell,
  TableFrame,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/data-table/table';
import { LocalTime } from '@/components/local-time';
import { formatPrice } from '@/lib/billing';
import { currentSessionId } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import { buttonClasses } from '@/lib/button';
import { readAllSales } from '@/lib/selling';
import { ORDERS_READ_MAX } from '@/lib/selling/orders-view';
import { requestOf, requestsShown } from '@/lib/selling/requests-view';
import { serviceOrderStore } from '@/lib/selling/service-orders';
import { REQUEST_GROUPS } from '@/lib/selling/service-progress';
import { requestTone } from '@/lib/selling/status-tones';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { sellingDb } from '@/lib/selling/db';
import { databases, getSite } from '@/lib/sites';
import { readTableQuery } from '@/lib/table';
import { SellingFrame, SetupPending, sellingScreen } from '../screen';

const AREA = CREATOR_SELLING_WORDS.area;
const WORDS = CREATOR_SELLING_WORDS.requests;
const COLUMNS = ['due', 'service', 'buyer', 'paid', 'status'] as const;

type Props = {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `${AREA.screens.requests.name}: ${site.name}` };
}

/**
 * Selling > Requests (#395): custom work buyers paid for, the soonest due
 * first, filtered by how it's going. The money and the buyer's name are
 * Buildbase's, read as the person signed in; the work is Levuche's own
 * (`service_orders`). For the owner and admins (`seeSales`, checked by
 * sellingScreen). A page that can't sell now still shows its requests: what
 * was paid for can always be finished.
 */
export default async function SellingRequests({ params, searchParams }: Props) {
  const { workspaceId } = await params;
  const { access, start, pending } = await sellingScreen(workspaceId);
  const base = `/sites/${workspaceId}/selling/requests`;
  const query = readTableQuery(await searchParams);
  const kept = new Map(
    (
      await serviceOrderStore(sellingDb(await databases())).list(
        access.site.id,
        ORDERS_READ_MAX
      )
    ).map((order) => [order.orderId, order])
  );
  if (pending && start && !kept.size)
    return (
      <SellingFrame tab="requests" workspaceId={workspaceId} start={start}>
        <SetupPending workspaceId={workspaceId} tab="requests" start={start} />
      </SellingFrame>
    );

  const read = kept.size
    ? await readAllSales({
        serverUrl: buildbase.serverUrl,
        sessionId: await currentSessionId(),
        workspaceId,
        max: ORDERS_READ_MAX,
      }).catch((error: unknown) => {
        console.error(
          'selling requests: read',
          error instanceof Error ? error.name : 'unknown'
        );
        return null;
      })
    : { orders: [], more: false };

  const now = new Date();
  const all = (read?.orders ?? [])
    .map((sale) => requestOf(sale, kept.get(sale.id), now))
    .filter((row) => row !== null);
  const shown = requestsShown(all, query.state);
  const filters: TableFilter[] = [
    { key: '', label: WORDS.all, count: all.length },
    ...REQUEST_GROUPS.map((group) => ({
      key: group,
      label: WORDS.groups[group],
      count: shown.counts[group],
    })),
  ];

  return (
    <SellingFrame tab="requests" workspaceId={workspaceId} start={start}>
      {/* Buyers' names: never in session recordings. */}
      <div data-clarity-mask="true" className="min-w-0" data-requests>
        <TableFrame
          toolbar={
            <TableFilters
              base={base}
              query={{ ...query, state: shown.group, page: 1 }}
              filters={filters}
              label={WORDS.filtersLabel}
            />
          }
          footer={
            read?.more ? (
              <p className="text-lv-text-2 text-app-small m-0">
                {WORDS.more(read.orders.length)}
              </p>
            ) : null
          }
        >
          <Table label={WORDS.label} stack>
            <TableHeader>
              <TableRow>
                {COLUMNS.map((column) => (
                  <TableHead key={column} numeric={column === 'paid'}>
                    {WORDS.columns[column]}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {!read ? (
                <TableEmpty
                  colSpan={COLUMNS.length}
                  kind="error"
                  title={WORDS.cantLoad}
                  actions={
                    <a href={base} className={buttonClasses('outline')}>
                      {WORDS.tryAgain}
                    </a>
                  }
                />
              ) : !all.length ? (
                <TableEmpty
                  colSpan={COLUMNS.length}
                  kind="first-use"
                  title={WORDS.none}
                >
                  {WORDS.noneLead}
                </TableEmpty>
              ) : !shown.rows.length ? (
                <TableEmpty
                  colSpan={COLUMNS.length}
                  kind="no-results"
                  title={WORDS.noneHere}
                />
              ) : (
                shown.rows.map((row) => (
                  <TableRow key={row.id} data-request={row.id}>
                    <TableCell
                      label={WORDS.columns.due}
                      className="whitespace-nowrap"
                    >
                      {row.dueAt ? <LocalTime iso={row.dueAt} /> : null}
                    </TableCell>
                    <TableCell>
                      <Link
                        href={`${base}/${row.id}`}
                        className="text-lv-text hover:text-lv-link font-semibold underline-offset-2 hover:underline"
                        data-request-open
                      >
                        {row.title}
                      </Link>
                      {row.package ? (
                        <span className="text-lv-text-2 block">
                          {row.package}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell label={WORDS.columns.buyer}>
                      <span className="[overflow-wrap:anywhere]">
                        {row.buyer ?? CREATOR_SELLING_WORDS.sales.noName}
                      </span>
                    </TableCell>
                    <TableCell label={WORDS.columns.paid} numeric>
                      {row.paid < row.total
                        ? WORDS.paidOf(
                            formatPrice({
                              amount: row.paid,
                              currency: row.currency,
                            }),
                            formatPrice({
                              amount: row.total,
                              currency: row.currency,
                            })
                          )
                        : formatPrice({
                            amount: row.total,
                            currency: row.currency,
                          })}
                    </TableCell>
                    <TableCell
                      label={WORDS.columns.status}
                      data-request-group={row.group}
                    >
                      <StatusChip tone={requestTone(row.group)}>
                        {WORDS.groups[row.group]}
                      </StatusChip>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableFrame>
      </div>
    </SellingFrame>
  );
}
