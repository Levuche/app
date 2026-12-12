import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { requireUser } from '@/lib/buildbase';
import { finishIfPaid } from '@/lib/claims';
import { claimOf } from '@/lib/showcase-store';
import { database } from '@/lib/sites';

export const metadata: Metadata = { title: 'Claim your page' };

type Props = { searchParams: Promise<{ claim?: string }> };

const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';

/**
 * Back from the claim's checkout (#566): once Buildbase says the page fee
 * is paid, the page moves into the creator's workspace (#567) and opens on
 * its Publish screen. While the payment is being confirmed, it says so.
 */
export default async function ClaimDone({ searchParams }: Props) {
  const user = await requireUser();
  const id = (await searchParams).claim ?? '';
  const claim = await claimOf(await database(), id, user.id);
  if (!claim) notFound();
  const outcome = await finishIfPaid(claim);
  if (outcome === 'claimed')
    redirect(`/sites/${claim.workspaceId}/publish?done=claimed`);

  return (
    <main className="font-app mx-auto flex w-full max-w-180 flex-1 flex-col gap-4 p-4 md:p-6">
      <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold">
        Claim your page
      </h1>
      {outcome === 'lost' ? (
        <p role="status" className="m-0" data-claim-lost>
          Someone else claimed this page just before you, or it was taken down.
          The Levuche team will refund your payment in full; you don’t need to
          do anything.
        </p>
      ) : (
        <p role="status" className="m-0">
          Thanks. Your payment is still being confirmed.{' '}
          <Link href={`/claim/done?claim=${claim.id}`} className={link}>
            Check again
          </Link>{' '}
          in a moment.
        </p>
      )}
    </main>
  );
}
