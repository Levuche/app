'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/buildbase';
import { siteStore } from '@/lib/db';
import { PART } from '@/lib/draft-saves';
import { sameJson } from '@/lib/same-json';
import { savePart } from '@/lib/saved-part';
import { anyJson, seenIn } from '@/lib/seen';
import {
  checkSellerContact,
  readSellerContact,
  type SellerContact,
  withSellerContact,
} from '@/lib/seller-contact';
import { recordHolder } from '@/lib/selling/holder';
import { bookingFeedStore } from '@/lib/selling/booking-feed';
import { refuseAgentHeaders } from '@/lib/selling/person-only';
import { sellingRecords } from '@/lib/selling/records';
import { agreeOnStartSelling } from '@/lib/selling/start-agree';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { fromForm, refusedByThrowing } from '@/lib/site-action';
import {
  database,
  keepBeforeAgreeing,
  type SiteAccess,
  siteAction,
} from '@/lib/sites';
import { startSellingFor } from './load';

/**
 * Agree and continue on Start selling (#187). A server action, so only a
 * person's cookie session reaches it: an AI agent's token works only at
 * /mcp, which has no tool for this, and agreeOnStartSelling refuses any
 * actor but the dashboard. Only the page's owner agrees (`connectPayouts`,
 * decided in #431), checked with Buildbase on every call. Start selling is
 * worked out again here; nothing from the form is trusted but the tick
 * and what the page showed, which must still be what it shows now.
 */
export const agreeOnStart = siteAction(
  'connectPayouts',
  { workspace: fromForm, refused: refusedByThrowing },
  async (access: SiteAccess, form: FormData) => {
    const user = await requireUser();
    const { site } = access;
    const { workspaceId } = site;
    const db = await database();
    const country = (await headers()).get('cf-ipcountry');
    const actor = { userId: user.id, via: 'dashboard' } as const;
    const outcome = await agreeOnStartSelling({
      actor,
      given: {
        ticked: form.get('agree') === 'yes',
        version: String(form.get('version') ?? ''),
        textHash: String(form.get('textHash') ?? ''),
        feeRuleHash: String(form.get('feeRuleHash') ?? ''),
      },
      load: () => startSellingFor(access),
      country: country && /^[A-Z]{2}$/.test(country) ? country : null,
      record: (given) =>
        sellingRecords(db, workspaceId).recordConsent(actor, site.id, given),
      holder: () =>
        recordHolder(db, site.id, user.id, new Set(access.memberNames.keys())),
      keep: keepBeforeAgreeing,
    });
    revalidatePath(`/sites/${workspaceId}`, 'layout');
    redirect(`/sites/${workspaceId}/selling/setup?done=${outcome}#sellerTerms`);
  }
);

/**
 * Makes the private address a calendar app reads this page's bookings from
 * (the one before ends), or ends it with none after (#372). The owner and
 * admins (`sell`), a person only: a request with an agent's token is
 * refused before anything is read.
 */
export const setBookingFeed = siteAction(
  'sell',
  { workspace: fromForm, refused: refusedByThrowing },
  async (access: SiteAccess, form: FormData) => {
    refuseAgentHeaders(await headers());
    const user = await requireUser();
    const { id, workspaceId } = access.site;
    const store = bookingFeedStore(await database(), workspaceId);
    if (form.get('do') === 'end') await store.end(id);
    else await store.make(id, user.id);
    revalidatePath(`/sites/${workspaceId}/selling/bookings`);
  }
);

export type SellerContactResult = {
  ok: boolean;
  message: string;
  /** What to fix, by field. */
  errors?: Partial<Record<'email' | 'address', string>>;
  /** Once saved, the contact as saved, as the form's next `seen` (#437). */
  seen?: SellerContact | null;
} | null;

const SAVE_AGAIN = 'That didn’t save. Reload and try again.';

/**
 * Saves how buyers reach the seller (the email they write to and the
 * address they see), from Settings > Selling. Kept with the policy links
 * (sites.legal) in the draft, so buyers see it once the page is published.
 * The owner and admins can (`sell`), checked with Buildbase on every call,
 * and only over the contact the screen showed (#437). A server action, so
 * an AI agent's token never reaches it.
 */
export const saveSellerContact = siteAction(
  'sell',
  {
    workspace: fromForm,
    refused: (message: string): SellerContactResult => ({
      ok: false,
      message,
    }),
  },
  async (
    access: SiteAccess,
    _previous: SellerContactResult,
    form: FormData
  ): Promise<SellerContactResult> => {
    const workspaceId = access.site.workspaceId;
    const seen = seenIn(form, anyJson);
    if (seen === undefined) return { ok: false, message: SAVE_AGAIN };
    const checked = checkSellerContact({
      email: form.get('email'),
      address: form.get('address'),
    });
    if (checked.errors)
      return {
        ok: false,
        message: CREATOR_SELLING_WORDS.sellerContact.fix,
        errors: checked.errors,
      };
    const store = siteStore(await database(), { workspaceId });
    const saved = await savePart(access, PART.sellerContact(), async () => {
      let changed = false;
      const links = await store.changeLegal(access.site.id, (links) => {
        changed = !sameJson(readSellerContact(links), seen);
        return changed ? null : withSellerContact(links, checked.contact);
      });
      return changed ? 'changed' : links;
    });
    if (!saved.ok) return { ok: false, message: saved.changed ?? SAVE_AGAIN };
    revalidatePath(`/sites/${workspaceId}`, 'layout');
    return {
      ok: true,
      message: CREATOR_SELLING_WORDS.sellerContact.saved,
      seen: readSellerContact(saved.value),
    };
  }
);
