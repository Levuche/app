import type { Metadata } from 'next';
import { GuideLink } from '@/components/guide-link';
import { requireUser } from '@/lib/buildbase';
import { exampleFrom } from '@/lib/example-start';
import { isHandle } from '@/lib/handle';
import { inspiredSource, inspiredStartFrom, likeFrom } from '@/lib/inspired';
import { copyableShowcase } from '@/lib/showcase-copy';
import { database } from '@/lib/sites';
import { ExampleChoice } from './example-choice';
import { ExamplePicker } from './example-picker';
import { InspiredChoice } from './inspired-choice';
import { NewSiteForm } from './new-site-form';
import { ShowcaseChoice } from './showcase-choice';

export const metadata: Metadata = { title: 'New page' };

interface Props {
  /**
   * ?handle=, from "Make it yours" on a free levuche.page address, and
   * ?example=<category>/<slug>, from an example page on levuche.com (#171),
   * and ?like=<handle> (with ?name=), from a live page's "Get your own
   * page" badge and the public "Inspired by" screen (#8), and
   * ?showcase=<token>, from a permanent showcase's "Make a page like this"
   * (an exact copy of it).
   */
  searchParams: Promise<{
    handle?: string | string[];
    example?: string | string[];
    like?: string | string[];
    name?: string | string[];
    look?: string | string[];
    showcase?: string | string[];
  }>;
}

export default async function NewSite({ searchParams }: Props) {
  await requireUser();
  const {
    handle: asked,
    example: picked,
    like,
    name,
    look,
    showcase: copied,
  } = await searchParams;
  const wanted = (typeof asked === 'string' ? asked : '').trim().toLowerCase();
  const example = exampleFrom(picked);
  const db = await database();
  const showcase = example ? null : await copyableShowcase(db, copied);
  // A page's look, only when there's no example, and only a live page.
  const liked = example || showcase ? undefined : likeFrom(like);
  const source = liked ? await inspiredSource(db, liked) : null;
  const typedName =
    typeof name === 'string' ? name.trim().slice(0, 60) : undefined;

  return (
    <main className="font-app mx-auto grid w-full max-w-[66rem] flex-1 content-start items-start gap-6 p-4 md:p-6 lg:grid-cols-2">
      <div className="flex flex-col gap-2 lg:col-span-2">
        <p data-first-run-step className="text-lv-text-2 text-app-small m-0">
          Step 1 of 2
        </p>
        <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold">
          Make a page
        </h1>
        <p className="text-lv-text-2 m-0">
          Give it a name, pick its address and choose how it starts. You can
          change any of it later.
        </p>
      </div>
      {/* The form in a card, the examples in a card beside it (#913). */}
      <div className="sm:bg-lv-surface sm:border-lv-line sm:rounded-app-lg flex min-w-0 flex-col gap-6 sm:border sm:p-5">
        {example && <ExampleChoice example={example} />}
        {source && <InspiredChoice source={source} />}
        {showcase && typeof copied === 'string' && (
          <ShowcaseChoice showcase={showcase} token={copied} />
        )}
        <NewSiteForm
          handle={isHandle(wanted) ? wanted : ''}
          name={typedName}
          like={source?.handle}
          likeStart={inspiredStartFrom(look)}
          example={example ? `${example.category}/${example.slug}` : undefined}
          exampleCategory={example?.category}
          showcase={showcase && typeof copied === 'string' ? copied : undefined}
        />
      </div>
      {example || source || showcase ? null : (
        <div className="sm:bg-lv-surface sm:border-lv-line sm:rounded-app-lg min-w-0 sm:border sm:p-5">
          <ExamplePicker handle={isHandle(wanted) ? wanted : undefined} />
        </div>
      )}
      <GuideLink guide="sites" className="-ms-4 self-start lg:col-span-2" />
    </main>
  );
}
