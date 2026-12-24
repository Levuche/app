import type { Metadata } from 'next';
import { GuideLink } from '@/components/guide-link';
import { ScreenHeader } from '@/components/app-ui/screen-header';
import { siteStore } from '@/lib/db';
import { isRange, type Range } from '@/lib/page-stats';
import { requestZone, siteStats } from '@/lib/page-stats-env';
import { dateIn } from '@/lib/selling/times';
import { database, getSite } from '@/lib/sites';
import { StatsView } from './stats-view';

type Props = {
  params: Promise<{ workspaceId: string }>;
  searchParams?: Promise<{ range?: string | string[]; tz?: string | string[] }>;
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
 *
 * Days are in the person's own time zone (#689): where Cloudflare sees
 * them, or `?tz=` when their device says otherwise (ZoneSwitch).
 */
export default async function StatsPage({ params, searchParams }: Props) {
  const { site } = await getSite((await params).workspaceId);
  const query = await searchParams;
  const wanted = [query?.range].flat()[0];
  const range: Range = isRange(wanted) ? (Number(wanted) as Range) : 30;
  const chosen = [query?.tz].flat()[0];
  const zone = await requestZone(chosen);
  const workspaceId = site.workspaceId;
  const [answer, versions] = await Promise.all([
    siteStats(site.id, range, { zone }),
    siteStore(await database(), { workspaceId }).versions(site.id),
  ]);

  // A version's day is in the same zone as the bars it's marked on.
  const shown = answer.ok ? answer.report.zone : zone;

  return (
    <>
      <main className="font-app max-w-app-content mx-auto flex w-full flex-1 flex-col gap-6 p-4 md:p-6">
        <ScreenHeader title="Stats" actions={<GuideLink guide="stats" />} />
        <StatsView
          workspaceId={workspaceId}
          handle={site.handle}
          range={range}
          answer={answer}
          zone={zone}
          chosenZone={chosen ? zone : undefined}
          published={versions.map((one) =>
            dateIn(Date.parse(one.publishedAt), shown)
          )}
        />
      </main>
    </>
  );
}
