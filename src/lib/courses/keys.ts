/*
 * The Worker's secret for courses, and what is done with it: an email as a
 * keyed hash, so whoever has the database can't look one up, the name on a
 * certificate sealed, so they can't read it, and the player's passes
 * (player/pass.ts).
 *
 * `COURSE_SECRET_1` first; a new one is `COURSE_SECRET_2`, and so on. The
 * highest number is used from then on, and the others go on opening what
 * they made (docs/DEPLOY.md, "Courses").
 */
import type { SellingEnv } from '../selling/switches.ts';

export interface CourseKey {
  version: number;
  secret: string;
}

/** Shorter ones could be guessed. */
const SECRET_LENGTH = 32;
const VERSIONS_MAX = 9;

/** Every secret there is, the one in use first; null when there is none. */
export function courseKeys(
  env: SellingEnv
): [CourseKey, ...CourseKey[]] | null {
  const keys: CourseKey[] = [];
  for (let version = VERSIONS_MAX; version > 0; version--) {
    const secret = env[`COURSE_SECRET_${version}`];
    if (typeof secret === 'string' && secret.trim().length >= SECRET_LENGTH)
      keys.push({ version, secret: secret.trim() });
  }
  return keys.length ? (keys as [CourseKey, ...CourseKey[]]) : null;
}

const bytes = (text: string) => new TextEncoder().encode(text);
const toHex = (data: ArrayBuffer | Uint8Array) =>
  Array.from(new Uint8Array(data), (one) =>
    one.toString(16).padStart(2, '0')
  ).join('');
const fromHex = (text: string) =>
  Uint8Array.from(text.match(/../g) ?? [], (two) => parseInt(two, 16));

/** A key for one use, made from the one secret. */
export async function keyFor(
  { secret }: CourseKey,
  use: 'email' | 'name' | 'pass'
) {
  const base = await crypto.subtle.importKey(
    'raw',
    bytes(secret),
    'HKDF',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(0),
      info: bytes(`levuche-courses-${use}-v1`),
    },
    base,
    use === 'email'
      ? { name: 'HMAC', hash: 'SHA-256', length: 256 }
      : { name: 'AES-GCM', length: 256 },
    false,
    use === 'email' ? ['sign'] : ['encrypt', 'decrypt']
  );
}

/** An email as learner_identities keeps it: 64 hex characters, one seller's. */
export interface EmailKey {
  value: string;
  version: number;
}

/**
 * An email's hash with each secret there is, the one in use first. The same
 * address at another seller has another one.
 */
export const emailKeys = (
  keys: readonly CourseKey[],
  sellerId: string,
  email: string
): Promise<EmailKey[]> =>
  Promise.all(
    keys.map(async (key) => ({
      version: key.version,
      value: toHex(
        await crypto.subtle.sign(
          'HMAC',
          await keyFor(key, 'email'),
          bytes(`${sellerId}:${email.trim().toLowerCase()}`)
        )
      ),
    }))
  );

/** A certificate's name, sealed for that certificate only. */
export async function sealName(
  [key]: readonly CourseKey[],
  certificateId: string,
  name: string
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: bytes(certificateId) },
    await keyFor(key, 'name'),
    bytes(name)
  );
  return `${key.version}.${toHex(iv)}${toHex(sealed)}`;
}

/** The name again, or null: erased, another certificate's, or no such key. */
export async function openName(
  keys: readonly CourseKey[],
  certificateId: string,
  sealed: string | null
): Promise<string | null> {
  const [, version, data] = /^(\d)\.([0-9a-f]{56,})$/.exec(sealed ?? '') ?? [];
  const key = keys.find((one) => `${one.version}` === version);
  if (!key || !data) return null;
  const all = fromHex(data);
  try {
    return new TextDecoder().decode(
      await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: all.slice(0, 12),
          additionalData: bytes(certificateId),
        },
        await keyFor(key, 'name'),
        all.slice(12)
      )
    );
  } catch {
    return null;
  }
}
