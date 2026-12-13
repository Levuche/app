import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { LocalTime } from '@/components/local-time';
import { formatPrice } from '@/lib/billing';
import { currentSessionId } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import { readSales } from '@/lib/selling';
import { salesPageOf, type SalesPage } from '@/lib/selling/sales';
import { sellingVisible } from '@/lib/selling/switches';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { getSite } from '@/lib/sites';

const WORDS = CREATOR_SELLING_WORDS.sales;

type Props = {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{ page?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: WORDS.metaTitle(site.name) };
}

const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';

/**
 * The Sales tab (#438): what was bought from the page and by whom, newest
 * first, read from Buildbase as the creator's session each time (nothing
 * kept here). Only where selling shows; buyers' names and emails only for
 * the owner and admins (`seeSales`, docs/ROLES.md), and Buildbase checks
 * `workspace:selling:view` again.
 */
export default async function SalesPage({ params, searchParams }: Props) {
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

  const page = salesPageOf((await searchParams).page);
  let sales: SalesPage | null = null;
  try {
    sales = await readSales({
      serverUrl: buildbase.serverUrl,
      sessionId: await currentSessionId(),
      workspaceId,
      page,
    });
  } catch (error) {
    // Never the buyers: only what failed.
    console.error('The sales could not be read', String(error));
  }

  return (
    <>
      <main className="font-app max-w-app-content mx-auto flex w-full flex-1 flex-col gap-6 p-4 md:p-6">
        <div className="flex max-w-180 flex-col gap-2">
          <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold">
            {WORDS.title}
          </h1>
          <p className="text-lv-text-2 m-0">{WORDS.intro}</p>
        </div>
        {!sales ? (
          <p role="alert" className="m-0 max-w-180" data-sales-unreadable>
            {WORDS.unreadable}
          </p>
        ) : sales.rows.length ? (
          // Buyers' names and emails: never in session recordings (Clarity).
          <ol
            data-clarity-mask="true"
            className="m-0 flex max-w-180 list-none flex-col gap-4 p-0"
          >
            {sales.rows.map((sale) => (
              <li
                key={sale.id}
                data-sale={sale.id}
                className="border-lv-line bg-lv-surface rounded-app-md flex flex-col gap-3 border p-4"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h2 className="text-app-body m-0 font-semibold [overflow-wrap:anywhere]">
                    {sale.title}
                    {sale.more ? (
                      <span className="text-lv-text-2 font-normal">
                        {' '}
                        {WORDS.more(sale.more)}
                      </span>
                    ) : null}
                  </h2>
                  <p className="m-0 font-semibold">
                    {formatPrice({
                      amount: sale.total,
                      currency: sale.currency,
                    })}
                  </p>
                </div>
                <dl className="m-0 grid gap-x-4 gap-y-2 sm:grid-cols-[auto_1fr]">
                  <dt className="font-semibold">{WORDS.columns.buyer}</dt>
                  <dd className="m-0 [overflow-wrap:anywhere]">
                    {sale.buyer.name ?? WORDS.noName}
                    {sale.buyer.email ? (
                      <>
                        {', '}
                        <a className={link} href={`mailto:${sale.buyer.email}`}>
                          {sale.buyer.email}
                        </a>
                      </>
                    ) : null}
                  </dd>
                  <dt className="font-semibold">{WORDS.columns.when}</dt>
                  <dd className="m-0">
                    <LocalTime iso={sale.at} />
                  </dd>
                  <dt className="font-semibold">{WORDS.columns.status}</dt>
                  <dd className="m-0">
                    {WORDS.standing[
                      sale.standing as keyof typeof WORDS.standing
                    ] ?? sale.standing}
                    {sale.refunded && sale.standing !== 'refunded' ? (
                      <>
                        {', '}
                        {WORDS.refundedPart(
                          formatPrice({
                            amount: sale.refunded,
                            currency: sale.currency,
                          })
                        )}
                      </>
                    ) : null}
                  </dd>
                </dl>
              </li>
            ))}
          </ol>
        ) : (
          <p className="m-0 max-w-180" data-no-sales>
            {WORDS.none}
          </p>
        )}
        {sales && (sales.page > 1 || sales.hasNextPage) ? (
          <nav aria-label="More sales" className="flex max-w-180 gap-6">
            {sales.page > 1 ? (
              <Link
                className={link}
                href={`/sites/${workspaceId}/sales${sales.page > 2 ? `?page=${sales.page - 1}` : ''}`}
              >
                {WORDS.newer}
              </Link>
            ) : null}
            {sales.hasNextPage ? (
              <Link
                className={link}
                href={`/sites/${workspaceId}/sales?page=${sales.page + 1}`}
              >
                {WORDS.older}
              </Link>
            ) : null}
          </nav>
        ) : null}
      </main>
    </>
  );
}
