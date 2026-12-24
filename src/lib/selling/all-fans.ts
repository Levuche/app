/*
 * Every fan in a page's own affiliate programs (app#1022). Buildbase gives
 * at most 100 for one read, newest first, so a program with more is read
 * page after page: a fan who has waited longest, or what an early fan
 * earned, is never left out. Plain functions, so node's test runner loads
 * them; the screen's hooks are selling/affiliates/use-fans.ts.
 */
import { type FanInTable, fansFrom } from './owner-program-form.ts';

const A_PAGE = 100;
/** Where reading stops, whatever is said to be left: 10,000 fans each. */
const MOST_PAGES = 100;

interface Page<T> {
  docs?: T[];
  totalDocs?: number;
  hasNextPage?: boolean;
}

/** What's used of the SDK's client. */
export interface FansApi {
  programs(
    workspaceId: string,
    query: { limit: number },
    signal?: AbortSignal
  ): Promise<Page<{ _id: string; name: string }>>;
  programAffiliates(
    workspaceId: string,
    programId: string,
    query: { page?: number; limit: number; status?: 'pending' },
    signal?: AbortSignal
  ): Promise<Page<unknown>>;
}

/** Every fan, those waiting for the owner first. */
export async function readAllFans(
  api: FansApi,
  workspaceId: string,
  signal?: AbortSignal
): Promise<FanInTable[]> {
  const programs = await api.programs(workspaceId, { limit: 50 }, signal);
  const rows = await Promise.all(
    (programs.docs ?? []).map(async ({ _id, name }) => {
      // By id: someone who joins between two reads moves the rest along.
      const found = new Map<unknown, unknown>();
      for (let page = 1; page <= MOST_PAGES; page += 1) {
        const read = await api.programAffiliates(
          workspaceId,
          _id,
          { page, limit: A_PAGE },
          signal
        );
        for (const fan of read.docs ?? [])
          found.set((fan as { _id?: unknown } | null)?._id, fan);
        if (!read.hasNextPage) break;
      }
      return [...found.values()].map((affiliate) => ({
        affiliate,
        programName: name,
      }));
    })
  );
  return fansFrom(rows.flat());
}

/** How many fans wait for the owner's yes, without reading them all. */
export async function countWaitingFans(
  api: FansApi,
  workspaceId: string,
  signal?: AbortSignal
): Promise<number> {
  const programs = await api.programs(workspaceId, { limit: 50 }, signal);
  const counts = await Promise.all(
    (programs.docs ?? []).map(async ({ _id }) => {
      const read = await api.programAffiliates(
        workspaceId,
        _id,
        { limit: 1, status: 'pending' },
        signal
      );
      return read.totalDocs ?? read.docs?.length ?? 0;
    })
  );
  return counts.reduce((sum, one) => sum + one, 0);
}
