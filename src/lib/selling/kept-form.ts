/*
 * What a buyer typed on /buy, kept in their own browser while they are at
 * the payment page or asked to try again, so coming back draws the form as
 * they left it. A live page runs no script, and the buyer's name and email
 * are never kept on our side, so this is a cookie: set only by the buyer's
 * own press, for that one buy page, for an hour, and read only on the way
 * back (`?back=1`). A plain visit draws an empty form, as on a shared
 * computer it should.
 *
 * It isn't sealed: it opens nothing, and what it says is checked as typed,
 * never trusted. A price, an order or a yes to their card being kept is
 * never in it. The form's own mark is (buy-nonce.ts), and the boxes for the
 * seller's emails and a reminder as they left them, so the same form pressed
 * again leads to the same checkout.
 */
import { HONEYPOT_FIELD } from './buy.ts';
import { CODE_APPLY, CODE_SEEN } from './codes.ts';
import { CARD_FIELD, SERVICE_FORM_BYTES } from './service-buy.ts';

/** On the buy page's address: draw the form as it was left. */
export const BACK_QUERY = 'back';
/** As long as a payment page may be open, and a while to think. */
export const KEPT_SECONDS = 60 * 60;

const NAME = 'buy_form_';
/** A browser takes 4,096 bytes a cookie, its name and settings included. */
const PART = 3500;
/** Long answers take more than one; past this the form isn't kept. */
export const MOST_PARTS = 4;

/**
 * Never drawn again: the card's yes, a new press, the bots' field, and what
 * a discount code came to, which is worked out again (#263).
 */
const LEFT_OUT = new Set([
  CARD_FIELD,
  HONEYPOT_FIELD,
  'refresh',
  CODE_APPLY,
  CODE_SEEN,
]);

const through = (
  data: Uint8Array<ArrayBuffer>,
  change: CompressionStream | DecompressionStream
) => new Blob([data]).stream().pipeThrough(change);

/** All of a stream, or null when it's longer than a form may be. */
async function readAll(stream: ReadableStream<Uint8Array>) {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return new Blob(parts).text();
    size += value.byteLength;
    if (size > SERVICE_FORM_BYTES) {
      await reader.cancel();
      return null;
    }
    parts.push(new Uint8Array(value));
  }
}

const toText = (data: Uint8Array) => {
  let text = '';
  for (const one of data) text += String.fromCharCode(one);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const toBytes = (text: string) =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (one) =>
    one.charCodeAt(0)
  );

/** The buy page's address, to come back to with the form as it was. */
export const backTo = (action: string) =>
  `${action}${action.includes('?') ? '&' : '?'}${BACK_QUERY}=1`;

/**
 * The Set-Cookie headers that keep a form for the buy page at `path`; none
 * when it is too long to keep, and the buyer then comes back to an empty
 * form.
 */
export async function keepForm(
  form: FormData,
  { path, secure }: { path: string; secure: boolean }
): Promise<string[]> {
  const fields = [...form].filter(
    (one): one is [string, string] =>
      typeof one[1] === 'string' && one[1] !== '' && !LEFT_OUT.has(one[0])
  );
  const packed = through(
    new TextEncoder().encode(JSON.stringify(fields)),
    new CompressionStream('deflate-raw')
  );
  const text = toText(new Uint8Array(await new Response(packed).arrayBuffer()));
  const count = Math.ceil(text.length / PART);
  if (count > MOST_PARTS) return [];
  // The first says how many there are, so one left from a longer form
  // before is never read as part of this one.
  return Array.from({ length: count }, (_, at) =>
    [
      `${NAME}${at}=${at ? '' : `${count}.`}${text.slice(at * PART, (at + 1) * PART)}`,
      `Path=${path}`,
      `Max-Age=${KEPT_SECONDS}`,
      ...(secure ? ['Secure'] : []),
      'HttpOnly',
      // Lax, not Strict: the way back starts on the payment page's site.
      'SameSite=Lax',
    ].join('; ')
  );
}

/** The form a request's cookies keep; null when there's none to read. */
export async function keptForm(
  header: string | null
): Promise<FormData | null> {
  const cookies = new Map(
    (header ?? '').split(';').flatMap((one) => {
      const at = one.indexOf('=');
      const name = one.slice(0, at).trim();
      return at > 0 && name.startsWith(NAME)
        ? [[name, one.slice(at + 1).trim()] as const]
        : [];
    })
  );
  const first = /^([1-9])\.(.*)$/.exec(cookies.get(`${NAME}0`) ?? '');
  if (!first || Number(first[1]) > MOST_PARTS) return null;
  let text = first[2];
  for (let at = 1; at < Number(first[1]); at++) {
    const part = cookies.get(`${NAME}${at}`);
    if (!part) return null;
    text += part;
  }
  try {
    const opened = await readAll(
      through(toBytes(text), new DecompressionStream('deflate-raw'))
    );
    const fields: unknown = opened === null ? null : JSON.parse(opened);
    if (!Array.isArray(fields)) return null;
    const form = new FormData();
    for (const field of fields) {
      if (
        !Array.isArray(field) ||
        typeof field[0] !== 'string' ||
        typeof field[1] !== 'string'
      )
        return null;
      if (!LEFT_OUT.has(field[0])) form.append(field[0], field[1]);
    }
    return form;
  } catch {
    return null;
  }
}
