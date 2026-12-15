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

export const SESSION_MEMO_MS = 30_000;
const MAX_ENTRIES = 1_000;

type Entry<T> = { value: T; until: number };

export function sessionMemo<T>({
  ttl = SESSION_MEMO_MS,
  max = MAX_ENTRIES,
  now = Date.now,
}: { ttl?: number; max?: number; now?: () => number } = {}) {
  const entries = new Map<string, Entry<T>>();

  return {
    async get(sessionId: string, load: () => Promise<T | null>) {
      const key = await hash(sessionId);
      const kept = entries.get(key);
      if (kept && kept.until > now()) return kept.value;
      entries.delete(key);
      const value = await load();
      // Only a signed-in answer is kept: a signed-out one is asked again.
      if (value !== null) {
        if (entries.size >= max) {
          const oldest = entries.keys().next().value;
          if (oldest !== undefined) entries.delete(oldest);
        }
        entries.set(key, { value, until: now() + ttl });
      }
      return value;
    },
    async forget(sessionId: string) {
      entries.delete(await hash(sessionId));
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
