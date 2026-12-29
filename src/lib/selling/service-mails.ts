/**
 * The emails about an order of custom work (#395): "New request", "Due" and
 * "Late" to the page's owner and admins; to its buyer, that a request with
 * only a deposit paid arrived, that it's ready, that the rest is theirs to
 * pay, or that it was turned down. Each goes once for each order
 * (`service_mails`): it is noted only after Buildbase took it, and
 * Buildbase's idempotency key keeps two looks at the same moment from
 * sending it twice.
 *
 * Addresses are read from Buildbase when an email goes and never kept. The
 * answers go only to the owner and admins; the order's token only to its
 * buyer. Never throws, and logs only which email and Buildbase's status.
 * Relative imports only: the app, the sites Worker and node's test runner
 * all load it.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { formatPrice } from '../billing.ts';
import { noticeRecipients } from '../notice-recipients.ts';
import { BUYER_SELLING_WORDS, CREATOR_SELLING_WORDS } from '../selling-copy.ts';
import {
  type EmailConfig,
  sendTransactionalEmail,
} from '../transactional-email.ts';
import { sellingDb, type SellingEnv } from './db.ts';
import { isMaskedEmail } from './order.ts';
import { type ServiceMail, serviceOrderStore } from './service-orders.ts';
import type { ServiceOrder } from './service-progress.ts';

/** How long Buildbase may take to give one order. */
const ORDER_TIMEOUT_MS = 10_000;

const CREATOR = CREATOR_SELLING_WORDS.requests.email;
const BUYER = BUYER_SELLING_WORDS.service.email;

export interface MailSettings {
  /** The org API key and server, or null when emails are off. */
  config: EmailConfig | null;
  /** The app's address, without a trailing slash. */
  appUrl: string;
  /** Where a page lives, from its handle, without https://. */
  pageAddress: (handle: string) => string;
  fetchFn?: typeof fetch;
}

/** What became of an email. */
export type MailResult = 'sent' | 'already' | 'off' | 'no-address' | 'failed';

/** "8 December 2026", in UTC, as every Levuche email says a day. */
export const mailDay = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** One line of someone else's words, for a subject: no line breaks. */
const oneLine = (text: string, max = 80) => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
};

const titleOf = (order: ServiceOrder) =>
  oneLine(order.package ? `${order.title}, ${order.package}` : order.title);

interface Page {
  workspaceId: string;
  handle: string | null;
}

async function pageOf(db: D1Database, siteId: string): Promise<Page | null> {
  return db
    .prepare(
      `SELECT s.workspace_id AS workspaceId, h.handle AS handle
       FROM sites s LEFT JOIN handles h
         ON h.site_id = s.id AND h.kind = 'site'
       WHERE s.id = ?1 AND s.status != 'deleted'`
    )
    .bind(siteId)
    .first<Page>();
}

/** Sends one kind of email to each address, then notes it once one went. */
async function send(
  env: SellingEnv,
  settings: MailSettings,
  order: ServiceOrder,
  kind: ServiceMail,
  to: readonly string[],
  email: { subject: string; text: string }
): Promise<MailResult> {
  if (!settings.config) return 'off';
  if (!to.length) return 'no-address';
  const sent = await Promise.all(
    to.map((address, n) =>
      sendTransactionalEmail(
        settings.config!,
        { to: address, ...email },
        `service-${order.orderId}-${kind}${n ? `-${n}` : ''}`,
        `service-mail-failed ${kind}`,
        settings.fetchFn
      )
    )
  );
  if (!sent.some(Boolean)) return 'failed';
  await serviceOrderStore(sellingDb(env)).noteMail(order.orderId, kind);
  return 'sent';
}

const quietly = async (
  kind: ServiceMail,
  work: () => Promise<MailResult>
): Promise<MailResult> => {
  try {
    return await work();
  } catch (error) {
    console.error(
      `service-mail-failed ${kind}`,
      error instanceof Error ? error.name : 'unknown'
    );
    return 'failed';
  }
};

/** Tells the owner and admins about a request: it's new, due or late. */
export function tellCreator(
  env: SellingEnv,
  settings: MailSettings,
  siteId: string,
  order: ServiceOrder,
  kind: 'new' | 'due' | 'late'
): Promise<MailResult> {
  return quietly(kind, async () => {
    if (!settings.config) return 'off';
    const store = serviceOrderStore(sellingDb(env));
    if (await store.mailed(order.orderId, kind)) return 'already';
    const page = await pageOf(env.DB, siteId);
    if (!page || !order.dueAt) return 'no-address';
    const title = titleOf(order);
    const day = mailDay(order.dueAt);
    const answers =
      kind === 'new' ? await store.answers(siteId, order.orderId) : [];
    const words = CREATOR[kind];
    return send(
      env,
      settings,
      order,
      kind,
      await noticeRecipients(
        settings.config,
        page.workspaceId,
        settings.fetchFn,
        `service-mail-failed ${kind}`
      ),
      {
        subject: words.subject(title, day),
        text: [
          words.body(title, day),
          ...(answers.length
            ? [
                CREATOR.new.asked,
                ...answers.map((one) => `${one.question}\n${one.answer}`),
              ]
            : []),
          `${CREATOR.open} ${settings.appUrl}/sites/${page.workspaceId}/selling/requests/${order.orderId}`,
        ].join('\n\n'),
      }
    );
  });
}

/**
 * The order's whole email, by the org key: an order read by its link can
 * show only part of it. Null when Buildbase doesn't give it, so the email
 * is tried again another day and never goes to an address that isn't one.
 */
async function wholeEmail(
  { config, fetchFn = fetch }: MailSettings,
  orderId: string
): Promise<string | null> {
  if (!config) return null;
  const answer = await fetchFn(
    `${config.serverUrl}/api/v1/server/commerce/orders/${encodeURIComponent(orderId)}`,
    {
      headers: {
        authorization: `Bearer ${config.token}`,
        accept: 'application/json',
      },
      signal: AbortSignal.timeout(ORDER_TIMEOUT_MS),
    }
  );
  if (!answer.ok) {
    console.error(`An order's email could not be read (${answer.status})`);
    return null;
  }
  type Order = { buyer?: { email?: unknown } | null };
  const body = (await answer.json().catch(() => null)) as
    (Order & { order?: Order }) | null;
  const email = (body?.order ?? body)?.buyer?.email;
  return typeof email === 'string' && email && !isMaskedEmail(email)
    ? email
    : null;
}

/**
 * Tells the buyer how their order stands. `buyer` is Buildbase's record of
 * the order: the address is used here and never kept.
 */
export function tellBuyer(
  env: SellingEnv,
  settings: MailSettings,
  siteId: string,
  order: ServiceOrder,
  buyer: { email: string | null; seller: string },
  mail:
    | { kind: 'requested' | 'ready' | 'declined' }
    | { kind: 'rest'; amount: number; currency: string }
): Promise<MailResult> {
  return quietly(mail.kind, async () => {
    if (!settings.config) return 'off';
    const store = serviceOrderStore(sellingDb(env));
    if (await store.mailed(order.orderId, mail.kind)) return 'already';
    const to = isMaskedEmail(buyer.email)
      ? await wholeEmail(settings, order.orderId)
      : buyer.email;
    if (!to) return 'no-address';
    const [page, token] = await Promise.all([
      pageOf(env.DB, siteId),
      store.token(order.orderId),
    ]);
    const title = titleOf(order);
    const seller = oneLine(buyer.seller, 60) || (page?.handle ?? '');
    const link =
      page?.handle && token
        ? `https://${settings.pageAddress(page.handle)}/order?${new URLSearchParams({ order: order.orderId, token })}`
        : null;
    const note = (text: string | null) =>
      text ? [`${BUYER.note(seller)}\n${text}`] : [];
    const said = {
      requested: () => [
        BUYER.requested.body(
          title,
          seller,
          mailDay(order.dueAt ?? new Date().toISOString())
        ),
      ],
      ready: () => [
        BUYER.ready.body(title, seller),
        ...note(order.deliveryNote),
      ],
      declined: () => [
        BUYER.declined.body(title, seller),
        ...note(order.declineNote),
      ],
      rest: () =>
        mail.kind === 'rest'
          ? [
              BUYER.rest.body(
                formatPrice({ amount: mail.amount, currency: mail.currency }),
                title
              ),
            ]
          : [],
    }[mail.kind]();
    const lines = [
      ...said,
      link ? `${BUYER[mail.kind].open} ${link}` : BUYER.earlier,
    ];
    return send(env, settings, order, mail.kind, [to], {
      subject: BUYER[mail.kind].subject(seller),
      text: [...lines, ...(link ? [BUYER.questions(seller)] : [])].join('\n\n'),
    });
  });
}
