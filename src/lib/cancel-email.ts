// The emails when a creator cancels something they bought (./cancel.ts): the
// confirmation the law asks for, to the person who pressed and to the page's
// owner and admins, and a note to the Levuche team to pay it back. The
// record is saved before any of this runs, so a failed email never undoes a
// cancellation. No amounts and no Buildbase ids. Relative imports only, so
// it's tested in plain Node (./cancel-email.test.ts).
import {
  CANCEL_DAYS,
  payBackBy,
  REFUND_POLICY_URL,
  REFUND_WORKDAYS,
} from './cancel.ts';
import { dayWords } from './domains.ts';
import { CONTACT_URL } from './fonts.ts';
import { siteAddress } from './handle.ts';
import { noticeRecipients } from './notice-recipients.ts';
import {
  type EmailConfig,
  sendTransactionalEmail,
} from './transactional-email.ts';

const LABEL = 'cancel-email-failed';

/** What was cancelled, for both emails. */
export interface Cancelled {
  /** The cancellation's own id, so a retry sends nothing twice. */
  id: string;
  handle: string;
  /** purchaseName's words, such as "Your page". */
  name: string;
  /** afterRefund's words. */
  after: string;
  paidAt: string | null;
  askedAt: string;
}

/** "27 December 2026 at 10:42 GMT": the day and time the law asks for. */
export const momentWords = (iso: string) =>
  `${dayWords(iso)} at ${iso.slice(11, 16)} GMT`;

const paidWords = (paidAt: string | null) =>
  paidAt ? `, paid on ${dayWords(paidAt)}` : '';

/** The confirmation: what was cancelled, when, and what happens next. */
export function confirmationMessage(one: Cancelled, person: string) {
  const address = siteAddress(one.handle);
  return {
    subject: `You cancelled: ${one.name} (${address})`,
    text: [
      person ? `Hi ${person},` : 'Hi,',
      `We got your cancellation on ${momentWords(one.askedAt)}.`,
      `What you cancelled: ${one.name}, for ${address}${paidWords(one.paidAt)}.`,
      `We send everything you paid for it back to the card you paid with, usually within ${REFUND_WORKDAYS} working days. Your bank may take a few more days to show it.`,
      `Once it’s paid back: ${one.after}`,
      `Didn’t you or a teammate do this? Write to us: ${CONTACT_URL}`,
      `Our Refund policy: ${REFUND_POLICY_URL}`,
    ].join('\n\n'),
  };
}

/** The note to the team: what to pay back, by when and where. */
export function teamMessage(one: Cancelled, appUrl: string) {
  const address = siteAddress(one.handle);
  return {
    subject: `Money to pay back: ${one.name} (${address})`,
    text: [
      `Someone cancelled ${one.name} for ${address}${paidWords(one.paidAt)}, on ${momentWords(one.askedAt)}.`,
      one.paidAt
        ? `It’s within ${CANCEL_DAYS} days of paying, so pay all of it back by ${dayWords(payBackBy(one.askedAt))}.`
        : `Levuche couldn’t read when it was paid. If it’s within ${CANCEL_DAYS} days of paying, pay all of it back by ${dayWords(payBackBy(one.askedAt))}.`,
      'In Buildbase, open Billing, then Grants, find the page’s purchase, press Refund and take the add-on back too. Levuche does the rest.',
      `See everything still to pay back: ${appUrl}/staff#cancellations`,
    ].join('\n\n'),
  };
}

/** Sends the confirmation to whoever cancelled. False when it didn't go. */
export async function confirmToPerson(
  config: EmailConfig | null,
  one: Cancelled,
  person: { name: string; email: string },
  fetchFn: typeof fetch = fetch
): Promise<boolean> {
  if (!config || !person.email) return false;
  return sendTransactionalEmail(
    config,
    { to: person.email, ...confirmationMessage(one, person.name) },
    `cancel-${one.id}-person`,
    LABEL,
    fetchFn
  );
}

/**
 * Tells the page's owner and other admins, and the Levuche team when its
 * inbox is set (REPORT_ALERT_TO). Never throws.
 */
export async function tellOthers(
  one: Cancelled,
  settings: {
    config: EmailConfig | null;
    workspaceId: string;
    /** Whoever cancelled, who has theirs already. */
    personEmail: string;
    /** The team's inbox and the app's address, or null when none is set. */
    team: { to: string; appUrl: string } | null;
    fetchFn?: typeof fetch;
  }
): Promise<void> {
  const { config, personEmail, team, fetchFn = fetch } = settings;
  if (!config) return;
  try {
    if (team)
      await sendTransactionalEmail(
        config,
        { to: team.to, ...teamMessage(one, team.appUrl) },
        `cancel-${one.id}-team`,
        LABEL,
        fetchFn
      );
    const others = await noticeRecipients(
      config,
      settings.workspaceId,
      fetchFn,
      LABEL
    );
    const already = personEmail.trim().toLowerCase();
    for (const [n, to] of others.entries())
      if (to.toLowerCase() !== already)
        await sendTransactionalEmail(
          config,
          { to, ...confirmationMessage(one, '') },
          `cancel-${one.id}-${n}`,
          LABEL,
          fetchFn
        );
  } catch {
    console.error(LABEL, 'unexpected');
  }
}
