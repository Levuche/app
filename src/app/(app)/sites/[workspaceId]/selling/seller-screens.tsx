'use client';

import {
  SellerBookings,
  SELLER_STATUS_DISPLAY,
  SellerHome,
  SellerStats,
  SellerStatusBadge,
  SellerStripeFrame,
  SellerTaxChoice,
  sellerAbilities,
  sellerDisplayStatus,
  sellerPayoutsOff,
  useSellerBookings,
  useSellerTax,
  useSelling,
  type SellerDetailsInput,
} from '@buildbase/sdk/react';
import { useState } from 'react';
import { Button, ButtonLink } from '@/components/app-ui/button';
import { Card } from '@/components/app-ui/card';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';

const ACCOUNT = CREATOR_SELLING_WORDS.area.account;
const TAX = CREATOR_SELLING_WORDS.area.tax;

/*
 * Buildbase's own seller screens (#187), for the page's workspace: the
 * seller's status, Stripe onboarding and payouts (SellerHome) and its sales
 * figures (SellerStats). Products and orders are the app's own tables
 * (#1035, #1036). Buildbase checks
 * the person's permissions again on every call; `canManage` only hides
 * what they couldn't do anyway. Stripe's own screens load through the
 * provider's loadConnectAndInitialize (buildbase-provider.tsx).
 */

/**
 * The payments step: Stripe onboarding, then the seller's status. Who
 * sells (#1554), when the contact step asked it, goes along as
 * `sellerDetails`, so Buildbase's own Start selling form doesn't ask it
 * again; without a legal name its form asks, while Buildbase asks sellers
 * for it at all (`selling.needsSellerDetails`).
 */
export function SellerPayments({
  workspaceId,
  canManage,
  showStats = false,
  pageName,
  sellerDetails,
  contactEmail,
}: {
  workspaceId: string;
  canManage: boolean;
  showStats?: boolean;
  /**
   * The page's name, as the name buyers see when selling starts (#1038).
   * Without it, the name can come from the payments account and be cut
   * short, in capitals, on the buy page, order page and receipt.
   */
  pageName?: string;
  /** Who sells, as the contact step saved it (sellerDetailsOf), or null. */
  sellerDetails?: SellerDetailsInput | null;
  /** The email buyers write to, to start the payments account's with. */
  contactEmail?: string;
}) {
  return (
    <div data-seller-home className="min-w-0">
      <SellerHome
        subject={workspaceId}
        canManage={canManage}
        defaultDisplayName={pageName?.trim() || undefined}
        defaultEmail={contactEmail || undefined}
        sellerDetails={sellerDetails ?? undefined}
        showStats={showStats}
        title={null}
        description={null}
      />
    </div>
  );
}

/** The seller's own sales figures, on Selling > Overview (#1065). */
export function SellerFigures({ workspaceId }: { workspaceId: string }) {
  return (
    <div data-seller-stats className="min-w-0">
      <SellerStats subject={workspaceId} title={null} />
    </div>
  );
}

/**
 * Selling > Payouts' account line (#1065 follow-up): the payments
 * account's name and status, whether payouts are on, and a Refresh that
 * reads it from Stripe again. When payouts are off, the owner gets a link
 * to Bank account, where Stripe asks for what's missing.
 */
export function PayoutsAccount({
  workspaceId,
  bankHref,
}: {
  workspaceId: string;
  /** Bank account's address; null for someone who can't open it. */
  bankHref: string | null;
}) {
  const { seller, selling, loading, error, syncing, sync } =
    useSelling(workspaceId);
  // Before the first read starts (the session is still loading), the hook
  // has no seller, no error and is not loading yet: that is a wait, not a
  // failure, so it shows the waiting card and not "can't show".
  if (!seller && (loading || !error))
    return (
      <Card data-payouts-account aria-busy>
        <p className="text-lv-text-2 m-0">{ACCOUNT.label}</p>
      </Card>
    );
  if (!seller)
    return (
      <p role="alert" className="m-0" data-payouts-account-error>
        {error ?? ACCOUNT.cantLoad}
      </p>
    );
  const status =
    seller.displayStatus &&
    Object.prototype.hasOwnProperty.call(
      SELLER_STATUS_DISPLAY,
      seller.displayStatus
    )
      ? seller.displayStatus
      : sellerDisplayStatus(seller, selling?.approval);
  const abilities =
    typeof seller.abilities?.canSell === 'boolean' &&
    typeof seller.abilities.canGetPaid === 'boolean'
      ? seller.abilities
      : sellerAbilities(seller, selling?.approval);
  const off = sellerPayoutsOff(seller, abilities);
  const line = !abilities.canSell
    ? ACCOUNT.cantSell
    : off || !abilities.canGetPaid
      ? ACCOUNT.payoutsOff
      : ACCOUNT.payoutsOn;
  return (
    <Card data-payouts-account className="flex flex-wrap items-center gap-3">
      <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
        <p className="text-lv-text-2 text-app-small m-0">{ACCOUNT.label}</p>
        <div className="flex flex-wrap items-center gap-2">
          <p
            className="text-app-heading text-lv-text m-0 font-semibold"
            data-payouts-account-name
          >
            {seller.displayName}
          </p>
          <SellerStatusBadge status={status} />
        </div>
        <p className="text-lv-text-2 m-0" data-payouts-account-line>
          {line}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {(off || !abilities.canGetPaid) && bankHref ? (
          <ButtonLink href={bankHref} data-payouts-fix-bank>
            {ACCOUNT.fixBank}
          </ButtonLink>
        ) : null}
        <Button
          look="ghost"
          loading={syncing}
          onClick={() => void sync()}
          data-payouts-refresh
        >
          {ACCOUNT.refresh}
        </Button>
      </div>
    </Card>
  );
}

/**
 * One of Stripe's own account screens, the width of the room: payouts
 * and balance, the account and bank details, or documents. Buildbase
 * opens the session; Stripe draws it.
 */
export function SellerStripeScreen({
  workspaceId,
  screen,
}: {
  workspaceId: string;
  screen: 'payouts' | 'bank' | 'documents';
}) {
  const at = STRIPE_SCREENS[screen];
  return (
    <div data-seller-stripe={screen} className="min-w-0">
      <SellerStripeFrame
        subject={workspaceId}
        component={at.component}
        sections={[at.section]}
      />
    </div>
  );
}

const STRIPE_SCREENS = {
  payouts: { component: 'payouts', section: 'payouts' },
  bank: { component: 'account-management', section: 'management' },
  documents: { component: 'documents', section: 'documents' },
} as const;

/**
 * Selling > Bookings (#372): Buildbase's own list of the page's bookings,
 * with cancel, move and who came. Over it, a word on any booking that took
 * a time already full (paid after its hold ran out), and what to do.
 */
export function SellerCalls({
  workspaceId,
  canManage,
}: {
  workspaceId: string;
  canManage: boolean;
}) {
  // From when the screen opened: a booking that's over has nothing to do.
  const [from] = useState(() => new Date().toISOString());
  const { data } = useSellerBookings(workspaceId, {
    status: 'confirmed',
    from,
    limit: 100,
  });
  const over = data.filter((one) => one.overbooked).length;
  return (
    <div data-seller-bookings className="flex min-w-0 flex-col gap-4">
      {over ? (
        <p role="status" className="m-0 font-semibold" data-bookings-overbooked>
          {CREATOR_SELLING_WORDS.bookings.overbooked(over)}
        </p>
      ) : null}
      <SellerBookings
        subject={workspaceId}
        canManage={canManage}
        title={null}
        description={null}
      />
    </div>
  );
}

/** Selling > Tax at checkout: Buildbase's own tax choice. */
export function SellerTax({
  workspaceId,
  canManage,
}: {
  workspaceId: string;
  canManage: boolean;
}) {
  const { data, loading, error } = useSellerTax(workspaceId);
  // As for the payments account: no data and no error yet is a wait.
  if (!data && (loading || !error)) return <div data-seller-tax aria-busy />;
  if (!data)
    return (
      <p role="alert" className="m-0" data-seller-tax data-seller-tax-error>
        {error ?? TAX.cantLoad}
      </p>
    );
  // Buildbase draws nothing when the seller has no choice to make; say
  // what happens instead, so the screen isn't empty.
  if (!data.canChoose)
    return (
      <p className="text-lv-text-2 m-0" data-seller-tax data-seller-tax-set>
        {data.effective === 'off' ? TAX.setOff : TAX.setOn}
      </p>
    );
  return (
    <div data-seller-tax className="min-w-0">
      <SellerTaxChoice
        subject={workspaceId}
        canManage={canManage}
        title={null}
      />
    </div>
  );
}
