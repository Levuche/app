import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { CancelLine } from '@/components/cancel-line';
import { LocalTime } from '@/components/local-time';
import { PressOnce } from '@/components/press-once';
import {
  NOT_SOLD_HERE,
  NOT_SOLD_HERE_WORDS,
  whyNoCheckout,
} from '@/lib/billing';
import { buttonClasses } from '@/lib/button';
import { requireUser } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import { CLAIM_COOKIE } from '@/lib/claim-cookie';
import { currencyHere } from '@/lib/currency-here';
import { finishPaidClaims } from '@/lib/claims';
import { GUEST_WORDS, isGuest, newestOwnPage } from '@/lib/guest';
import { siteAddress } from '@/lib/handle';
import { CLAIM_HOLD_MINUTES, showcaseName } from '@/lib/showcase';
import { claimableShowcase, heldByOther } from '@/lib/showcase-store';
import { pagesPriceFrom, sitePrice, sitePriceFrom } from '@/lib/site-price';
import { database, listSites } from '@/lib/sites';
import { claimShowcase } from './actions';
import { ClaimEmail } from './claim-email';

export const metadata: Metadata = { title: 'Claim your page' };

type Props = { searchParams: Promise<{ done?: string; why?: string }> };

const DONE: Record<string, string> = {
  'not-paid':
    'You didn’t finish paying, so nothing was charged. The page is still waiting for you.',
  ended:
    'That preview link doesn’t work any more, so there’s nothing to claim from it. Ask whoever sent it for a new one.',
  'email-first': GUEST_WORDS.claim,
  'too-many': 'You’ve made as many pages as your account allows.',
  busy: 'Your last page is still being made. Try again in a moment.',
  held: `Someone else is paying for this page right now. If they don’t finish, it opens up again within ${CLAIM_HOLD_MINUTES} minutes.`,
  'not-for-sale':
    'The page can’t be bought right now. Try again in a little while.',
  [NOT_SOLD_HERE]: NOT_SOLD_HERE_WORDS,
};

const card =
  'bg-lv-surface border-lv-line rounded-app-lg p-card flex flex-col gap-4 border';

/**
 * The claim screen (#566): signed in, the creator sees the page they were
 * sent, what claiming does, and Pay and claim. The share link they came
 * from is in the claim cookie, never in this address. A claim they already
 * paid for finishes here (or on Your pages) and opens their page.
 * Signed out, the sign-in screen names the page (unauthorized.tsx), and
 * once they're in, Your pages sends them back here however they arrive.
 * A guest gives an email first (#1276). Not now forgets the claim.
 */
export default async function ClaimPage({ searchParams }: Props) {
  const user = await requireUser();
  const claimed = await finishPaidClaims(user.id);
  if (claimed) redirect(`/sites/${claimed}/publish?done=claimed`);
  const { done, why } = await searchParams;
  const token = (await cookies()).get(CLAIM_COOKIE)?.value ?? '';
  const db = await database();
  const found = token ? await claimableShowcase(db, token) : null;
  const heldUntil = found ? await heldByOther(db, found.siteId, user.id) : null;
  // The fee from Buildbase's public list, as levuche.page's intro reads
  // it; never typed in. Unknown, the step names no amount.
  const price = found
    ? await sitePrice(
        {
          BUILDBASE_ORG_ID: buildbase.orgId,
          BUILDBASE_ENVIRONMENT: buildbase.environment,
          BUILDBASE_SERVER_URL: buildbase.serverUrl,
        },
        fetch,
        // Several pages are bought with the site, in one checkout (#6).
        found.draft.pages.length > 1 ? pagesPriceFrom : sitePriceFrom,
        await currencyHere()
      )
    : null;
  const guest = found !== null && !heldUntil && isGuest(user);
  const guestPage = guest ? newestOwnPage(await listSites()) : null;
  const message =
    done === 'not-bought' ? whyNoCheckout(why) : done ? DONE[done] : null;

  return (
    <main className="font-app mx-auto flex w-full max-w-180 flex-1 flex-col gap-5 p-4 md:p-6">
      <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold">
        Claim your page
      </h1>
      <p role="status" className="m-0 font-semibold empty:hidden">
        {message ?? null}
      </p>
      {found ? (
        <section className={card} data-claim={found.handle}>
          <h2 className="text-app-heading m-0 font-semibold break-all">
            {siteAddress(found.handle)}
          </h2>
          <p className="m-0">
            The Levuche team made this page for {showcaseName(found.account)}.
            Claim it and it’s yours:
          </p>
          <ol className="m-0 flex list-decimal flex-col gap-2 pl-5">
            <li data-claim-fee>
              {price
                ? `You pay ${price} once at the checkout. There’s no monthly fee.`
                : 'You pay the one-time page fee at the checkout. There’s no monthly fee.'}
            </li>
            <li>
              The page moves into your account, with everything on it. Only you
              and the people you invite can change it.
            </li>
            <li>
              You change anything you like, then publish it at{' '}
              {siteAddress(found.handle)}.
            </li>
          </ol>
          <p className="text-lv-text-2 m-0">
            Only claim a page made for an account you run.
          </p>
          {heldUntil ? (
            <p className="m-0 font-semibold" data-claim-held>
              Someone else is paying for this page right now. If they don’t
              finish, it opens up again by <LocalTime iso={heldUntil} />. Come
              back then and press Pay and claim.
            </p>
          ) : null}
          {guest ? <ClaimEmail workspaceId={guestPage} /> : null}
          {heldUntil || guest ? null : <CancelLine />}
          <div className="flex flex-wrap items-center gap-3">
            {heldUntil || guest ? null : (
              <form action={claimShowcase}>
                <PressOnce
                  busy="Opening checkout…"
                  className={buttonClasses('primary')}
                >
                  Pay and claim
                </PressOnce>
              </form>
            )}
            {/* Lets the claim go, so Your pages stops opening it. */}
            <form action="/api/showcase/not-now" method="post">
              <button
                type="submit"
                className={buttonClasses('quiet')}
                data-claim-not-now
              >
                Not now
              </button>
            </form>
          </div>
        </section>
      ) : (
        <p className="m-0">
          There’s no page waiting to be claimed here. Open the preview link you
          were sent and press Claim this page. If that link doesn’t work any
          more, ask whoever sent it for a new one.
        </p>
      )}
    </main>
  );
}
