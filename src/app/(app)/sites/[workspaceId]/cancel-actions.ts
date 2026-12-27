'use server';

import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { requireUser } from '@/lib/buildbase';
import { CANCEL_WORDS, canCancel, purchasesHeld } from '@/lib/cancel';
import {
  type Cancelled,
  confirmToPerson,
  tellOthers,
} from '@/lib/cancel-email';
import { askCancel } from '@/lib/cancel-store';
import { shownEmail, shownName } from '@/lib/guest';
import { alertConfig } from '@/lib/report-alert';
import { fromForm, refusedAsMessage } from '@/lib/site-action';
import { database, listAddOns, type SiteAccess, siteAction } from '@/lib/sites';
import { emailConfig } from '@/lib/transactional-email';

/** What the Changed your mind? part says after Confirm withdrawal. */
export interface CancelAnswer {
  ok: boolean;
  message: string;
}

/**
 * "Confirm withdrawal": keeps that something bought from Levuche for this
 * page is cancelled, within 14 days of paying (src/lib/cancel.ts), and
 * emails the confirmation. What the page holds and when it was paid are read
 * from Buildbase again here, whatever the screen showed. No money moves: the
 * Levuche team pays it back in Buildbase, and Buildbase's event then takes
 * the page or the extra back (src/lib/billing-events.ts). The owner and
 * admins only; AI agents have no tool for it.
 */
export const cancelPurchase = siteAction(
  'cancelPurchase',
  { workspace: fromForm, refused: refusedAsMessage },
  async (
    access: SiteAccess,
    _previous: CancelAnswer | null,
    form: FormData
  ): Promise<CancelAnswer> => {
    const workspaceId = fromForm(form);
    const grantId = String(form.get('grantId') ?? '');
    const offers = await listAddOns(workspaceId);
    if (!offers) return { ok: false, message: CANCEL_WORDS.unknown };
    const purchase = purchasesHeld(offers).find(
      (one) => one.grantId === grantId
    );
    if (!purchase || !canCancel(purchase.paidAt))
      return { ok: false, message: CANCEL_WORDS.gone };

    const user = await requireUser();
    const { row, fresh } = await askCancel(
      await database(),
      { siteId: access.site.id, workspaceId, userId: user.id },
      purchase
    );
    const one: Cancelled = {
      id: row.id,
      handle: access.site.handle,
      name: purchase.name,
      after: purchase.after,
      paidAt: row.paidAt,
      askedAt: row.askedAt,
    };
    const config = emailConfig();
    const email = shownEmail(user);
    // Waited for, so the screen can say whether it went. A second press
    // carries the same key, so Buildbase sends it once.
    const sent = await confirmToPerson(config, one, {
      name: shownName(user),
      email,
    });
    if (fresh)
      after(() =>
        tellOthers(one, {
          config,
          workspaceId,
          personEmail: email,
          team: alertConfig(),
        })
      );
    revalidatePath(`/sites/${workspaceId}`, 'layout');
    return {
      ok: true,
      message: sent ? CANCEL_WORDS.done(email) : CANCEL_WORDS.doneNoEmail,
    };
  }
);
