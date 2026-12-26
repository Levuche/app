/*
 * A page that sold can't be deleted: buyers keep what they paid for. The
 * one answer for Settings, its server action and an AI agent's delete_site,
 * so none of them can say otherwise.
 *
 * Off until the deploy sets WIND_DOWN to "on" (docs/DEPLOY.md), together
 * with Buildbase's setting of that name: until then a page is deleted as
 * before. Relative imports only, for node's test runner.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { noteFirstOrder } from './first-order.ts';

type SoldEnv = Readonly<Record<string, unknown>>;

/** What a delete asks about a page (siteStore's Site has it). */
export interface SoldSite {
  id: string;
  workspaceId: string;
  /** Buildbase's seller id, once the page has started selling. */
  sellerRef: string | null;
  /** The day of its first order, paid or free. */
  firstOrderAt: string | null;
}

/** Whether pages that sold stay on this deploy. */
export const soldPagesStay = (env: SoldEnv = process.env) =>
  env.WIND_DOWN === 'on';

/** Whether this page sold, so it can't be deleted. */
export const hasSold = (
  site: Pick<SoldSite, 'firstOrderAt'>,
  env?: SoldEnv
): boolean => soldPagesStay(env) && site.firstOrderAt !== null;

/**
 * What Buildbase answered when asked to end a page's open checkouts:
 * `ended`, nothing can be paid any more; `sold`, someone already bought;
 * `busy`, it couldn't tell, so nothing may be deleted.
 */
export type StopUnsold = 'ended' | 'sold' | 'busy';

/** Ending a checkout asks Stripe too, so it may take a while. */
const TIMEOUT_MS = 15_000;

/**
 * Asks Buildbase to end the open checkouts of a workspace that hasn't sold,
 * as the owner's own session. It deletes nothing, and may be asked again.
 */
export async function askStopUnsold(
  workspaceId: string,
  {
    serverUrl,
    sessionId,
    fetchFn = fetch,
  }: {
    serverUrl: string;
    sessionId: string | null | undefined;
    fetchFn?: typeof fetch;
  }
): Promise<StopUnsold> {
  if (!sessionId) return 'busy';
  try {
    const answer = await fetchFn(
      `${serverUrl.replace(/\/+$/, '')}/api/v1/public/workspaces/${encodeURIComponent(workspaceId)}/selling/stop-unsold`,
      {
        method: 'POST',
        headers: {
          'x-session-id': sessionId,
          'content-type': 'application/json',
          accept: 'application/json',
          'idempotency-key': crypto.randomUUID(),
        },
        body: '{}',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }
    );
    // Buildbase's own setting is off: a page is deleted as before.
    if (answer.status === 404) return 'ended';
    const body = (await answer.json().catch(() => null)) as {
      sold?: unknown;
      code?: unknown;
    } | null;
    if (answer.status === 409 && body?.code === 'SELLER_HAS_ORDERS')
      return 'sold';
    if (answer.ok && body?.sold === false) return 'ended';
    console.error(`Open checkouts were not ended (${answer.status})`);
  } catch (error) {
    console.error(
      `Open checkouts were not ended (${error instanceof Error ? error.name : 'unknown'})`
    );
  }
  return 'busy';
}

/** Why a page can't be deleted now. */
export type DeleteStop = 'sold' | 'just-sold' | 'busy';

/**
 * Asked right before a page is deleted: null when it may go. A page that
 * can sell first has its open checkouts ended; when Buildbase says someone
 * bought meanwhile, the day is noted, so the page stays from then on.
 */
export async function deleteStop(
  db: D1Database,
  site: SoldSite,
  stopUnsold: ((workspaceId: string) => Promise<StopUnsold>) | undefined,
  { env, now = new Date() }: { env?: SoldEnv; now?: Date } = {}
): Promise<DeleteStop | null> {
  if (!soldPagesStay(env)) return null;
  if (hasSold(site, env)) return 'sold';
  if (!site.sellerRef) return null;
  const answer = (await stopUnsold?.(site.workspaceId)) ?? 'busy';
  if (answer === 'ended') return null;
  if (answer === 'busy') return 'busy';
  await noteFirstOrder(db, site.id, now);
  return 'just-sold';
}
