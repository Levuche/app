import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { cn } from '@levuche/kit';
import { Banner } from '@/components/app-ui/banner';
import { ButtonLink } from '@/components/app-ui/button';
import { EmptyState } from '@/components/app-ui/empty-state';
import { GuideLink } from '@/components/guide-link';
import { ScreenHeader } from '@/components/app-ui/screen-header';
import { type StartSelling, startStepWords } from '@/lib/selling/start-selling';
import { SELLING_HELP } from '@/lib/selling/help-places';
import { sellingVisible } from '@/lib/selling/switches';
import { sellingTabPath, type SellingTab } from '@/lib/selling/tabs';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { getSite, type SiteAccess } from '@/lib/sites';
import { startSellingFor } from './load';

const AREA = CREATOR_SELLING_WORDS.area;

/**
 * What a Selling screen (#1065) needs before it draws: the page, and its
 * Start selling state. Start selling answers anyone the screen isn't for:
 * where selling doesn't show, and those who don't see sales (it says who
 * to ask). A screen that needs a page that sells, on a page that can't
 * sell yet, gets `pending` and shows SetupPending in its own frame, so
 * the menu doesn't jump to Start selling under the creator's click. A
 * page that sold and can't now (`stopped`) keeps its screens: buyers still
 * need their orders looked after.
 * Null `start` when Buildbase didn't answer.
 */
export async function sellingScreen(
  workspaceId: string,
  { needsSale = true }: { needsSale?: boolean } = {}
): Promise<{
  access: SiteAccess;
  start: StartSelling | null;
  pending: boolean;
}> {
  const access = await getSite(workspaceId);
  if (!sellingVisible(access.site, process.env) || !access.allows('seeSales'))
    redirect(sellingTabPath(workspaceId, 'setup'));
  const start = await startSellingFor(access);
  const pending = Boolean(
    start && needsSale && !start.facts.canSell && !start.facts.stopped
  );
  return { access, start, pending };
}

/**
 * A screen that needs a page that sells, while Start selling isn't done:
 * what will show here, how far setup is, and a button to carry on. The
 * creator chooses to go; nothing moves them.
 */
export function SetupPending({
  workspaceId,
  tab,
  start,
}: {
  workspaceId: string;
  tab: keyof typeof AREA.pending.what;
  start: StartSelling;
}) {
  const steps = start.steps;
  const done = steps.filter((one) => one.done).length;
  const next = start.current
    ? CREATOR_SELLING_WORDS.startSelling.steps[
        startStepWords(start.current, start.facts.needsDetails)
      ].title
    : null;
  return (
    <section
      data-selling-pending={tab}
      className="border-lv-line rounded-app-lg border border-dashed"
    >
      <EmptyState
        kind="first-use"
        headingLevel={3}
        title={AREA.pending.title}
        className="py-12"
        actions={
          <ButtonLink
            look="primary"
            href={sellingTabPath(workspaceId, 'setup')}
            data-selling-pending-continue
          >
            {AREA.pending.button}
          </ButtonLink>
        }
      >
        <p className="m-0">{AREA.pending.what[tab]}</p>
        <p className="text-lv-text-3 m-0 mt-2" data-selling-pending-progress>
          {AREA.pending.progress(done, steps.length)}
          {next ? ` ${AREA.pending.next(next)}` : null}
        </p>
      </EmptyState>
    </section>
  );
}

/**
 * A page that was selling and can't now: who stopped it, and what still
 * works. Nothing while it sells, or before it ever could.
 */
export function SellingStopped({
  workspaceId,
  start,
  linkSetup = true,
}: {
  workspaceId: string;
  start: StartSelling | null;
  /** Off on Start selling itself. */
  linkSetup?: boolean;
}) {
  const stopped = start?.facts.stopped;
  if (!stopped) return null;
  const words = AREA.stopped[stopped];
  return (
    <div data-selling-stopped={stopped}>
      <Banner
        tone="warn"
        title={words.title}
        action={
          stopped === 'account' && linkSetup ? (
            <ButtonLink href={sellingTabPath(workspaceId, 'setup')}>
              {AREA.stopped.account.button}
            </ButtonLink>
          ) : null
        }
      >
        {words.body}
      </Banner>
    </div>
  );
}

/**
 * A Selling screen's frame (#1065): the screen's name and its line, then
 * the screen, as wide as the room beside the sub-menu. With `start` and
 * `workspaceId`, it says first when the page can't sell now.
 */
export function SellingFrame({
  tab,
  workspaceId,
  start,
  actions,
  wide = true,
  children,
}: {
  tab: Exclude<SellingTab, 'setup'>;
  workspaceId: string;
  start: StartSelling | null;
  actions?: ReactNode;
  /** Tables take the whole width; forms keep a reading width. */
  wide?: boolean;
  children: ReactNode;
}) {
  const screen = AREA.screens[tab];
  return (
    <main
      data-selling-screen={tab}
      className="font-app flex w-full min-w-0 flex-1 flex-col gap-5 p-4 md:p-6"
    >
      <ScreenHeader
        title={`${CREATOR_SELLING_WORDS.sales.tab}: ${screen.name}`}
        hideTitle
      />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex max-w-180 flex-col gap-1">
          <h2 className="font-app-display text-app-title text-lv-text m-0 font-semibold">
            {screen.name}
          </h2>
          {screen.intro ? (
            <p className="text-lv-text-2 m-0">{screen.intro}</p>
          ) : null}
        </div>
        {/* Help with this screen's words (#1040): the guide, at its part. */}
        <div className="flex flex-wrap items-center gap-2">
          <GuideLink {...SELLING_HELP[tab]} />
          {actions}
        </div>
      </div>
      <div className={cn('flex min-w-0 flex-col gap-5', !wide && 'max-w-180')}>
        <SellingStopped workspaceId={workspaceId} start={start} />
        {children}
      </div>
    </main>
  );
}

/** Buildbase didn't answer: say so, in the screen's frame. */
export function CantCheck() {
  return (
    <p role="alert" className="m-0" data-selling-cant-check>
      {CREATOR_SELLING_WORDS.startSelling.cantCheck}
    </p>
  );
}
