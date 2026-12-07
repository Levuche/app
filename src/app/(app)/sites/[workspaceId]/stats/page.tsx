import type { Metadata } from 'next';
import { GuideLink } from '@/components/guide-link';
import { SiteTabs } from '@/components/site-tabs';
import { siteStore } from '@/lib/db';
import { isRange, type Range } from '@/lib/page-stats';
import { siteStats } from '@/lib/page-stats-env';
import { database, getSite } from '@/lib/sites';
import { StatsView } from './stats-view';

type Props = {
  params: Promise<{ workspaceId: string }>;
  searchParams?: Promise<{ range?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `Stats for ${site.name}` };
}

/**
 * The Stats tab (#461, docs/ANALYTICS.md section 8): views, link clicks and
 * where visitors come from, for everyone on the page's team (membership,
 * the "traffic stats" row in docs/ROLES.md). Only daily totals and sums of
 * them: no time of day, no single visit. Selling numbers join later behind
 * workspace:selling:view (#354).
 */
export default async function StatsPage({ params, searchParams }: Props) {
  const { site } = await getSite((await params).workspaceId);
  const asked = (await searchParams)?.range;
  const wanted = Array.isArray(asked) ? asked[0] : asked;
  const range: Range = isRange(wanted) ? (Number(wanted) as Range) : 30;
  const workspaceId = site.workspaceId;
  const [answer, versions] = await Promise.all([
    siteStats(site.id, range),
    siteStore(await database(), { workspaceId }).versions(site.id),
  ]);

  return (
    <>
      <SiteTabs workspaceId={workspaceId} current="stats" />
      <main className="px-gutter max-w-layout py-page mx-auto flex w-full flex-1 flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h1 className="text-title m-0">Stats</h1>
          <GuideLink guide="stats" />
        </div>
        <StatsView
          workspaceId={workspaceId}
          handle={site.handle}
          range={range}
          answer={answer}
          published={versions.map((one) => one.publishedAt.slice(0, 10))}
        />
      </main>
    </>
  );
}
