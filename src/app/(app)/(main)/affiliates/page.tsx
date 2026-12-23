import { ScreenHeader } from '@/components/app-ui/screen-header';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { GuestFirst } from '@/components/guest-first';
import { readAffiliateProgram } from '@/lib/affiliate-program';
import { ScreenLoading } from '@/components/screen-loading';
import { requireUser } from '@/lib/buildbase';
import { GUEST_WORDS, isGuest } from '@/lib/guest';
import { guestSaveHref } from '@/lib/guest-save-href';
import { refreshMyAffiliate } from '@/lib/my-affiliate';
import { buildbase } from '@/lib/buildbase-config';
import { websiteUrl } from '@/lib/site';
import { AffiliateScreen } from './affiliate-screen';
import { PagesYouShare } from './pages-you-share';

export const metadata: Metadata = { title: 'Affiliate program' };
export const dynamic = 'force-dynamic';

/**
 * Where levuche.com/affiliates' "Join free" leads (#571): any signed-in
 * person joins the Levuche affiliate program, then sees their link, code,
 * earnings and payouts. No page needed, and nothing here is about a page,
 * so no page role applies (docs/ROLES.md, Affiliates). The program is the
 * app's own in Buildbase, named by NEXT_PUBLIC_AFFILIATE_PROGRAM_ID
 * (src/lib/affiliate-program.ts); with none open, the screen says so and
 * offers nothing to join. Each visit, and each join, also asks Buildbase
 * for the person's own code on the server and puts it on the "Get your own
 * page" badge of every page they own (src/lib/my-affiliate.ts). A guest
 * joins once they give an email, so they see that in place of the join card,
 * whose "Sign in to join" asks for what they can't do (#1265).
 */
export default async function AffiliatesPage() {
  await requireUser();
  return (
    <Suspense fallback={<ScreenLoading />}>
      <Affiliates />
    </Suspense>
  );
}

async function Affiliates() {
  const guest = isGuest(await requireUser());
  const [program] = await Promise.all([
    readAffiliateProgram({
      serverUrl: buildbase.serverUrl,
      orgId: buildbase.orgId,
      environment: buildbase.environment,
      programId: process.env.NEXT_PUBLIC_AFFILIATE_PROGRAM_ID,
    }),
    // Their own code as Buildbase has it now, on every page they own, so a
    // new code (or leaving) reaches their pages' badges when they look here.
    refreshMyAffiliate({ pages: 'always' }),
  ]);

  return (
    <main className="font-app max-w-form mx-auto flex w-full flex-1 flex-col gap-6 p-4 md:p-6">
      <ScreenHeader title="Affiliate program">
        <div className="flex basis-full flex-col gap-2 md:basis-auto">
          <p className="text-lv-text-2 m-0">
            Share your link. When someone you bring pays for their page or an
            add-on, you earn a share of it.{' '}
            <a href={`${websiteUrl}/affiliates`}>How the program works</a>
          </p>
        </div>
      </ScreenHeader>
      {program && guest ? (
        <GuestFirst
          words={GUEST_WORDS.affiliates}
          href={await guestSaveHref()}
        />
      ) : program ? (
        <AffiliateScreen
          programId={program.id}
          linkUrl={websiteUrl}
          termsUrl={`${websiteUrl}/affiliate-terms`}
        />
      ) : (
        <p className="text-lv-text-2 m-0" data-affiliate-closed>
          The affiliate program isn’t open yet. Please come back soon.
        </p>
      )}
      <PagesYouShare />
    </main>
  );
}
