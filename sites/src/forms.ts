// A form section's send on a live page (C7), or a contact form's or
// newsletter sign-up's (#513): what the visitor typed, posted as plain HTML
// to the page itself (`?form=<block id>`). Checked here with
// the same function the section's own rules come from (@levuche/ui's
// checkFormAnswers), since the browser's checks can be skipped, then kept
// in form_answers and passed on to the creator after the visitor has their
// answer (`later`). No IP, user agent or cookie is kept: the rate limit
// reads the IP in memory only.
import type { D1Database } from '@cloudflare/workers-types';
import {
  checkFormAnswers,
  cleanEmail,
  cleanFormSendTo,
  filled,
  FORM_SHORT_MAX,
  FORM_TRAP,
  formNextHref,
  type FormAnswer,
  type FormAnswerProblem,
} from '@levuche/ui';
import type { SiteSnapshot } from '../../src/lib/db.ts';
import { readyProps } from '../../src/lib/blocks.ts';
import {
  ANSWERS_PER_HOUR,
  formEmail,
  formWebhookBody,
  isPostingBlock,
  MAX_FORM_BYTES,
  noteDelivery,
  postFormWebhook,
  recentAnswerCount,
  SENT_QUERY,
  sendFormEmail,
  storeFormAnswer,
  type FormMailConfig,
  type FormState,
} from '../../src/lib/forms.ts';
import { appPerDay } from '../../src/lib/selling/buyer-emails.ts';
import {
  askToConfirm,
  asksToConfirm,
  onTheList,
} from '../../src/lib/selling/news-signups.ts';
import { sealSecret } from '../../src/lib/email-tool-keys.ts';
import { sendSignup } from '../../src/lib/email-tools.ts';
import { sendEvent } from '../../src/lib/event-sends.ts';
import { siteName } from '../../src/lib/sharing.ts';
import { noticeRecipients } from '../../src/lib/notice-recipients.ts';
import { formState } from '../../src/lib/page-states.ts';
import type { Located } from './locate.ts';

/** Cloudflare's rate limiting binding, as the sites Worker uses it. */
export interface RateLimit {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface FormEnv {
  DB: D1Database;
  /**
   * An org API key (`<orgId>:<secret>`) that may read workspaces and send
   * email, a Worker secret: left out, answers are kept and posted to their
   * webhook, but not emailed (docs/SITES.md, "Forms").
   */
  BUILDBASE_API_TOKEN?: string;
  /** Buildbase's API. */
  BUILDBASE_SERVER_URL?: string;
  /** Sends from one visitor to one site: missing in local dev and tests. */
  FORM_LIMITER?: RateLimit;
  /** "on" where creators can write to people who said yes (#279). */
  BUYER_EMAILS?: string;
  BUYER_EMAILS_PER_DAY?: string;
  SELLING?: string;
  /** "on" where a page's team gets summary emails (src/lib/team-summaries.ts). */
  TEAM_SUMMARIES?: string;
}

const DEFAULT_SERVER = 'https://api.console.buildbase.app';

/** The org key's settings for the answer emails, or null when they're off. */
export function formMailConfig(
  env: FormEnv,
  appUrl: string
): FormMailConfig | null {
  const token = env.BUILDBASE_API_TOKEN?.trim();
  if (!token || !token.includes(':')) return null;
  return {
    serverUrl: (env.BUILDBASE_SERVER_URL || DEFAULT_SERVER).replace(/\/+$/, ''),
    token,
    appUrl,
  };
}

/** What became of a send, for serve.ts to answer with. */
export type FormOutcome =
  /** Refused before it was read: a status and nothing drawn. */
  | { kind: 'refused'; status: number }
  /**
   * Taken (or quietly dropped): on to the page in its sent state, with the
   * page state the form turns on once taken (C14).
   */
  | { kind: 'sent'; location: string; setsState?: string }
  /** Taken, with a link to open next: the sent page, which goes on there. */
  | { kind: 'next'; state: FormState; next: string; setsState?: string }
  /** Not taken: the page again, with what was wrong. */
  | { kind: 'again'; state: FormState; status: number };

const FORM_TYPES = ['application/x-www-form-urlencoded', 'multipart/form-data'];

/**
 * Whether the send came from a page on this site: a browser names where a
 * form was sent from, and a form on another site has no business here.
 */
export function fromThisSite(request: Request, url: URL) {
  if (request.headers.get('Sec-Fetch-Site') === 'cross-site') return false;
  const origin = request.headers.get('Origin');
  return !origin || origin === url.origin;
}

/** The send's fields, or null when it isn't a form or is too big. */
export async function readSend(request: Request): Promise<FormData | null> {
  const type = request.headers.get('Content-Type')?.split(';')[0].trim();
  if (!type || !FORM_TYPES.includes(type.toLowerCase())) return null;
  const length = Number(request.headers.get('Content-Length') ?? 0);
  if (length > MAX_FORM_BYTES) return null;
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > MAX_FORM_BYTES) return null;
  try {
    return await new Response(bytes, {
      headers: { 'Content-Type': request.headers.get('Content-Type')! },
    }).formData();
  } catch {
    return null;
  }
}

/** What was sent, by question name, to draw the form with again. */
function sentValues(fields: unknown, data: FormData) {
  const values: Record<string, string | string[]> = {};
  if (!Array.isArray(fields)) return values;
  fields.forEach((_, index) => {
    const name = `q${index}`;
    const given = data
      .getAll(name)
      .filter((value): value is string => typeof value === 'string')
      .map((value) => value.slice(0, 5000));
    if (given.length) values[name] = given.length === 1 ? given[0] : given;
  });
  return values;
}

/** A contact form's longest message unless the creator set one. */
const CONTACT_MESSAGE_MAX = 2000;
/** The longest a creator may let a contact form's message be (ui). */
const CONTACT_MESSAGE_CAP = 10000;

/** One sent box, trimmed, or '' when it wasn't sent. */
const sentText = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === 'string' ? value.trim() : '';
};

/**
 * What a contact form or newsletter sign-up sent (#513), checked as ui's
 * checkFormAnswers checks a form section's: their boxes are fixed (`name`
 * when the form asks for it, `email`, `message`; a sign-up's `email`), so
 * the answers carry fixed labels in the creator's words. The browser's own
 * checks can be skipped, so every rule is checked again here.
 */
export function checkSectionSend(
  type: 'contact-form' | 'newsletter-band',
  props: Record<string, unknown>,
  data: FormData
): {
  answers: FormAnswer[];
  problems: Record<string, FormAnswerProblem>;
  trapped: boolean;
} {
  const answers: FormAnswer[] = [];
  const problems: Record<string, FormAnswerProblem> = {};
  const trapped = filled(sentText(data, FORM_TRAP));
  const email = sentText(data, 'email');
  const cleanAddress = email ? cleanEmail(email) : undefined;
  if (type === 'newsletter-band') {
    if (!email) problems.email = 'missing';
    else if (!cleanAddress || email.length > FORM_SHORT_MAX)
      problems.email = 'email';
    else
      answers.push({
        label: 'Newsletter sign-up',
        type: 'email',
        value: cleanAddress,
      });
    return { answers, problems, trapped };
  }
  if (props.askName !== false) {
    const name = sentText(data, 'name');
    if (!name) problems.name = 'missing';
    else if ([...name].length > FORM_SHORT_MAX) problems.name = 'too-long';
    else answers.push({ label: 'Name', type: 'text', value: name });
  }
  if (!email) problems.email = 'missing';
  else if (!cleanAddress || email.length > FORM_SHORT_MAX)
    problems.email = 'email';
  else answers.push({ label: 'Email', type: 'email', value: cleanAddress });
  const message = sentText(data, 'message');
  const longest =
    typeof props.maxLength === 'number' && props.maxLength > 0
      ? Math.min(props.maxLength, CONTACT_MESSAGE_CAP)
      : CONTACT_MESSAGE_MAX;
  if (!message) problems.message = 'missing';
  else if ([...message].length > longest) problems.message = 'too-long';
  else answers.push({ label: 'Message', type: 'longText', value: message });
  return { answers, problems, trapped };
}

/** The words a section is named by in the email, when it has no title. */
const SECTION_NAMES: Record<string, string> = {
  'contact-form': 'your contact form',
  'newsletter-band': 'your newsletter sign-up',
};

/**
 * Takes one send to the form section `blockId` on a live page's `pagePath`
 * (`site.path`), and says what to answer with.
 */
export async function receiveForm(input: {
  request: Request;
  url: URL;
  env: FormEnv;
  site: Located;
  siteId: string;
  version: number;
  snapshot: SiteSnapshot;
  blockId: string;
  appUrl: string;
  /** Work to finish after the visitor has their answer (waitUntil). */
  later: (work: Promise<unknown>) => void;
  fetchFn?: typeof fetch;
}): Promise<FormOutcome> {
  const { request, url, env, site, blockId } = input;
  if (!fromThisSite(request, url)) return { kind: 'refused', status: 403 };
  const page = input.snapshot.pages.find((one) => one.path === site.path);
  const block = page?.blocks.find(
    (one) => one.id === blockId && isPostingBlock(one.type)
  );
  if (!block) return { kind: 'refused', status: 404 };
  const data = await readSend(request);
  if (!data) return { kind: 'refused', status: 400 };

  const { props } = readyProps(block.type, block.props);
  const sentPage = `${url.origin}${url.pathname}?${SENT_QUERY}=${encodeURIComponent(blockId)}`;
  const isForm = block.type === 'form-section';
  const { answers, problems, trapped } = isForm
    ? checkFormAnswers(props.fields, data)
    : checkSectionSend(
        block.type as 'contact-form' | 'newsletter-band',
        props,
        data
      );
  // A bot filled the box only bots see: it's told it worked, and nothing
  // is kept or sent.
  if (trapped) return { kind: 'sent', location: sentPage };
  if (Object.keys(problems).length)
    return {
      kind: 'again',
      status: 422,
      state: {
        blockId,
        status: 'error',
        ...(isForm ? { values: sentValues(props.fields, data), problems } : {}),
      },
    };

  const ip = request.headers.get('CF-Connecting-IP') ?? '';
  const limited =
    (env.FORM_LIMITER &&
      !(await env.FORM_LIMITER.limit({ key: `${input.siteId}:${ip}` }))
        .success) ||
    (await recentAnswerCount(env.DB, input.siteId)) >= ANSWERS_PER_HOUR;
  if (limited)
    return {
      kind: 'again',
      status: 429,
      state: {
        blockId,
        status: 'error',
        ...(isForm ? { values: sentValues(props.fields, data) } : {}),
      },
    };

  const id = await storeFormAnswer(env.DB, {
    siteId: input.siteId,
    pagePath: site.path,
    blockId,
    version: input.version,
    answers,
  });
  input.later(
    passOn({
      ...input,
      id,
      answers,
      // A contact form and a sign-up are emailed to the admins, with no
      // webhook (they have no "Where answers go").
      sendTo: isForm ? cleanFormSendTo(props.sendTo) : { email: true },
      title:
        typeof props.title === 'string' && props.title.trim()
          ? props.title
          : SECTION_NAMES[block.type],
    }).catch((error) => console.error('form-pass-on', error))
  );

  input.later(
    (async () => {
      const signup = block.type === 'newsletter-band';
      // One asked to confirm by email counts once they have
      // (src/app/confirm-news), as for the creator's own emails.
      if (
        signup &&
        formMailConfig(env, input.appUrl) &&
        (await asksToConfirm({ ...env }, input.siteId, input.snapshot.legal))
      )
        return;
      await Promise.all([
        sendEvent(
          env.DB,
          {
            appUrl: input.appUrl,
            addressOf: () => site.base.replace(/^https?:\/\//, ''),
            fetchFn: input.fetchFn,
          },
          input.siteId,
          signup ? 'subscriber.added' : 'form.answered',
          id
        ),
        // A sign-up goes on to the owner's email tools too, and nothing
        // else does (docs/SITES.md, "Email tools").
        signup
          ? sendSignup(
              env.DB,
              { secret: sealSecret(env), fetchFn: input.fetchFn },
              input.siteId,
              id
            )
          : null,
      ]);
    })().catch((error) =>
      console.error(
        'event-send-failed',
        error instanceof Error ? error.name : 'unknown'
      )
    )
  );

  if (block.type === 'newsletter-band')
    input.later(
      confirmSignup(input, id, answers).catch((error) =>
        console.error(
          'confirm-news-failed',
          error instanceof Error ? error.name : 'unknown'
        )
      )
    );

  const next = isForm
    ? formNextHref(props.next, answers, props.passAnswers === true)
    : null;
  const sets = isForm ? formState(props) : undefined;
  const setsState = sets ? { setsState: sets } : {};
  if (next)
    return {
      kind: 'next',
      next,
      state: { blockId, status: 'sent' },
      ...setsState,
    };
  return { kind: 'sent', location: sentPage, ...setsState };
}

/**
 * Asks a newsletter sign-up to confirm by email (#279), where the creator
 * can write to people: until they do, they're only in the answers. Someone
 * who confirmed before isn't asked again, and goes on to the email tools now:
 * one connected since then doesn't have them yet.
 */
async function confirmSignup(
  input: {
    env: FormEnv;
    site: Located;
    siteId: string;
    snapshot: SiteSnapshot;
    appUrl: string;
    fetchFn?: typeof fetch;
  },
  answerId: string,
  answers: FormAnswer[]
) {
  const { env, site, siteId, snapshot, appUrl, fetchFn } = input;
  const email = answers.find((one) => one.type === 'email')?.value;
  const config = formMailConfig(env, appUrl);
  if (typeof email !== 'string' || !config) return;
  if (!(await asksToConfirm({ ...env }, siteId, snapshot.legal))) return;
  const asked = await askToConfirm(
    { ...env },
    {
      siteId,
      answerId,
      email,
      seller: siteName(snapshot.pages, site.handle),
      legal: snapshot.legal,
      handle: site.handle,
      appUrl,
      config,
      perDay: appPerDay(env.BUYER_EMAILS_PER_DAY),
      fetchFn,
    }
  );
  // `known` is also someone asked lately who hasn't said yes.
  if (asked === 'known' && (await onTheList(env, siteId, email)))
    await sendSignup(
      env.DB,
      { secret: sealSecret(env), fetchFn },
      siteId,
      answerId
    );
}

/** Emails the answer to the page's owner and admins and posts it to the webhook. */
async function passOn(input: {
  env: FormEnv;
  site: Located;
  siteId: string;
  blockId: string;
  appUrl: string;
  id: string;
  answers: FormAnswer[];
  sendTo: { email: boolean; webhook?: string };
  title?: string;
  fetchFn?: typeof fetch;
}) {
  const { env, site, sendTo, fetchFn } = input;
  const address = site.base.replace(/^https?:\/\//, '');
  let emailed = false;
  const mail = sendTo.email ? formMailConfig(env, input.appUrl) : null;
  if (mail) {
    const row = await env.DB.prepare(
      'SELECT workspace_id AS workspaceId FROM sites WHERE id = ?1'
    )
      .bind(input.siteId)
      .first<{ workspaceId: string }>();
    // The owner and admins, read now (#443): a removed admin gets nothing.
    const to = row
      ? await noticeRecipients(
          mail,
          row.workspaceId,
          fetchFn,
          'form-mail-members'
        )
      : [];
    if (to.length)
      emailed = await sendFormEmail(
        mail,
        to,
        formEmail({
          site: address,
          pagePath: site.path,
          formTitle: input.title,
          answers: input.answers,
          appUrl: input.appUrl,
        }),
        `form-${input.id}`,
        fetchFn
      );
  }
  const webhook = sendTo.webhook
    ? await postFormWebhook(
        sendTo.webhook,
        formWebhookBody({
          id: input.id,
          site: address,
          pagePath: site.path,
          blockId: input.blockId,
          createdAt: new Date().toISOString(),
          answers: input.answers,
        }),
        fetchFn
      )
    : null;
  if (emailed || webhook)
    await noteDelivery(env.DB, input.id, { emailed, webhook });
}
