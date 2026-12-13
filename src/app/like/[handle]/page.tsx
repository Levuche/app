import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { InspiredPreview } from '@/components/inspired-preview';
import { LevucheLogo } from '@/components/levuche-logo';
import { getUser } from '@/lib/buildbase';
import { siteAddress } from '@/lib/handle';
import { inspiredSource, likeFrom, newPageAddress } from '@/lib/inspired';
import { database } from '@/lib/sites';
import { InspiredStart } from './inspired-start';

type Props = {
  params: Promise<{ handle: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// Read on every visit: the page can go offline or change its look.
export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const like = likeFrom((await params).handle);
  return {
    title: like ? `Inspired by @${like}` : 'Make your own page',
    // A step on the way to signing up, not a page for search engines.
    robots: { index: false, follow: false },
  };
}

const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';

/** The query as the address had it, for carrying its tags on. */
function queryOf(all: Record<string, string | string[] | undefined>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(all))
    if (typeof value === 'string') query.set(key, value);
  return `?${query}`;
}

/**
 * The public "Inspired by @handle" screen (#8). A visitor who pressed a live
 * page's "Get your own page" badge, and isn't signed in, lands here (a
 * rewrite of /new?like=<handle> in next.config.ts): that page's name and
 * how it looks on a phone, and a way to start their own page with the same
 * colours, fonts and style. It shows only what the live page shows anyone.
 * Someone signed in goes straight on to Make a page.
 */
export default async function Inspired({ params, searchParams }: Props) {
  const asked = (await params).handle;
  const query = await searchParams;
  const like = likeFrom(asked);
  const typed = typeof query.name === 'string' ? query.name : '';

  if (await getUser())
    redirect(
      newPageAddress(queryOf(query), {
        like,
        name: typed,
        fresh: query.look === 'fresh',
      })
    );

  const source = like ? await inspiredSource(await database(), like) : null;

  return (
    <main className="font-app mx-auto flex w-full max-w-5xl flex-1 flex-col items-center gap-6 p-4 md:flex-row md:items-start md:justify-center md:gap-10 md:p-6">
      {/* On a phone the logo, then the page it's like, then the form, as
          in the design (#949); side by side from 768 px. */}
      <div className="w-full md:hidden">
        <LevucheLogo />
      </div>
      <div className="max-w-form flex w-full flex-col gap-5 max-md:order-2">
        <div className="max-md:hidden">
          <LevucheLogo />
        </div>
        {source ? (
          <>
            <p className="m-0">
              <a
                href={`https://${siteAddress(source.handle)}`}
                data-inspired-by
                className="bg-lv-accent-soft text-lv-on-accent-soft text-app-small inline-flex min-h-9 items-center gap-2 rounded-full px-3 font-semibold no-underline hover:underline"
              >
                Inspired by @{source.handle}
              </a>
            </p>
            <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold">
              Make a page like {source.name}&apos;s
            </h1>
            <p className="text-lv-text-2 m-0">
              Start with the same colours, fonts and style, then make it yours.
              Your words, photos and links are your own: nothing of{' '}
              {source.name}&apos;s comes across.
            </p>
          </>
        ) : (
          <>
            <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold">
              Make your own page
            </h1>
            <p className="text-lv-text-2 m-0">
              {like
                ? `There's no live page at ${siteAddress(like)} right now, but you can still make your own.`
                : 'One page for everything you share.'}
            </p>
          </>
        )}
        <InspiredStart like={source ? source.handle : null} name={typed} />
        {source && (
          <p className="text-lv-text-2 text-app-small m-0">
            Made with Levuche by{' '}
            <a href={`https://${siteAddress(source.handle)}`} className={link}>
              @{source.handle}
            </a>
          </p>
        )}
      </div>
      {source && (
        <div className="flex flex-col items-center gap-2 max-md:order-1 max-md:[--preview-h:384px]">
          <InspiredPreview source={source} width={280} height={560} />
          <p className="text-lv-text-2 text-app-small m-0">
            {siteAddress(source.handle)} on a phone
          </p>
        </div>
      )}
    </main>
  );
}
