/**
 * Pausing a page's seller in Buildbase when the team pauses the page
 * (#186): the same staff action does both, so a paused page's seller can't
 * take orders anywhere else either. Through Buildbase's server API
 * (POST /api/v1/server/commerce/sellers/{id}/pause), with the org API key in
 * BUILDBASE_API_TOKEN, whose role must be allowed to read and create
 * `marketplace_sellers` (docs/DEPLOY.md). Never /api/marketplace: that takes
 * an admin key, and the app's is an app-server key. Off until that key is
 * set. Never throws: the page is already paused when this runs.
 */
import { buildbase } from '../buildbase-config.ts';

export interface PauseSellerConfig {
  serverUrl: string;
  /** `<orgId>:<secret>`. */
  token: string;
}

export type PauseSellerResult =
  /** Buildbase paused the seller. */
  | 'paused'
  /** It was already paused (or closed): nothing to do. */
  | 'already'
  /** Buildbase refused or couldn't be reached: say so on the staff screen. */
  | 'failed'
  /** No org API key here: pausing the seller is off. */
  | 'off';

export function pauseSellerConfig(
  env: Record<string, string | undefined> = process.env,
  serverUrl = buildbase.serverUrl
): PauseSellerConfig | null {
  const token = env.BUILDBASE_API_TOKEN?.trim();
  if (!token || !token.includes(':')) return null;
  return { serverUrl: serverUrl.replace(/\/+$/, ''), token };
}

export type FindSellerResult =
  /** The workspace's seller in Buildbase, and whether it's paused now. */
  | { id: string; paused: boolean }
  /** The workspace has no seller: nothing to pause. */
  | 'none'
  /** Buildbase refused or couldn't be reached: say so on the staff screen. */
  | 'failed'
  /** No org API key here: pausing the seller is off. */
  | 'off';

/**
 * A workspace's seller id (#771). Levuche keeps it in sites.seller_ref,
 * but Start selling finds the seller by workspace and never writes it, so
 * the staff pause looks it up here first: Buildbase's server API
 * (GET /api/v1/server/commerce/sellers?workspaceId=,
 * server.commerce.sellers.list) with the same key. Never throws.
 */
export async function findSeller(
  config: PauseSellerConfig | null,
  workspaceId: string,
  fetchFn: typeof fetch = fetch
): Promise<FindSellerResult> {
  if (!config) return 'off';
  try {
    const query = new URLSearchParams({ workspaceId });
    const response = await fetchFn(
      `${config.serverUrl}/api/v1/server/commerce/sellers?${query}`,
      {
        headers: {
          authorization: `Bearer ${config.token}`,
          accept: 'application/json',
        },
      }
    );
    if (!response.ok) {
      console.error('find-seller-failed', response.status);
      return 'failed';
    }
    const sellers = sellerRows(await response.json());
    if (!sellers) {
      console.error('find-seller-failed', 'shape');
      return 'failed';
    }
    // The filter is Buildbase's; the match is checked here too, since the
    // wrong seller would stop somebody else's sales.
    const found = sellers.find((seller) => seller.workspaceId === workspaceId);
    return found ? { id: found.id, paused: found.paused } : 'none';
  } catch {
    console.error('find-seller-failed', 'network');
    return 'failed';
  }
}

interface SellerRow {
  id: string;
  workspaceId: string;
  paused: boolean;
}

/** The sellers of the answer, or null when it isn't a list. */
function sellerRows(body: unknown): SellerRow[] | null {
  const record = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
  if (!record(body) || !Array.isArray(body.docs)) return null;
  return body.docs.flatMap((row) =>
    record(row) &&
    typeof row.id === 'string' &&
    row.id !== '' &&
    row.id.length <= 64 &&
    typeof row.workspaceId === 'string'
      ? [
          {
            id: row.id,
            workspaceId: row.workspaceId,
            paused: row.pausedBy === 'org' || row.status === 'paused',
          },
        ]
      : []
  );
}

/** The reason Buildbase keeps in its audit log: the site, never a person. */
export const pauseReason = (siteId: string) =>
  `Levuche paused the page (site ${siteId})`;

export async function pauseSeller(
  config: PauseSellerConfig | null,
  sellerRef: string,
  reason: string,
  fetchFn: typeof fetch = fetch
): Promise<PauseSellerResult> {
  if (!config) return 'off';
  try {
    const response = await fetchFn(
      `${config.serverUrl}/api/v1/server/commerce/sellers/${encodeURIComponent(sellerRef)}/pause`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${config.token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ reason: reason.slice(0, 500) }),
      }
    );
    if (response.ok) return 'paused';
    if (response.status === 409) return 'already';
    console.error('pause-seller-failed', response.status);
    return 'failed';
  } catch {
    console.error('pause-seller-failed', 'network');
    return 'failed';
  }
}
