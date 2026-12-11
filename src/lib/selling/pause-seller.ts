/**
 * Pausing a page's seller in Buildbase when the team pauses the page
 * (#186): the same staff action does both, so a paused page's seller can't
 * take orders anywhere else either. Through Buildbase's org API
 * (POST /api/marketplace/sellers/{id}/pause), with the org API key in
 * BUILDBASE_API_TOKEN, whose role must be allowed to create
 * `marketplace_sellers` (an admin key; docs/DEPLOY.md). Off until that key
 * is set. Never throws: the page is already paused when this runs.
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
  /** The workspace's seller in Buildbase. */
  | { id: string }
  /** The workspace has no seller: nothing to pause. */
  | 'none'
  /** Buildbase refused or couldn't be reached: say so on the staff screen. */
  | 'failed'
  /** No org API key here: pausing the seller is off. */
  | 'off';

/** Pages of 100 sellers read before giving up on finding one. */
export const SELLER_PAGES = 20;

/**
 * A workspace's seller id (#771). Levuche keeps it in sites.seller_ref,
 * but Start selling finds the seller by workspace and never writes it, so
 * the staff pause looks it up here first: Buildbase's org API
 * (GET /api/marketplace/sellers, marketplace.sellers.list) with the same
 * admin key, matched by subject. It has no subject filter, so it pages
 * through, up to SELLER_PAGES. Never throws.
 */
export async function findSeller(
  config: PauseSellerConfig | null,
  workspaceId: string,
  fetchFn: typeof fetch = fetch
): Promise<FindSellerResult> {
  if (!config) return 'off';
  try {
    for (let page = 1; page <= SELLER_PAGES; page++) {
      const response = await fetchFn(
        `${config.serverUrl}/api/marketplace/sellers?limit=100&page=${page}`,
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
      const list = sellerPage(await response.json());
      if (!list) {
        console.error('find-seller-failed', 'shape');
        return 'failed';
      }
      const found = list.docs.find(
        (seller) =>
          seller.subject?.type === 'workspace' &&
          seller.subject.id === workspaceId
      );
      if (found) return { id: found._id };
      if (!list.hasNextPage) return 'none';
    }
    console.error('find-seller-failed', 'pages');
    return 'failed';
  } catch {
    console.error('find-seller-failed', 'network');
    return 'failed';
  }
}

interface SellerRow {
  _id: string;
  subject?: { type?: unknown; id?: unknown };
}

/** One page of the list, as the API or the console's wrapper answers it. */
function sellerPage(
  body: unknown
): { docs: SellerRow[]; hasNextPage: boolean } | null {
  const record = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
  if (!record(body)) return null;
  const page = record(body.data) ? body.data : body;
  if (!Array.isArray(page.docs)) return null;
  return {
    docs: page.docs.filter(
      (row): row is SellerRow =>
        record(row) &&
        typeof row._id === 'string' &&
        row._id !== '' &&
        row._id.length <= 64
    ),
    hasNextPage: page.hasNextPage === true,
  };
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
      `${config.serverUrl}/api/marketplace/sellers/${encodeURIComponent(sellerRef)}/pause`,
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
