import { TrackOnce } from '@/components/track-outcome';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { GuideLink } from '@/components/guide-link';
import { buttonClasses } from '@/lib/button';
import { siteStore } from '@/lib/db';
import { readDesign } from '@/lib/design';
import { database, getSite, SITE_EDIT } from '@/lib/sites';
import { BrandScreen } from './brand-screen';

type Props = {
  params: Promise<{ workspaceId: string }>;
  /** ?start=1: the first run's second step, right after making the page (#18). */
  searchParams: Promise<{ start?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `Brand for ${site.name}` };
}

/**
 * The Brand tab (#3): the page's logo, look, colours, font and background
 * in one place, with the same controls as the editor's Design tab and a
 * small look at the page. Changes save to the draft and go live with the
 * next publish (#21), as the editor's do.
 *
 * A new page opens here first (#18), with ?start=1: the same screen, asking
 * them to make it look like theirs, with a way on to the editor. Nothing has
 * to be picked; the starting look stands until they change it.
 */
export default async function BrandPage({ params, searchParams }: Props) {
  const { workspaceId } = await params;
  const start = (await searchParams).start === '1';
  const { site, can, ownerName } = await getSite(workspaceId);
  const store = siteStore(await database(), { workspaceId });
  const home = (await store.pages(site.id)).find((page) => page.isHome);
  if (!home) notFound();
  const [blocks, theme] = await Promise.all([
    store.blocks(home.id),
    store.theme(site.id),
  ]);

  return (
    <>
      {start ? (
        <TrackOnce name="site_created" trackKey={`${workspaceId}:created`} />
      ) : null}
      <main className="font-app max-w-app-content mx-auto flex w-full flex-1 flex-col gap-6 p-4 md:p-6">
        {start ? (
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex max-w-xl flex-col gap-2">
              <p
                data-first-run-step
                className="text-lv-text-2 text-app-small m-0"
              >
                Step 2 of 2
              </p>
              <h1 className="font-app-display text-app-title text-lv-text m-0 font-semibold">
                Make it look like yours
              </h1>
              <p className="text-lv-text-2 m-0">
                Pick a look, colours and a background. You can change them any
                time on the Brand tab.
              </p>
            </div>
            <Link
              href={`/sites/${workspaceId}/edit`}
              className={buttonClasses('primary')}
            >
              Next: fill in your page
            </Link>
          </div>
        ) : (
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h1 className="font-app-display text-app-title text-lv-text m-0 font-semibold">
              Brand
            </h1>
            <GuideLink guide="brand" />
          </div>
        )}
        <BrandScreen
          workspaceId={workspaceId}
          pageId={home.id}
          name={site.name}
          logo={site.image || undefined}
          initialFrame={home.frame}
          initialDesign={readDesign(theme)}
          blocks={blocks}
          readOnly={!can(SITE_EDIT)}
          ownerName={ownerName}
        />
      </main>
    </>
  );
}
