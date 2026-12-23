import { usePageLocale } from '@levuche/ui';
import { levucheLink } from '@/lib/sharing';
import { visitorWords } from '@/lib/visitor-words';

/**
 * The floating "Get your own page" badge (#8): a small navy pill in the
 * bottom-left corner of a live creator page, with Levuche's bag in amber,
 * that takes visitors to making a page of their own, in a new tab so the
 * creator's page stays open behind it (8 Dec 2026). Plain HTML and CSS, so
 * it shows on levuche.page with no script; "Back to top" sits in the other
 * corner. Its link is tagged `badge` (levucheLink), and the sites Worker
 * counts its presses with the footer's (CreatorPage puts it in the
 * footer's counted part). Not drawn in the app's previews or on showcase
 * pages, and a page holding the no-badge add-on can switch it off. Once
 * the visitor scrolls, its words fold away and only the bag stays, where
 * the browser can tie that to scrolling with no script (#638); the words
 * come back on hover and focus, and a screen reader always reads them.
 */
/**
 * Where the badge goes: making a page in the app, saying which page the
 * visitor came from (`like`, its public handle), so sign-up can offer to
 * start from that page's look, and tagged `badge` with the handle. With
 * `ref`, the page owner's affiliate code (`sites.badge_ref`), it carries
 * `ref=<code>` too, so a page made through it is credited to the owner;
 * the app keeps it with Buildbase's captureReferral, signed in or not.
 */
export const badgeHref = (app: string, handle: string, ref?: string | null) =>
  levucheLink(
    `${app}/new?like=${encodeURIComponent(handle)}`,
    'badge',
    handle,
    ref
  );

/**
 * Where a permanent showcase's "Example page" badge goes (owner, 9 Dec
 * 2026): making a page as an exact copy of it, at once (#1110).
 */
export const exampleHref = (app: string, handle: string) =>
  levucheLink(
    `${app}/new?showcase=${encodeURIComponent(handle)}&quick=1`,
    'badge',
    handle
  );

export function PageBadge({
  app,
  handle,
  example = false,
  affiliate,
}: {
  app: string;
  handle: string;
  /** A permanent showcase: "Example page · Make one like it", a copy. */
  example?: boolean;
  /** The page owner's affiliate code, for the plain badge only. */
  affiliate?: string | null;
}) {
  const words = visitorWords(usePageLocale());
  return (
    <a
      href={
        example ? exampleHref(app, handle) : badgeHref(app, handle, affiliate)
      }
      data-example-badge={example ? '' : undefined}
      target="_blank"
      rel="noopener"
      data-page-badge=""
      className="bg-lv-brand text-lv-on-brand fixed start-4 bottom-4 z-20 inline-flex min-h-11 items-center gap-2 rounded-full py-2 ps-3 pe-4 text-sm font-semibold no-underline shadow-lg hover:underline hover:underline-offset-2 sm:start-6 sm:bottom-6"
    >
      {/* The bag from Levuche's icon, without its navy square. */}
      <svg
        aria-hidden="true"
        viewBox="120 140 272 300"
        width="20"
        height="22"
        className="shrink-0"
      >
        <path
          d="M190 204 C190 140 322 140 322 204"
          fill="none"
          className="stroke-lv-accent"
          strokeWidth="20"
          strokeLinecap="round"
        />
        <path
          d="M170 190 H342 Q370 190 373 218 L384 342 Q387 384 345 384 H240 L176 432 L188 384 H167 Q125 384 128 342 L139 218 Q142 190 170 190 Z"
          className="fill-lv-accent"
        />
        <path
          d="M204 290 L244 328 L310 254"
          fill="none"
          className="stroke-lv-brand"
          strokeWidth="28"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {/* Its words fold away while the page is scrolled, leaving the bag,
          so it doesn't cover what the visitor is reading (#638, site.css). */}
      <span data-badge-words="">
        {example ? words.badgeExample : words.badge}
      </span>
      <span className="sr-only"> {words.newTab}</span>
    </a>
  );
}
