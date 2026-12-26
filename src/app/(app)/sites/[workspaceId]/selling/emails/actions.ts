'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/buildbase';
import { shownEmail } from '@/lib/guest';
import { buyerEmailStore } from '@/lib/selling/buyer-email-store';
import {
  type BuyerEmailErrors,
  buyerEmailMessage,
  checkBuyerEmail,
  chosenPeople,
  SIGNUPS,
  TEST_CODE,
} from '@/lib/selling/buyer-emails';
import { buyerEmailsOn } from '@/lib/selling/buyer-news';
import { sellerForRow } from '@/lib/selling/seller-rows';
import { sellingTabPath } from '@/lib/selling/tabs';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { appUrl } from '@/lib/site';
import { fromForm, refusedAsMessage } from '@/lib/site-action';
import { sellingDb } from '@/lib/selling/db';
import { databases, type SiteAccess, siteAction } from '@/lib/sites';
import { emailConfig, sendTransactionalEmail } from '@/lib/transactional-email';
import { emailContact, mayEmail, newsAudience } from './load';

const WORDS = CREATOR_SELLING_WORDS.buyerEmails;

/** What sending, testing and stopping answer. */
export interface BuyerEmailAnswer {
  ok: boolean;
  message: string;
  errors?: BuyerEmailErrors;
}

/*
 * Writing to buyers (#279). Server actions, so only a person's cookie
 * session reaches them: an AI agent's token works only at /mcp, which has
 * no tool for this. The owner and admins (`manageAudience`, and `seeSales`,
 * whose buyers these are), checked with Buildbase on every call. Everything
 * is worked out again here; the form's number only says what the person
 * was shown.
 */

const no = (message: string, errors?: BuyerEmailErrors): BuyerEmailAnswer => ({
  ok: false,
  message,
  ...(errors ? { errors } : {}),
});

/** Queues the email to everyone it's for. It starts in a few minutes. */
export const sendBuyerEmail = siteAction(
  'manageAudience',
  { workspace: fromForm, refused: refusedAsMessage },
  async (access: SiteAccess, form: FormData): Promise<BuyerEmailAnswer> => {
    if (!access.allows('seeSales') || !(await mayEmail(access)))
      return no(WORDS.refused.notNow);
    const checked = checkBuyerEmail({
      subject: form.get('subject'),
      body: form.get('body'),
    });
    if (checked.errors) return no(WORDS.refused.fix, checked.errors);
    if (!(await emailContact(access))) return no(WORDS.address.title);
    const audience = await newsAudience(access);
    if (!audience) return no(WORDS.cantLoad);
    const choice = String(form.get('itemId') ?? '');
    const people = chosenPeople(audience, choice);
    if (people.length !== Number(form.get('people'))) {
      revalidatePath(sellingTabPath(access.site.workspaceId, 'emails'));
      return no(WORDS.refused.changed);
    }
    const env = await databases();
    const queued = await buyerEmailStore(sellingDb(env), access.site.id).queue({
      sentBy: access.userId,
      sellerId: await sellerForRow(env, access.site.id),
      seller: audience.seller,
      email: checked.email,
      itemId: choice && choice !== SIGNUPS ? choice : null,
      audience:
        choice === SIGNUPS ? 'signups' : choice ? 'product' : 'everyone',
      people,
    });
    if ('refused' in queued) return no(WORDS.refused[queued.refused]);
    revalidatePath(sellingTabPath(access.site.workspaceId, 'emails'));
    return { ok: true, message: WORDS.queued };
  }
);

/** Sends the email, as buyers would get it, to the person writing it. */
export const testBuyerEmail = siteAction(
  'manageAudience',
  { workspace: fromForm, refused: refusedAsMessage },
  async (access: SiteAccess, form: FormData): Promise<BuyerEmailAnswer> => {
    if (!access.allows('seeSales') || !buyerEmailsOn(process.env))
      return no(WORDS.refused.notNow);
    const checked = checkBuyerEmail({
      subject: form.get('subject'),
      body: form.get('body'),
    });
    if (checked.errors) return no(WORDS.refused.fix, checked.errors);
    const [contact, user] = await Promise.all([
      emailContact(access),
      requireUser(),
    ]);
    if (!contact) return no(WORDS.address.title);
    const to = shownEmail(user);
    const config = emailConfig();
    if (!to || !config) return no(WORDS.refused.testFailed);
    const audience = await newsAudience(access);
    const sent = await sendTransactionalEmail(
      config,
      {
        to,
        ...buyerEmailMessage({
          email: checked.email,
          seller: audience?.seller ?? access.site.name,
          contact,
          appUrl,
          handle: access.site.handle,
          code: TEST_CODE,
        }),
      },
      `buyer-email-test-${crypto.randomUUID()}`,
      'buyer-email-test-failed'
    );
    return sent
      ? { ok: true, message: WORDS.tested(to) }
      : no(WORDS.refused.testFailed);
  }
);

/** Cancels an email that hasn't started, or stops the rest of one. */
export const stopBuyerEmail = siteAction(
  'manageAudience',
  { workspace: fromForm, refused: refusedAsMessage },
  async (access: SiteAccess, form: FormData): Promise<BuyerEmailAnswer> => {
    // Stopping works with every switch off: it only ever sends less.
    if (!access.allows('seeSales')) return no(WORDS.refused.notNow);
    const stopped = await buyerEmailStore(
      sellingDb(await databases()),
      access.site.id
    ).stop(String(form.get('email') ?? ''));
    revalidatePath(sellingTabPath(access.site.workspaceId, 'emails'));
    return stopped ? { ok: true, message: WORDS.stopped } : no(WORDS.stopLate);
  }
);
