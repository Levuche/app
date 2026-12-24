import { PolicyPage, type PageWordsInput, type SiteTheme } from '@levuche/ui';
import type { ReactNode } from 'react';
import { CreatorPage } from '@/components/creator-page';
import type { SiteMenuContent } from '@/lib/site-menu';
import type { ShownPolicy } from '@/lib/policy-pins';

/**
 * One of a creator's policies on a page of its own (#10), in the page's
 * look: @levuche/ui's PolicyPage in one column, with "Back to {name}" and
 * the page's footer. On levuche.page at `/{slug}`, and on the private
 * preview link, where a draft says it isn't published yet.
 */
export function PolicyView({
  policy,
  theme,
  words,
  pageName,
  home,
  footer,
  badge,
  menu,
}: {
  policy: ShownPolicy;
  theme?: SiteTheme;
  /** As CreatorPage's: the built-in words in the page's language (#1335). */
  words?: PageWordsInput;
  /** The creator's page, for "Back to {name}". */
  pageName: string;
  /** Where "Back to {name}" goes. */
  home: string;
  footer?: ReactNode;
  /** The floating badge (PageBadge), on live pages only. */
  badge?: ReactNode;
  /** The menu between the site's pages, as CreatorPage's. */
  menu?: SiteMenuContent | null;
}) {
  const draft = policy.number === null;
  return (
    <CreatorPage
      frame="column"
      theme={theme}
      words={words}
      footer={footer}
      badge={badge}
      menu={menu}
      blocks={[
        {
          id: 'policy',
          kind: 'band',
          children: (
            <>
              {draft ? (
                <p
                  data-policy-draft-note
                  className="text-site-text-2 m-0 mb-4 text-sm font-semibold"
                >
                  A draft: visitors won’t see this until it’s published.
                </p>
              ) : null}
              <PolicyPage
                title={policy.title}
                description={policy.description}
                updated={policy.publishedAt}
                text={policy.body}
                pageName={pageName}
                backHref={home}
              />
            </>
          ),
        },
      ]}
    />
  );
}
