import Link from 'next/link';
import { InspiredPreview } from '@/components/inspired-preview';
import { blockName } from '@/lib/example-start';
import { siteAddress } from '@/lib/handle';
import { inspiredName } from '@/lib/inspired';
import { isShowcaseLinkToken, showcaseLinkPath } from '@/lib/showcase';
import { isSellingBlock } from '@/lib/blocks';
import { copiedBlocks, otherPages, showcaseHome } from '@/lib/showcase-copy';
import { sitePagesOn } from '@/lib/site-pages';
import type { SharedShowcase } from '@/lib/showcase-store';

const link =
  'text-lv-link inline-flex min-h-6 items-center font-semibold underline-offset-4 hover:underline';

/**
 * The permanent showcase a new page starts as a copy of (`showcase=`,
 * owner, 9 Dec 2026): its name, a small picture of it on a phone, what
 * comes across (everything on its home page, as with a copied example) and
 * a way to start blank instead.
 */
export function ShowcaseChoice({
  showcase,
  token,
}: {
  showcase: SharedShowcase;
  token: string;
}) {
  const home = showcaseHome(showcase.draft);
  if (!home) return null;
  const name = inspiredName(home, showcase.handle);
  const sections = [
    ...new Set(
      copiedBlocks(showcase.draft, isSellingBlock).map((block) =>
        blockName(block.type)
      )
    ),
  ];
  const pages = sitePagesOn(process.env)
    ? otherPages(showcase.draft).map((page) => page.title)
    : [];
  return (
    <section
      aria-labelledby="showcase-choice"
      data-testid="showcase-choice"
      className="bg-lv-surface border-lv-line rounded-app-lg p-card flex items-start gap-4 border"
    >
      <InspiredPreview
        source={{
          siteId: showcase.siteId,
          handle: showcase.handle,
          name,
          theme: showcase.draft.theme,
          home,
        }}
        width={96}
        height={170}
      />
      <div className="flex min-w-0 flex-col gap-2">
        <p className="text-lv-on-accent-soft bg-lv-accent-soft text-app-small m-0 self-start rounded-full px-3 py-1 font-semibold">
          Example page
        </p>
        <h2 id="showcase-choice" className="text-app-heading m-0 font-semibold">
          Starting from {name}
        </h2>
        <p className="text-lv-text-2 text-app-small m-0">
          Your page starts as a copy of it: its sections, words, pictures and
          look, ready for you to change. {sections.join(', ')}.
          {pages.length ? ` It has more pages: ${pages.join(', ')}.` : ''}
        </p>
        <p className="text-app-small m-0 flex flex-wrap gap-x-4 gap-y-2">
          <a
            href={
              isShowcaseLinkToken(token)
                ? showcaseLinkPath(token, showcase.handle)
                : `https://${siteAddress(showcase.handle)}`
            }
            className={link}
          >
            See the example
          </a>
          <Link href="/new" className={link}>
            Start blank instead
          </Link>
        </p>
      </div>
    </section>
  );
}
