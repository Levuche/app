import { isSafeHref, type PageLayouts } from '@levuche/ui';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CreatorPage } from '@/components/creator-page';
import { pageBlocks, pageOverlaySheets } from '@/components/page-blocks';
import { PolicyView } from '@/components/policy-view';
import { SiteFooter } from '@/components/site-footer';
import { sellsHere } from '@/lib/blocks';
import { siteStore } from '@/lib/db';
import { designTheme, readDesign } from '@/lib/design';
import { siteAddress } from '@/lib/handle';
import { legalLinks } from '@/lib/legal';
import { withOwnBase } from '@/lib/own-links';
import { pageTheme } from '@/lib/page-fonts';
import { wordsForPage } from '@/lib/page-words';
import { readShown, viewFramePath } from '@/lib/page-view';
import {
  formPrivacyLink,
  newestPolicies,
  pinnedPolicies,
  privacyPolicyLink,
} from '@/lib/policy-pins';
import { previewSales, withConfirmedTiers } from '@/lib/selling/buy';
import { publicSnapshot } from '@/lib/selling/members-only';
import { sellingRecords } from '@/lib/selling/records';
import { siteName } from '@/lib/sharing';
import { siteMenu, untitled } from '@/lib/site-menu';
import { site as levuche } from '@/lib/site';
import { database, getSite } from '@/lib/sites';
import { pagePictureSizes } from '@/lib/sized-pictures';
import { ScrollTogether } from '../../../scroll-together';

type Props = {
  params: Promise<{ workspaceId: string; shown: string; path?: string[] }>;
};

// Never indexed or kept (src/lib/private-paths.ts sends the same headers).
export const metadata: Metadata = {
  title: 'Preview',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
};

/**
 * The page the Preview screen shows (src/lib/page-view.ts), in its
 * sandboxed frame: the draft, the live version or a kept earlier one, as
 * visitors would see it, for anyone on the page's team (membership, as
 * Settings' Earlier versions). A version draws with the policies and
 * prices it went out with, as it would if it went live again; the draft
 * with the newest of each policy and the live version's prices, as on
 * Publish. Nothing in it sends: no form posts, a buy button goes nowhere.
 */
export default async function ViewFrame({ params }: Props) {
  const { workspaceId, shown: asked, path = [] } = await params;
  const shown = readShown(asked);
  if (shown === null || path.length > 2) notFound();
  const { site } = await getSite(workspaceId);
  const db = await database();
  const found = await siteStore(db, { workspaceId }).shown(site.id, shown);
  if (found?.kind !== 'shown') notFound();
  const { version } = found;
  // As visitors see it: a section for members only never shows here (#383).
  const snapshot = publicSnapshot(found.snapshot);
  const at = path.map(decodeURIComponent).join('/');
  const base = viewFramePath(workspaceId, shown);
  const policies =
    version === null
      ? await newestPolicies(db, site.id)
      : await pinnedPolicies(db, site.id, version);
  const page = snapshot.pages.find((one) => one.path === at);
  const design = readDesign(snapshot.theme);
  const words = await wordsForPage(design);
  const menu = siteMenu(snapshot.pages, {
    base,
    at,
    handle: site.handle,
  });

  if (!page) {
    const policy = at && policies.find((one) => one.slug === at);
    if (!policy) notFound();
    return (
      <>
        <ScrollTogether />
        <PolicyView
          policy={policy}
          theme={designTheme(design)}
          words={words}
          pageName={siteName(snapshot.pages, siteAddress(site.handle))}
          home={base}
          menu={menu}
          footer={
            <SiteFooter
              legal={snapshot.legal}
              policies={policies}
              base={base}
              madeWith={site.showBadge}
            />
          }
        />
      </>
    );
  }

  // A version's selling sections at the prices it went out with; the
  // draft's at the live version's, the rest "Not on sale yet", as on
  // Publish (#1280). Read only for a page that has one.
  const pricedBy = version ?? site.liveVersion;
  const sells = page.blocks.some((block) => sellsHere(block));
  const sales =
    sells && pricedBy !== null
      ? previewSales(
          await sellingRecords(db, workspaceId)
            .pinnedSales(site.id, pricedBy)
            .catch(() => []),
          viewFramePath(workspaceId, shown, path.join('/'))
        )
      : {};
  // Each uploaded picture's size and smaller copies, as live (#1202).
  const pictures = await pagePictureSizes(db, page.blocks);
  // A membership keeps no price of its own in the draft, so one that isn't
  // live yet shows the tiers its last press confirmed (#346).
  const drawn =
    sells && version === null
      ? withConfirmedTiers(
          page.blocks,
          await sellingRecords(db, workspaceId)
            .saleConfirmations(site.id)
            .catch(() => [])
        )
      : page.blocks;
  // A link to one of the site's own pages opens it in this frame.
  const blocks = withOwnBase(drawn, base);
  const privacy = formPrivacyLink(
    privacyPolicyLink(policies, legalLinks(snapshot.legal, isSafeHref), base),
    levuche.websiteUrl
  );
  const drawing = {
    forVisitors: true,
    sales,
    privacy,
    pictures,
    // The draft draws every selling section, as Publish's look at it does.
    preview: version === null,
  };

  return (
    <>
      <ScrollTogether />
      <CreatorPage
        blocks={pageBlocks(blocks, undefined, {
          ...drawing,
          title: untitled(page),
        })}
        overlays={pageOverlaySheets(blocks, drawing)}
        frame={page.frame}
        // The creator's own arrangement on each screen, as live.
        layouts={page.layouts as PageLayouts}
        theme={pageTheme(design, page.blocks)}
        words={words}
        menu={menu}
        title={untitled(page)}
        footer={
          <SiteFooter
            legal={snapshot.legal}
            policies={policies}
            base={base}
            madeWith={site.showBadge}
          />
        }
      />
    </>
  );
}
