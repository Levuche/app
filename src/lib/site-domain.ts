// A page's own domain for the dashboard (#590, #591): what the Domain page
// shows, kept in step with Buildbase (the paid year) and Cloudflare (the
// hostname and its certificate). Server code only; the checks are in
// ./domains.ts and the calls in ./cloudflare-saas.ts.
import type { IAddOnOffer } from '@buildbase/sdk';
import { addOnOffer } from '@/lib/billing';
import {
  addHostname,
  domainsOpen,
  ownsDomain,
  readHostname,
  saasConfig,
  SaasError,
} from '@/lib/cloudflare-saas';
import { domainStore } from '@/lib/domain-store';
import {
  DOMAIN_FEATURE,
  type DomainRow,
  paidUntilFrom,
  wantsCheck,
} from '@/lib/domains';

/**
 * The domain add-on as Buildbase offers it to the page, null when none is
 * on sale (or Buildbase couldn't say).
 */
export const domainOffer = (offers: readonly IAddOnOffer[] | null) =>
  offers ? addOnOffer(offers, DOMAIN_FEATURE) : null;

/**
 * When the page's paid domain year ends, from what Buildbase lists it
 * holding. `undefined` when Buildbase couldn't say, so nothing is changed.
 */
export function paidUntilOf(
  offers: readonly IAddOnOffer[] | null
): string | null | undefined {
  if (!offers) return undefined;
  return paidUntilFrom(
    offers
      .filter((offer) =>
        offer.items.some((item) => item.itemSlug === DOMAIN_FEATURE)
      )
      .flatMap((offer) => offer.held ?? [])
  );
}

/** Whether own domains can be connected on this address. */
export const domainsAreOpen = () => domainsOpen(saasConfig());

/** What a check found, for the Domain page's status line. */
export type CheckResult =
  'not-owned' | 'pointing' | 'ready' | 'cloudflare-failed' | 'closed';

/**
 * Checks the domain once, step by step: the TXT record (once), then the
 * hostname at Cloudflare (asked for if it isn't there yet), saving what
 * each said.
 */
export async function checkDomain(
  db: Parameters<typeof domainStore>[0],
  row: DomainRow
): Promise<CheckResult> {
  const config = saasConfig();
  if (!domainsOpen(config)) return 'closed';
  const store = domainStore(db, row.siteId);
  if (!row.verifiedAt) {
    if (!(await ownsDomain(config, row.hostname, row.verifyCode)))
      return 'not-owned';
    await store.verified();
  }
  try {
    let state = row.cloudflareId
      ? await readHostname(config, row.cloudflareId, row.hostname)
      : null;
    state ??= await addHostname(config, row.hostname);
    await store.cloudflare({
      id: state.id,
      status: state.status,
      sslStatus: state.sslStatus,
      problem: state.problem,
    });
    return state.status === 'active' && state.sslStatus === 'active'
      ? 'ready'
      : 'pointing';
  } catch (error) {
    console.error(
      JSON.stringify({
        message: 'Cloudflare did not take the domain',
        site: row.siteId,
        error:
          error instanceof SaasError
            ? error.message
            : error instanceof Error
              ? error.message
              : 'unknown',
      })
    );
    return 'cloudflare-failed';
  }
}

/**
 * The page's domain as the Domain page shows it: the paid year copied
 * from Buildbase, and, while it's setting up, Cloudflare asked again (no
 * more than once a minute), so a reload shows where it is.
 */
export async function loadDomain(
  db: Parameters<typeof domainStore>[0],
  siteId: string,
  offers: readonly IAddOnOffer[] | null,
  /** Called once, when this check finds the domain works now. */
  onReady?: (hostname: string) => Promise<void>
) {
  const store = domainStore(db, siteId);
  let row = await store.get();
  if (!row) return null;
  const until = paidUntilOf(offers);
  if (until !== undefined && until !== row.paidUntil) {
    await store.paidUntil(until);
    row = await store.get();
  }
  const fresh =
    row?.checkedAt && Date.now() - Date.parse(row.checkedAt) < 60_000;
  if (row && wantsCheck(row) && !fresh) {
    // wantsCheck: it wasn't ready before this.
    if ((await checkDomain(db, row)) === 'ready') await onReady?.(row.hostname);
    row = await store.get();
  }
  return row;
}
