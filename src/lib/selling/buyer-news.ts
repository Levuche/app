/*
 * A buyer saying yes to emails from the creator (#279). The buy page shows
 * an unticked box; a tick is kept as a `seller-news` row in buyer_consents
 * by order id, with the version of the words the buyer read and never
 * their email. Only buyers with that row are ever emailed: everyone who
 * bought before the box, or left it empty, gets nothing but their receipt.
 *
 * Off until the deploy sets BUYER_EMAILS to "on", in the app and the sites
 * Worker alike, so nobody is asked before creators can write to them. A
 * free claim never shows the box: nothing proves the email typed there is
 * the claimer's (#343). Plain data and functions for both Workers and
 * node's tests.
 */
import { readSellerContact } from '../seller-contact.ts';

/** The deploy's settings, as process.env or a Worker's env holds them. */
export type BuyerEmailsEnv =
  { BUYER_EMAILS?: string } | Readonly<Record<string, string | undefined>>;

/** Whether creators can email buyers here, and buyers are asked. */
export const buyerEmailsOn = (env: BuyerEmailsEnv) =>
  env.BUYER_EMAILS?.trim() === 'on';

/** The box's name in the buy page's form, as ui's BuySummary posts it. */
export const NEWS_FIELD = 'newsConsent';

/** The yes, as buyer_consents keeps it (BUYER_CONSENTS). */
export const NEWS_CONSENT = 'seller-news' as const;

/**
 * The version of the box's words (BUYER_SELLING_WORDS.checkout.news). Raise
 * it when they change, so each yes names the words it was given to.
 */
export const NEWS_WORDING_VERSION = '1';

/** Whether the buyer ticked the box. Anything but its own value is a no. */
export const saidYesToNews = (form: Pick<FormData, 'get'>) =>
  form.get(NEWS_FIELD) === 'yes';

/*
 * One reminder of a checkout left unpaid (#279): a second unticked box. A
 * tick is kept the same way, as a `checkout-reminder` row, and the sites
 * Worker's job emails that buyer once, a day later, if the order is still
 * unpaid (checkout-reminder-run.ts). Not asked for a free claim, which has
 * nothing to pay, nor for a tip: nobody is chased for a gift. Nor on a page
 * without a postal address, which such an email needs: a box we couldn't
 * keep the promise of is never shown.
 */

/** The box's name in the buy page's form. */
export const REMINDER_FIELD = 'remindMe';
export const REMINDER_CONSENT = 'checkout-reminder' as const;
/** Raised when BUYER_SELLING_WORDS.checkout.remind changes. */
export const REMINDER_WORDING_VERSION = '1';

/** Whether this buy page offers the reminder. */
export const asksToRemind = (
  env: BuyerEmailsEnv,
  sale: { claim: boolean; tip: boolean; legal: unknown }
) =>
  buyerEmailsOn(env) &&
  !sale.claim &&
  !sale.tip &&
  Boolean(readSellerContact(sale.legal)?.address);

export const saidYesToReminder = (form: Pick<FormData, 'get'>) =>
  form.get(REMINDER_FIELD) === 'yes';
