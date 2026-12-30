'use client';

import { useActionState, useId } from 'react';
import { CancelLine } from '@/components/cancel-line';
import { SeenField, useSeen } from '@/components/seen-field';
import { PressOnce } from '@/components/press-once';
import { WhenLiveNote } from '@/components/when-live';
import type { BadgeShown } from '@/lib/badge';
import { dayWords } from '@/lib/domains';
import { NO_BADGE_FEATURE } from '@/lib/billing';
import { buttonClasses } from '@/lib/button';
import { saveShowBadge } from './actions';
import { BuyForm } from './buy-form';

/**
 * The floating "Get your own page" badge (#8), in Settings > Footer. Every
 * live page shows it in its bottom-left corner. A page that holds the
 * yearly no-badge add-on can switch it off, with the footer's "Made with
 * Levuche" (#659), and the change shows at once,
 * with no publish. Without the add-on, those who manage the page's billing
 * see its price and Buy (the server checks again, prepareBuy), a guest that
 * their email comes first (#1272); everyone else is told to ask an admin.
 * When what the page holds can't be read, nothing is offered.
 */
export function BadgeSetting({
  workspaceId,
  editable,
  showBadge,
  shown,
  canBuy,
  guest = false,
  inspired = 0,
}: {
  workspaceId: string;
  editable: boolean;
  showBadge: boolean;
  shown: BadgeShown;
  canBuy: boolean;
  /** Whether they are a guest, who adds an email before they pay (#1272). */
  guest?: boolean;
  /** How many new pages were made from this page's badge (#8). */
  inspired?: number;
}) {
  const id = useId();
  const [saved, save, saving] = useActionState(saveShowBadge, null);
  const seen = useSeen(showBadge, saved?.seen);
  const owned = shown.owned === true;

  return (
    <section
      data-badge-setting=""
      aria-labelledby={`${id}-title`}
      className="border-lv-line flex flex-col gap-3 border-t pt-4"
    >
      <h3 id={`${id}-title`} className="text-app-body m-0 font-semibold">
        “Get your own page” badge
      </h3>
      <p className="m-0">
        A small button in the bottom-left corner of your live page that lets
        visitors make a page of their own. Hiding it also takes “Made with
        Levuche” out of your footer. Levuche’s policies and Report this page
        stay.
      </p>
      <p data-badge-inspired="" className="text-lv-text-2 m-0">
        {inspired === 0
          ? 'No new pages have come from your badge yet.'
          : inspired === 1
            ? '1 new page has come from your badge.'
            : `${inspired} new pages have come from your badge.`}
      </p>
      {owned ? (
        <form action={save} className="flex flex-col gap-3">
          <input type="hidden" name="workspaceId" value={workspaceId} />
          <SeenField value={seen} />
          <WhenLiveNote when="now" />
          <div className="flex min-h-11 items-center gap-3">
            <input
              id={`${id}-badge`}
              name="showBadge"
              type="checkbox"
              defaultChecked={showBadge}
              disabled={!editable}
              className="accent-lv-primary size-5 shrink-0"
            />
            <label htmlFor={`${id}-badge`} className="font-semibold">
              Show the badge and “Made with Levuche”
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-3 empty:hidden">
            {editable ? (
              <button
                type="submit"
                disabled={saving}
                aria-busy={saving || undefined}
                className={buttonClasses('outline')}
              >
                {saving ? 'Saving…' : 'Save'}
              </button>
            ) : null}
            <p
              role="status"
              data-badge-status=""
              className={`text-app-small m-0 empty:hidden ${saved?.ok === false ? 'text-lv-danger' : ''}`}
            >
              {saved?.message ?? ''}
            </p>
          </div>
        </form>
      ) : null}
      {owned && shown.until ? (
        <p className="text-lv-text-2 text-app-small m-0" data-badge-until="">
          Paid until {dayWords(shown.until)}. If it isn’t renewed, the badge and
          “Made with Levuche” come back then.
        </p>
      ) : null}
      {owned && shown.price && canBuy ? (
        <BuyForm
          feature={NO_BADGE_FEATURE}
          workspaceId={workspaceId}
          className="flex flex-col gap-2"
        >
          <input type="hidden" name="workspaceId" value={workspaceId} />
          <input type="hidden" name="shown" value={shown.asked ?? ''} />
          <PressOnce
            busy="Opening checkout…"
            data-badge-renew=""
            className={buttonClasses('outline', 'self-start')}
          >
            Renew for another year
          </PressOnce>
          <p className="text-lv-text-2 text-app-small m-0">
            Renewing costs {shown.price}; the new year starts when this one
            ends.
          </p>
          <CancelLine />
        </BuyForm>
      ) : null}
      {owned ? null : shown.owned === null ? (
        <p className="m-0" data-badge-unknown="">
          Whether this page can hide the badge can’t be checked right now.
          Reload this page in a moment.
        </p>
      ) : shown.price ? (
        canBuy ? (
          <BuyForm
            feature={NO_BADGE_FEATURE}
            workspaceId={workspaceId}
            className="flex flex-col gap-2"
          >
            <input type="hidden" name="workspaceId" value={workspaceId} />
            <input type="hidden" name="shown" value={shown.asked ?? ''} />
            <PressOnce
              busy="Opening checkout…"
              data-badge-buy=""
              className={buttonClasses('outline', 'self-start')}
            >
              Hide the badge for {shown.price}
            </PressOnce>
            <p className="text-lv-text-2 text-app-small m-0">
              {guest
                ? 'You add your email first, then pay on a secure checkout page.'
                : 'You pay on a secure checkout page, then come back here. Your receipts are kept under Payment.'}
            </p>
            <CancelLine />
          </BuyForm>
        ) : (
          <p className="m-0" data-badge-ask="">
            Hiding the badge costs {shown.price}. Ask an admin of this page to
            buy it.
          </p>
        )
      ) : (
        <p className="m-0" data-badge-soon="">
          Hiding the badge can’t be bought right now.
        </p>
      )}
    </section>
  );
}
