import {
  cn,
  CreatorTheme,
  SiteGrid,
  SitePage,
  type GridRows,
  type PageLayouts,
  type PageWordsInput,
  type SiteGridBlock,
  type SiteTheme,
} from '@levuche/ui';
import type { ReactNode } from 'react';
import { BackToTop } from '@/components/back-to-top';
import { SiteMenu, SiteMenuSheet, SkipLink } from '@/components/site-menu';
import type { SiteMenuContent, SiteMenuStyle } from '@/lib/site-menu';
import {
  besideLayouts,
  isSideBlock,
  staysInView,
  type PageFrame,
} from '@/lib/page-layout';

/**
 * A section as the page draws it: the grid's block, with the section's own
 * custom style (C19) when it has one that ui draws as written.
 */
export type PageBlock = SiteGridBlock & {
  customCss?: string;
  /** Its heading is the page's name, drawn as the page's one h1. */
  namesPage?: boolean;
};

/** The id of a creator page's <main>, where "Back to top" takes the visitor. */
export const PAGE_TOP_ID = 'top';

/**
 * A creator's page: their blocks, in their theme, in the frame they picked.
 *
 * - beside: the 10-column grid from @levuche/ui. On a tablet and a desktop
 *   the profile column sits on the left and stays in view; on a phone
 *   everything stacks. `layouts` are the creator's own arrangements, where
 *   they saved any.
 * - column: one centred column on every screen, in the order of `blocks`.
 *
 * Either way, screen readers and the Tab key follow the order of `blocks`,
 * and a "Back to top" button shows up once the visitor has scrolled.
 * `footer` (SiteFooter) goes under the page, as wide as its frame.
 * The theme's custom style and each section's (C19) go in the page's own
 * stylesheet, each scoped to the page or its section.
 */
export function CreatorPage({
  blocks,
  frame,
  theme,
  words,
  layouts,
  preview = false,
  footer,
  badge,
  overlays,
  menu,
  title,
}: {
  blocks: PageBlock[];
  frame: PageFrame;
  /** designTheme's answer: ui's theme, `rows` for the grid, and the menu's look. */
  theme?: SiteTheme & { rows?: 'even'; menu?: SiteMenuStyle };
  /**
   * The words sections write themselves, in the page's language (#1335):
   * wordsForPage on a server, usePageLanguageWords in the browser. Left
   * out, they're English.
   */
  words?: PageWordsInput;
  layouts?: PageLayouts;
  /**
   * Drawn inside the editor: the page is a part of the editor's own page,
   * so it isn't the <main> and has no "Back to top".
   */
  preview?: boolean;
  /** The foot of the page, in the creator's theme: SiteFooter. */
  footer?: ReactNode;
  /**
   * The floating "Get your own page" badge (PageBadge), on live pages only.
   * It goes in the footer's counted part, so its presses are counted with
   * the footer's links, and leaves room under the footer so it never covers
   * the last line.
   */
  badge?: ReactNode;
  /**
   * The sheets and pop-ups the page's links open (pageOverlaySheets), in the
   * creator's theme so they take its colours.
   */
  overlays?: ReactNode;
  /** The menu between the site's pages (siteMenu), when it has several. */
  menu?: SiteMenuContent | null;
  /**
   * The page's name, as its one h1 for screen readers and search engines,
   * where it has no profile to be it (#287): a page beside Home. Left out
   * when a section says the same name as the h1 already (`namesPage`), so
   * nobody hears it twice.
   */
  title?: string | null;
}) {
  const look = theme?.menu ?? 'shelf';
  const name = blocks.some((block) => block.namesPage) ? null : title;
  const toTop = preview ? null : <BackToTop targetId={PAGE_TOP_ID} />;
  // The menu and name go in beside these without a place of their own, so a
  // page with neither keeps the ids React numbers by place, and its HTML.
  const sections =
    frame === 'column' ? (
      <OneColumn blocks={blocks} preview={preview} />
    ) : (
      <BesideGrid
        blocks={blocks}
        layouts={layouts}
        preview={preview}
        rows={theme?.rows === 'even' ? 'even' : 'auto'}
      />
    );
  return (
    <CreatorTheme
      theme={theme}
      words={words}
      sectionCss={blocks.map((block) => block.customCss)}
      className={cn(
        'min-h-dvh px-4 py-6 sm:px-6 sm:py-10',
        // Room for the menu. Shelf: its bar at the bottom of a phone, and on
        // top of a bigger screen, where a profile that stays in view starts
        // under it. Big index: the same bar on top, at every width. Side:
        // its column at the start of a computer's screen.
        menu && look !== 'side' && 'sm:[&_[data-grid-block]]:top-26',
        menu && look === 'shelf' && 'max-sm:pb-24',
        menu && look === 'side' && 'relative lg:ps-66'
      )}
    >
      {menu || title ? (
        <>
          {menu && !preview ? <SkipLink to={PAGE_TOP_ID} /> : null}
          {menu ? <SiteMenu {...menu} look={look} /> : null}
          {name ? <h1 className="sr-only">{name}</h1> : null}
          {sections}
        </>
      ) : (
        sections
      )}
      {footer ? (
        <div
          // The sites Worker counts each footer link's press under this
          // (#457, sites/src/pings.ts).
          data-page-footer=""
          // As wide as the page above it, its own width (C18) included.
          className={`mx-auto mt-10 w-full ${frame === 'column' ? 'max-w-site' : 'max-w-[var(--site-page-width,72rem)]'}`}
        >
          {footer}
        </div>
      ) : null}
      {badge ? (
        <div
          data-page-footer=""
          className={cn(
            'h-14 sm:h-12',
            menu && look === 'shelf' && 'max-sm:*:bottom-22'
          )}
        >
          {badge}
        </div>
      ) : null}
      {overlays}
      {menu ? (
        <>
          <SiteMenuSheet {...menu} look={look} />
          <div
            className={cn('contents', look === 'shelf' && 'max-sm:*:bottom-22')}
          >
            {toTop}
          </div>
        </>
      ) : (
        toTop
      )}
    </CreatorTheme>
  );
}

function OneColumn({
  blocks,
  preview,
}: {
  blocks: PageBlock[];
  preview: boolean;
}) {
  return (
    <SitePage
      {...(preview
        ? { as: 'div' as const }
        : { as: 'main' as const, id: PAGE_TOP_ID, tabIndex: -1 })}
      data-frame="column"
    >
      {blocks.map((block) => (
        <div
          key={block.id}
          data-page-block={block.id}
          className="flex min-w-0 flex-col"
        >
          {block.children}
        </div>
      ))}
    </SitePage>
  );
}

function BesideGrid({
  blocks,
  layouts,
  preview,
  rows,
}: {
  blocks: PageBlock[];
  layouts?: PageLayouts;
  preview: boolean;
  /** Even rows, for a page of tiles (the design's `rows`). */
  rows: GridRows;
}) {
  // The side column (the profile) stays in view on a tablet and a desktop.
  const specs = blocks.map(({ id, kind, side, size }) => ({
    i: id,
    kind,
    side,
    size,
  }));
  const shown = besideLayouts(specs, layouts);
  // Only in a column at the side with no section under it: a profile
  // arranged across the top, or over tiles, scrolls with the page (#534,
  // #637).
  const side = new Set(blocks.filter(isSideBlock).map((block) => block.id));
  const placed = blocks.map((block) => ({
    ...block,
    sticky:
      block.sticky ??
      (isSideBlock(block) && staysInView(block.id, shown, side)),
  }));
  return (
    <SiteGrid
      {...(preview
        ? { as: 'div' as const }
        : { as: 'main' as const, id: PAGE_TOP_ID, tabIndex: -1 })}
      data-frame="beside"
      rows={rows}
      blocks={placed}
      layouts={shown}
    />
  );
}
