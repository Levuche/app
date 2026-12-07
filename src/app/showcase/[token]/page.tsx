import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CreatorPage } from '@/components/creator-page';
import { pageBlocks, pageOverlaySheets } from '@/components/page-blocks';
import { SiteFooter } from '@/components/site-footer';
import { isSellingBlock } from '@/lib/blocks';
import { designTheme, readDesign } from '@/lib/design';
import {
  leftOutOfShowcase,
  showcaseName,
  SHOWCASE_WORDS as WORDS,
} from '@/lib/showcase';
import { showcaseByToken } from '@/lib/showcase-store';
import { database } from '@/lib/sites';

type Props = { params: Promise<{ token: string }> };

// Read on every visit: a link ends after 24 hours, or as soon as the page
// stops being a showcase.
export const dynamic = 'force-dynamic';

// A private link about someone who hasn't said yes: never indexed, archived
// or cached, and the token isn't sent on as a referrer when a visitor
// follows a link on the page. The headers say the same (next.config.ts).
// The title names nobody, so a link preview in a chat says nothing about
// the creator either. No tags, cookie banner or error tracking load here
// (src/lib/private-paths.ts).
export const metadata: Metadata = {
  title: WORDS.title,
  description: null,
  robots: {
    index: false,
    follow: false,
    nocache: true,
    noarchive: true,
    nosnippet: true,
    noimageindex: true,
    googleBot: { index: false, follow: false, noimageindex: true },
  },
  referrer: 'no-referrer',
};

/**
 * A showcase page at one of its share links (#565): a page the Levuche team
 * made for a creator, shown to anyone with the link while it works, signed
 * in or not. Every view carries the "Preview only" banner, and the sections
 * that would speak or collect for the creator are left out (showcase.ts).
 * Its own address on levuche.page shows nothing: it can't be published.
 */
export default async function ShowcasePage({ params }: Props) {
  const { token } = await params;
  const found = await showcaseByToken(await database(), token);
  const home = found?.draft.pages.find((page) => page.path === '');
  if (!found || !home) notFound();
  const blocks = home.blocks.filter(
    (block) => !leftOutOfShowcase(block.type) && !isSellingBlock(block.type)
  );

  return (
    <>
      <div
        role="note"
        aria-label={WORDS.badge}
        data-showcase-banner
        className="bg-lv-surface-2 text-lv-text text-small sticky top-0 z-50 m-0 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-2 text-center"
      >
        <strong className="bg-lv-text text-lv-bg rounded-full px-2 py-0.5 text-xs font-bold tracking-wide uppercase">
          {WORDS.badge}
        </strong>
        <span className="font-semibold">
          {WORDS.madeFor(showcaseName(found.account))}
        </span>
        <span>{WORDS.notRunBy}</span>
        <span>{WORDS.claim}</span>
      </div>
      <CreatorPage
        blocks={pageBlocks(blocks, undefined, { forVisitors: true })}
        overlays={pageOverlaySheets(blocks, { forVisitors: true })}
        frame={home.frame}
        theme={designTheme(readDesign(found.draft.theme))}
        footer={<SiteFooter legal={found.draft.legal} />}
      />
    </>
  );
}
