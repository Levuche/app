'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { currentSessionId, requireUser } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import { siteStore } from '@/lib/db';
import { PART } from '@/lib/draft-saves';
import { sameJson } from '@/lib/same-json';
import { savePart } from '@/lib/saved-part';
import { anyJson, seenIn } from '@/lib/seen';
import {
  checkSellerContact,
  checkWhoSells,
  readSellerDetails,
  type SellerDetails,
  withSellerContact,
  withWhoSells,
} from '@/lib/seller-contact';
import { recordHolder } from '@/lib/selling/holder';
import { bookingFeedStore } from '@/lib/selling/booking-feed';
import { refuseAgentHeaders } from '@/lib/selling/person-only';
import { sellingRecords } from '@/lib/selling/records';
import {
  type KnownDetails,
  sendSellerDetails,
  type SellerDetailsSent,
  whatChanged,
} from '@/lib/selling/seller-details';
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

/** The fields of the seller's forms; a form has the ones it asks. */
type SellerField = 'legalName' | 'kind' | 'email' | 'address';

export type SellerContactResult = {
  ok: boolean;
  message: string;
  /** What to fix, by field. */
  errors?: Partial<Record<SellerField, string>>;
  /** Not saved: what was typed, so the form keeps it. */
  typed?: Record<SellerField, string>;
  /** Once saved, the details as saved, as the form's next `seen` (#437). */
  seen?: SellerDetails;
  /** Once saved, who sells as Buildbase has it now, the next `known`. */
  known?: KnownDetails;
} | null;

const SAVE_AGAIN = 'That didn’t save. Reload and try again.';
const CONTACT = CREATOR_SELLING_WORDS.sellerContact;

/**
 * Saves how buyers reach the seller (the email they write to and the
 * address they see) and, while Buildbase asks for it, who sells by law
 * (#1554), from Start selling and Selling > Seller details. A form saves the
 * fields it has: payments asks who sells before there's an email. Kept with
 * the policy links (sites.legal) in the draft, so buyers see the contact
 * once the page is published; what changed of who sells goes to Buildbase
 * at once, for the orders from now on. The owner and admins can (`sell`),
 * checked with Buildbase on every call, and only over the details the screen
 * showed (#437). A server action, so an AI agent's token never reaches it.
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
    const given = (name: SellerField) => String(form.get(name) ?? '');
    const typed = {
      legalName: given('legalName'),
      kind: given('kind'),
      email: given('email'),
      address: given('address'),
    };
    const seen = seenIn(form, anyJson);
    if (seen === undefined) return { ok: false, message: SAVE_AGAIN, typed };
    const asksWho = form.has('legalName');
    const asksEmail = form.has('email') || !asksWho;
    const who = asksWho ? checkWhoSells(typed) : null;
    const contact = asksEmail ? checkSellerContact(typed) : null;
    if (who?.errors || contact?.errors) {
      const errors = { ...who?.errors, ...contact?.errors };
      // Taken away, not just never given: say why it has to stay.
      if (
        errors.legalName &&
        !typed.legalName.trim() &&
        readSellerDetails({ contact: seen }).legalName
      )
        errors.legalName = CONTACT.nameNeeded;
      return { ok: false, message: CONTACT.fix, errors, typed };
    }
    const store = siteStore(await database(), { workspaceId });
    // What the form knew Buildbase to have; a form without it, what's saved.
    const known = readSellerDetails({
      contact: seenIn(form, anyJson, 'known') ?? seen,
    });
    let told = 'not-needed' as SellerDetailsSent;
    const saved = await savePart(access, PART.sellerContact(), async () => {
      // Buildbase first: refused there, nothing is saved here either, so the
      // next try sends the same change instead of finding it saved.
      if (who) {
        const now = readSellerDetails(await store.legal(access.site.id));
        if (!sameJson(now, seen)) return 'changed';
        told = await sendSellerDetails({
          serverUrl: buildbase.serverUrl,
          sessionId: await currentSessionId(),
          workspaceId,
          changed: whatChanged(who.who, known),
        });
        if (told === 'failed') return false;
      }
      let changed = false;
      const links = await store.changeLegal(access.site.id, (links) => {
        changed = !sameJson(readSellerDetails(links), seen);
        if (changed) return null;
        const next = contact
          ? withSellerContact(links, contact.contact)
          : links;
        return who ? withWhoSells(next, who.who) : next;
      });
      return changed ? 'changed' : links;
    });
    if (!saved.ok)
      return { ok: false, message: saved.changed ?? SAVE_AGAIN, typed };
    revalidatePath(`/sites/${workspaceId}`, 'layout');
    const now = readSellerDetails(saved.value);
    return {
      ok: true,
      message: told === 'sent' ? CONTACT.savedWho : CONTACT.saved,
      seen: now,
      ...(who
        ? {
            known: {
              legalName: now.legalName,
              business: now.business,
              address: now.address,
            },
          }
        : {}),
    };
  }
);
