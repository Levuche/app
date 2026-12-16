import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { cn } from '@levuche/kit';
import { ScreenHeader } from '@/components/app-ui/screen-header';
import type { StartSelling } from '@/lib/selling/start-selling';
import { sellingVisible } from '@/lib/selling/switches';
import { sellingTabPath, type SellingTab } from '@/lib/selling/tabs';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { getSite, type SiteAccess } from '@/lib/sites';
import { startSellingFor } from './load';

const AREA = CREATOR_SELLING_WORDS.area;

/**
 * What a Selling screen (#1065) needs before it draws: the page, and its
 * Start selling state. Start selling answers anyone the screen isn't for:
 * where selling doesn't show, those who don't see sales (it says who to
 * ask), and, for screens that need it, a page that can't sell yet.
 * Null `start` when Buildbase didn't answer.
 */
export async function sellingScreen(
  workspaceId: string,
  { needsSale = true }: { needsSale?: boolean } = {}
): Promise<{ access: SiteAccess; start: StartSelling | null }> {
  const access = await getSite(workspaceId);
  const setup = sellingTabPath(workspaceId, 'setup');
  if (!sellingVisible(access.site, process.env) || !access.allows('seeSales'))
    redirect(setup);
  const start = await startSellingFor(access);
  if (start && needsSale && !start.facts.canSell) redirect(setup);
  return { access, start };
}

/**
 * A Selling screen's frame (#1065): the screen's name and its line, then
 * the screen, as wide as the room beside the sub-menu.
 */
export function SellingFrame({
  tab,
  actions,
  wide = true,
  children,
}: {
  tab: Exclude<SellingTab, 'setup'>;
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
        {actions}
      </div>
      <div className={cn('flex min-w-0 flex-col gap-5', !wide && 'max-w-180')}>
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
