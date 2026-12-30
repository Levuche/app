import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/data-table';
import { LocalTime } from '@/components/local-time';
import { buildbase } from '@/lib/buildbase-config';
import { currentSessionId } from '@/lib/buildbase';
import { readAllSales } from '@/lib/selling';
import { sellingPaths } from '@/lib/selling/gates';
import { startStepWords } from '@/lib/selling/start-selling';
import { ORDER_WORDS } from '@/lib/selling/order-words';
import {
  buyerPaid,
  orderNumber,
  shownStanding,
} from '@/lib/selling/orders-view';
import type { SaleDetail } from '@/lib/selling/sales';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { getSite } from '@/lib/sites';
import { FeeYearCard } from './fee-year';
import { CantCheck, SellingFrame, SetupPending, sellingScreen } from './screen';
import { SellerFigures } from './seller-screens';

const AREA = CREATOR_SELLING_WORDS.area;
const STEPS = CREATOR_SELLING_WORDS.startSelling.steps;
const COLUMNS = CREATOR_SELLING_WORDS.ordersTable.columns;
/** Orders the Overview lists. */
const LATEST = 5;
const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';

type Props = { params: Promise<{ workspaceId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `${AREA.screens.overview.name}: ${site.name}` };
}

/**
 * Selling > Overview (#1065): the seller's figures, the latest orders,
 * and what's left of Start selling while anything is (a seller who
 * already sells is asked who sells here, #1554). A page that can't
 * sell yet says what's still to set up, with a button to carry on.
 */
export default async function SellingOverview({ params }: Props) {
  const { workspaceId } = await params;
  const { start, pending } = await sellingScreen(workspaceId);
  if (pending && start)
    return (
      <SellingFrame tab="overview" workspaceId={workspaceId} start={start}>
        <SetupPending workspaceId={workspaceId} tab="overview" start={start} />
      </SellingFrame>
    );
  const left = (start?.steps ?? []).filter((one) => !one.done);
  let latest: SaleDetail[] | null = null;
  try {
    latest = (
      await readAllSales({
        serverUrl: buildbase.serverUrl,
        sessionId: await currentSessionId(),
        workspaceId,
        max: LATEST,
      })
    ).orders.slice(0, LATEST);
  } catch (error) {
    console.error('selling overview: latest orders', error);
  }
  const orders = sellingPaths(workspaceId).sellingOrders;
  return (
    <SellingFrame tab="overview" workspaceId={workspaceId} start={start}>
      {!start ? <CantCheck /> : null}
      {left.length ? (
        <section
          data-selling-left
          className="bg-lv-surface-2 rounded-app-md flex flex-col gap-2 px-4 py-3"
        >
          <h3 className="text-app-body-strong m-0 font-semibold">
            {AREA.left}
          </h3>
          <ul className="m-0 flex list-none flex-wrap gap-x-5 gap-y-1 p-0">
            {left.map(({ step }) => (
              <li key={step}>
                <Link
                  href={sellingPaths(workspaceId).startSelling}
                  className="text-lv-link font-semibold underline-offset-4 hover:underline"
                >
                  {STEPS[startStepWords(step, start?.facts.needsDetails)].title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <SellerFigures workspaceId={workspaceId} />
      {start?.feeYear.year ? <FeeYearCard year={start.feeYear.year} /> : null}
      <section data-selling-latest className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-app-heading m-0 font-semibold">
            {AREA.latest.title}
          </h3>
          <Link href={orders} className={link}>
            {AREA.latest.all}
          </Link>
        </div>
        {!latest ? (
          <p className="text-lv-text-2 m-0">{AREA.latest.cantLoad}</p>
        ) : latest.length === 0 ? (
          <p className="text-lv-text-2 m-0">{AREA.latest.none}</p>
        ) : (
          // Buyers' names: never in session recordings.
          <div data-clarity-mask="true" className="min-w-0">
            <Table label={AREA.latest.title} stack>
              <TableHeader>
                <TableRow>
                  <TableHead>{COLUMNS.date}</TableHead>
                  <TableHead>{COLUMNS.order}</TableHead>
                  <TableHead>{COLUMNS.product}</TableHead>
                  <TableHead>{COLUMNS.buyer}</TableHead>
                  <TableHead numeric>{COLUMNS.amount}</TableHead>
                  <TableHead>{COLUMNS.status}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {latest.map((order) => (
                  <TableRow key={order.id} data-latest-order={order.id}>
                    <TableCell
                      label={COLUMNS.date}
                      className="whitespace-nowrap"
                    >
                      <LocalTime iso={order.at} />
                    </TableCell>
                    <TableCell label={COLUMNS.order}>
                      <span className="text-lv-text-2 font-mono text-[0.8125rem] tracking-wide">
                        {orderNumber(order.id)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <Link
                        href={`${orders}?order=${encodeURIComponent(order.id)}`}
                        className="text-lv-text font-semibold [overflow-wrap:anywhere] underline-offset-2 hover:underline"
                      >
                        {order.title ||
                          CREATOR_SELLING_WORDS.ordersTable.untitled}
                      </Link>
                    </TableCell>
                    <TableCell label={COLUMNS.buyer}>
                      <span className="[overflow-wrap:anywhere]">
                        {order.buyer.name ??
                          order.buyer.email ??
                          CREATOR_SELLING_WORDS.sales.noName}
                      </span>
                    </TableCell>
                    <TableCell label={COLUMNS.amount} numeric>
                      {buyerPaid(order, ORDER_WORDS)}
                    </TableCell>
                    <TableCell label={COLUMNS.status}>
                      {ORDER_WORDS.standing(shownStanding(order))}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </SellingFrame>
  );
}
