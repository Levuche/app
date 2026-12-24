import {
  SiteHeading,
  SiteLink,
  siteButtonClasses,
  SiteText,
} from '@levuche/ui';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { AccountTermsNote } from '@/components/account-terms-note';
import { CreatorPage } from '@/components/creator-page';
import { PressOnce } from '@/components/press-once';
import { ProgramCard } from '@/components/program-view';
import { SignInButton } from '@/components/sign-in';
import { TermsText } from '@/components/terms-text';
import { formatPrice } from '@/lib/billing';
import { getUser } from '@/lib/buildbase';
import type { SiteSnapshot } from '@/lib/db';
import { designTheme, readDesign } from '@/lib/design';
import { isGuest, shownEmail } from '@/lib/guest';
import { siteAddress } from '@/lib/handle';
import { wordsForPage } from '@/lib/page-words';
import type { FanRow, PublicProgram } from '@/lib/selling/affiliate-page';
import { isProgramId, livePageOfProgram } from '@/lib/selling/owner-affiliates';
import { ownerAffiliatesOn } from '@/lib/selling/switches';
import { FAN_AFFILIATE_WORDS, PROGRAM_PAGE_WORDS } from '@/lib/selling-copy';
import { shareText } from '@/lib/sharing';
import { database } from '@/lib/sites';
import { joinProgram } from './actions';
import { CopyLink, HowPaid, OtherEmail } from './fan-controls';
import { fanLink, fanRow, invited, programNow } from './reads';
import { fanTermsFor } from './terms';

export const metadata: Metadata = {
  title: FAN_AFFILIATE_WORDS.title,
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

const WORDS = FAN_AFFILIATE_WORDS;
const JOIN = WORDS.join;
const TERMS = WORDS.terms;

type Props = {
  params: Promise<{ programId: string }>;
  searchParams: Promise<{ said?: string | string[] }>;
};

/** What the last press answered, in words; null for anything else. */
function problemOf(said: unknown): string | null {
  if (typeof said !== 'string') return null;
  if (Object.hasOwn(JOIN.refused, said))
    return JOIN.refused[said as keyof typeof JOIN.refused];
  if (Object.hasOwn(TERMS.outcome, said))
    return TERMS.outcome[said as keyof typeof TERMS.outcome];
  return null;
}

/**
 * Where a page's fans join its affiliate program (app#1018, app#1023), and
 * where they come back for their link, earnings and payouts. Public, and
 * never inside the dashboard: it takes the creator's own look, anyone reads
 * what the program pays before signing in, and signing in only asks for an
 * email (Buildbase's page, no password). The page comes from what Buildbase
 * listed for the owner (`owner_programs`), only while it is live. With the
 * page off, the program closed or no fans' terms to agree to, it says so
 * and offers nothing to join; someone already in still sees their own. Not
 * found while page owners' programs are switched off.
 */
export default async function JoinProgramPage({ params, searchParams }: Props) {
  const { programId } = await params;
  if (!ownerAffiliatesOn(process.env) || !isProgramId(programId)) notFound();
  const [live, user] = await Promise.all([
    database().then((db) => livePageOfProgram(db, programId)),
    getUser(),
  ]);
  if (!live) return <Plain>{WORDS.closed}</Plain>;

  const person = user && !isGuest(user) ? user : null;
  const [program, row, terms] = await Promise.all([
    programNow(programId),
    person ? fanRow(programId) : null,
    fanTermsFor(person?.id ?? null, programId),
  ]);
  // A program only for people the owner invites shows to those alone.
  const asked =
    person && !row && program === null && terms
      ? await invited(programId)
      : false;
  const snapshot = JSON.parse(live.snapshot) as SiteSnapshot;
  const design = readDesign(snapshot.theme);
  const front = snapshot.pages.find((one) => one.path === '');
  const name = front ? shareText(front, live.handle).title : live.handle;
  const home = `https://${siteAddress(live.handle)}/`;
  const problem = problemOf((await searchParams).said);

  return (
    <CreatorPage
      frame="column"
      theme={designTheme(design)}
      words={await wordsForPage(design)}
      blocks={[
        {
          id: 'join',
          kind: 'band',
          children: (
            <div data-join-program className="flex min-w-0 flex-col gap-6">
              <SiteLink
                href={home}
                newTab={false}
                data-join-page=""
                className="text-site-link min-h-control inline-flex items-center gap-1 self-start text-sm font-semibold"
              >
                <span aria-hidden="true">←</span>
                {PROGRAM_PAGE_WORDS.back(name)}
              </SiteLink>
              <header className="flex flex-col gap-2">
                <SiteHeading as="h1" size="lg" className="break-words">
                  {row && row !== 'unread'
                    ? WORDS.joined.title(name)
                    : PROGRAM_PAGE_WORDS.title(name)}
                </SiteHeading>
                {!row && program && program !== 'unread' && terms ? (
                  <SiteText>{PROGRAM_PAGE_WORDS.lead}</SiteText>
                ) : null}
              </header>
              {row === 'unread' || (!row && program === 'unread') ? (
                <SiteText role="status">{PROGRAM_PAGE_WORDS.busy}</SiteText>
              ) : row ? (
                <Joined
                  row={row}
                  link={fanLink(home, row.code)}
                  program={program === 'unread' ? null : program}
                  programId={programId}
                />
              ) : program && program !== 'unread' && terms ? (
                <>
                  <ProgramCard program={program}>
                    {person ? (
                      <JoinForm
                        programId={programId}
                        terms={terms}
                        problem={problem}
                      />
                    ) : user ? (
                      <SiteText data-join-guest>{JOIN.guest}</SiteText>
                    ) : (
                      <div className="flex flex-col items-start gap-3">
                        <SignInButton
                          label={JOIN.signIn}
                          busyLabel={JOIN.signingIn}
                          className={siteButtonClasses()}
                        />
                        <SiteText muted className="text-sm">
                          {JOIN.how}
                        </SiteText>
                        <AccountTermsNote
                          className="text-site-text-2 text-sm"
                          linkClassName="text-site-link underline underline-offset-2"
                        />
                      </div>
                    )}
                  </ProgramCard>
                  <SiteText muted className="text-sm">
                    {PROGRAM_PAGE_WORDS.who}
                  </SiteText>
                </>
              ) : asked && terms ? (
                <>
                  <SiteText>{JOIN.invited}</SiteText>
                  <JoinForm
                    programId={programId}
                    terms={terms}
                    problem={problem}
                  />
                </>
              ) : (
                <SiteText data-join-closed>{WORDS.closed}</SiteText>
              )}
              {person ? <OtherEmail email={shownEmail(person)} /> : null}
            </div>
          ),
        },
      ]}
    />
  );
}

/** With no live page behind the link, there is no look to take. */
function Plain({ children }: { children: ReactNode }) {
  return (
    <CreatorPage
      frame="column"
      blocks={[
        {
          id: 'join',
          kind: 'band',
          children: (
            <div className="flex flex-col gap-2" data-join-closed>
              <SiteHeading as="h1" size="lg">
                {WORDS.title}
              </SiteHeading>
              <SiteText>{children}</SiteText>
            </div>
          ),
        },
      ]}
    />
  );
}

const box =
  'border-site-border bg-site-bg text-site-text rounded-block-inner min-h-control-md w-full border px-3 text-base';

/** One press: agree to the terms where there are any to agree to, and join. */
function JoinForm({
  programId,
  terms,
  problem,
}: {
  programId: string;
  terms: NonNullable<Awaited<ReturnType<typeof fanTermsFor>>>;
  problem: string | null;
}) {
  const agree = terms !== 'agreed';
  return (
    <form action={joinProgram} className="flex flex-col gap-4" data-join-form>
      <input type="hidden" name="programId" value={programId} />
      {agree ? (
        <div className="flex flex-col gap-3" data-join-terms>
          <input type="hidden" name="version" value={terms.version} />
          <input type="hidden" name="textHash" value={terms.textHash} />
          <details
            data-terms-text={terms.version}
            className="border-site-border rounded-block-inner border px-4 py-3"
          >
            <summary className="cursor-pointer font-semibold">
              {TERMS.summary}
            </summary>
            <div className="flex max-h-96 flex-col gap-3 overflow-y-auto pt-3">
              <SiteText muted className="text-sm">
                {TERMS.version(terms.version)}
              </SiteText>
              <TermsText body={terms.body} />
            </div>
          </details>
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
        </div>
      ) : null}
      <details>
        <summary className="min-h-control cursor-pointer text-sm font-semibold">
          {JOIN.code}
        </summary>
        <div className="flex flex-col gap-2 pt-2">
          <input
            name="code"
            aria-label={JOIN.code}
            aria-describedby="code-hint"
            minLength={3}
            maxLength={32}
            pattern="[A-Za-z0-9_\-]{3,32}"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className={`${box} uppercase`}
          />
          <SiteText id="code-hint" muted className="text-sm">
            {JOIN.codeHint}
          </SiteText>
        </div>
      </details>
      {problem ? (
        <p role="alert" data-join-problem className="m-0 font-semibold">
          {problem}
        </p>
      ) : null}
      <PressOnce
        busy={JOIN.busy}
        className={siteButtonClasses({ className: 'self-start' })}
      >
        {agree ? JOIN.agree : JOIN.button}
      </PressOnce>
    </form>
  );
}

/** Someone in the program: where they stand, their link, and their money. */
function Joined({
  row,
  link,
  program,
  programId,
}: {
  row: FanRow;
  link: string | null;
  /** Null once it closed to new people; theirs still counts. */
  program: PublicProgram | null;
  programId: string;
}) {
  const say = WORDS.joined;
  return (
    <div className="flex min-w-0 flex-col gap-6" data-join-status={row.status}>
      {row.status === 'active' && link ? (
        <section className="flex min-w-0 flex-col gap-3">
          <SiteHeading as="h2">{say.link}</SiteHeading>
          <p
            data-join-link
            className="border-site-border rounded-block-inner m-0 border p-4 font-semibold break-all select-all"
          >
            {link}
          </p>
          <CopyLink link={link} />
          <SiteText muted className="text-sm">
            {say.linkHint}
          </SiteText>
          <SiteText className="text-sm">{WORDS.say}</SiteText>
        </section>
      ) : (
        <SiteText role="status">
          {row.status === 'active' ? WORDS.closed : say[row.status]}
        </SiteText>
      )}
      {row.status === 'pending' ? null : (
        <section className="flex min-w-0 flex-col gap-3" data-join-earned>
          <SiteHeading as="h2">{say.earned}</SiteHeading>
          {row.totals.length ? (
            row.totals.map((one) => (
              <dl
                key={one.currency}
                className="m-0 grid grid-cols-1 gap-3 sm:grid-cols-3"
              >
                {(['held', 'ready', 'paid'] as const).map((key) => (
                  <div
                    key={key}
                    className="border-site-border rounded-block-inner flex flex-col gap-1 border p-4"
                  >
                    <dt className="text-site-text-2 text-sm">{say[key]}</dt>
                    <dd className="m-0 text-xl font-bold">
                      {formatPrice({
                        amount: one[key],
                        currency: one.currency,
                      })}
                    </dd>
                  </div>
                ))}
              </dl>
            ))
          ) : (
            <SiteText>{say.none}</SiteText>
          )}
        </section>
      )}
      {row.status === 'active' ? <HowPaid programId={programId} /> : null}
      {program ? <ProgramCard program={program} /> : null}
    </div>
  );
}
