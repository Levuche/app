import Link from 'next/link';
import { siteAddress } from '@/lib/handle';
import { pagesYouShare } from '@/lib/my-affiliate';
import { joinProgramPath } from '@/lib/selling/owner-affiliates';
import { FAN_AFFILIATE_WORDS } from '@/lib/selling-copy';

const WORDS = FAN_AFFILIATE_WORDS.pages;

/**
 * The creators' pages this person shares (app#1023), on /affiliates: each
 * opens its own screen, with their link to that page and how they're paid.
 * Nothing at all for someone in no page owner's program.
 */
export async function PagesYouShare() {
  const pages = await pagesYouShare();
  if (!pages.length) return null;
  return (
    <section className="flex flex-col gap-3" data-pages-you-share>
      <h2 className="text-app-heading text-lv-text m-0 font-semibold">
        {WORDS.title}
      </h2>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {pages.map((page) => (
          <li key={page.programId}>
            <Link
              href={joinProgramPath(page.programId)}
              className="text-lv-link font-semibold break-all underline-offset-4 hover:underline"
            >
              {siteAddress(page.handle)}
            </Link>
            {page.held ? (
              <span className="text-lv-text-2"> {WORDS.held[page.held]}</span>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
