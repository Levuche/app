// Selling > Orders' Download CSV (#1065): every order the screen's search,
// filter and sort match (not just the page shown), as CSV. Buyers' names
// and emails are for the owner and admins (`seeSales`, docs/ROLES.md);
// anyone else gets 403 with the WHO_CAN line, and so does a page where
// selling doesn't show. Buildbase checks the read again. A GET, so the
// browser downloads it as a file; it changes nothing.
import { type NextRequest, NextResponse } from 'next/server';
import { buildbase } from '@/lib/buildbase-config';
import { currentSessionId } from '@/lib/buildbase';
import { WHO_CAN } from '@/lib/permissions';
import { readAllSales } from '@/lib/selling';
import { ORDER_WORDS } from '@/lib/selling/order-words';
import {
  ORDERS_READ_MAX,
  ordersCsv,
  ordersShown,
} from '@/lib/selling/orders-view';
import { sellingVisible } from '@/lib/selling/switches';
import { getSite } from '@/lib/sites';
import { readTableQuery } from '@/lib/table';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ workspaceId: string }> }
) {
  const workspaceId = (await params).workspaceId;
  const { site, allows } = await getSite(workspaceId);
  if (!allows('seeSales') || !sellingVisible(site, process.env))
    return NextResponse.json(
      { error: 'not_allowed', message: WHO_CAN.seeSales },
      { status: 403, headers: NO_STORE }
    );
  let orders;
  try {
    ({ orders } = await readAllSales({
      serverUrl: buildbase.serverUrl,
      sessionId: await currentSessionId(),
      workspaceId,
      max: ORDERS_READ_MAX,
    }));
  } catch (error) {
    console.error('selling orders csv: read', error);
    return NextResponse.json(
      { error: 'unavailable', message: 'Can’t read your orders right now.' },
      { status: 503, headers: NO_STORE }
    );
  }
  const query = readTableQuery(
    Object.fromEntries(request.nextUrl.searchParams)
  );
  const { matched } = ordersShown(orders, query, ORDER_WORDS);
  const day = new Date().toISOString().slice(0, 10);
  return new NextResponse(ordersCsv(matched, ORDER_WORDS), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${site.handle}-orders-${day}.csv"`,
      ...NO_STORE,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
