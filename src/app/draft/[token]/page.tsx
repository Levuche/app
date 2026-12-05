import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CreatorPage } from '@/components/creator-page';
import { pageBlocks, pageOverlaySheets } from '@/components/page-blocks';
import { SiteFooter } from '@/components/site-footer';
import { draftByPreviewToken } from '@/lib/db';
import { designTheme, readDesign } from '@/lib/design';
import { siteAddress } from '@/lib/handle';
import { newestPolicies } from '@/lib/policy-pins';
import { database } from '@/lib/sites';

type Props = { params: Promise<{ token: string }> };

// A private link: never indexed, never cached, and the token isn't sent on
// as a referrer when a visitor follows a link on the page.
export const metadata: Metadata = {
  title: 'Draft preview',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
};

/**
 * A site's draft at its private preview link (#21), for anyone with the
 * link, signed in or not. It shows the home page as it would go live:
 * blocks still being filled in are left out, and the foot of the page has
 * the creator's policies and Levuche's (#10). Each written policy shows at
 * its newest version, drafts included, under this link (`[slug]/page.tsx`).
 */
export default async function DraftPreview({ params }: Props) {
  const { token } = await params;
  const db = await database();
  const found = await draftByPreviewToken(db, token);
  const home = found?.draft.pages.find((page) => page.path === '');
  if (!found || !home) notFound();
  const policies = await newestPolicies(db, found.siteId);

  return (
    <>
      <p
        role="note"
        className="bg-lv-surface-2 text-lv-text text-small m-0 px-4 py-2 text-center font-semibold"
      >
        A preview of {siteAddress(found.handle)} before it&apos;s published.
      </p>
      <CreatorPage
        blocks={pageBlocks(home.blocks, undefined, { forVisitors: true })}
        overlays={pageOverlaySheets(home.blocks, { forVisitors: true })}
        frame={home.frame}
        theme={designTheme(readDesign(found.draft.theme))}
        footer={
          <SiteFooter
            legal={found.draft.legal}
            policies={policies}
            base={`/draft/${token}`}
          />
        }
      />
    </>
  );
}
