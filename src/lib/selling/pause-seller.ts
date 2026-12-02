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
