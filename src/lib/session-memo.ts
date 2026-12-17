// The signed-in person, remembered for a few seconds in this Worker's memory
// (scale check, Dec 2026), so a creator clicking through the dashboard asks
// Buildbase who they are once every SESSION_MEMO_MS instead of on every
// request. Only who someone is: their role on a page is still asked every
// request (getSite), so a lowered role is refused at once.
//
// Keyed by a hash of the session id, never the id itself, and held only in
// memory: nothing is written anywhere. A session ended elsewhere (signing
// out on levuche.com) can still be taken here for up to SESSION_MEMO_MS;
// signing out of the app forgets it at once in this Worker.
//
// One store per name, kept on globalThis: Next can load this module more than
// once in one server (a route handler and a page are built as separate
// entries), and the sign-out route must forget what pages remembered. A
// sign-out also marks the session for SESSION_MEMO_MS, so an answer that was
// already on its way when it signed out is not kept.
//
// `keep` says which answers may be remembered at all: a guest's profile is
// asked every time, because it changes the moment they give an email
// (#1111) and the checkout right after must see the account, in any Worker.

export const SESSION_MEMO_MS = 30_000;
const MAX_ENTRIES = 1_000;

type Entry<T> = { value: T; until: number };

type Store = {
  entries: Map<string, Entry<unknown>>;
  ended: Map<string, number>;
};

const STORES = Symbol.for('levuche.sessionMemo');

function store(name: string | undefined): Store {
  const fresh = (): Store => ({ entries: new Map(), ended: new Map() });
  if (!name) return fresh();
  const all = ((globalThis as Record<symbol, unknown>)[STORES] ??=
    new Map()) as Map<string, Store>;
  let found = all.get(name);
  if (!found) {
    found = fresh();
    all.set(name, found);
  }
  return found;
}

export function sessionMemo<T>({
  name,
  ttl = SESSION_MEMO_MS,
  max = MAX_ENTRIES,
  now = Date.now,
  keep = () => true,
}: {
  name?: string;
  ttl?: number;
  max?: number;
  now?: () => number;
  keep?: (value: T) => boolean;
} = {}) {
  const { entries: kept, ended } = store(name);
  const entries = kept as Map<string, Entry<T>>;

  return {
    async get(sessionId: string, load: () => Promise<T | null>) {
      const key = await hash(sessionId);
      const kept = entries.get(key);
      if (kept && kept.until > now()) return kept.value;
      entries.delete(key);
      const asked = now();
      const value = await load();
      const endedAt = ended.get(key);
      if (endedAt !== undefined && endedAt + ttl <= now()) ended.delete(key);
      const signedOutSince = endedAt !== undefined && endedAt >= asked;
      // Only a signed-in answer is kept, and not one that a sign-out
      // overtook: a signed-out one is asked again.
      if (value !== null && !signedOutSince && keep(value)) {
        if (entries.size >= max) {
          const oldest = entries.keys().next().value;
          if (oldest !== undefined) entries.delete(oldest);
        }
        entries.set(key, { value, until: now() + ttl });
      }
      return value;
    },
    async forget(sessionId: string) {
      const key = await hash(sessionId);
      entries.delete(key);
      if (ended.size >= max) {
        const oldest = ended.keys().next().value;
        if (oldest !== undefined) ended.delete(oldest);
      }
      ended.set(key, now());
    },
    get size() {
      return entries.size;
    },
  };
}

async function hash(text: string) {
  const bytes = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text)
  );
  return Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');
}
