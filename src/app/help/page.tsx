import type { Metadata } from 'next';
import { HelpSearch } from '@/components/help-search';
import { MAX_QUERY } from '@/lib/help';
import { GUIDE_ENTRIES } from '@/lib/help-guides';
import { STATUS_URL } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Help',
  description: 'Short guides to everything you can do in Levuche.',
};

type Props = { searchParams: Promise<{ q?: string | string[] }> };

/**
 * Help (#37): every guide in docs/help/, with a search box. `?q=` is what
 * the box sends without JavaScript, so the list is narrowed on the server
 * the same way it is in the browser.
 */
export default async function HelpPage({ searchParams }: Props) {
  const { q } = await searchParams;
  const query = (typeof q === 'string' ? q : '').slice(0, MAX_QUERY);

  return (
    <main className="font-app max-w-measure mx-auto flex w-full flex-1 flex-col gap-5 p-4 md:p-6">
      <div className="flex flex-col gap-1">
        <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold">
          Help
        </h1>
        <p className="text-lv-text-2 m-0">
          Short guides to everything you can do in Levuche: the steps, and what
          to do if something goes wrong.
        </p>
        <p className="text-lv-text-2 m-0">
          Something not loading? See if Levuche is up on{' '}
          <a
            href={STATUS_URL}
            className="text-lv-link underline underline-offset-4"
          >
            the status page
          </a>
          .
        </p>
      </div>
      {/* A new address (the header's Help link) starts the search afresh. */}
      <HelpSearch key={query} guides={GUIDE_ENTRIES} initialQuery={query} />
    </main>
  );
}
