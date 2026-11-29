import { CreatorFooter, isSafeHref } from '@levuche/ui';
import { LEVUCHE_LEGAL, legalLinks } from '@/lib/legal';
import { site } from '@/lib/site';

// Small print, at least 24 px tall so each link is easy to tap (WCAG 2.5.8).
const small =
  'text-site-text-2 hover:text-site-text inline-flex min-h-6 items-center underline underline-offset-2';

/**
 * The foot of a creator's page (#10), drawn with @levuche/ui's
 * CreatorFooter: the creator's own policy links first, then, in small print
 * beside "Made with Levuche", Levuche's own Terms, Privacy and Cookie
 * policy, which a creator can't take off, and "Report this page" (#33)
 * where `report` gives its address. Goes inside the creator's theme
 * (CreatorPage's `footer`), on the live page and the private preview.
 */
export function SiteFooter({
  legal,
  report,
}: {
  /** The site's saved policy links (SiteSnapshot.legal). */
  legal: unknown;
  report?: string;
}) {
  return (
    <CreatorFooter
      links={legalLinks(legal, isSafeHref).map(({ label, href }) => ({
        label,
        href,
      }))}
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
