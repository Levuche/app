import {
  isSafeHref,
  type PageLayouts,
  stateChange,
  STATE_QUERY,
} from '@levuche/ui';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CreatorPage } from '@/components/creator-page';
import { pageBlocks, pageOverlaySheets } from '@/components/page-blocks';
import { SiteFooter } from '@/components/site-footer';
import { draftByPreviewToken } from '@/lib/db';
import { readDesign } from '@/lib/design';
import { pageTheme } from '@/lib/page-fonts';
import { wordsForPage } from '@/lib/page-words';
import { siteAddress } from '@/lib/handle';
import { legalLinks } from '@/lib/legal';
import {
  formPrivacyLink,
  newestPolicies,
  privacyPolicyLink,
} from '@/lib/policy-pins';
import { site } from '@/lib/site';
import { database } from '@/lib/sites';
import { publicSnapshot } from '@/lib/selling/members-only';
import { pagePictureSizes } from '@/lib/sized-pictures';

type Props = {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * The page states to show this preview in (C14), from its own address: a
 * link to `?state=name` on the page opens the preview in that state. Kept
 * nowhere, so a fresh look at the link shows the page as a new visitor
 * sees it.
 */
function previewStates(
  query: Record<string, string | string[] | undefined>
): string[] {
  const value = query[STATE_QUERY];
  const params = new URLSearchParams();
  for (const one of [value ?? []].flat()) params.append(STATE_QUERY, one);
  return stateChange(params)?.on ?? [];
}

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
export default async function DraftPreview({ params, searchParams }: Props) {
  const { token } = await params;
  const states = previewStates(await searchParams);
  const db = await database();
  const found = await draftByPreviewToken(db, token);
  // Anyone may have the link: no section for members (#383).
  const home =
    found && publicSnapshot(found.draft).pages.find((page) => page.path === '');
  if (!found || !home) notFound();
  const [policies, pictures] = await Promise.all([
    newestPolicies(db, found.siteId),
    // Each uploaded picture's size and smaller copies, as live (#1202).
    pagePictureSizes(db, home.blocks),
  ]);
  // The creator's Privacy policy, under each form and sign-up (#10), or
  // Levuche's when they have none (#662).
  const privacy = formPrivacyLink(
    privacyPolicyLink(
      policies,
      legalLinks(found.draft.legal, isSafeHref),
      `/draft/${token}`
    ),
    site.websiteUrl
  );

  const theme = pageTheme(readDesign(found.draft.theme), home.blocks);
  const words = await wordsForPage(theme);

  return (
    <>
      <p
        role="note"
        className="bg-lv-surface-2 text-lv-text text-app-small m-0 px-4 py-2 text-center font-semibold"
      >
        A preview of {siteAddress(found.handle)} before it&apos;s published.
      </p>
      <CreatorPage
        blocks={pageBlocks(home.blocks, undefined, {
          forVisitors: true,
          states,
          privacy,
          pictures,
        })}
        overlays={pageOverlaySheets(home.blocks, {
          forVisitors: true,
          states,
          privacy,
          pictures,
        })}
        frame={home.frame}
        // The creator's own arrangement on each screen, as live.
        layouts={home.layouts as PageLayouts}
        theme={theme}
        words={words}
        footer={
          <SiteFooter
            legal={found.draft.legal}
            policies={policies}
            base={`/draft/${token}`}
            madeWith={found.showBadge}
          />
        }
      />
    </>
  );
}
