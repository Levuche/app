import { publicAddOnsUrl, sitePriceFrom } from '../../src/lib/site-price.ts';

/** Where the sites Worker reads Buildbase's public add-on list. */
export interface PriceConfig {
  /** The Levuche org in Buildbase, as the app's NEXT_PUBLIC_BUILDBASE_ORG_ID. */
  BUILDBASE_ORG_ID?: string;
  /** A development environment's key; unset for production. */
  BUILDBASE_ENVIRONMENT?: string;
  /** Buildbase's API; https://api.console.buildbase.app when unset. */
  BUILDBASE_SERVER_URL?: string;
}

const DEFAULT_SERVER = 'https://api.console.buildbase.app';

/**
 * What one page costs, for levuche.page's intro (#284), or null when the
 * org isn't set, Buildbase doesn't answer within two seconds, or the answer
 * names no price: the intro then says "Pay once" without one. Cloudflare
 * keeps the answer for five minutes, as Buildbase does.
 */
export async function sitePrice(
  env: PriceConfig,
  fetcher: typeof fetch = fetch
): Promise<string | null> {
  const orgId = env.BUILDBASE_ORG_ID?.trim();
  if (!orgId) return null;
  try {
    const response = await fetcher(
      publicAddOnsUrl(
        env.BUILDBASE_SERVER_URL?.trim() || DEFAULT_SERVER,
        orgId,
        env.BUILDBASE_ENVIRONMENT?.trim() || undefined
      ),
      {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(2000),
        cf: { cacheTtl: 300, cacheEverything: true },
      } as RequestInit
    );
    if (!response.ok) return null;
    return sitePriceFrom(await response.json());
  } catch {
    return null;
  }
}

/**
 * The intro's "Pay once." line: the price when it's known, else none
 * rather than a wrong one (#284).
 */
export const payOnceWords = (price: string | null) =>
  price
    ? `${price} per page, with no monthly fee.`
    : 'Once per page, with no monthly fee.';

/** levuche.page's description for search and sharing, with the price if known. */
export const introDescription = (price: string | null) =>
  `Levuche turns your Instagram link into a small website in your own brand. ${
    price ? `Pay ${price} once.` : 'Pay once per page.'
  }`;
