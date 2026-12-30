/*
 * What Levuche asks of each email tool (docs/SITES.md, "Email tools"): is
 * this key good, which lists does the account have, and add this person.
 * Only ever the tool's own fixed host, no redirect followed, a few seconds,
 * and an answer of a limited size. Nothing here logs, and no key, email or
 * text from a tool leaves it but the account's and the lists' names.
 *
 * The rule for each tool, from its own documents (read 30 December 2026):
 * someone who unsubscribed there is never signed up again by us, and someone
 * already there is never added twice. How is said at each `add`.
 */
import { createHash } from 'node:crypto';
import type { EmailToolId } from './email-tool-words.ts';
import { readUpTo } from './link-details.ts';

/** How long a tool has to answer one call. */
export const CALL_MS = 5_000;
const MOST_BYTES = 2_000_000;
/** Klaviyo gives 10 lists at a time; this many turns at most. */
const KLAVIYO_PAGES = 20;
/** The version of Klaviyo's answers this was written against. */
const KLAVIYO_REVISION = '2026-10-15';
/** The longest a tool's own "wait" is believed. */
const LONGEST_WAIT = 24 * 60 * 60;

export interface ToolList {
  id: string;
  name: string;
}

/** Why a key can't be used, or couldn't be checked. */
export type KeyProblem =
  /** It isn't shaped like one of this tool's keys: nothing was asked. */
  | 'shape'
  /** The tool doesn't know it, or it was switched off. */
  | 'key'
  /** It's good, but may not do what we need. */
  | 'access'
  /** Too many questions at once, or no answer. */
  | 'wait'
  | 'down';

export type KeyCheck =
  | { ok: true; account: string | null; lists: ToolList[] }
  | { ok: false; why: KeyProblem };

/** What came of one person. */
export type Added =
  /** Added, or already there and up to date. */
  | { outcome: 'added' }
  /** They unsubscribed there (or bounced): left alone. */
  | { outcome: 'left' }
  /** The tool won't take this address. */
  | { outcome: 'refused' }
  /** The key no longer works. */
  | { outcome: 'key' }
  /** The key works, but may not add people. */
  | { outcome: 'access' }
  /** The list is gone. */
  | { outcome: 'list' }
  /** Too many at once; how long it asked us to wait, when it said. */
  | { outcome: 'wait'; seconds?: number }
  | { outcome: 'down' };
export type Outcome = Added['outcome'];

export interface Person {
  email: string;
  /** When they confirmed by an email of Levuche's own (#279), if they did. */
  confirmedAt: string | null;
}

export interface AddTo {
  listId: string;
  /** Whether the owner wants the tool to ask each person to confirm. */
  askToConfirm: boolean;
}

interface Tool {
  shape: (key: string) => boolean;
  check: (call: Call, key: string) => Promise<KeyCheck>;
  add: (call: Call, key: string, to: AddTo, person: Person) => Promise<Added>;
}

interface Answer {
  /** 0 when nothing came back. */
  status: number;
  /** The answer read as JSON, or null. */
  body: Json;
  wait?: number;
}

type Json = { readonly [key: string]: unknown } | null;
type Call = (
  method: 'GET' | 'POST' | 'PUT',
  url: string,
  headers: Record<string, string>,
  body?: unknown
) => Promise<Answer>;

/** How long a tool asked us to wait, in seconds. */
export function waitAsked(headers: Headers, now = Date.now()) {
  const after = headers.get('retry-after')?.trim();
  let seconds: number | undefined;
  if (after)
    seconds = /^\d+$/.test(after)
      ? Number(after)
      : Math.ceil((Date.parse(after) - now) / 1000);
  else {
    // beehiiv says when its minute ends instead, in seconds since 1970.
    const reset = headers.get('ratelimit-reset')?.trim();
    if (reset && /^\d{10}$/.test(reset))
      seconds = Math.ceil(Number(reset) - now / 1000);
  }
  return seconds !== undefined && Number.isFinite(seconds) && seconds > 0
    ? Math.min(seconds, LONGEST_WAIT)
    : undefined;
}

/** One question to a tool. Never throws. */
const caller =
  (fetchFn: typeof fetch): Call =>
  async (method, url, headers, body) => {
    try {
      const response = await fetchFn(url, {
        method,
        redirect: 'manual',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Levuche/1.0',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...headers,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(CALL_MS),
      });
      const wait = waitAsked(response.headers);
      const bytes = await readUpTo(response, MOST_BYTES, true);
      let read: unknown = null;
      try {
        read = bytes?.length
          ? JSON.parse(new TextDecoder().decode(bytes))
          : null;
      } catch {
        // Not JSON: the status says enough.
      }
      return {
        status: response.status,
        body: read && typeof read === 'object' ? (read as Json) : null,
        ...(wait === undefined ? {} : { wait }),
      };
    } catch {
      return { status: 0, body: null };
    }
  };

const ok = ({ status }: Answer) => status >= 200 && status < 300;

/** A value deep in an answer, or undefined. */
function at(value: unknown, ...path: (string | number)[]): unknown {
  let now = value;
  for (const step of path) {
    if (now === null || typeof now !== 'object') return undefined;
    now = (now as Record<string | number, unknown>)[step];
  }
  return now;
}

const listOf = (value: unknown): readonly unknown[] =>
  Array.isArray(value) ? value : [];

const nameOf = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, 200) : null;

/** Lists as the screen offers them: an id we can send back, and a name. */
const listsFrom = (
  rows: readonly unknown[],
  name: (row: unknown) => unknown = (row) => at(row, 'name')
): ToolList[] =>
  rows.flatMap((row) => {
    const id = at(row, 'id');
    const text =
      typeof id === 'number' || typeof id === 'string' ? String(id) : '';
    return /^[\w-]{1,100}$/.test(text)
      ? [{ id: text, name: nameOf(name(row)) ?? 'Without a name' }]
      : [];
  });

/** A good key's account and lists, unless the lists can't be read. */
const checked = (account: unknown, rows: unknown): KeyCheck =>
  Array.isArray(rows)
    ? { ok: true, account: nameOf(account), lists: listsFrom(rows) }
    : { ok: false, why: 'down' };

/** Why a check failed, by its status. */
function problem({ status }: Answer): { ok: false; why: KeyProblem } {
  if (status === 401) return { ok: false, why: 'key' };
  if (status === 403) return { ok: false, why: 'access' };
  if (status === 429) return { ok: false, why: 'wait' };
  return { ok: false, why: 'down' };
}

/**
 * What a failed add means when the tool says nothing special: a key that
 * isn't let in, a pause it asks for, an address it won't take, or trouble of
 * its own, which is tried again. 408 and 409 pass by themselves too.
 */
function failure({ status, wait }: Answer): Added {
  if (status === 401) return { outcome: 'key' };
  if (status === 403) return { outcome: 'access' };
  if (status === 429)
    return {
      outcome: 'wait',
      ...(wait === undefined ? {} : { seconds: wait }),
    };
  if (status >= 400 && status < 500 && status !== 408 && status !== 409)
    return { outcome: 'refused' };
  return { outcome: 'down' };
}

const SHAPE = /^[\x21-\x7e]{10,500}$/;

/** A key's data centre, which is where its account lives: "us21". */
export const mailchimpPlace = (key: string) =>
  /^[A-Za-z0-9]{10,100}-([a-z]{2,4}\d{1,3})$/.exec(key)?.[1] ?? null;

const mailchimpHost = (key: string) =>
  `https://${mailchimpPlace(key)}.api.mailchimp.com/3.0`;

/**
 * At very high use, Mailchimp turns calls away with a 403 that has no body: a
 * pause, not a key that stopped.
 * https://mailchimp.com/developer/marketing/api-concepts/rate-limits-and-timeouts
 */
const mailchimpBusy = ({ status, body }: Answer) => status === 403 && !body;

const mailchimpProblem = (answer: Answer): KeyCheck =>
  mailchimpBusy(answer) ? { ok: false, why: 'wait' } : problem(answer);

const mailchimp: Tool = {
  shape: (key) => mailchimpPlace(key) !== null,
  async check(call, key) {
    const auth = { Authorization: `Bearer ${key}` };
    const host = mailchimpHost(key);
    const account = await call('GET', `${host}/?fields=account_name`, auth);
    if (!ok(account)) return mailchimpProblem(account);
    const lists = await call(
      'GET',
      `${host}/lists?count=1000&fields=lists.id,lists.name`,
      auth
    );
    if (!ok(lists)) return mailchimpProblem(lists);
    return checked(at(account.body, 'account_name'), at(lists.body, 'lists'));
  },
  /*
   * PUT /lists/{list}/members/{md5 of the address in small letters}, "Add or
   * update list member". `status_if_new` counts only for someone who isn't
   * on the list; `status` would change anyone, so it's not sent with it: a
   * person who unsubscribed keeps that, and the answer says so. `pending` has
   * Mailchimp ask them to confirm.
   *
   * Someone Mailchimp has only from a shop's receipts is `transactional`:
   * there, but never asked for news and never unsubscribed. They did now, so
   * a second call, made only after that answer, sets `status` as for someone
   * new.
   * https://mailchimp.com/developer/marketing/api/list-members/add-or-update-list-member/
   */
  async add(call, key, { listId, askToConfirm }, { email, confirmedAt }) {
    const hash = createHash('md5').update(email).digest('hex');
    const joins = askToConfirm && !confirmedAt ? 'pending' : 'subscribed';
    const put = (state: Record<string, string>) =>
      call(
        'PUT',
        // The owner may have made other boxes required there; we have only
        // the address.
        `${mailchimpHost(key)}/lists/${listId}/members/${hash}?skip_merge_validation=true`,
        { Authorization: `Bearer ${key}` },
        { email_address: email, ...state }
      );
    let answer = await put({ status_if_new: joins });
    if (ok(answer) && at(answer.body, 'status') === 'transactional')
      answer = await put({ status_if_new: joins, status: joins });
    if (ok(answer))
      return {
        outcome: ['unsubscribed', 'cleaned', 'archived'].includes(
          String(at(answer.body, 'status'))
        )
          ? 'left'
          : 'added',
      };
    if (answer.status === 404) return { outcome: 'list' };
    if (mailchimpBusy(answer)) return { outcome: 'wait' };
    // Someone who left for good, or was deleted for good, is refused with
    // one of these titles.
    if (
      answer.status === 400 &&
      /compliance state|forgotten email/i.test(
        String(at(answer.body, 'title') ?? '')
      )
    )
      return { outcome: 'left' };
    return failure(answer);
  },
};

const KIT = 'https://api.kit.com/v4';
const kit: Tool = {
  shape: (key) => SHAPE.test(key),
  async check(call, key) {
    const auth = { 'X-Kit-Api-Key': key };
    const account = await call('GET', `${KIT}/account`, auth);
    if (!ok(account)) return problem(account);
    const forms = await call(
      'GET',
      `${KIT}/forms?status=active&per_page=1000`,
      auth
    );
    if (!ok(forms)) return problem(forms);
    return checked(
      at(account.body, 'account', 'name'),
      at(forms.body, 'forms')
    );
  },
  /*
   * First POST /v4/subscribers, which adds the person or gives the one that's
   * there; it never changes the state of someone who's there, and the answer
   * has it. Only someone who hasn't left then joins the form (POST
   * /v4/forms/{form}/subscribers, 200 when they had already), since joining
   * a form is how a person signs up again in Kit.
   * https://developers.kit.com/api-reference/subscribers/create-a-subscriber
   * https://developers.kit.com/api-reference/forms/add-subscriber-to-form-by-email-address
   */
  async add(call, key, { listId }, { email }) {
    const auth = { 'X-Kit-Api-Key': key };
    const person = await call('POST', `${KIT}/subscribers`, auth, {
      email_address: email,
    });
    if (!ok(person)) return failure(person);
    const state = at(person.body, 'subscriber', 'state');
    if (['cancelled', 'bounced', 'complained'].includes(String(state)))
      return { outcome: 'left' };
    // Not a state we can read: try again rather than sign someone up blind.
    if (typeof state !== 'string') return { outcome: 'down' };
    const joined = await call(
      'POST',
      `${KIT}/forms/${listId}/subscribers`,
      auth,
      { email_address: email }
    );
    if (ok(joined)) return { outcome: 'added' };
    return joined.status === 404 ? { outcome: 'list' } : failure(joined);
  },
};

const MAILERLITE = 'https://connect.mailerlite.com/api';
/** "2026-12-30 10:00:00", the only way MailerLite takes a time. */
const spaced = (iso: string) => iso.slice(0, 19).replace('T', ' ');
const LEFT_MAILERLITE = ['unsubscribed', 'bounced', 'junk'];
const mailerlite: Tool = {
  shape: (key) => SHAPE.test(key),
  async check(call, key) {
    const groups = await call('GET', `${MAILERLITE}/groups?limit=1000`, {
      Authorization: `Bearer ${key}`,
    });
    if (!ok(groups)) return problem(groups);
    // It has no address that says the account's name.
    return checked(null, at(groups.body, 'data'));
  },
  /*
   * POST /api/subscribers adds or updates, and only ever adds groups.
   * `resubscribe` is what brings back someone who left, so it's never sent.
   * Without it, someone who left is refused with 422 (no `status` sent) or
   * left as they are (`status: active`), and the answer says which. With no
   * `status`, a new person follows the account's own choice on asking to
   * confirm; `active` is for someone Levuche's own email already asked.
   * https://developers.mailerlite.com/docs/subscribers
   */
  async add(call, key, { listId }, { email, confirmedAt }) {
    const auth = { Authorization: `Bearer ${key}` };
    const answer = await call('POST', `${MAILERLITE}/subscribers`, auth, {
      email,
      groups: [listId],
      ...(confirmedAt
        ? { status: 'active', opted_in_at: spaced(confirmedAt) }
        : {}),
    });
    const left = (one: Answer) =>
      LEFT_MAILERLITE.includes(String(at(one.body, 'data', 'status')));
    if (ok(answer)) return { outcome: left(answer) ? 'left' : 'added' };
    if (answer.status !== 422) return failure(answer);
    const errors = at(answer.body, 'errors');
    if (
      errors &&
      typeof errors === 'object' &&
      Object.keys(errors).some((name) => /^groups\b/.test(name))
    )
      return { outcome: 'list' };
    // Refused for having left, or for the address: the person's own page says.
    const there = await call(
      'GET',
      `${MAILERLITE}/subscribers/${encodeURIComponent(email)}`,
      auth
    );
    if (ok(there)) return { outcome: left(there) ? 'left' : 'refused' };
    return there.status === 404 ? { outcome: 'refused' } : failure(there);
  },
};

const KLAVIYO = 'https://a.klaviyo.com/api';
const klaviyoAuth = (key: string) => ({
  Authorization: `Klaviyo-API-Key ${key}`,
  Accept: 'application/vnd.api+json',
  revision: KLAVIYO_REVISION,
});
const klaviyoPerson = (email: string) =>
  `${KLAVIYO}/profiles?${new URLSearchParams({
    filter: `equals(email,"${email}")`,
    'additional-fields[profile]': 'subscriptions',
    'fields[profile]': 'subscriptions',
  })}`;
const klaviyo: Tool = {
  // Its other kind of key, for a website, is 6 characters and does nothing here.
  shape: (key) => /^pk_/.test(key) && SHAPE.test(key),
  async check(call, key) {
    const auth = klaviyoAuth(key);
    const lists: ToolList[] = [];
    let cursor: string | null = '';
    for (let page = 0; cursor !== null && page < KLAVIYO_PAGES; page += 1) {
      const answer: Answer = await call(
        'GET',
        `${KLAVIYO}/lists?${new URLSearchParams({
          'fields[list]': 'name',
          ...(cursor ? { 'page[cursor]': cursor } : {}),
        })}`,
        auth
      );
      if (!ok(answer)) return problem(answer);
      const rows = at(answer.body, 'data');
      if (!Array.isArray(rows)) return { ok: false, why: 'down' };
      lists.push(...listsFrom(rows, (row) => at(row, 'attributes', 'name')));
      // Only the place in the list is taken from the link, never its address.
      const next = at(answer.body, 'links', 'next');
      cursor =
        typeof next === 'string' && URL.canParse(next)
          ? new URL(next).searchParams.get('page[cursor]')
          : null;
    }
    // Reading whether someone unsubscribed is what keeps them unsubscribed,
    // so a key that can't is refused now. Asked about an address nobody has.
    const people = await call('GET', klaviyoPerson('nobody@example.com'), auth);
    if (!ok(people)) return problem(people);
    // Its name is only for the screen: a key may not be let see it.
    const account = await call('GET', `${KLAVIYO}/accounts`, auth);
    return {
      ok: true,
      account: nameOf(
        at(
          account.body,
          'data',
          0,
          'attributes',
          'contact_information',
          'organization_name'
        )
      ),
      lists,
    };
  },
  /*
   * POST /api/profile-subscription-bulk-create-jobs is the one call that
   * passes consent on, but it also takes back an unsubscribe ("will remove
   * any UNSUBSCRIBE, SPAM_REPORT or USER_SUPPRESSED suppressions"). So the
   * person is always read first (GET /api/profiles), and nobody who
   * unsubscribed, or is held back for any reason, is sent. When that can't
   * be read, nothing is sent and it's tried again.
   *
   * Whether they're asked to confirm is the list's own setting. Someone who
   * confirmed by Levuche's email isn't asked again: `historical_import` with
   * when they said yes skips it, used only then, as it also skips the
   * list's welcome emails.
   * https://developers.klaviyo.com/en/reference/bulk_subscribe_profiles
   * https://developers.klaviyo.com/en/reference/get_profiles
   * https://developers.klaviyo.com/en/reference/get_list
   */
  async add(call, key, { listId }, { email, confirmedAt }) {
    const auth = klaviyoAuth(key);
    const found = await call('GET', klaviyoPerson(email), auth);
    if (!ok(found)) return failure(found);
    const people = at(found.body, 'data');
    if (!Array.isArray(people)) return { outcome: 'down' };
    for (const person of people) {
      const said = at(
        person,
        'attributes',
        'subscriptions',
        'email',
        'marketing'
      );
      // Someone there whose state isn't said is left alone, not guessed at.
      if (!said || typeof said !== 'object') return { outcome: 'down' };
      const held =
        listOf(at(said, 'suppression')).length > 0 ||
        listOf(at(said, 'list_suppressions')).some(
          (one) => at(one, 'list_id') === listId
        );
      if (held || at(said, 'consent') === 'UNSUBSCRIBED')
        return { outcome: 'left' };
    }
    let asksAgain = false;
    if (confirmedAt) {
      const list = await call(
        'GET',
        `${KLAVIYO}/lists/${listId}?${new URLSearchParams({ 'fields[list]': 'opt_in_process' })}`,
        auth
      );
      if (list.status === 404) return { outcome: 'list' };
      if (!ok(list)) return failure(list);
      asksAgain =
        at(list.body, 'data', 'attributes', 'opt_in_process') ===
        'double_opt_in';
    }
    const answer = await call(
      'POST',
      `${KLAVIYO}/profile-subscription-bulk-create-jobs`,
      { ...auth, 'Content-Type': 'application/vnd.api+json' },
      {
        data: {
          type: 'profile-subscription-bulk-create-job',
          attributes: {
            custom_source: 'Levuche newsletter sign-up',
            ...(asksAgain ? { historical_import: true } : {}),
            profiles: {
              data: [
                {
                  type: 'profile',
                  attributes: {
                    email,
                    subscriptions: {
                      email: {
                        marketing: {
                          consent: 'SUBSCRIBED',
                          ...(asksAgain ? { consented_at: confirmedAt } : {}),
                        },
                      },
                    },
                  },
                },
              ],
            },
          },
          relationships: { list: { data: { type: 'list', id: listId } } },
        },
      }
    );
    if (ok(answer)) return { outcome: 'added' };
    return answer.status === 404 ? { outcome: 'list' } : failure(answer);
  },
};

const BEEHIIV = 'https://api.beehiiv.com/v2';
const beehiiv: Tool = {
  shape: (key) => SHAPE.test(key),
  async check(call, key) {
    const answer = await call('GET', `${BEEHIIV}/publications?limit=100`, {
      Authorization: `Bearer ${key}`,
    });
    if (!ok(answer)) return problem(answer);
    return checked(
      at(answer.body, 'data', 0, 'organization_name'),
      at(answer.body, 'data')
    );
  },
  /*
   * POST /v2/publications/{publication}/subscriptions, with
   * `reactivate_existing` false: that's the switch that would bring back
   * someone who unsubscribed. The answer's status says when they had
   * ("inactive"). `double_opt_override` asks people to confirm, or doesn't;
   * left alone, the publication's own setting counts.
   * https://developers.beehiiv.com/api-reference/subscriptions/create
   */
  async add(call, key, { listId, askToConfirm }, { email, confirmedAt }) {
    const answer = await call(
      'POST',
      `${BEEHIIV}/publications/${listId}/subscriptions`,
      { Authorization: `Bearer ${key}` },
      {
        email,
        reactivate_existing: false,
        double_opt_override: confirmedAt
          ? 'off'
          : askToConfirm
            ? 'on'
            : 'not_set',
        utm_source: 'Levuche',
      }
    );
    if (ok(answer))
      return {
        outcome:
          at(answer.body, 'data', 'status') === 'inactive' ? 'left' : 'added',
      };
    return answer.status === 404 ? { outcome: 'list' } : failure(answer);
  },
};

const TOOLS: Record<EmailToolId, Tool> = {
  mailchimp,
  kit,
  mailerlite,
  klaviyo,
  beehiiv,
};

/** Whether a key looks like one of this tool's, before anything is asked. */
export const keyShaped = (tool: EmailToolId, key: string) =>
  TOOLS[tool].shape(key);

/** Checks a key with the tool: only reads, and never throws. */
export async function checkKey(
  tool: EmailToolId,
  key: string,
  fetchFn: typeof fetch = fetch
): Promise<KeyCheck> {
  if (!keyShaped(tool, key)) return { ok: false, why: 'shape' };
  return TOOLS[tool].check(caller(fetchFn), key);
}

/** An address as cleanEmail leaves it: safe in an address and a filter. */
const PLAIN = /^[a-z0-9_+.-]{1,64}@[a-z0-9.-]{3,253}$/;

/** Sends one person on. Never throws. */
export async function addPerson(
  tool: EmailToolId,
  key: string,
  to: AddTo,
  person: Person,
  fetchFn: typeof fetch = fetch
): Promise<Added> {
  // In small letters everywhere: the tools take "Maya@" and "maya@" for one
  // person, and a search for the other spelling could miss an unsubscribe.
  const email = person.email.trim().toLowerCase();
  if (!PLAIN.test(email)) return { outcome: 'refused' };
  if (!keyShaped(tool, key)) return { outcome: 'key' };
  return TOOLS[tool].add(caller(fetchFn), key, to, { ...person, email });
}
