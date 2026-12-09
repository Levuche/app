import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { PageLayouts } from '@levuche/ui';
import { CreatorPage } from '@/components/creator-page';
import { pageBlocks, pageOverlaySheets } from '@/components/page-blocks';
import { SiteFooter } from '@/components/site-footer';
import { isSellingBlock } from '@/lib/blocks';
import { buttonClasses } from '@/lib/button';
import { designTheme, readDesign } from '@/lib/design';
import {
  leftOutOfShowcase,
  showcaseName,
  SHOWCASE_WORDS as WORDS,
} from '@/lib/showcase';
import { showcaseByToken } from '@/lib/showcase-store';
import { database } from '@/lib/sites';

type Props = { params: Promise<{ token: string }> };

// Read on every visit: a link ends after 24 hours (never while the showcase
// is permanent), or as soon as the page stops being a showcase.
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

/** A plain page for an ended link or a removed showcase. */
function Notice({ title, body }: { title: string; body: string }) {
  return (
    <main className="px-gutter py-page mx-auto flex max-w-xl flex-1 flex-col gap-3">
      <h1 className="text-title m-0">{title}</h1>
      <p className="m-0">{body}</p>
    </main>
  );
}

/**
 * A showcase page at one of its share links (#565): a page the Levuche team
 * made for a creator, shown to anyone with the link while it works, signed
 * in or not. A small amber "Preview only" badge floats at the bottom right
 * of every view; hovering it, or tapping it on a phone, opens who made the
 * page, that it isn't theirs or live, and Claim (#566) and Remove (#569).
 * Its summary is a <details>, so a tap or the keyboard opens the details
 * without a script; the panel shows while it's open or hovered. The
 * sections that would speak or collect for the creator are left out
 * (showcase.ts). Its own address on levuche.page shows nothing.
 */
export default async function ShowcasePage({ params }: Props) {
  const { token } = await params;
  if (token === 'removed') return <Notice {...WORDS.removed} />;
  const found = await showcaseByToken(await database(), token);
  const home = found?.draft.pages.find((page) => page.path === '');
  if (token === 'gone' || !found || !home) {
    if (token === 'gone') return <Notice {...WORDS.gone} />;
    notFound();
  }
  // A permanent showcase is an example linked from levuche.com: it says so,
  // and offers no claim or removal (owner, 9 Dec 2026).
  const words = found.permanent ? WORDS.permanent : WORDS;
  const blocks = home.blocks.filter(
    (block) => !leftOutOfShowcase(block.type) && !isSellingBlock(block.type)
  );

  return (
    <>
      <CreatorPage
        blocks={pageBlocks(blocks, undefined, { forVisitors: true })}
        overlays={pageOverlaySheets(blocks, { forVisitors: true })}
        frame={home.frame}
        // Where each section sits on each screen, as on the live page.
        layouts={home.layouts as PageLayouts}
        theme={designTheme(readDesign(found.draft.theme))}
        footer={
          <>
            <SiteFooter legal={found.draft.legal} />
            {/* Room under the footer, so the badge never covers it. */}
            <div aria-hidden className="h-20" />
          </>
        }
      />
      <div
        data-showcase-banner
        className="group fixed right-3 bottom-3 z-50 flex max-w-[calc(100vw-1.5rem)] flex-col items-end sm:right-5 sm:bottom-5"
      >
        <div
          id="showcase-details"
          data-showcase-details
          className="bg-lv-card text-lv-text border-lv-accent text-small mb-2 hidden w-80 max-w-[calc(100vw-1.5rem)] flex-col gap-3 rounded-2xl border-2 p-4 shadow-xl group-hover:flex group-has-[details[open]]:flex"
        >
          <p className="m-0 font-semibold">
            {words.madeFor(showcaseName(found.account))}
          </p>
          <p className="m-0">{words.notRunBy}</p>
          {found.permanent ? (
            // Anyone may start their own page as a copy of an example.
            <a
              href={`/new?showcase=${token}`}
              data-showcase-copy
              className={buttonClasses('primary')}
            >
              {WORDS.permanent.copy}
            </a>
          ) : (
            <>
              <form
                action="/api/showcase/claim"
                method="post"
                className="flex flex-col gap-2"
              >
                <input type="hidden" name="token" value={token} />
                <span>{WORDS.claimAsk}</span>
                <button type="submit" className={buttonClasses('primary')}>
                  {WORDS.claim}
                </button>
              </form>
              <form
                action="/api/showcase/remove"
                method="post"
                className="flex flex-wrap items-center gap-x-2"
              >
                <input type="hidden" name="token" value={token} />
                <span>{WORDS.removeAsk}</span>
                <button
                  type="submit"
                  className="text-lv-link cursor-pointer font-semibold underline underline-offset-4"
                >
                  {WORDS.remove}
                </button>
              </form>
            </>
          )}
        </div>
        <details>
          <summary
            aria-controls="showcase-details"
            className="bg-lv-accent text-lv-on-accent ring-lv-on-accent/20 focus-visible:outline-lv-focus flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full px-4 text-sm font-bold shadow-lg ring-2 focus-visible:outline-2 focus-visible:outline-offset-2 [&::-webkit-details-marker]:hidden"
          >
            <span
              aria-hidden
              className="border-lv-on-accent grid size-5 place-items-center rounded-full border-2 text-xs leading-none"
            >
              i
            </span>
            {words.badge}
          </summary>
        </details>
      </div>
    </>
  );
}
