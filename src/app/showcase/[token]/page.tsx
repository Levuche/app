import type { Metadata } from 'next';
import { ShowcaseView, showcaseMetadata } from '../showcase-view';

type Props = {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// Read on every visit: a link doesn't end on its own (owner, 10 Dec 2026),
// but stops as soon as the team turns it off or replaces it, or the page
// stops being a showcase.
export const dynamic = 'force-dynamic';

// What a visit is told, and a link preview in a chat shows: the same on
// every showcase link (showcase-view.tsx).
export const metadata: Metadata = showcaseMetadata;

/**
 * A showcase at a link with no name: /showcase/<token> (links made before
 * 18 Dec 2026, which still work) or /showcase/<code>, and the notices at
 * /showcase/removed and /showcase/gone.
 */
export default async function ShowcasePage({ params, searchParams }: Props) {
  const { token } = await params;
  return <ShowcaseView token={token} query={await searchParams} />;
}
