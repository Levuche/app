import Link from 'next/link';
import { CheckIcon, ChevronDownIcon } from '@/components/app-icons';
import { Skeleton } from '@/components/app-ui/loading';
import { GuideLink } from '@/components/guide-link';
import { LinkPending } from '@/components/link-pending';
import { sellsHere } from '@/lib/blocks';
import { buttonClasses } from '@/lib/button';
import { siteStore } from '@/lib/db';
import type { WrittenPolicy } from '@/lib/legal';
import { pageCheck } from '@/lib/page-check';
import { database } from '@/lib/sites';

const card =
  'group font-app bg-lv-surface border-lv-line rounded-app-lg border';
const quiet = 'text-lv-link font-semibold underline-offset-4 hover:underline';

/** The card while the page is read, the size it is folded. */
export function PageCheckWaiting() {
  return (
    <div data-page-check-waiting className={`${card} flex flex-col gap-2 p-4`}>
      <p role="status" className="sr-only">
        Checking your page…
      </p>
      <Skeleton className="h-6 w-28 max-w-full" />
      <Skeleton className="h-5 w-52 max-w-full" />
    </div>
  );
}

/**
 * The page check on Home (#1650, src/lib/page-check.ts): what helps people
 * find, trust and use the page, folded, with how much is ready and the next
 * line said. For whoever may edit; Home leaves it out for viewers. It reads
 * the draft itself, inside a Suspense, so the rest of Home never waits for
 * it, and shows nothing when that can't be read.
 */
export async function PageCheck({
  workspaceId,
  site,
  written,
  morePages,
  selling,
  ownDomain,
}: {
  workspaceId: string;
  site: { id: string; handle: string; hideFromSearch: boolean };
  written: readonly WrittenPolicy[];
  /** Whether the creator has bought several pages. */
  morePages: boolean;
  /** Whether to point at the Selling list, for a page that sells. */
  selling: boolean;
  /** Whether to say the page can have its own domain. */
  ownDomain: boolean;
}) {
  const draft = await siteStore(await database(), { workspaceId })
    .draft(site.id)
    .catch((error: unknown) => {
      console.error(
        JSON.stringify({
          message: 'Could not read the draft for the page check',
          error: error instanceof Error ? error.message : 'unknown',
        })
      );
      return null;
    });
  if (!draft) return null;
  const items = pageCheck({
    workspaceId,
    handle: site.handle,
    draft,
    written,
    hideFromSearch: site.hideFromSearch,
    morePages,
  });
  const done = items.filter((item) => item.done).length;
  const next = items.find((item) => !item.done);
  const sells = draft.pages.some((page) => page.blocks.some(sellsHere));
  return (
    <details data-page-check={next ? 'open' : 'done'} className={card}>
      <summary className="rounded-app-lg hover:bg-lv-surface-2 grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-0.5 p-4 group-open:hover:bg-transparent [&::-webkit-details-marker]:hidden">
        <h2 className="text-app-heading m-0">Page check</h2>
        <span
          data-page-check-count
          className="text-lv-text-2 text-app-small tabular-nums"
        >
          {done} of {items.length} ready
        </span>
        <ChevronDownIcon className="text-lv-text-2 row-span-2 shrink-0 -rotate-90 group-open:rotate-0" />
        <span className="text-lv-text-2 text-app-small col-span-2 break-words">
          {next ? `Next: ${next.label}` : 'Everything here is ready.'}
        </span>
      </summary>
      <div className="flex flex-col gap-3 px-4 pb-4">
        <p className="m-0">
          What helps people find your page, trust it and use it, checked on your
          latest changes. You can publish without it. A tick means it’s there,
          not how well it reads, and Google decides what it lists.
        </p>
        <ul className="[&>li+li]:border-lv-line m-0 flex list-none flex-col p-0 [&>li+li]:border-t">
          {items.map((item) => (
            <li
              key={item.id}
              data-check={item.id}
              data-done={item.done}
              className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3"
            >
              <span
                aria-hidden="true"
                className={`inline-flex size-6 shrink-0 items-center justify-center self-start rounded-full ${
                  item.done
                    ? 'bg-lv-success text-lv-surface'
                    : 'border-lv-line-strong border'
                }`}
              >
                {item.done ? <CheckIcon size={14} /> : null}
              </span>
              <span className="flex min-w-0 flex-1 basis-48 flex-col">
                <span className="font-medium">
                  {item.label}
                  <span className="sr-only">
                    {item.done ? ', ready' : ', not ready yet'}
                  </span>
                </span>
                {item.done ? null : (
                  <span className="text-lv-text-2 text-app-small break-words">
                    {item.what}
                  </span>
                )}
              </span>
              {item.done ? null : (
                <Link
                  href={item.href}
                  aria-label={`${item.action}: ${item.label}`}
                  className={buttonClasses('outline', 'h-8 px-3')}
                >
                  {item.action}
                  <LinkPending />
                </Link>
              )}
            </li>
          ))}
        </ul>
        <p className="text-lv-text-2 text-app-small m-0">
          Levuche does the rest for you: a secure address, a picture for shared
          links, and a list of your pages for Google.
        </p>
        {selling && sells ? (
          <p className="m-0" data-page-check-selling>
            Your page sells, and that has its own list.{' '}
            <Link href={`/sites/${workspaceId}/selling`} className={quiet}>
              Open your Store
            </Link>
          </p>
        ) : null}
        {ownDomain ? (
          <p className="m-0" data-page-check-domain>
            Want your own name as the address?{' '}
            <Link href={`/sites/${workspaceId}/domain`} className={quiet}>
              Add your own domain
            </Link>
          </p>
        ) : null}
        <GuideLink guide="google" className="-ml-3 self-start" />
      </div>
    </details>
  );
}
