import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ScreenHeader } from '@/components/app-ui/screen-header';
import { requireUser } from '@/lib/buildbase';
import { siteAddress } from '@/lib/handle';
import { isProgramId, pagesOfPrograms } from '@/lib/selling/owner-affiliates';
import { ownerAffiliatesOn } from '@/lib/selling/switches';
import { FAN_AFFILIATE_WORDS } from '@/lib/selling-copy';
import { database } from '@/lib/sites';
import { JoinOwnerProgram } from './join-owner-program';

export const metadata: Metadata = {
  title: FAN_AFFILIATE_WORDS.title,
  robots: { index: false },
};
export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ programId: string }> };

/**
 * Where a page owner's link to join leads (app#1023): any signed-in person
 * reads what the program pays, joins it, and gets their own link to that
 * page. The page comes from what Buildbase listed for the owner
 * (`owner_programs`), only while it is live: an id nobody shared, or one
 * whose page is off, says so and offers nothing to join. Buildbase decides
 * who may join; the page's own team can't. Not found while page owners'
 * programs are switched off.
 */
export default async function JoinProgramPage({ params }: Props) {
  const { programId } = await params;
  if (!ownerAffiliatesOn(process.env) || !isProgramId(programId)) notFound();
  await requireUser();
  const page = (await pagesOfPrograms(await database(), [programId])).get(
    programId
  );
  const address = page ? siteAddress(page.handle) : null;
  return (
    <main className="font-app max-w-form mx-auto flex w-full flex-1 flex-col gap-6 p-4 md:p-6">
      <ScreenHeader title={FAN_AFFILIATE_WORDS.title}>
        {address ? (
          <p className="text-lv-text-2 m-0 basis-full">
            {FAN_AFFILIATE_WORDS.intro}{' '}
            <a
              href={`https://${address}`}
              target="_blank"
              rel="noopener"
              className="break-all"
              data-join-page
            >
              {address}
            </a>
          </p>
        ) : null}
      </ScreenHeader>
      {address ? (
        <JoinOwnerProgram
          programId={programId}
          pageUrl={`https://${address}/`}
        />
      ) : (
        <p className="text-lv-text-2 m-0" data-join-closed>
          {FAN_AFFILIATE_WORDS.closed}
        </p>
      )}
    </main>
  );
}
