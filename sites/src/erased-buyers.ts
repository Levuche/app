// The nightly look (worker.ts) at Buildbase's list of erased buyers
// (app#1572): what the webhook's `buyer.erased` said, again, for an event
// that never came, one from before the webhook took it, and a database put
// back from a copy made before the erasure. What is forgotten is in
// src/lib/selling/erase-orders.ts. Never throws, and safe to run again.
import type { FileBucket } from '../../src/lib/files.ts';
import type { CoursesEnv } from '../../src/lib/courses/erase.ts';
import {
  type Erasure,
  eraseOrders,
  erasuresDone,
  readErasure,
} from '../../src/lib/selling/erase-orders.ts';

const TIMEOUT_MS = 10_000;
/** Pages of 100 parts read in one night: far more than there will be. */
const MOST_PAGES = 50;

export interface ErasedBuyers {
  /** Why nothing was looked at. */
  off?: 'no-key' | 'no-bucket';
  /**
   * What stopped it: Buildbase's status when it refused the list (403: the
   * key may not read `marketplace_erasures`), or what went wrong.
   */
  failed?: string;
  /** Parts forgotten tonight, that the webhook had not. */
  erased: number;
  /** Parts that couldn't be read; the team looks. */
  unread: number;
}

export async function eraseMissedBuyers(
  env: CoursesEnv & { FILES?: Pick<FileBucket, 'delete'> },
  config: { serverUrl: string; token: string } | null,
  { now = new Date(), fetchFn = fetch as typeof fetch } = {}
): Promise<ErasedBuyers> {
  const night: ErasedBuyers = { erased: 0, unread: 0 };
  if (!config) return { off: 'no-key', ...night };
  if (!env.FILES) return { off: 'no-bucket', ...night };
  try {
    let after: string | null = null;
    for (let page = 0; page < MOST_PAGES; page += 1) {
      const answer: Response = await fetchFn(
        `${config.serverUrl}/api/v1/server/commerce/erasures${
          after ? `?${new URLSearchParams({ after })}` : ''
        }`,
        {
          headers: {
            authorization: `Bearer ${config.token}`,
            accept: 'application/json',
          },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        }
      );
      if (!answer.ok) return { ...night, failed: String(answer.status) };
      const body = (await answer.json()) as { docs?: unknown; next?: unknown };
      if (!Array.isArray(body?.docs)) return { ...night, failed: 'not-a-list' };
      const parts: Erasure[] = [];
      for (const row of body.docs) {
        const part = readErasure(row);
        if (part) parts.push(part);
        else night.unread += 1;
      }
      const done = await erasuresDone(
        env,
        parts.map((part) => part.id)
      );
      for (const part of parts)
        if (
          !done.has(part.id) &&
          (await eraseOrders(env, env.FILES, part, 'list', now)) === 'erased'
        )
          night.erased += 1;
      const next = typeof body.next === 'string' ? body.next : null;
      // The same page twice would never end.
      if (!next || next === after) return night;
      after = next;
    }
    return { ...night, failed: 'too-many' };
  } catch (error) {
    return {
      ...night,
      failed: error instanceof Error ? error.name : 'unknown',
    };
  }
}
