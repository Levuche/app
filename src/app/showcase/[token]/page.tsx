import type { Metadata } from 'next';
import { ShowcaseView, showcaseLinkMetadata } from '../showcase-view';

type Props = {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// Read on every visit: a link doesn't end on its own (owner, 10 Dec 2026),
// but stops as soon as the team turns it off or replaces it, or the page
// stops being a showcase.
export const dynamic = 'force-dynamic';

// What a visit is told, and a link preview in a chat shows: made for the
// creator on a showcase's link, Levuche's own on the notices
// (showcase-view.tsx).
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return showcaseLinkMetadata((await params).token);
}

/**
 * A showcase at a link with no name: /showcase/<token> (links made before
 * 18 Dec 2026, which still work) or /showcase/<code>, and the notices at
 * /showcase/removed and /showcase/gone.
 */
export default async function ShowcasePage({ params, searchParams }: Props) {
  const { token } = await params;
  return <ShowcaseView token={token} query={await searchParams} />;
}
