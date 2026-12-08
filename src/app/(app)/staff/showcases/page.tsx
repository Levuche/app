import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClasses } from '@/lib/button';
import { siteAddress } from '@/lib/handle';
import {
  SHARE_HOURS,
  SHOWCASE_DAYS,
  showcaseName,
  showcaseProfile,
} from '@/lib/showcase';
import { recentClaims, showcases } from '@/lib/showcase-store';
import { database } from '@/lib/sites';
import { requireStaff } from '@/lib/staff-session';
import { deleteEmptyWorkspace, end, make } from './actions';
import { ShareButton } from './share-button';

export const metadata: Metadata = { title: 'Showcase pages' };

type Props = { searchParams: Promise<{ done?: string }> };

const DONE: Record<string, string> = {
  made: 'That page is a showcase now. Press Share to make a link for it.',
  ended:
    'That page is an ordinary page again. Its share links stopped working.',
  'no-page': 'No page at that address, or it is paused or deleted.',
  'no-account': 'Type the Instagram account as @name or its profile link.',
  published:
    'That page has been published, so it is public already and can’t be a showcase. Make a new page for the creator instead.',
  'removed-before':
    'That account asked for a page made for it to come down, so it can’t be a showcase again.',
  emptied: 'The old empty workspace is deleted.',
  'not-owner':
    'Buildbase didn’t delete it: only its owner can. Ask whoever made the page.',
  'not-changed':
    'Nothing changed: someone may have got there first. Reload to see.',
};

const CLAIM_WORDS = {
  paying: 'at the checkout, or left it',
  claimed: 'paid, and the page moved into their account',
  lost: 'paid after someone else claimed it, or after it came down: refund it in Buildbase',
} as const;

const when = (iso: string | null) =>
  iso
    ? `${new Date(iso).toLocaleString('en-GB', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'UTC',
      })} UTC`
    : 'never';

const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';
const card =
  'bg-lv-card border-lv-border rounded-card p-card flex flex-col gap-4 border-2';
const field =
  'border-lv-field-border bg-lv-bg text-lv-text rounded-tile border-2 p-3 font-[inherit]';

/**
 * The Levuche team's showcase pages (#565): pages made for creators from
 * their public profile, shown only at share links until they're claimed.
 * "Not found" for anyone who isn't on the team (src/lib/staff.ts).
 */
export default async function ShowcasesPage({ searchParams }: Props) {
  await requireStaff();
  const { done } = await searchParams;
  const now = new Date();
  const db = await database();
  const [list, claims] = await Promise.all([
    showcases(db, now),
    recentClaims(db),
  ]);

  return (
    <main className="px-gutter max-w-layout py-page mx-auto flex w-full flex-1 flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-title m-0">Showcase pages</h1>
        <Link href="/staff" className={link}>
          Reports and pauses
        </Link>
      </div>
      <p role="status" className="m-0 font-semibold empty:hidden">
        {done ? (DONE[done] ?? null) : null}
      </p>
      <p className="m-0">
        A showcase is a page made for a creator who hasn’t signed up, to show
        them before they claim it. It is never public: it can’t be published,
        its address shows nothing, and it opens only at a share link that works
        for {SHARE_HOURS} hours, with a “Preview only” banner. Share links load
        no analytics or tags and tell search engines to stay away. Forms, Save
        contact, message buttons and selling are left out. Use only what the
        creator shows in public, and show their posts as Instagram posts rather
        than copies of their pictures.
      </p>

      <section aria-labelledby="make" className={card}>
        <h2 id="make" className="text-lead m-0 font-bold">
          Make a page a showcase
        </h2>
        <p className="m-0">
          Make the page from your own account first, with the creator’s handle
          as its address, and don’t publish it. It ends {SHOWCASE_DAYS} days
          from now if nobody claims it.
        </p>
        <form action={make} className="flex flex-col gap-3">
          <div className="flex flex-col gap-2">
            <label htmlFor="showcase-handle" className="font-semibold">
              The page’s address (its handle)
            </label>
            <input
              id="showcase-handle"
              name="handle"
              required
              autoComplete="off"
              className={field}
            />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="showcase-account" className="font-semibold">
              The creator’s Instagram account
            </label>
            <input
              id="showcase-account"
              name="account"
              required
              autoComplete="off"
              placeholder="@name"
              className={field}
            />
          </div>
          <button
            type="submit"
            className={buttonClasses('outline', 'self-start')}
          >
            Make it a showcase
          </button>
        </form>
      </section>

      <section aria-labelledby="list" className="flex flex-col gap-4">
        <h2 id="list" className="text-lead m-0 font-bold">
          Showcases ({list.length})
        </h2>
        {list.length === 0 ? (
          <p className="m-0">None yet.</p>
        ) : (
          list.map((one) => {
            const ended = !one.endsAt || one.endsAt <= now.toISOString();
            return (
              <article
                key={one.siteId}
                data-showcase={one.handle}
                aria-labelledby={`showcase-${one.siteId}`}
                className={card}
              >
                <h3
                  id={`showcase-${one.siteId}`}
                  className="text-lead m-0 font-semibold break-all"
                >
                  {siteAddress(one.handle)}
                </h3>
                <ul className="m-0 flex flex-col gap-1 pl-5">
                  <li>
                    For{' '}
                    {one.account ? (
                      <a
                        href={showcaseProfile(one.account)}
                        className={link}
                        rel="noreferrer noopener"
                        target="_blank"
                      >
                        {showcaseName(one.account)}
                      </a>
                    ) : (
                      'an account it can’t read'
                    )}
                  </li>
                  <li>
                    {ended ? 'Ended' : 'Ends'} {when(one.endsAt)}
                    {one.status === 'paused' ? ', paused' : ''}
                  </li>
                  <li>
                    Links working now: {one.openLinks}. Last shared{' '}
                    {when(one.lastShared)}.
                  </li>
                  {one.leftOut.length > 0 ? (
                    <li>
                      Left out of the share link: {one.leftOut.join(', ')}
                    </li>
                  ) : null}
                  <li>
                    <Link href={`/sites/${one.workspaceId}`} className={link}>
                      Edit the page
                    </Link>{' '}
                    (only if you’re on its team)
                  </li>
                </ul>
                {ended || one.status === 'paused' ? null : (
                  <ShareButton siteId={one.siteId} />
                )}
                <form action={end}>
                  <input type="hidden" name="siteId" value={one.siteId} />
                  <button type="submit" className={buttonClasses('outline')}>
                    Make it an ordinary page again
                  </button>
                </form>
              </article>
            );
          })
        )}
      </section>
      <section aria-labelledby="claims" className="flex flex-col gap-4">
        <h2 id="claims" className="text-lead m-0 font-bold">
          Claims
        </h2>
        {claims.length === 0 ? (
          <p className="m-0">None yet.</p>
        ) : (
          <ol className="m-0 flex flex-col gap-3 pl-5">
            {claims.map((claim) => (
              <li key={claim.id} data-claim-row={claim.status}>
                <span className="font-semibold">
                  {claim.handle ? siteAddress(claim.handle) : 'a removed page'}
                </span>
                : {CLAIM_WORDS[claim.status]}, started {when(claim.createdAt)}
                {claim.doneAt ? `, done ${when(claim.doneAt)}` : ''}, by{' '}
                {claim.userId}
                {claim.status === 'claimed' ? (
                  <form action={deleteEmptyWorkspace} className="mt-2">
                    <input type="hidden" name="claimId" value={claim.id} />
                    <button type="submit" className={buttonClasses('outline')}>
                      Delete the team’s old empty workspace
                    </button>
                  </form>
                ) : null}
              </li>
            ))}
          </ol>
        )}
      </section>
    </main>
  );
}
