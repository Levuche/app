// A page owner's own affiliates (app#1018, app#1024): someone who joined a
// creator's program shares the creator's page as `?ref=<their code>`, and a
// sale that starts from that visit names them. Creator pages run no script
// and set no cookie, so the code rides only on the page's own links: the
// kept copy stays clean, and one visitor's answer is changed after it, as an
// ad's tags are (ad-tags.ts). Closing the tab forgets it.
//
// The press on /buy turns the code into Buildbase's signed referral, the
// token its checkout takes, on the server route with the org key and the
// buyer's own address. Whatever goes wrong there, a wrong code included,
// the sale goes on without a referral: a link never costs a creator a sale.
//
// Off until the Worker's OWNER_AFFILIATES is "on" (docs/DEPLOY.md).
//
// The page is our own React output (every attribute double-quoted and
// escaped), so a small scan reads its links exactly and is tested in node.
import { refCode } from '../../src/lib/sharing.ts';

/** The query an affiliate's link carries, on a page and on its buy page. */
export const REF_QUERY = 'ref';

export interface OwnerAffiliatesEnv {
  /** "on" where a page's own affiliates are switched on; off otherwise. */
  OWNER_AFFILIATES?: string;
}

/** The affiliate's code this visit brings, or null: none, bad, or off. */
export function visitRef(env: OwnerAffiliatesEnv, url: URL): string | null {
  if (env.OWNER_AFFILIATES !== 'on') return null;
  const value = url.searchParams.get(REF_QUERY);
  return value === null ? null : refCode(value);
}

/** An address on this site with the code on it. */
export const withRef = (address: string, code: string | null) =>
  code
    ? `${address}${address.includes('?') ? '&' : '?'}${REF_QUERY}=${code}`
    : address;

const decode = (text: string) =>
  text
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

const escapeAttr = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

/**
 * The page with the code on each link that stays on this site: its buy
 * pages, and its other pages, whose own links then carry it on. A link that
 * leaves the site, or only moves down the page (`#about`), is left alone.
 */
export function carryRef(html: string, code: string, base: string): string {
  const site = new URL(base);
  const root = site.pathname.replace(/\/+$/, '');
  return html.replace(/<a\b[^>]*>/gi, (tag) => {
    const m = /\shref="([^"]*)"/i.exec(tag);
    if (!m) return tag;
    const href = decode(m[1]);
    if (!href || href.startsWith('#')) return tag;
    let url: URL;
    try {
      url = new URL(href, `${site.origin}${root}/`);
    } catch {
      return tag;
    }
    if (url.origin !== site.origin) return tag;
    if (url.pathname !== root && !url.pathname.startsWith(`${root}/`))
      return tag;
    url.searchParams.set(REF_QUERY, code);
    const next = /^[a-z][a-z0-9+.-]*:/i.test(href)
      ? url.href
      : `${url.pathname}${url.search}${url.hash}`;
    return tag.replace(m[0], ` href="${escapeAttr(next)}"`);
  });
}

/** How long a buyer may wait on the referral before the sale goes on. */
const TIMEOUT_MS = 2500;

/**
 * Buildbase's signed referral for the code, or null when it isn't a live
 * affiliate's, or when Buildbase refuses or doesn't answer. Never throws.
 */
export async function referralFor(
  key: { server: string; token: string },
  code: string,
  buyerIp: string
): Promise<string | null> {
  try {
    const answer = await fetch(
      `${key.server}/api/v1/server/commerce/guest/referrals/click`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          accept: 'application/json',
          // The org key; its API role must create marketplace_orders.
          Authorization: `Bearer ${key.token}`,
        },
        body: JSON.stringify({ code, buyerIp }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }
    );
    if (!answer.ok) {
      // The status only: a code names a person.
      console.error(`A referral was not recorded (${answer.status})`);
      return null;
    }
    const body = (await answer.json().catch(() => null)) as {
      token?: unknown;
    } | null;
    return typeof body?.token === 'string' && body.token ? body.token : null;
  } catch (error) {
    console.error(
      `A referral was not recorded (${error instanceof Error ? error.name : 'unknown'})`
    );
    return null;
  }
}
