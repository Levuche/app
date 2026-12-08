// Own domains (#31, #546, #590, #591): a page's own address, such as
// www.yourname.com, as a yearly paid extra. The creator proves the domain
// is theirs with a TXT record, points it at Levuche with a CNAME, and
// Cloudflare for SaaS issues its certificate (src/lib/cloudflare-saas.ts).
// The levuche.page Worker serves it (sites/src/serve.ts) while the year is
// paid and sends visitors to the levuche.page address once it isn't.
//
// Plain TypeScript with relative imports only, so node's test runner, the
// dashboard and the sites Worker all load it (src/lib/domains.test.ts).

/** The Buildbase feature the yearly domain add-on switches on. */
export const DOMAIN_FEATURE = 'domain';

/** What a creator's CNAME points at: the fallback origin on levuche.page. */
export const CNAME_TARGET = 'domains.levuche.page';

/** The TXT record's name for a domain: `_levuche.<domain>`. */
export const verifyName = (hostname: string) => `_levuche.${hostname}`;

/** The TXT record's value for a page's code. */
export const verifyValue = (code: string) => `levuche-verify=${code}`;

/** How long after connecting the app keeps re-checking a domain often. */
export const SETTING_UP_DAYS = 3;

/** Reminder emails before the year ends, in days. */
export const REMIND_DAYS = [30, 7] as const;

/** A fresh code for the TXT record: 24 random hex characters. */
export function makeVerifyCode() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * The domain as typed, as it's checked and kept: trimmed, lowercase, any
 * https:// and path taken off, no trailing dot.
 */
export function typedDomain(raw: string) {
  let text = raw.trim().toLowerCase();
  text = text.replace(/^[a-z][a-z0-9+.-]*:\/\//, '');
  text = text.split(/[/?#]/)[0] ?? '';
  text = text.replace(/:\d+$/, '').replace(/\.$/, '');
  return text;
}

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;

/** Domains that belong to Levuche, never a creator. */
const OURS = ['levuche.com', 'levuche.page', 'levuche.app'];

/**
 * Why a domain can't be used, in words for the creator, or null when it
 * can. It must be a real name with a dot (not an IP address), not one of
 * Levuche's own, and short enough for DNS.
 */
export function domainProblem(hostname: string): string | null {
  if (!hostname) return 'Type the domain to use, such as www.yourname.com.';
  if (hostname.length > 253) return 'That domain is too long.';
  if (/^[\d.]+$/.test(hostname) || hostname.includes(':'))
    return 'Use a domain name, not an IP address.';
  const labels = hostname.split('.');
  if (labels.length < 2)
    return 'Use a full domain with a dot, such as www.yourname.com.';
  if (!labels.every((label) => LABEL.test(label)))
    return 'That isn’t a domain. Use letters, numbers, dots and dashes, such as www.yourname.com.';
  if (!/^[a-z]{2,63}$|^xn--[a-z0-9-]{1,59}$/.test(labels[labels.length - 1]))
    return 'That domain’s ending doesn’t look right.';
  if (OURS.some((ours) => hostname === ours || hostname.endsWith(`.${ours}`)))
    return 'That address belongs to Levuche. Use a domain you own.';
  return null;
}

/**
 * Whether a domain is a bare one (yourname.com) rather than a subdomain
 * (www.yourname.com). A rough guess from the number of parts, used only to
 * warn that most registrars can't put a CNAME on a bare domain; two-part
 * endings such as co.uk make it say subdomain for yourname.co.uk.
 */
export const looksBare = (hostname: string) => hostname.split('.').length === 2;

/** A domain row as the dashboard and the Worker read it. */
export interface DomainRow {
  siteId: string;
  hostname: string;
  verifyCode: string;
  verifiedAt: string | null;
  cloudflareId: string | null;
  hostnameStatus: string;
  sslStatus: string;
  problem: string | null;
  checkedAt: string | null;
  liveAt: string | null;
  paidUntil: string | null;
  createdAt: string;
}

/** Whether the year paid for still runs at `now`. */
export const domainPaid = (
  row: Pick<DomainRow, 'paidUntil'>,
  now = new Date()
) => row.paidUntil !== null && Date.parse(row.paidUntil) > now.getTime();

/** Whether Cloudflare has the hostname and its certificate ready. */
export const domainReady = (
  row: Pick<DomainRow, 'hostnameStatus' | 'sslStatus'>
) => row.hostnameStatus === 'active' && row.sslStatus === 'active';

/**
 * Where a connected domain is:
 * - `checking`: the TXT record hasn't been read back yet;
 * - `pointing`: owned, but Cloudflare hasn't seen the CNAME or issued the
 *   certificate yet;
 * - `live`: serving the page;
 * - `lapsed`: set up, but the year isn't paid, so it sends visitors to the
 *   levuche.page address.
 */
export type DomainState = 'checking' | 'pointing' | 'live' | 'lapsed';

export function domainState(row: DomainRow, now = new Date()): DomainState {
  if (!row.verifiedAt) return 'checking';
  if (!domainReady(row)) return 'pointing';
  return domainPaid(row, now) ? 'live' : 'lapsed';
}

/**
 * Whether the app should re-read the domain from Cloudflare by itself:
 * while it's setting up, for its first SETTING_UP_DAYS days.
 */
export function wantsCheck(row: DomainRow, now = new Date()) {
  if (domainReady(row) || !row.verifiedAt) return false;
  const age = now.getTime() - Date.parse(row.createdAt);
  return age < SETTING_UP_DAYS * 86_400_000;
}

/** A held add-on row, as Buildbase lists it (IHeldAddOnRow). */
interface Held {
  itemSlug: string;
  itemKind: string;
  status: string;
  expiresAt?: string | null;
}

/**
 * When the last year of a yearly add-on the page holds ends, from
 * Buildbase's held rows: the latest end of an active row for `feature`
 * (the domain's, unless another is named, as the no-badge add-on's). A
 * pending row (being paid) doesn't count yet. Null when none is held.
 */
export function paidUntilFrom(
  held: readonly Held[],
  feature: string = DOMAIN_FEATURE
): string | null {
  let latest: number | null = null;
  for (const row of held) {
    if (row.itemSlug !== feature || row.itemKind !== 'feature') continue;
    if (row.status !== 'active' || !row.expiresAt) continue;
    const at = Date.parse(row.expiresAt);
    if (Number.isFinite(at) && (latest === null || at > latest)) latest = at;
  }
  return latest === null ? null : new Date(latest).toISOString();
}

/** Whole days from `now` until `at`, rounded up; negative once past. */
export function daysUntil(at: string, now = new Date()) {
  return Math.ceil((Date.parse(at) - now.getTime()) / 86_400_000);
}

/** "8 December 2027", as the Domain page says the end date. */
export function dayWords(at: string) {
  return new Date(at).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * Where a lapsed domain sends a visitor: the same path and query on the
 * page's levuche.page address (`base`, no trailing slash).
 */
export function lapsedTarget(base: string, url: URL) {
  return `${base}${url.pathname === '/' ? '/' : url.pathname}${url.search}`;
}

/** Cloudflare's words for a hostname's or certificate's state, for people. */
export function statusWords(status: string) {
  switch (status) {
    case 'active':
      return 'Ready';
    case 'none':
      return 'Not started';
    case 'pending':
    case 'pending_validation':
    case 'initializing':
    case 'pending_issuance':
    case 'pending_deployment':
      return 'Waiting';
    case 'moved':
      return 'The record no longer points here';
    case 'blocked':
    case 'deleted':
      return 'Stopped';
    default:
      return 'Waiting';
  }
}
