import { CreatorFooter, isSafeHref } from '@levuche/ui';
import { LEVUCHE_LEGAL, legalLinks } from '@/lib/legal';
import { footerPolicyLinks, type ShownPolicy } from '@/lib/policy-pins';
import { site } from '@/lib/site';

// Small print, at least 24 px tall so each link is easy to tap (WCAG 2.5.8).
const small =
  'text-site-text-2 hover:text-site-text inline-flex min-h-6 items-center underline underline-offset-2';

/**
 * The foot of a creator's page (#10), drawn with @levuche/ui's
 * CreatorFooter: the creator's own policies first (the written ones the page
 * shows, at `${base}/${slug}`, then links to their own pages for the kinds
 * not written here), then, in small print
 * beside "Made with Levuche", Levuche's own Terms, Privacy and Cookie
 * policy, which a creator can't take off, and "Report this page" (#33)
 * where `report` gives its address. Goes inside the creator's theme
 * (CreatorPage's `footer`), on the live page and the private preview.
 */
export function SiteFooter({
  legal,
  policies = [],
  base = '',
  report,
}: {
  /** The site's saved policy links (SiteSnapshot.legal). */
  legal: unknown;
  /** The written policies the page shows, in footer order. */
  policies?: Pick<ShownPolicy, 'kind' | 'title' | 'slug'>[];
  /** Where the policies' addresses start: the site's address, no slash at the end. */
  base?: string;
  report?: string;
}) {
  return (
    <CreatorFooter
      links={footerPolicyLinks(policies, legalLinks(legal, isSafeHref), base)}
      credit={
        <span className="flex flex-wrap items-center gap-x-3">
          <a href={site.websiteUrl} className={small}>
            Made with Levuche
          </a>
          {LEVUCHE_LEGAL.map((link) => (
            <a key={link.href} href={link.href} className={small}>
              {link.label}
            </a>
          ))}
          {report ? (
            <a href={report} rel="nofollow" className={small}>
              Report this page
            </a>
          ) : null}
        </span>
      }
    />
  );
}
