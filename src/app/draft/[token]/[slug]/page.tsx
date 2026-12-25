import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PolicyView } from '@/components/policy-view';
import { SiteFooter } from '@/components/site-footer';
import { draftByPreviewToken } from '@/lib/db';
import { designTheme, readDesign } from '@/lib/design';
import { siteAddress } from '@/lib/handle';
import { wordsForPage } from '@/lib/page-words';
import { newestPolicies } from '@/lib/policy-pins';
import { shareText } from '@/lib/sharing';
import { database } from '@/lib/sites';

type Props = { params: Promise<{ token: string; slug: string }> };

// A private link, like the draft's home page: never indexed or cached.
export const metadata: Metadata = {
  title: 'Draft preview',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
};

/**
 * One of the site's policies at the private preview link (#10, #21): its
 * newest version, a draft marked as one, as it would show on the page once
 * published. Its address is the one it would have on levuche.page.
 */
export default async function DraftPolicy({ params }: Props) {
  const { token, slug } = await params;
  const db = await database();
  const found = await draftByPreviewToken(db, token);
  if (!found) notFound();
  const policies = await newestPolicies(db, found.siteId);
  const policy = policies.find((one) => one.slug === slug);
  if (!policy) notFound();
  const home = found.draft.pages.find((page) => page.path === '');
  const pageName = home
    ? shareText(home, found.handle).title
    : siteAddress(found.handle);
  const base = `/draft/${token}`;
  const theme = designTheme(readDesign(found.draft.theme));
  const words = await wordsForPage(theme);

  return (
    <>
      <p
        role="note"
        className="bg-lv-surface-2 text-lv-text text-app-small m-0 px-4 py-2 text-center font-semibold"
      >
        A preview of {siteAddress(found.handle)} before it&apos;s published.
      </p>
      <PolicyView
        policy={policy}
        theme={theme}
        words={words}
        pageName={pageName}
        home={base}
        footer={
          <SiteFooter
            legal={found.draft.legal}
            policies={policies}
            base={base}
            madeWith={found.showBadge}
          />
        }
      />
    </>
  );
}
