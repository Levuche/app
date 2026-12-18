import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isShowcaseLinkToken } from '@/lib/showcase';
import { ShowcaseView, showcaseMetadata } from '../../showcase-view';

// The first part is the page's name on levuche.page (named `token` to
// share the folder with /showcase/<token>), the second the link's code.
type Props = {
  params: Promise<{ token: string; code: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// Read on every visit, as /showcase/<token>.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = showcaseMetadata;

/**
 * A showcase at its named link, /showcase/<name>/<code> (owner, 18 Dec
 * 2026): the creator sees their page's name in the link they're sent. The
 * code alone opens it; a name that isn't the page's is sent on to the
 * right one.
 */
export default async function NamedShowcasePage({
  params,
  searchParams,
}: Props) {
  const { token: name, code } = await params;
  if (!isShowcaseLinkToken(code)) notFound();
  return <ShowcaseView token={code} name={name} query={await searchParams} />;
}
