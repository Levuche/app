import Link from 'next/link';
import { SettingRow } from '@/components/setting-row';
import { buttonClasses } from '@/lib/button';
import { siteStore } from '@/lib/db';
import { readSellerContact } from '@/lib/seller-contact';
import { sellingPaths } from '@/lib/selling/gates';
import { sellingVisible } from '@/lib/selling/switches';
import {
  SELLING_TABS,
  sellingTabPath,
  type SellingTab,
} from '@/lib/selling/tabs';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { database, type SiteAccess } from '@/lib/sites';
import { DownloadFiles } from './download-files';
import { startSellingFor } from './load';
import { SellerContactForm } from './seller-contact';
import {
  SellerFigures,
  SellerOrders,
  SellerPayments,
  SellerProducts,
} from './seller-screens';

const WORDS = CREATOR_SELLING_WORDS.settingsRow;
const STEPS = CREATOR_SELLING_WORDS.startSelling.steps;

/**
 * The row's tabs (#1034), as links so the tab is in the address. On a
 * phone they scroll sideways rather than wrap.
 */
function Tabs({ workspaceId, tab }: { workspaceId: string; tab: SellingTab }) {
  return (
    <nav aria-label={WORDS.tabsLabel} className="-mx-1 overflow-x-auto px-1">
      <ul className="border-lv-line m-0 flex min-w-max list-none gap-1 border-b p-0">
        {SELLING_TABS.map((one) => (
          <li key={one}>
            <Link
              href={sellingTabPath(workspaceId, one)}
              aria-current={one === tab ? 'page' : undefined}
              data-selling-tab={one}
              className="text-lv-text-2 hover:text-lv-text aria-[current=page]:border-lv-accent aria-[current=page]:text-lv-text -mb-px inline-flex min-h-11 items-center border-b-2 border-transparent px-3 font-semibold"
            >
              {WORDS.tabs[one]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * Beside the tab at 1200px and wider, under it on smaller screens: the
 * page can sell, and what's left of Start selling's steps, each a link
 * there.
 */
function Status({
  workspaceId,
  left,
}: {
  workspaceId: string;
  left: { step: keyof typeof STEPS; done: boolean }[];
}) {
  const open = left.filter((one) => !one.done);
  return (
    <aside
      data-selling-status
      className="border-lv-line rounded-app-md flex flex-col gap-3 self-start border p-4"
    >
      <h3 className="text-app-body-strong m-0 font-semibold">{WORDS.status}</h3>
      <p className="m-0">{WORDS.canSell}</p>
      <h4 className="text-app-small text-lv-text-2 m-0 font-semibold">
        {WORDS.left}
      </h4>
      {open.length ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0" data-selling-left>
          {open.map(({ step }) => (
            <li key={step}>
              <Link
                href={sellingPaths(workspaceId).startSelling}
                className="text-lv-link font-semibold underline-offset-4 hover:underline"
              >
                {STEPS[step].title}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-lv-text-2 m-0" data-selling-left-none>
          {WORDS.nothingLeft}
        </p>
      )}
    </aside>
  );
}

/** A part of the row: a small heading and Buildbase's screen under it. */
function Part({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="border-lv-line flex min-w-0 flex-col gap-3 border-t pt-4 first:border-t-0 first:pt-0">
      <h3 className="text-app-body-strong m-0 font-semibold">{title}</h3>
      {children}
    </section>
  );
}

/**
 * Settings > Selling (#187): once the page can sell, four tabs (#1034):
 * Overview (the seller's sales figures), Products (its products and the
 * files its downloads give, #779), Orders (orders and refunds) and
 * Payments (Stripe, payouts and how buyers reach the seller, `sell`), in
 * Buildbase's own screens, with what's left beside them; before that, a
 * way to Start selling. Only where selling
 * shows, and only for those who may see sales (the owner and admins,
 * `seeSales`); Stripe and the Seller terms stay the owner's
 * (`connectPayouts`), products and refunds the owner's and admins'
 * (`sell`). Buildbase checks each again.
 */
export async function SellingSettingsRow({
  access,
  open,
  tab = 'overview',
}: {
  access: SiteAccess;
  open: boolean;
  /** The tab shown once the page can sell (#1034), from `?tab=`. */
  tab?: SellingTab;
}) {
  const { site, allows } = access;
  if (!sellingVisible(site, process.env)) return null;
  const { workspaceId } = site;
  const start = allows('seeSales') ? await startSellingFor(access) : null;
  const canSell = Boolean(start?.facts.canSell);
  const contact = start
    ? readSellerContact(
        await siteStore(await database(), { workspaceId }).legal(site.id)
      )
    : null;
  const contactPart = (
    <Part title={WORDS.contact}>
      <SellerContactForm
        workspaceId={workspaceId}
        canManage={allows('sell')}
        contact={contact}
      />
    </Part>
  );
  return (
    <SettingRow
      id="selling"
      title={WORDS.name}
      value={canSell ? WORDS.value : WORDS.setUp}
      open={open}
    >
      {!allows('seeSales') ? (
        <p className="m-0" data-selling-ask>
          {WORDS.askAdmin}
        </p>
      ) : !start ? (
        <p role="alert" className="m-0" data-selling-cant-check>
          {CREATOR_SELLING_WORDS.startSelling.cantCheck}
        </p>
      ) : !canSell ? (
        <>
          <p className="m-0">{WORDS.setUp}</p>
          <Link
            href={sellingPaths(workspaceId).startSelling}
            className={buttonClasses('primary', 'self-start')}
          >
            {WORDS.startSelling}
          </Link>
          {contactPart}
        </>
      ) : (
        <div
          data-selling-settings
          data-selling-tab-shown={tab}
          className="flex min-w-0 flex-col gap-4"
        >
          <Tabs workspaceId={workspaceId} tab={tab} />
          <div className="grid min-w-0 gap-4 min-[1200px]:grid-cols-[minmax(0,1fr)_18rem]">
            <div className="flex min-w-0 flex-col gap-4">
              {tab === 'overview' ? (
                <Part title={WORDS.stats}>
                  <SellerFigures workspaceId={workspaceId} />
                </Part>
              ) : tab === 'products' ? (
                <>
                  <Part title={WORDS.products}>
                    <SellerProducts
                      workspaceId={workspaceId}
                      canManage={allows('sell')}
                    />
                  </Part>
                  <Part title={WORDS.files}>
                    <DownloadFiles
                      workspaceId={workspaceId}
                      canManage={allows('sell')}
                    />
                  </Part>
                </>
              ) : tab === 'orders' ? (
                <Part title={WORDS.sales}>
                  <SellerOrders
                    workspaceId={workspaceId}
                    canManage={allows('sell')}
                  />
                </Part>
              ) : (
                <>
                  <Part title={WORDS.seller}>
                    <SellerPayments
                      workspaceId={workspaceId}
                      canManage={allows('connectPayouts')}
                      showStats={false}
                      pageName={site.name}
                    />
                  </Part>
                  {contactPart}
                </>
              )}
            </div>
            <Status workspaceId={workspaceId} left={start?.steps ?? []} />
          </div>
        </div>
      )}
    </SettingRow>
  );
}
