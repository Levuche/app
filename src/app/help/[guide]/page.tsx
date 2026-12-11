import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeftIcon } from '@/components/app-icons';
import { HelpMarkdown } from '@/components/help-markdown';
import { findGuide, GUIDES } from '@/lib/help-guides';

type Props = { params: Promise<{ guide: string }> };

// Only the guides in docs/help/; any other address is "Page not found".
export const dynamicParams = false;

export function generateStaticParams() {
  return GUIDES.map((guide) => ({ guide: guide.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const guide = findGuide((await params).guide);
  return guide ? { title: guide.title, description: guide.summary } : {};
}

const link =
  'text-lv-link inline-flex min-h-11 items-center gap-1.5 self-start font-semibold underline-offset-4 hover:underline';

/** One help guide (#37), drawn from its Markdown in docs/help/. */
export default async function GuidePage({ params }: Props) {
  const guide = findGuide((await params).guide);
  if (!guide) notFound();

  return (
    <main className="font-app max-w-measure mx-auto flex w-full flex-1 flex-col gap-4 p-4 md:p-6">
      <Link href="/help" className={`${link} text-app-body`}>
        <ArrowLeftIcon size={16} />
        All guides
      </Link>
      <article
        aria-labelledby="guide-title"
        className="flex flex-col gap-4"
        data-guide={guide.slug}
      >
        <h1
          id="guide-title"
          className="font-app-display text-app-display text-lv-text m-0 font-semibold"
        >
          {guide.title}
        </h1>
        <HelpMarkdown blocks={guide.blocks} />
      </article>
      <p className="border-lv-line mt-4 mb-0 border-t pt-4">
        <Link href="/help" className={link}>
          See all guides
        </Link>
      </p>
    </main>
  );
}
