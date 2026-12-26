/*
 * Asking Twitch's API who is live (#253), on the server. Twitch answers
 * only an app it has given a client ID and a secret (TWITCH_CLIENT_ID and
 * TWITCH_CLIENT_SECRET, docs/DEPLOY.md), which buy a token that lasts
 * weeks. The secret goes only to id.twitch.tv, in the body, and the token
 * only to api.twitch.tv.
 *
 * Plain functions with `fetch` passed in, so they run in either Worker and
 * in tests.
 */
import { type FetchOptions, fetchLinkJson } from './link-details.ts';

/** What Twitch gave Levuche to ask with. */
export interface TwitchKey {
  id: string;
  secret: string;
}

/** The key, when both halves are set. */
export function twitchKey(
  env: Readonly<Record<string, unknown>>
): TwitchKey | undefined {
  const read = (name: string) => {
    const value = env[name];
    return typeof value === 'string' ? value.trim() : '';
  };
  const id = read('TWITCH_CLIENT_ID');
  const secret = read('TWITCH_CLIENT_SECRET');
  return id && secret ? { id, secret } : undefined;
}

interface Asking {
  key: TwitchKey;
  fetch?: FetchOptions['fetch'];
  timeoutMs?: number;
}

/** Why Twitch gave no answer. */
export type TwitchMiss = 'limit' | 'unread';

/** A stream that's on now. */
export interface TwitchStream {
  /** The channel's name, as Twitch writes it. */
  channel: string;
  title: string;
}

/** The most channels one question can name. */
const AT_ONCE = 100;
/** A hundred streams are about 100 KB. */
const MAX_BYTES = 512 * 1024;
/** Asked for again this long before a token ends. */
const EARLY_MS = 10 * 60_000;

/** The token each key bought, kept while this Worker runs. */
const tokens = new Map<string, { token: string; until: number }>();

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const missOf = (status: number | undefined): TwitchMiss =>
  status === 429 ? 'limit' : 'unread';

/** Why, for the Worker's logs: only the status, never the key. */
const say = (what: string, status: number | undefined) =>
  console.warn(`Twitch ${what}: ${status ?? 'no answer'}`);

async function tokenFor({ key, fetch, timeoutMs }: Asking) {
  const kept = tokens.get(key.id);
  if (kept && kept.until > Date.now()) return { token: kept.token };
  let status: number | undefined;
  const answer = record(
    await fetchLinkJson('https://id.twitch.tv/oauth2/token', MAX_BYTES, {
      fetch,
      timeoutMs,
      httpsOnly: true,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: key.id,
        client_secret: key.secret,
        grant_type: 'client_credentials',
      }).toString(),
      onRefused: (code) => void (status = code),
    })
  );
  const token = answer?.access_token;
  if (typeof token !== 'string' || !token) {
    say('gave no token', status);
    return missOf(status);
  }
  const seconds = Number(answer?.expires_in);
  const lasts = Number.isFinite(seconds) ? seconds * 1000 : 0;
  tokens.set(key.id, { token, until: Date.now() + lasts - EARLY_MS });
  return { token };
}

/** The items Twitch answers `path` with. */
async function ask(
  path: string,
  how: Asking
): Promise<Record<string, unknown>[] | TwitchMiss> {
  // A token can end early: a refused one is bought again, once.
  for (let again = false; ; again = true) {
    const got = await tokenFor(how);
    if (typeof got === 'string') return got;
    let status: number | undefined;
    const answer = record(
      await fetchLinkJson(`https://api.twitch.tv/helix/${path}`, MAX_BYTES, {
        fetch: how.fetch,
        timeoutMs: how.timeoutMs,
        httpsOnly: true,
        headers: {
          'Client-Id': how.key.id,
          Authorization: `Bearer ${got.token}`,
        },
        onRefused: (code) => void (status = code),
      })
    );
    if (Array.isArray(answer?.data))
      return (answer.data as unknown[])
        .map(record)
        .filter((one) => one !== null);
    if (status === 401) {
      tokens.delete(how.key.id);
      if (!again) continue;
    }
    say('not read', status);
    return missOf(status);
  }
}

const query = (name: string, logins: string[]) =>
  logins.map((login) => `${name}=${encodeURIComponent(login)}`).join('&');

/** Which of these channels are live now, by login; the others aren't in it. */
export async function streamsOf(
  logins: string[],
  how: Asking
): Promise<Map<string, TwitchStream> | TwitchMiss> {
  const live = new Map<string, TwitchStream>();
  const wanted = [...new Set(logins)];
  for (let from = 0; from < wanted.length; from += AT_ONCE) {
    const some = wanted.slice(from, from + AT_ONCE);
    const got = await ask(
      `streams?first=100&${query('user_login', some)}`,
      how
    );
    if (typeof got === 'string') return got;
    for (const one of got)
      if (one.type === 'live' && typeof one.user_login === 'string')
        live.set(one.user_login.toLowerCase(), {
          channel: String(one.user_name || one.user_login),
          title: typeof one.title === 'string' ? one.title : '',
        });
  }
  return live;
}

/** A channel's name as Twitch writes it, or null when there's no such one. */
export async function channelName(
  login: string,
  how: Asking
): Promise<{ name: string | null } | TwitchMiss> {
  const got = await ask(`users?${query('login', [login])}`, how);
  if (typeof got === 'string') return got;
  const [user] = got;
  return { name: user ? String(user.display_name || login) : null };
}
