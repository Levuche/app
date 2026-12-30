// Own-domain renewal reminders (#590). A page's own domain is a yearly
// add-on, and Buildbase's workflows can't wait a year or start from an
// add-on, so the sites Worker's nightly job (sites/src/worker.ts) looks at
// every domain's paid_until and emails the page's owner and admins from
// two Buildbase templates:
//
//   - "year ends soon", 30 days and again 7 days before the year ends;
//   - "year ended", on the day it ends (the domain then sends visitors to
//     the levuche.page address, sites/src/serve.ts).
//
// Each goes once per paid year: site_domains.reminded and reminded_for
// (migration 0031) keep the last one sent and the paid_until it was about.
// A domain that comes due between two steps gets only the latest one, and
// one whose year ended more than ENDED_GRACE_DAYS ago gets nothing.
//
// Off until the Worker has BUILDBASE_API_TOKEN and both template ids
// (DOMAIN_SOON_TEMPLATE_ID, DOMAIN_ENDED_TEMPLATE_ID; docs/DEPLOY.md). Never
// throws, and logs counts and Buildbase's status only, never an address.
//
// Relative imports only, so the Worker and node's test runner load it
// (src/lib/domain-reminders.test.ts).
import type { D1Database } from '@cloudflare/workers-types';
import { REMIND_DAYS } from './domains.ts';
import { noticeRecipients } from './notice-recipients.ts';
import {
  type EmailConfig,
  sendTransactionalEmail,
} from './transactional-email.ts';

/** Which reminder, in the order they go out. */
export type ReminderStep = '30' | '7' | 'ended';

const ORDER: ReminderStep[] = ['30', '7', 'ended'];

/** An ended year is still told about for this many days, then never. */
export const ENDED_GRACE_DAYS = 3;

const DAY = 86_400_000;

/**
 * The reminder a domain is due today, or null: 'ended' once the year is
 * over (for ENDED_GRACE_DAYS), '7' in its last 7 days, '30' in its last 30.
 */
export function dueStep(paidUntil: string, now: Date): ReminderStep | null {
  const end = Date.parse(paidUntil);
  if (!Number.isFinite(end)) return null;
  const left = end - now.getTime();
  if (left <= 0) return left > -ENDED_GRACE_DAYS * DAY ? 'ended' : null;
  const [first, last] = REMIND_DAYS;
  if (left <= last * DAY) return '7';
  if (left <= first * DAY) return '30';
  return null;
}

/**
 * The step to send now, or null when it (or a later one) already went for
 * this paid year.
 */
export function stepToSend(
  row: {
    paidUntil: string;
    reminded: string | null;
    remindedFor: string | null;
  },
  now: Date
): ReminderStep | null {
  const due = dueStep(row.paidUntil, now);
  if (!due) return null;
  const sent =
    row.remindedFor === row.paidUntil
      ? ORDER.indexOf(row.reminded as ReminderStep)
      : -1;
  return ORDER.indexOf(due) > sent ? due : null;
}

/** "8 December 2027", in UTC, as the templates say the end date. */
export const endDateWords = (paidUntil: string) =>
  new Date(paidUntil).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** "in 30 days", "tomorrow", for the "year ends …" line. */
export function daysWords(paidUntil: string, now: Date) {
  const days = Math.max(
    1,
    Math.ceil((Date.parse(paidUntil) - now.getTime()) / DAY)
  );
  return days === 1 ? 'tomorrow' : `in ${days} days`;
}

/** Where a page lives without its domain, as the dev Worker addresses it too. */
export const pageLinkOf = (handle: string, pathHost?: string) =>
  pathHost ? `${pathHost}/${handle}` : `${handle}.levuche.page`;

export interface ReminderSettings {
  /** The org API key and server, or null when emails are off. */
  config: EmailConfig | null;
  /** Buildbase template ids for this environment. */
  soonTemplateId?: string;
  endedTemplateId?: string;
  /** The app, without a trailing slash, for the renew link. */
  appUrl: string;
  /** The dev Worker's path host (sites-dev.levuche.com), else unset. */
  pathHost?: string;
  /** A year's price as people read it ("$12"), or null when unknown. */
  price: string | null;
  /**
   * The same in the currency one page pays in, when that isn't dollars
   * (place-currency.ts): asked for each page that is due, `price` when it
   * answers null.
   */
  priceFor?: (workspaceId: string) => Promise<string | null>;
  now?: Date;
  fetchFn?: typeof fetch;
}

export interface ReminderResult {
  /** Why nothing could go out, when it couldn't. */
  off?: 'no-key' | 'no-template';
  /** Domains that were due a reminder tonight. */
  due: number;
  /** Of those, how many reached at least one person. */
  sent: number;
}

interface DomainDue {
  siteId: string;
  hostname: string;
  paidUntil: string;
  reminded: string | null;
  remindedFor: string | null;
  workspaceId: string;
  handle: string | null;
}

/** Buildbase's idempotency key for one reminder to one person. */
export const reminderKey = (
  siteId: string,
  paidUntil: string,
  step: ReminderStep,
  n: number
) => `domain-${siteId}-${paidUntil}-${step}${n ? `-${n}` : ''}`;

/**
 * Sends tonight's reminders. A domain is marked only once someone got its
 * email, so a failed night tries again the next.
 */
export async function sendDomainReminders(
  db: D1Database,
  settings: ReminderSettings
): Promise<ReminderResult> {
  const now = settings.now ?? new Date();
  const fetchFn = settings.fetchFn ?? fetch;
  const result: ReminderResult = { due: 0, sent: 0 };
  try {
    // Only years that end within 30 days or ended in the last few: the
    // rest can't be due.
    const from = new Date(now.getTime() - ENDED_GRACE_DAYS * DAY).toISOString();
    const to = new Date(now.getTime() + REMIND_DAYS[0] * DAY).toISOString();
    const { results } = await db
      .prepare(
        `SELECT d.site_id AS siteId, d.hostname AS hostname,
           d.paid_until AS paidUntil, d.reminded AS reminded,
           d.reminded_for AS remindedFor, s.workspace_id AS workspaceId,
           (SELECT h.handle FROM handles h WHERE h.site_id = d.site_id
            AND h.kind = 'site') AS handle
         FROM site_domains d JOIN sites s ON s.id = d.site_id
         WHERE d.paid_until IS NOT NULL AND d.paid_until > ?1
           AND d.paid_until <= ?2 AND s.status != 'deleted'
         ORDER BY d.paid_until`
      )
      .bind(from, to)
      .all<DomainDue>();
    const due = results
      .map((row) => ({ row, step: stepToSend(row, now) }))
      .filter(
        (one): one is { row: DomainDue; step: ReminderStep } =>
          one.step !== null && Boolean(one.row.handle)
      );
    result.due = due.length;
    if (!due.length) return result;
    const { config } = settings;
    if (!config) return { ...result, off: 'no-key' };
    if (!settings.soonTemplateId || !settings.endedTemplateId)
      return { ...result, off: 'no-template' };

    for (const { row, step } of due) {
      const to = await noticeRecipients(
        config,
        row.workspaceId,
        fetchFn,
        'domain-reminder-failed'
      );
      if (!to.length) continue;
      const price =
        (await settings.priceFor?.(row.workspaceId)) ?? settings.price;
      const data = {
        domain: row.hostname,
        endDate: endDateWords(row.paidUntil),
        daysWords: daysWords(row.paidUntil, now),
        price: price ?? 'the price shown in Levuche',
        pageLink: pageLinkOf(row.handle as string, settings.pathHost),
        renewUrl: `${settings.appUrl.replace(/\/+$/, '')}/sites/${encodeURIComponent(row.workspaceId)}/domain`,
      };
      const templateId =
        step === 'ended' ? settings.endedTemplateId : settings.soonTemplateId;
      let reached = false;
      for (const [n, address] of to.entries())
        if (
          await sendTransactionalEmail(
            config,
            { to: address, templateId, data },
            reminderKey(row.siteId, row.paidUntil, step, n),
            'domain-reminder-failed',
            fetchFn
          )
        )
          reached = true;
      if (!reached) continue;
      result.sent += 1;
      // Only if the year is still the one the email was about: a renewal
      // meanwhile starts the next year's reminders afresh.
      await db
        .prepare(
          `UPDATE site_domains SET reminded = ?2, reminded_for = ?3
           WHERE site_id = ?1 AND paid_until = ?3`
        )
        .bind(row.siteId, step, row.paidUntil)
        .run();
    }
  } catch {
    console.error('domain-reminder-failed', 'unexpected');
  }
  return result;
}
