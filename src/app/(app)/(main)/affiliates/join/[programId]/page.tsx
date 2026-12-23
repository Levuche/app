import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { buttonClasses } from '@/lib/button';
import { ScreenHeader } from '@/components/app-ui/screen-header';
import { PressOnce } from '@/components/press-once';
import { TermsText } from '@/components/terms-text';
import { requireUser } from '@/lib/buildbase';
import { siteAddress } from '@/lib/handle';
import { isProgramId, pagesOfPrograms } from '@/lib/selling/owner-affiliates';
import { ownerAffiliatesOn } from '@/lib/selling/switches';
import { FAN_AFFILIATE_WORDS } from '@/lib/selling-copy';
import { database } from '@/lib/sites';
import { agreeToJoin } from './actions';
import { JoinOwnerProgram } from './join-owner-program';
import { fanTermsFor } from './terms';

export const metadata: Metadata = {
  title: FAN_AFFILIATE_WORDS.title,
  robots: { index: false },
};
export const dynamic = 'force-dynamic';

const TERMS = FAN_AFFILIATE_WORDS.terms;

type Props = {
  params: Promise<{ programId: string }>;
  searchParams: Promise<{ said?: string | string[] }>;
};

/**
 * Where a page owner's link to join leads (app#1023): any signed-in person
 * reads what the program pays, joins it, and gets their own link to that
 * page. The page comes from what Buildbase listed for the owner
 * (`owner_programs`), only while it is live: an id nobody shared, or one
 * whose page is off, says so and offers nothing to join. They agree to the
 * fans' terms first (affiliate-terms.ts); with none published, nothing is
 * offered either. Buildbase decides
 * who may join; the page's own team can't. Not found while page owners'
 * programs are switched off.
 */
export default async function JoinProgramPage({ params, searchParams }: Props) {
  const { programId } = await params;
  if (!ownerAffiliatesOn(process.env) || !isProgramId(programId)) notFound();
  const user = await requireUser();
  const page = (await pagesOfPrograms(await database(), [programId])).get(
    programId
  );
  const terms = page ? await fanTermsFor(user.id, programId) : null;
  // No page, or no terms to agree to: nothing to join.
  const address = page && terms ? siteAddress(page.handle) : null;
  const said = (await searchParams).said;
  const problem =
    typeof said === 'string' && Object.hasOwn(TERMS.outcome, said)
      ? TERMS.outcome[said as keyof typeof TERMS.outcome]
      : null;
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
      {address && terms && terms !== 'agreed' ? (
        <section className="flex flex-col gap-4" data-join-terms>
          <div className="flex flex-col gap-1">
            <h2 className="text-app-heading text-lv-text m-0 font-semibold">
              {TERMS.title}
            </h2>
            <p className="text-lv-text-2 m-0">{TERMS.lead}</p>
          </div>
          <details
            data-terms-text={terms.version}
            className="border-lv-line rounded-app-md border px-4 py-3"
          >
            <summary className="cursor-pointer font-semibold">
              {TERMS.summary}
            </summary>
            <div className="flex max-h-96 flex-col gap-3 overflow-y-auto pt-3">
              <p className="text-lv-text-2 text-app-small m-0">
                {TERMS.version(terms.version)}
              </p>
              <TermsText body={terms.body} />
            </div>
          </details>
          <form action={agreeToJoin} className="flex flex-col gap-3">
            <input type="hidden" name="programId" value={programId} />
            <input type="hidden" name="version" value={terms.version} />
            <input type="hidden" name="textHash" value={terms.textHash} />
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                name="agree"
                value="yes"
                required
                className="mt-1 size-5 shrink-0"
              />
              <span>{TERMS.box}</span>
            </label>
            {problem ? (
              <p role="alert" className="m-0 font-semibold">
                {problem}
              </p>
            ) : null}
            <PressOnce
              busy="Agreeing…"
              className={buttonClasses('primary', 'self-start')}
            >
              {TERMS.button}
            </PressOnce>
          </form>
        </section>
      ) : address ? (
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
