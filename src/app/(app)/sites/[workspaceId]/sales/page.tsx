import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { sellingVisible } from '@/lib/selling/switches';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { getSite } from '@/lib/sites';
import { OrdersTable } from '../selling/orders-table';

const WORDS = CREATOR_SELLING_WORDS.sales;

type Props = {
  params: Promise<{ workspaceId: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: WORDS.metaTitle(site.name) };
}

/**
 * The Sales tab (#438): what was bought from the page and by whom, newest
 * first, in the same orders table as Settings > Selling's Orders tab
 * (#1036), read from Buildbase as the creator's session each time (nothing
 * kept here). Only where selling shows; buyers' names and emails only for
 * the owner and admins (`seeSales`, docs/ROLES.md), and Buildbase checks
 * `workspace:selling:view` again.
 */
export default async function SalesPage({ params }: Props) {
  const { workspaceId } = await params;
  const { site, allows } = await getSite(workspaceId);
  if (!sellingVisible(site, process.env)) notFound();
  if (!allows('seeSales'))
    return (
      <>
        <main className="font-app max-w-app-content mx-auto flex w-full flex-1 flex-col gap-2 p-4 md:p-6">
          <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold">
            {WORDS.title}
          </h1>
          <p className="text-lv-text-2 m-0 max-w-180">{WORDS.onlyAdmins}</p>
        </main>
      </>
    );

  return (
    <>
      <main className="font-app max-w-app-content mx-auto flex w-full flex-1 flex-col gap-6 p-4 md:p-6">
        <div className="flex max-w-180 flex-col gap-2">
          <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold">
            {WORDS.title}
          </h1>
          <p className="text-lv-text-2 m-0">{WORDS.intro}</p>
        </div>
        <OrdersTable workspaceId={workspaceId} canRefund={allows('sell')} />
      </main>
    </>
  );
}
