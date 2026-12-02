import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { GuideLink } from '@/components/guide-link';
import { SiteTabs } from '@/components/site-tabs';
import { siteStore } from '@/lib/db';
import { readDesign } from '@/lib/design';
import { database, getSite, SITE_EDIT } from '@/lib/sites';
import { BrandScreen } from './brand-screen';

type Props = { params: Promise<{ workspaceId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `Brand for ${site.name}` };
}

/**
 * The Brand tab (#3): the page's logo, look, colours, font and background
 * in one place, with the same controls as the editor's Design tab and a
 * small look at the page. Changes save to the draft and go live with the
 * next publish (#21), as the editor's do.
 */
export default async function BrandPage({ params }: Props) {
  const { workspaceId } = await params;
  const { site, can } = await getSite(workspaceId);
  const store = siteStore(await database(), { workspaceId });
  const home = (await store.pages(site.id)).find((page) => page.isHome);
  if (!home) notFound();
  const [blocks, theme] = await Promise.all([
    store.blocks(home.id),
    store.theme(site.id),
  ]);

  return (
    <>
      <SiteTabs workspaceId={workspaceId} current="brand" />
      <main className="px-gutter max-w-layout py-page mx-auto flex w-full flex-1 flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h1 className="text-title m-0">Brand</h1>
          <GuideLink guide="editing" />
        </div>
        <BrandScreen
          workspaceId={workspaceId}
          pageId={home.id}
          name={site.name}
          logo={site.image || undefined}
          initialFrame={home.frame}
          initialDesign={readDesign(theme)}
          blocks={blocks}
          readOnly={!can(SITE_EDIT)}
        />
      </main>
    </>
  );
}
