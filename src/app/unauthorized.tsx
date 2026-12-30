import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AccountTermsNote } from '@/components/account-terms-note';
import { CopySignIn, GoToSite } from '@/components/copy-sign-in';
import { PageShell } from '@/components/page-shell';
import { SignInButton } from '@/components/sign-in';
import { isAuthConfigured } from '@/lib/buildbase-config';
import { siteAddress } from '@/lib/handle';
import { pendingClaim } from '@/lib/pending-claim';
import { showcaseName } from '@/lib/showcase';
import { SIGN_IN_LEAD } from '@/lib/sign-in-words';
import { site } from '@/lib/site';

export const metadata: Metadata = { title: 'Sign in' };

/**
 * Shown, with a 401, in place of any page a signed-out visitor opens
 * (requireUser in src/lib/buildbase.ts). Signing in brings them back to that
 * same address. Someone who pressed Claim this page on a showcase (#566)
 * first sees which page they're claiming, and that they come back to it:
 * Your pages sends them on to /claim however signing up brings them back.
 * Someone who came to copy an example (/new?showcase=) sees that instead,
 * and may start as a guest in one press (copy-sign-in.tsx).
 */
export default async function Unauthorized() {
  const claiming = await pendingClaim();
  const { host } = new URL(site.websiteUrl);
  const signIn = isAuthConfigured ? (
    <>
      <p className="text-lv-text-2 m-0" data-sign-in-how>
        You sign in with a one-time code or link we send to your email, so
        there&apos;s no password to remember.
      </p>
      <SignInButton />
      <AccountTermsNote />
    </>
  ) : (
    <p className="m-0">Sign-in isn&apos;t open on this address yet.</p>
  );
  const usual = (
    <>
      <h1 className="font-app-display text-app-title text-lv-text m-0 font-semibold">
        Sign in to Levuche
      </h1>
      <p className="text-lv-text-2 m-0" data-sign-in-lead>
        {SIGN_IN_LEAD} New here? Signing in creates your account.
      </p>
      {signIn}
    </>
  );
  return (
    <PageShell logoHref={site.websiteUrl}>
      <section className="bg-lv-surface border-lv-line rounded-app-lg p-card flex flex-col gap-4 border">
        {claiming ? (
          <>
            <h1 className="font-app-display text-app-title text-lv-text m-0 font-semibold">
              Sign in to claim your page
            </h1>
            <section
              className="bg-lv-brand-soft text-lv-on-brand-soft rounded-app-md flex flex-col gap-1 px-3 py-2"
              data-claiming={claiming.handle}
            >
              <h2 className="text-app-body-strong m-0 break-all">
                {siteAddress(claiming.handle)}
              </h2>
              <p className="text-app-small m-0">
                The Levuche team made this page for{' '}
                {showcaseName(claiming.account)}.
              </p>
            </section>
            <p className="text-lv-text-2 m-0">
              New here? Signing in creates your account. Once you&apos;re in,
              you come straight back here to claim the page.
            </p>
            <p className="text-lv-text-2 m-0">
              Finishing sign-up in another browser or app? Open your preview
              link there and press Claim this page again.
            </p>
            {signIn}
          </>
        ) : isAuthConfigured ? (
          <Suspense fallback={usual}>
            <CopySignIn>{usual}</CopySignIn>
          </Suspense>
        ) : (
          usual
        )}
        <p className="m-0">
          <a
            href={site.websiteUrl}
            className="text-lv-link font-semibold underline-offset-4 hover:underline"
          >
            <Suspense fallback={`Go to ${host}`}>
              <GoToSite host={host} />
            </Suspense>
          </a>
        </p>
      </section>
    </PageShell>
  );
}
