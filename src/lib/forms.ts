/*
 * Forms on a live page (C7): a form section (@levuche/ui's FormSection), a
 * contact form and a newsletter sign-up (#513) post what the visitor typed
 * to their own page, `?form=<block id>`, as plain HTML, since a live page
 * runs no script. The sites Worker checks them with
 * ui's checkFormAnswers, keeps them here (form_answers, migration 0020),
 * emails them to the page's admins and posts them to the form's webhook
 * (sites/src/forms.ts). The creator reads them in the app and through the
 * agents' list_form_answers.
 *
 * Plain functions with the database and `fetch` passed in, so they run in
 * both Workers and in tests.
 */
import type { D1Database } from '@cloudflare/workers-types';
import type { FormAnswer, FormAnswerProblem } from '@levuche/ui';
import { canFetchLink } from './link-details.ts';
import { ROLE } from './permissions.ts';

/**
 * Who may see answers and where they go (docs/ROLES.md): answers are the
 * page's audience, like its inbox, so seeing them is app:audience:view and
 * sending them on to a webhook is app:audience:manage ("send sign-ups on").
 * Both owner and admins only; Buildbase gives admins every permission.
 */
export const ANSWERS_VIEW = 'app:audience:view';
export const ANSWERS_MANAGE = 'app:audience:manage';

/** What a role without ANSWERS_MANAGE is told when it changes a webhook. */
export const WEBHOOK_NOT_ALLOWED =
  'Only the owner and admins can send answers to a webhook.';

/** A form section's webhook, as saved, or '' when it has none. */
function webhookOf(props: unknown) {
  const sendTo = (props as { sendTo?: { webhook?: unknown } } | null)?.sendTo;
  return typeof sendTo?.webhook === 'string' ? sendTo.webhook.trim() : '';
}

/**
 * Whether saving `after` over `before` sets, changes or removes a form
 * section's webhook: a change only the owner and admins may make.
 */
export const formWebhookChanged = (
  type: string,
  before: unknown,
  after: unknown
) => type === 'form-section' && webhookOf(before) !== webhookOf(after);

/** The query a form posts to, and the one its page shows once it's sent. */
export const FORM_QUERY = 'form';
export const SENT_QUERY = 'sent';

/** What a block id may look like in an address. */
const BLOCK_ID = /^[\w-]{1,64}$/;

/**
 * Where a form section posts on a live page: its own page, with the block
 * named. Relative, so it works at <handle>.levuche.page and on the dev
 * host's path addresses alike.
 */
export const formAction = (blockId: string) =>
  `?${FORM_QUERY}=${encodeURIComponent(blockId)}`;

/** The block a request names in `name`, or null. */
export function formBlockId(url: URL, name = FORM_QUERY): string | null {
  const id = url.searchParams.get(name);
  return id && BLOCK_ID.test(id) ? id : null;
}

/**
 * The sections that post to their own page on a live page: a form section
 * asks the creator's own questions; a contact form (name, email and a
 * message) and a newsletter sign-up (an email) ask fixed ones (#513). All
 * three are kept as answers and passed on the same way.
 */
export const POSTING_BLOCKS = [
  'form-section',
  'contact-form',
  'newsletter-band',
] as const;

export const isPostingBlock = (type: string) =>
  (POSTING_BLOCKS as readonly string[]).includes(type);

/** How a form section is drawn on the page a visitor sees after sending. */
export interface FormState {
  blockId: string;
  status: 'sent' | 'error';
  values?: Record<string, string | string[]>;
  problems?: Record<string, FormAnswerProblem>;
}

/**
 * The props a live page adds to a form section: where it posts, and, for
 * the one just sent, how it went.
 */
export function visitorFormProps(blockId: string, state?: FormState | null) {
  const mine = state?.blockId === blockId ? state : null;
  return {
    action: formAction(blockId),
    ...(mine
      ? {
          status: mine.status,
          ...(mine.values ? { values: mine.values } : {}),
          ...(mine.problems ? { problems: mine.problems } : {}),
        }
      : {}),
  };
}

/**
 * The props a live page adds to any section that posts (POSTING_BLOCKS):
 * a form section's as visitorFormProps; a contact form and a newsletter
 * sign-up take only where to post and how it went, since they draw no
 * line beside each box.
 */
export function visitorSendProps(
  type: string,
  blockId: string,
  state?: FormState | null
) {
  const props = visitorFormProps(blockId, state);
  if (type === 'form-section') return props;
  return {
    action: props.action,
    ...('status' in props ? { status: props.status } : {}),
  };
}

/** The most answers one site takes in an hour, whoever sends them. */
export const ANSWERS_PER_HOUR = 100;
/** The largest send read, in bytes: twelve long answers fit well within. */
export const MAX_FORM_BYTES = 96 * 1024;

/** One kept answer, as the app shows it. */
export interface StoredFormAnswer {
  id: string;
  pagePath: string;
  blockId: string;
  version: number;
  answers: FormAnswer[];
  emailedAt: string | null;
  webhook: string | null;
  readAt: string | null;
  createdAt: string;
}

type Row = Omit<StoredFormAnswer, 'answers'> & { answers: string };

const COLUMNS = `id, page_path AS pagePath, block_id AS blockId, version,
  answers, emailed_at AS emailedAt, webhook, read_at AS readAt,
  created_at AS createdAt`;

const fromRow = (row: Row): StoredFormAnswer => ({
  ...row,
  answers: JSON.parse(row.answers) as FormAnswer[],
});

/** How many answers a site took in the last hour. */
export async function recentAnswerCount(
  db: D1Database,
  siteId: string,
  now = new Date()
) {
  const since = new Date(now.getTime() - 3_600_000).toISOString();
  const row = await db
    .prepare(
      'SELECT COUNT(*) AS n FROM form_answers WHERE site_id = ?1 AND created_at > ?2'
    )
    .bind(siteId, since)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/** Keeps one checked send, and gives its id. */
export async function storeFormAnswer(
  db: D1Database,
  input: {
    siteId: string;
    pagePath: string;
    blockId: string;
    version: number;
    answers: FormAnswer[];
  }
) {
  const id = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO form_answers (id, site_id, page_path, block_id, version, answers)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6)`
    )
    .bind(
      id,
      input.siteId,
      input.pagePath,
      input.blockId,
      input.version,
      JSON.stringify(input.answers)
    )
    .run();
  return id;
}

/** Notes how passing an answer on went. */
export async function noteDelivery(
  db: D1Database,
  id: string,
  delivery: { emailed: boolean; webhook: string | null }
) {
  await db
    .prepare(
      `UPDATE form_answers SET
         emailed_at = CASE WHEN ?2 THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now') ELSE emailed_at END,
         webhook = COALESCE(?3, webhook)
       WHERE id = ?1`
    )
    .bind(id, delivery.emailed ? 1 : 0, delivery.webhook)
    .run();
}

/** A site's answers, newest first. */
export async function listFormAnswers(
  db: D1Database,
  siteId: string,
  { limit = 50, before }: { limit?: number; before?: string } = {}
): Promise<StoredFormAnswer[]> {
  const { results } = await db
    .prepare(
      `SELECT ${COLUMNS} FROM form_answers WHERE site_id = ?1
       AND (?2 IS NULL OR created_at < ?2)
       ORDER BY created_at DESC LIMIT ?3`
    )
    .bind(siteId, before ?? null, Math.min(Math.max(limit, 1), 200))
    .all<Row>();
  return results.map(fromRow);
}

/** Marks a site's answers read, as the creator opens them. */
export async function markAnswersRead(db: D1Database, siteId: string) {
  await db
    .prepare(
      `UPDATE form_answers SET read_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE site_id = ?1 AND read_at IS NULL`
    )
    .bind(siteId)
    .run();
}

/** Removes one answer, as the creator asks. */
export async function deleteFormAnswer(
  db: D1Database,
  siteId: string,
  id: string
) {
  const result = await db
    .prepare('DELETE FROM form_answers WHERE id = ?1 AND site_id = ?2')
    .bind(id, siteId)
    .run();
  return (result.meta.changes ?? 0) > 0;
}

/** An answer as one line of text: a pick-any answer's picks joined. */
export const answerText = (answer: FormAnswer) =>
  Array.isArray(answer.value) ? answer.value.join(', ') : answer.value;

/** The email to the page's admins: every answer, in the form's order. */
export function formEmail(input: {
  /** The site's address, as "maya.levuche.page". */
  site: string;
  pagePath: string;
  formTitle?: string;
  answers: FormAnswer[];
  appUrl: string;
}) {
  const page = `${input.site}${input.pagePath ? `/${input.pagePath}` : ''}`;
  const name = input.formTitle?.trim() || 'your form';
  return {
    subject: `New answer to ${name} on ${input.site}`,
    text: [
      `Someone answered ${name} on ${page}.`,
      input.answers
        .map((answer) => `${answer.label}\n${answerText(answer)}`)
        .join('\n\n') || 'They left every question empty.',
      `All your answers are in Levuche: ${input.appUrl.replace(/\/+$/, '')}/sites`,
      'This is what the visitor typed. Check it before you act on it.',
    ].join('\n\n'),
  };
}

/** What the webhook gets: the answers as JSON, and where they came from. */
export function formWebhookBody(input: {
  id: string;
  /** The site's address, as "maya.levuche.page". */
  site: string;
  pagePath: string;
  blockId: string;
  createdAt: string;
  answers: FormAnswer[];
}) {
  return {
    id: input.id,
    site: input.site,
    page: input.pagePath,
    form: input.blockId,
    sent_at: input.createdAt,
    answers: input.answers.map((answer) => ({
      question: answer.label,
      type: answer.type,
      ...(answer.key ? { key: answer.key } : {}),
      value: answer.value,
    })),
  };
}

/** How long a webhook may take before it's given up on. */
export const WEBHOOK_MS = 5000;

/**
 * Posts the answers to the creator's webhook: an https address on the open
 * web only (canFetchLink, with no redirect followed), so a form can't be
 * made to reach the Worker's own network. Gives what to note: 'ok', the
 * status it answered, or 'failed'. Never throws.
 */
export async function postFormWebhook(
  webhook: string,
  body: unknown,
  fetchFn: typeof fetch = fetch
): Promise<string> {
  if (!webhook.startsWith('https://') || !canFetchLink(webhook))
    return 'failed';
  try {
    const response = await fetchFn(webhook, {
      method: 'POST',
      redirect: 'manual',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'LevucheForms/1.0',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(WEBHOOK_MS),
    });
    await response.body?.cancel().catch(() => {});
    return response.ok ? 'ok' : String(response.status);
  } catch {
    return 'failed';
  }
}

/** Buildbase's API with an org API key, for the answer emails. */
export interface FormMailConfig {
  serverUrl: string;
  /** `<orgId>:<secret>`, allowed to read workspaces and send email. */
  token: string;
  appUrl: string;
}

/** The most admins one answer is emailed to. */
const MAX_RECIPIENTS = 5;

/**
 * The page's admins' email addresses, read from Buildbase with the org API
 * key (the workspace's members whose role is admin), or none when Buildbase
 * can't be read.
 */
export async function adminEmails(
  config: FormMailConfig,
  workspaceId: string,
  fetchFn: typeof fetch = fetch
): Promise<string[]> {
  try {
    const response = await fetchFn(
      `${config.serverUrl}/api/workspaces/${encodeURIComponent(workspaceId)}/users?limit=50`,
      { headers: { authorization: `Bearer ${config.token}` } }
    );
    if (!response.ok) {
      console.error('form-mail-members', response.status);
      return [];
    }
    const body = (await response.json()) as unknown;
    const rows = Array.isArray(body)
      ? body
      : ((body as { docs?: unknown[] })?.docs ?? []);
    const emails = new Set<string>();
    for (const row of rows as {
      role?: string;
      deleted?: boolean;
      user?: { email?: string };
    }[]) {
      const email = row?.user?.email?.trim();
      if (
        row?.role === ROLE.admin &&
        !row.deleted &&
        email &&
        email.includes('@')
      )
        emails.add(email);
    }
    return [...emails].slice(0, MAX_RECIPIENTS);
  } catch {
    console.error('form-mail-members', 'network');
    return [];
  }
}

/**
 * Emails one answer to each address, through Buildbase's transactional
 * email API. True when at least one was queued. Never throws; `key` keeps a
 * retry from sending twice.
 */
export async function sendFormEmail(
  config: FormMailConfig,
  to: string[],
  message: { subject: string; text: string },
  key: string,
  fetchFn: typeof fetch = fetch
): Promise<boolean> {
  let sent = false;
  for (const [n, email] of to.entries()) {
    try {
      const response = await fetchFn(
        `${config.serverUrl}/api/v1/server/emails/send`,
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${config.token}`,
            'content-type': 'application/json',
            'idempotency-key': `${key}-${n}`,
          },
          body: JSON.stringify({
            to: { email },
            subject: message.subject,
            text: message.text,
          }),
        }
      );
      if (response.ok) sent = true;
      else console.error('form-mail-failed', response.status);
    } catch {
      console.error('form-mail-failed', 'network');
    }
  }
  return sent;
}
