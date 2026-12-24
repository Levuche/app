import {
  SiteHeading,
  SiteLink,
  SiteLinkButton,
  SiteText,
  type SiteTheme,
} from '@levuche/ui';
import type { ReactNode } from 'react';
import { CreatorPage } from '@/components/creator-page';
import type { SiteMenuContent } from '@/lib/site-menu';
import {
  PROGRAM_PATH,
  PROGRAM_TERMS_PATH,
  type PublicProgram,
} from '@/lib/selling/affiliate-page';
import { FAN_AFFILIATE_WORDS, PROGRAM_PAGE_WORDS } from '@/lib/selling-copy';

// Read from here by the page's head (sites/src/render.tsx).
export {
  PROGRAM_PATH,
  PROGRAM_TERMS_PATH,
  PROGRAM_PAGE_WORDS as PROGRAM_WORDS,
};

const WORDS = PROGRAM_PAGE_WORDS;

/** "Stripe", "Stripe or PayPal", "Stripe, PayPal or Wise". */
const oneOf = (ways: readonly string[]) =>
  ways.length < 2
    ? ways.join('')
    : `${ways.slice(0, -1).join(', ')} or ${ways.at(-1)}`;

/**
 * A page's own affiliate program at `/affiliates` on the creator's address
 * (app#1018), in the page's look: what each open program pays, when it's
 * paid, who may join, and Join, which leads to its page to join in the same
 * look (src/app/affiliates/join), where people sign in with their email.
 * With `programs` null, Buildbase couldn't be asked and it says so.
 */
export function ProgramView({
  programs,
  pageName,
  home,
  joinHref,
  termsHref,
  theme,
  footer,
  badge,
  menu,
}: {
  programs: readonly PublicProgram[] | null;
  /** The creator's page, for the title and "Back to {name}". */
  pageName: string;
  home: string;
  /** Where a program is joined, in the app. */
  joinHref: (programId: string) => string;
  /** The fans' terms on this page; none on a dev deploy that skips them. */
  termsHref: string | null;
  theme?: SiteTheme;
  footer?: ReactNode;
  /** The floating badge (PageBadge). */
  badge?: ReactNode;
  /** The menu between the site's pages, as CreatorPage's. */
  menu?: SiteMenuContent | null;
}) {
  const several = (programs?.length ?? 0) > 1;
  return (
    <CreatorPage
      frame="column"
      theme={theme}
      footer={footer}
      badge={badge}
      menu={menu}
      blocks={[
        {
          id: 'program',
          kind: 'band',
          children: (
            <div data-program-page className="flex min-w-0 flex-col gap-6">
              <SiteLink
                href={home}
                newTab={false}
                className="text-site-link min-h-control inline-flex items-center gap-1 self-start text-sm font-semibold"
              >
                <span aria-hidden="true">←</span>
                {WORDS.back(pageName)}
              </SiteLink>
              <header className="flex flex-col gap-2">
                <SiteHeading as="h1" size="lg" className="break-words">
                  {WORDS.title(pageName)}
                </SiteHeading>
                {programs ? <SiteText>{WORDS.lead}</SiteText> : null}
              </header>
              {programs ? (
                <>
                  {programs.map((program) => (
                    <ProgramCard
                      key={program.id}
                      program={program}
                      named={several}
                    >
                      <div className="flex flex-col items-start gap-2">
                        <SiteLinkButton
                          href={joinHref(program.id)}
                          newTab={false}
                          data-program-join=""
                        >
                          {WORDS.join}
                        </SiteLinkButton>
                        <SiteText muted className="text-sm">
                          {WORDS.account}
                        </SiteText>
                      </div>
                    </ProgramCard>
                  ))}
                  <div className="flex flex-col gap-2">
                    <SiteText muted className="text-sm">
                      {WORDS.who}
                    </SiteText>
                    {termsHref ? (
                      <SiteLink
                        href={termsHref}
                        newTab={false}
                        data-program-terms=""
                        className="text-site-link min-h-control inline-flex items-center self-start text-sm font-semibold underline underline-offset-2"
                      >
                        {WORDS.terms}
                      </SiteLink>
                    ) : null}
                  </div>
                </>
              ) : (
                <SiteText role="status">{WORDS.busy}</SiteText>
              )}
            </div>
          ),
        },
      ]}
    />
  );
}

/** What one program pays and when, with what the reader can do under it. */
export function ProgramCard({
  program,
  named = false,
  children,
}: {
  program: PublicProgram;
  /** More than one is open, so each says its name. */
  named?: boolean;
  children?: ReactNode;
}) {
  const lines = [
    ...(program.rises ? [WORDS.rises] : []),
    WORDS.held(program.holdDays),
    ...(program.paidBy.length
      ? [WORDS.paidBy(oneOf(program.paidBy.map((way) => WORDS.ways[way])))]
      : []),
    program.approval ? WORDS.approval : WORDS.open,
  ];
  return (
    <section
      data-program={program.id}
      className="border-site-border rounded-block-inner flex min-w-0 flex-col gap-4 border p-5"
    >
      {named && program.name ? (
        <SiteHeading as="h2" className="break-words">
          {program.name}
        </SiteHeading>
      ) : null}
      <div className="flex flex-col gap-1">
        <SiteText muted className="text-sm">
          {WORDS.earn}
        </SiteText>
        <p className="text-site-text m-0 text-2xl leading-tight font-bold break-words">
          {program.pays}
        </p>
      </div>
      {program.description ? (
        <SiteText className="break-words">{program.description}</SiteText>
      ) : null}
      <ul className="text-site-text m-0 flex list-disc flex-col gap-2 ps-5 leading-relaxed">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
        <li>{FAN_AFFILIATE_WORDS.say}</li>
      </ul>
      {children}
    </section>
  );
}
