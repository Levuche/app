import Link from 'next/link';
import { SettingRow } from '@/components/setting-row';
import { buttonClasses } from '@/lib/button';
import { siteStore } from '@/lib/db';
import { readSellerContact } from '@/lib/seller-contact';
import { sellingPaths } from '@/lib/selling/gates';
import { sellingVisible } from '@/lib/selling/switches';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { database, type SiteAccess } from '@/lib/sites';
import { DownloadFiles } from './download-files';
import { startSellingFor } from './load';
import { SellerContactForm } from './seller-contact';
import { SellerOrders, SellerPayments, SellerProducts } from './seller-screens';

const WORDS = CREATOR_SELLING_WORDS.settingsRow;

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
 * Settings > Selling (#187): once the page can sell, the seller's status
 * and payouts, its products, the files its downloads give (#779), and its
 * orders and refunds, in Buildbase's own screens, and how buyers reach the
 * seller (the contact details, `sell`); before that, a way to Start selling. Only where selling
 * shows, and only for those who may see sales (the owner and admins,
 * `seeSales`); Stripe and the Seller terms stay the owner's
 * (`connectPayouts`), products and refunds the owner's and admins'
 * (`sell`). Buildbase checks each again.
 */
export async function SellingSettingsRow({
  access,
  open,
}: {
  access: SiteAccess;
  open: boolean;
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
        <div data-selling-settings className="flex flex-col gap-4">
          <Part title={WORDS.seller}>
            <SellerPayments
              workspaceId={workspaceId}
              canManage={allows('connectPayouts')}
              showStats
            />
          </Part>
          {contactPart}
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
          <Part title={WORDS.sales}>
            <SellerOrders
              workspaceId={workspaceId}
              canManage={allows('sell')}
            />
          </Part>
        </div>
      )}
    </SettingRow>
  );
}
