import { CreatorFooter, isSafeHref, usePageWords } from '@levuche/ui';
import { footerProps, readFooter } from '@/lib/footer';
import {
  customLinks,
  inPageLanguage,
  legalLinks,
  levucheLegal,
} from '@/lib/legal';
import { footerPolicyLinks, type ShownPolicy } from '@/lib/policy-pins';
import { BUYER_ACCOUNT_WORDS, PROGRAM_PAGE_WORDS } from '@/lib/selling-copy';
import {
  levucheLink,
  tagFooterLinks,
  type LevucheLinkSlot,
} from '@/lib/sharing';
import { site } from '@/lib/site';

// Small print, at least 24 px tall so each link is easy to tap (WCAG 2.5.8).
const small =
  'text-site-text-2 hover:text-site-text inline-flex min-h-6 items-center underline underline-offset-2';

/** The host of the site's address, as the tag skips links to it. */
const hostOf = (base: string): string[] => {
  try {
    return [new URL(base).hostname.toLowerCase()];
  } catch {
    return [];
  }
};

/** Levuche's policy links by their page: /terms, /privacy, /cookies. */
const legalSlot = (href: string): LevucheLinkSlot => {
  const page = new URL(href).pathname.replace(/^\/+/, '');
  return page === 'privacy' || page === 'cookies' ? page : 'terms';
};

/**
 * The foot of a creator's page (#10), drawn with @levuche/ui's
 * CreatorFooter: the creator's own footer first (C13, readFooter: small
 * links, copyright and credits, kept in `legal`), then their own policies, as footerPolicyLinks
 * orders them (each kind written or linked, then other written pages, then
 * links to other pages of their own), then, in small print
 * beside "Made with Levuche" (off with the badge, #659), Levuche's own
 * Terms, Privacy and Cookie policy, which a creator can't take off, and "Report this page" (#33)
 * where `report` gives its address. Goes inside the creator's theme
 * (CreatorPage's `footer`), on the live page and the private preview.
 * Its own words (the policy kinds' names, "Made with Levuche", Levuche's
 * policies and "Report this page") come from ui's page words in the page's
 * language; the creator's own titles stay as they wrote them.
 */
export function SiteFooter({
  legal,
  policies = [],
  base = '',
  report,
  handle,
  website = site.websiteUrl,
  tagLinks = false,
  affiliate,
  program,
  account,
  madeWith = true,
}: {
  /** The site's saved policy links (SiteSnapshot.legal). */
  legal: unknown;
  /** The written policies the page shows, in footer order. */
  policies?: Pick<ShownPolicy, 'kind' | 'title' | 'slug'>[];
  /** Where the policies' addresses start: the site's address, no slash at the end. */
  base?: string;
  report?: string;
  /**
   * The site's handle, on a published page: Levuche's own links then carry
   * campaign tags naming it (levucheLink). Left out in the app's previews.
   */
  handle?: string;
  /**
   * The environment's website, for "Made with Levuche" and Levuche's own
   * policies: the sites Worker passes its WEBSITE_URL; the app's previews
   * use the app's own (site.websiteUrl).
   */
  website?: string;
  /**
   * The site's link tagging (#7, `settings.tagLinks`), on a published page:
   * the creator's own footer links to other sites then carry the same tag
   * as the page's sections, as `utm_content=footer` (tagFooterLinks).
   */
  tagLinks?: boolean;
  /**
   * The page owner's affiliate code (`sites.badge_ref`), on a published
   * page: "Made with Levuche" then carries `ref=<code>`, as the badge does.
   * Levuche's policies and Report this page never do.
   */
  affiliate?: string | null;
  /**
   * Where the page's own affiliate program is (app#1018), while one is
   * open: a link after the page's policies.
   */
  program?: string | null;
  /** The buyer's own account on the page (#381), where they can sign in. */
  account?: string | null;
  /**
   * Whether "Made with Levuche" shows (#659). Off on a page that hides its
   * "Get your own page" badge, which the yearly no-badge add-on allows:
   * paying to take the branding off takes off both. Levuche's policies and
   * Report this page always stay.
   */
  madeWith?: boolean;
}) {
  const own = (href: string, slot: LevucheLinkSlot) =>
    handle
      ? levucheLink(href, slot, handle, slot === 'made_with' ? affiliate : null)
      : href;
  const ownHosts = hostOf(base);
  const tag = <T extends { href: string }>(links: T[]) =>
    tagLinks ? tagFooterLinks(links, ownHosts, handle) : links;
  const words = usePageWords('props');
  const footer = footerProps(readFooter(legal), base);
  return (
    <CreatorFooter
      {...footer}
      {...(footer.menu ? { menu: tag(footer.menu) } : {})}
      links={[
        ...tag(
          footerPolicyLinks(
            policies,
            inPageLanguage(legalLinks(legal, isSafeHref), words),
            base,
            customLinks(legal, isSafeHref)
          )
        ),
        ...(account
          ? [{ label: BUYER_ACCOUNT_WORDS.link, href: account }]
          : []),
        ...(program ? [{ label: PROGRAM_PAGE_WORDS.link, href: program }] : []),
      ]}
      credit={
        <span className="flex flex-wrap items-center gap-x-3">
          {madeWith ? (
            <a href={own(website, 'made_with')} className={small}>
              {words.madeWith}
            </a>
          ) : null}
          {levucheLegal(website, words).map((link) => (
            <a
              key={link.href}
              href={own(link.href, legalSlot(link.href))}
              className={small}
            >
              {link.label}
            </a>
          ))}
          {report ? (
            <a href={own(report, 'report')} rel="nofollow" className={small}>
              {words.reportPage}
            </a>
          ) : null}
        </span>
      }
    />
  );
}
