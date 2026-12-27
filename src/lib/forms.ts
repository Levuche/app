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
import { toCsv } from './csv.ts';
import { canFetchLink } from './link-details.ts';
import { madeAnchor } from './section-anchor.ts';
import { BUYER_SELLING_WORDS } from './selling-copy.ts';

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
  'Only the owner and admins can send answers on to another app.';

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
/** The query a locked link's code is posted to (#513, locked-link.ts). */
export const UNLOCK_QUERY = 'unlock';

/** What a block id may look like in an address. */
const BLOCK_ID = /^[\w-]{1,64}$/;

/**
 * Where a form section posts on a live page: its own page, with the block
 * named. Relative, so it works at <handle>.levuche.page and on the dev
 * host's path addresses alike. The part after # is the section's own place
 * (pageBlocks draws it there on the page that follows), so the visitor reads
 * the thank-you, or what to fix, and not the top of the page. A browser
 * keeps it through the redirect to the thank-you.
 */
export const formAction = (blockId: string) =>
  `?${FORM_QUERY}=${encodeURIComponent(blockId)}#${madeAnchor(blockId)}`;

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
  /**
   * A newsletter sign-up still has to be confirmed by email (#279), so its
   * thanks say to look there.
   */
  confirm?: boolean;
  /** A locked link's own link, once its code was right (locked-link.ts). */
  open?: string;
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
 * line beside each box. A sign-up that has to be confirmed says so after
 * the creator's own thanks.
 */
export function visitorSendProps(
  type: string,
  blockId: string,
  state?: FormState | null,
  labels?: unknown
) {
  const props = visitorFormProps(blockId, state);
  if (type === 'form-section') return props;
  const own = (labels ?? {}) as { sent?: unknown };
  const confirm =
    type === 'newsletter-band' &&
    state?.blockId === blockId &&
    state.status === 'sent' &&
    state.confirm;
  return {
    action: props.action,
    ...('status' in props ? { status: props.status } : {}),
    ...(confirm
      ? {
          labels: {
            ...own,
            sent: [own.sent, BUYER_SELLING_WORDS.confirmNews.sent]
              .filter((one) => typeof one === 'string' && one.trim())
              .join(' '),
          },
        }
      : {}),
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

/**
 * What the Answers tab narrows its list to: one section,
 * words anywhere in what was sent, and a span of days. `from` and `to` are
 * days (YYYY-MM-DD), both counted whole; `tz` is the browser's
 * getTimezoneOffset() in minutes, so a day is the creator's own day, and 0
 * (UTC) when the browser didn't say.
 */
export interface AnswerFilter {
  blockId?: string;
  search?: string;
  from?: string;
  to?: string;
  tz?: number;
}

/** The answers shown on one page of the Answers tab. */
export const ANSWERS_PER_PAGE = 20;
/** The most answers one CSV holds: more than a page will ever keep. */
export const MAX_EXPORT = 50_000;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A day's first moment in the creator's zone, as an ISO time, or null. */
function dayStart(day: string | undefined, tz: number, plusDays = 0) {
  if (!day || !DAY.test(day)) return null;
  const [y, m, d] = day.split('-').map(Number);
  const at = Date.UTC(y, m - 1, d + plusDays) + tz * 60_000;
  return Number.isFinite(at) ? new Date(at).toISOString() : null;
}

/** A browser's offset as the filter takes it: whole minutes, within a day. */
export const cleanOffset = (value: unknown) => {
  const n = Number(value);
  return Number.isInteger(n) && Math.abs(n) <= 14 * 60 ? n : 0;
};

/** The SQL a filter adds after `WHERE site_id = ?1`, and its values. */
function filterSql(filter: AnswerFilter) {
  const tz = cleanOffset(filter.tz);
  const search = filter.search?.trim().slice(0, 100) ?? '';
  return {
    sql: `AND (?2 IS NULL OR block_id = ?2)
       AND (?3 IS NULL OR answers LIKE '%' || ?3 || '%' ESCAPE '\\'
            OR page_path LIKE '%' || ?3 || '%' ESCAPE '\\')
       AND (?4 IS NULL OR created_at >= ?4)
       AND (?5 IS NULL OR created_at < ?5)`,
    values: [
      filter.blockId && BLOCK_ID.test(filter.blockId) ? filter.blockId : null,
      // Words in what the visitor typed, as kept (JSON): % and _ are
      // looked for as themselves, and a quote as JSON writes it.
      search
        ? JSON.stringify(search)
            .slice(1, -1)
            .replace(/[\\%_]/g, (c) => `\\${c}`)
        : null,
      dayStart(filter.from, tz),
      dayStart(filter.to, tz, 1),
    ],
  };
}

/**
 * One page of a site's answers, newest first, narrowed by `filter`, with
 * how many match in all.
 */
export async function findFormAnswers(
  db: D1Database,
  siteId: string,
  filter: AnswerFilter = {},
  { limit = ANSWERS_PER_PAGE, offset = 0 } = {}
): Promise<{ answers: StoredFormAnswer[]; total: number }> {
  const { sql, values } = filterSql(filter);
  const [rows, count] = await db.batch<Row | { n: number }>([
    db
      .prepare(
        `SELECT ${COLUMNS} FROM form_answers WHERE site_id = ?1 ${sql}
         ORDER BY created_at DESC, id LIMIT ?6 OFFSET ?7`
      )
      .bind(
        siteId,
        ...values,
        Math.min(Math.max(limit, 1), 1000),
        Math.max(offset, 0)
      ),
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM form_answers WHERE site_id = ?1 ${sql}`
      )
      .bind(siteId, ...values),
  ]);
  return {
    answers: (rows.results as Row[]).map(fromRow),
    total: (count.results[0] as { n: number } | undefined)?.n ?? 0,
  };
}

/** Every answer a filter matches, newest first, up to MAX_EXPORT. */
export async function allFormAnswers(
  db: D1Database,
  siteId: string,
  filter: AnswerFilter = {}
): Promise<StoredFormAnswer[]> {
  const all: StoredFormAnswer[] = [];
  for (let offset = 0; offset < MAX_EXPORT; offset += 1000) {
    const { answers } = await findFormAnswers(db, siteId, filter, {
      limit: 1000,
      offset,
    });
    all.push(...answers);
    if (answers.length < 1000) break;
  }
  return all;
}

/** A section that has taken answers, with what to call it. */
export interface AnswerSection {
  blockId: string;
  /**
   * The section's kind ('form-section', …). Null only for a removed section
   * whose published version can't be read any more.
   */
  type: string | null;
  /** Its own title, when the creator gave it one. */
  title: string;
  count: number;
  /** No longer on the page: named from the version its answers came from. */
  removed?: boolean;
}

/** A section's own title out of its saved settings, or none. */
function titleOf(props: unknown): string {
  try {
    const read = (
      typeof props === 'string' ? JSON.parse(props || '{}') : (props ?? {})
    ) as { title?: unknown };
    return typeof read.title === 'string' ? read.title.trim() : '';
  } catch {
    // A section's props are always JSON; a bad row just has no title.
    return '';
  }
}

/**
 * The sections a site's answers came from, the busiest first, each named
 * from the page as it is now. A section since removed keeps its answers
 * and its name (#703): its kind and title are read from the newest
 * published version an answer to it came from. Only when that version
 * can't be read does it have no type.
 */
export async function answerSections(
  db: D1Database,
  siteId: string
): Promise<AnswerSection[]> {
  const { results } = await db
    .prepare(
      `SELECT a.block_id AS blockId, COUNT(*) AS count,
         MAX(a.version) AS version,
         (SELECT b.type FROM blocks b JOIN pages p ON p.id = b.page_id
          WHERE p.site_id = ?1 AND b.id = a.block_id) AS type,
         (SELECT b.props FROM blocks b JOIN pages p ON p.id = b.page_id
          WHERE p.site_id = ?1 AND b.id = a.block_id) AS props
       FROM form_answers a WHERE a.site_id = ?1
       GROUP BY a.block_id ORDER BY count DESC, a.block_id`
    )
    .bind(siteId)
    .all<{
      blockId: string;
      count: number;
      version: number;
      type: string | null;
      props: string | null;
    }>();
  const gone = results.filter((one) => one.type === null);
  const before = new Map<string, { type: string; title: string }>();
  if (gone.length) {
    // What each removed section was, in the version its answers came from.
    const found = await db.batch<{ type: string | null; props: string | null }>(
      gone.map((one) =>
        db
          .prepare(
            `SELECT json_extract(b.value, '$.type') AS type,
               json_extract(b.value, '$.props') AS props
             FROM versions v, json_each(v.snapshot, '$.pages') p,
               json_each(p.value, '$.blocks') b
             WHERE v.site_id = ?1 AND v.number = ?2
               AND json_extract(b.value, '$.id') = ?3
             LIMIT 1`
          )
          .bind(siteId, one.version, one.blockId)
      )
    );
    gone.forEach((one, n) => {
      const row = found[n]?.results[0];
      if (row?.type)
        before.set(one.blockId, { type: row.type, title: titleOf(row.props) });
    });
  }
  return results.map(({ blockId, count, type, props }) => {
    if (type !== null) return { blockId, count, type, title: titleOf(props) };
    const was = before.get(blockId);
    return {
      blockId,
      count,
      type: was?.type ?? null,
      title: was?.title ?? '',
      removed: true,
    };
  });
}

/** Removes some of a site's answers; gives how many went. */
export async function deleteFormAnswers(
  db: D1Database,
  siteId: string,
  ids: readonly string[]
) {
  const wanted = [...new Set(ids)]
    .filter((id) => BLOCK_ID.test(id))
    .slice(0, 100);
  if (!wanted.length) return 0;
  const result = await db
    .prepare(
      `DELETE FROM form_answers WHERE site_id = ?1
       AND id IN (SELECT value FROM json_each(?2))`
    )
    .bind(siteId, JSON.stringify(wanted))
    .run();
  return result.meta.changes ?? 0;
}

/**
 * Answers as CSV, for a spreadsheet or a newsletter tool: when each was
 * sent (UTC), which section and page it came from, then one column per
 * question, in the order they first appear. A question asked by two
 * sections shares its column, so a contact form's and a sign-up's Email
 * land together.
 */
export function answersCsv(
  answers: readonly StoredFormAnswer[],
  sectionName: (blockId: string) => string
) {
  const questions: string[] = [];
  for (const one of answers)
    for (const answer of one.answers)
      if (!questions.includes(answer.label)) questions.push(answer.label);
  const rows = [
    ['Sent at (UTC)', 'Section', 'Page', ...questions],
    ...answers.map((one) => {
      const byLabel = new Map<string, string>();
      for (const answer of one.answers) {
        const before = byLabel.get(answer.label);
        const text = answerText(answer);
        byLabel.set(answer.label, before ? `${before}, ${text}` : text);
      }
      return [
        one.createdAt,
        sectionName(one.blockId),
        `/${one.pagePath}`,
        ...questions.map((label) => byLabel.get(label) ?? ''),
      ];
    }),
  ];
  return toCsv(rows);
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
