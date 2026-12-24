/*
 * Signing in on a creator's own page (#381): an emailed link, then a cookie
 * on that page's address. Neither is a Buildbase or Levuche session. Each
 * is sealed (AES-GCM) with the Worker's own secret and says one thing:
 * whoever holds it can read this email's mail, on this page, until then.
 *
 * The page's id and what it is (link or cookie) are sealed in with it, so a
 * link can't stand in for a cookie, nor one page's for another's. The email
 * is only ever inside: never in D1, a log or an address in the clear.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { type SellingEnv, sellingBuilt } from './switches.ts';

export const ACCESS_PATH = 'access';
export const ACCOUNT_PATH = 'account';

/** An emailed link opens once, for this long. */
export const LINK_MINUTES = 15;
/** How long a buyer stays signed in on one page. */
export const SIGNED_IN_DAYS = 30;
/** Links one address gets from one page in an hour. */
export const LINKS_AN_HOUR = 5;

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Short secrets are refused: they would be guessed from one link. */
const SECRET_LENGTH = 32;

/**
 * The secret buyers' links and cookies are sealed with, or null where
 * signing in is off: `BUYER_ACCOUNTS` isn't "on", selling isn't built in,
 * or the secret is missing or too short. Then the pages aren't there.
 */
export function buyerAccountsSecret(env: SellingEnv): string | null {
  if (!sellingBuilt(env) || env.BUYER_ACCOUNTS !== 'on') return null;
  const secret = env.BUYER_ACCESS_SECRET;
  return typeof secret === 'string' && secret.trim().length >= SECRET_LENGTH
    ? secret.trim()
    : null;
}

/** An email as people type it, lower case; null when it can't be one. */
export function buyerEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 &&
    /^[^\s@<>"',;:()[\]\\]{1,64}@[^\s@<>"',;:()[\]\\]+\.[^\s@.<>"',;:()[\]\\]{2,}$/.test(
      email
    )
    ? email
    : null;
}

export type AccessKind = 'link' | 'cookie';

const bytes = (text: string) => new TextEncoder().encode(text);

/*
 * Hex, not base64: a page's addresses are read in lower case (locate.ts),
 * and mail apps are kindest to plain letters and digits.
 */
const toHex = (data: Uint8Array) =>
  [...data].map((one) => one.toString(16).padStart(2, '0')).join('');

const fromHex = (text: string) =>
  Uint8Array.from(text.match(/../g) ?? [], (two) => parseInt(two, 16));

/** One key for each use, all from the one secret. */
async function keyFor(
  secret: string,
  use: 'seal' | 'hash'
): Promise<CryptoKey> {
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
      info: bytes(`levuche-buyer-access-${use}-v1`),
    },
    base,
    use === 'seal'
      ? { name: 'AES-GCM', length: 256 }
      : { name: 'HMAC', hash: 'SHA-256', length: 256 },
    false,
    use === 'seal' ? ['encrypt', 'decrypt'] : ['sign']
  );
}

const about = (kind: AccessKind, siteId: string) => bytes(`${kind}:${siteId}`);

/** A link's token or a cookie's value, for one email on one page. */
export async function sealAccess(
  secret: string,
  kind: AccessKind,
  siteId: string,
  email: string,
  now = Date.now()
): Promise<string> {
  const until =
    now + (kind === 'link' ? LINK_MINUTES * MINUTE : SIGNED_IN_DAYS * DAY);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: about(kind, siteId) },
    await keyFor(secret, 'seal'),
    bytes(JSON.stringify({ email, until }))
  );
  const all = new Uint8Array(iv.length + sealed.byteLength);
  all.set(iv);
  all.set(new Uint8Array(sealed), iv.length);
  return toHex(all);
}

export interface Access {
  email: string;
  /** When it ends, as a time in milliseconds. */
  until: number;
}

/**
 * What a link or cookie says, or null when it isn't one of ours for this
 * page, was changed, or has ended. One used up or signed out of still
 * opens here: isUsed says so.
 */
export async function openAccess(
  secret: string,
  kind: AccessKind,
  siteId: string,
  value: string,
  now = Date.now()
): Promise<Access | null> {
  if (!/^(?:[0-9a-f]{2}){40,500}$/.test(value)) return null;
  try {
    const all = fromHex(value);
    const opened = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: all.slice(0, 12),
        additionalData: about(kind, siteId),
      },
      await keyFor(secret, 'seal'),
      all.slice(12)
    );
    const said = JSON.parse(new TextDecoder().decode(opened)) as Access;
    return typeof said.email === 'string' &&
      typeof said.until === 'number' &&
      said.until > now
      ? { email: said.email, until: said.until }
      : null;
  } catch {
    return null;
  }
}

/** A keyed hash, in hex: names nothing to anyone without the secret. */
export async function accessHash(secret: string, text: string) {
  const mac = await crypto.subtle.sign(
    'HMAC',
    await keyFor(secret, 'hash'),
    bytes(text)
  );
  return toHex(new Uint8Array(mac));
}

type Db = Pick<D1Database, 'prepare'>;

/** Keeps a hash; false when it was there already. */
async function keep(
  db: Db,
  row: { hash: string; kind: 'link' | 'out' | 'sent'; siteId: string },
  until: number
): Promise<boolean> {
  const done = await db
    .prepare(
      `INSERT INTO buyer_access (hash, kind, site_id, expires_at)
       VALUES (?1, ?2, ?3, ?4) ON CONFLICT (hash) DO NOTHING`
    )
    .bind(row.hash, row.kind, row.siteId, new Date(until).toISOString())
    .run();
  return done.meta.changes === 1;
}

/** Uses up a link: true for the first to do it, false ever after. */
export const useLink = async (
  db: Db,
  secret: string,
  siteId: string,
  token: string,
  until: number
) =>
  keep(
    db,
    { hash: await accessHash(secret, `link:${token}`), kind: 'link', siteId },
    until
  );

/** Ends a cookie before its time. */
export const signOut = async (
  db: Db,
  secret: string,
  siteId: string,
  cookie: string,
  until: number
) =>
  keep(
    db,
    { hash: await accessHash(secret, `out:${cookie}`), kind: 'out', siteId },
    until
  );

/** Whether a link was opened, or a cookie signed out of. */
export async function isUsed(
  db: Db,
  secret: string,
  kind: AccessKind,
  value: string
): Promise<boolean> {
  const hash = await accessHash(
    secret,
    `${kind === 'link' ? 'link' : 'out'}:${value}`
  );
  const row = await db
    .prepare('SELECT 1 AS yes FROM buyer_access WHERE hash = ?1')
    .bind(hash)
    .first<{ yes: 1 }>();
  return row?.yes === 1;
}

/**
 * Whether one more link may go to this address from this page now: up to
 * LINKS_AN_HOUR in each clock hour, so nobody's mail is filled by someone
 * else typing it.
 */
export async function mayEmailLink(
  db: Db,
  secret: string,
  siteId: string,
  email: string,
  now = Date.now()
): Promise<boolean> {
  const hour = Math.floor(now / (60 * MINUTE));
  for (let n = 0; n < LINKS_AN_HOUR; n++) {
    const hash = await accessHash(
      secret,
      `sent:${siteId}:${email}:${hour}:${n}`
    );
    const until = (hour + 1) * 60 * MINUTE;
    if (await keep(db, { hash, kind: 'sent', siteId }, until)) return true;
  }
  return false;
}

/** The nightly clean-up: rows that no longer matter. */
export async function clearBuyerAccess(db: Db, now = Date.now()) {
  const done = await db
    .prepare('DELETE FROM buyer_access WHERE expires_at < ?1')
    .bind(new Date(now).toISOString())
    .run();
  return { removed: done.meta.changes };
}

/*
 * The cookie. On an address of its own (a creator's subdomain or domain) it
 * takes the __Host- name, which no other address can set or read. On the dev
 * host pages share one address, so it is kept to the page's own path; the
 * page's id sealed inside refuses it anywhere else.
 */
const NAME = 'levuche_buyer';

const cookieAt = (base: string) => {
  const at = new URL(base);
  const path = at.pathname.replace(/\/+$/, '') || '/';
  const secure = at.protocol === 'https:';
  return {
    path,
    secure,
    name: secure && path === '/' ? `__Host-${NAME}` : NAME,
  };
};

/** The buyer's cookie in a request, for the page at `base`. */
export function accessCookie(header: string | null, base: string) {
  const { name } = cookieAt(base);
  for (const one of (header ?? '').split(';')) {
    const at = one.indexOf('=');
    if (at > 0 && one.slice(0, at).trim() === name)
      return one.slice(at + 1).trim();
  }
  return null;
}

/** The Set-Cookie that signs a buyer in, or out when `value` is null. */
export function setAccessCookie(value: string | null, base: string) {
  const { name, path, secure } = cookieAt(base);
  return [
    `${name}=${value ?? ''}`,
    `Path=${path}`,
    `Max-Age=${value ? (SIGNED_IN_DAYS * DAY) / 1000 : 0}`,
    ...(secure ? ['Secure'] : []),
    'HttpOnly',
    'SameSite=Lax',
  ].join('; ');
}
