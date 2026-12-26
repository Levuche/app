/*
 * One press on Buy makes one order. Every buy form carries a mark of its
 * own (`nonce`): when it was drawn and 16 random bytes, signed, so nobody can
 * make one up. The press turns it, with everything the buyer sent, into the
 * Idempotency-Key of Buildbase's guest checkout: the same form pressed twice
 * is one checkout, and a form with anything changed is a new one.
 *
 * The signing key is made from the Worker's own Buildbase token, so there is
 * no secret to set. When that token changes, a form that was open is only
 * drawn once more. Nothing is kept on our side.
 */

/** The form's hidden field. */
export const NONCE_FIELD = 'nonce';
/**
 * How long one form's presses are one press. Shorter than the 30 minutes a
 * payment page stays open, so a press never leads to one that has ended.
 */
export const NONCE_MS = 25 * 60 * 1000;

const bytes = (text: string) => new TextEncoder().encode(text);
const hex = (data: Uint8Array) =>
  [...data].map((one) => one.toString(16).padStart(2, '0')).join('');

/** The buy form's own key; never the token itself. */
async function formKey(token: string) {
  const base = await crypto.subtle.importKey(
    'raw',
    bytes(token),
    'HKDF',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(0),
      info: bytes('buy-form-v1'),
    },
    base,
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    false,
    ['sign']
  );
}

async function signatureOf(token: string, text: string) {
  const made = await crypto.subtle.sign(
    'HMAC',
    await formKey(token),
    bytes(text)
  );
  return hex(new Uint8Array(made)).slice(0, 32);
}

/** A mark for a form drawn now. */
export async function newNonce(token: string, now = Date.now()) {
  const own = hex(crypto.getRandomValues(new Uint8Array(16)));
  const text = `${now.toString(36)}.${own}`;
  return `${text}.${await signatureOf(token, text)}`;
}

/** A form's mark that is ours. */
export interface FormMark {
  nonce: string;
  /**
   * 0 for a form's first 25 minutes, then one more for each 25 after: a
   * press then is a new one, since the page to pay on may have ended.
   */
  round: number;
}

/** The mark a form sent, or null when it's missing or not ours. */
export async function readNonce(
  token: string,
  value: unknown,
  now = Date.now()
): Promise<FormMark | null> {
  const match =
    typeof value === 'string'
      ? /^([0-9a-z]{1,11})\.([0-9a-f]{32})\.([0-9a-f]{32})$/.exec(value)
      : null;
  if (!match) return null;
  const [nonce, at, own, given] = match;
  const signed = await signatureOf(token, `${at}.${own}`);
  let differ = 0;
  for (let i = 0; i < signed.length; i++)
    differ |= signed.charCodeAt(i) ^ given.charCodeAt(i);
  if (differ) return null;
  const age = now - parseInt(at, 36);
  return { nonce, round: Math.max(0, Math.floor(age / NONCE_MS)) };
}

/**
 * The key of one press: the form's mark, every field as the buyer sent it,
 * and what else the checkout asks for (`asked`). Buildbase refuses a key it
 * has seen with other words, so what isn't in here must never differ.
 */
export async function pressKey(
  mark: FormMark,
  form: FormData,
  asked: Record<string, unknown>
): Promise<string> {
  const fields = [...form]
    .flatMap(([name, value]) =>
      typeof value === 'string' && name !== NONCE_FIELD
        ? // A form drawn again has its words trimmed.
          [[name, value.replace(/\r\n?/g, '\n').trim()]]
        : []
    )
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const digest = await crypto.subtle.digest(
    'SHA-256',
    bytes(JSON.stringify([mark.nonce, mark.round, fields, asked]))
  );
  return `buy-${hex(new Uint8Array(digest)).slice(0, 48)}`;
}
