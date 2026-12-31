/*
 * An email tool's key, kept sealed (email_tools.key_sealed): AES-GCM with a
 * new random IV each time, under a key made with HKDF-SHA256 from the
 * environment's Buildbase token, which both Workers have, so there's no
 * secret to set. The row's id and the site's id are part of the seal: a
 * sealed key copied to another row or page doesn't open.
 *
 * When that token changes, no kept key opens any more. That reads as "needs
 * connecting again", never as an error.
 */

const VERSION = 'v1';
const INFO = 'levuche-email-tool-keys-v1';

const bytes = (text: string) => new TextEncoder().encode(text);
const base64 = (data: Uint8Array) => btoa(String.fromCharCode(...data));
const fromBase64 = (text: string) =>
  Uint8Array.from(atob(text), (one) => one.charCodeAt(0));

/** The secret the seal is made from, or null where it isn't set. */
export const sealSecret = (
  env:
    | Readonly<Record<string, string | undefined>>
    | { BUILDBASE_API_TOKEN?: string }
): string | null => env.BUILDBASE_API_TOKEN?.trim() || null;

async function sealingKey(secret: string) {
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
      info: bytes(INFO),
    },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/** Which row a sealed key belongs to. */
export interface SealedFor {
  id: string;
  siteId: string;
}

const about = ({ id, siteId }: SealedFor) => bytes(`${id}:${siteId}`);

export async function sealKey(secret: string, where: SealedFor, key: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: about(where) },
    await sealingKey(secret),
    bytes(key)
  );
  return `${VERSION}.${base64(iv)}.${base64(new Uint8Array(sealed))}`;
}

/** The key, or null when it doesn't open: another token, row, or changed. */
export async function openKey(
  secret: string,
  where: SealedFor,
  sealed: string
): Promise<string | null> {
  const [version, iv, data, more] = sealed.split('.');
  if (version !== VERSION || !iv || !data || more !== undefined) return null;
  try {
    const opened = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: fromBase64(iv),
        additionalData: about(where),
      },
      await sealingKey(secret),
      fromBase64(data)
    );
    return new TextDecoder().decode(opened);
  } catch {
    return null;
  }
}
