// Which creator site a request is for (#23). In production each site has
// its own address, <handle>.levuche.page. The dev Worker answers on one
// levuche.com address with the handle as the first part of the path
// (sites-dev.levuche.com/<handle>), because a wildcard of levuche.page is
// for production only. No Next.js or React here, so it's tested on its own.
import { isHandle } from '../../src/lib/handle.ts';

export interface SitesConfig {
  /** The domain whose subdomains are sites: levuche.page. */
  SITES_DOMAIN?: string;
  /** A single host that takes the handle from the path, for dev. */
  SITES_PATH_HOST?: string;
}

export interface Located {
  handle: string;
  /** The page's path inside the site: '' for the home page, no slashes around it. */
  path: string;
  /** The site's own address, with no trailing slash. */
  base: string;
}

export const DEFAULT_DOMAIN = 'levuche.page';

/**
 * The site and page a URL asks for, or null when it isn't a site address.
 * Handles are lowercase, so an address in capitals is read in lowercase
 * (browsers lowercase hosts anyway).
 */
export function locate(url: URL, config: SitesConfig): Located | null {
  const host = url.hostname.toLowerCase();
  const domain = (config.SITES_DOMAIN || DEFAULT_DOMAIN).toLowerCase();
  const parts = url.pathname.split('/').filter(Boolean);

  if (config.SITES_PATH_HOST && host === config.SITES_PATH_HOST.toLowerCase()) {
    const [first = '', ...rest] = parts;
    const handle = safeDecode(first).toLowerCase();
    if (!isHandle(handle)) return null;
    return {
      handle,
      path: pagePath(rest),
      base: `https://${host}/${handle}`,
    };
  }

  if (!host.endsWith(`.${domain}`)) return null;
  const handle = host.slice(0, -domain.length - 1);
  if (!isHandle(handle)) return null;
  return { handle, path: pagePath(parts), base: `https://${host}` };
}

/**
 * The same page under another handle, with the same query, for an old
 * address that sends visitors on (#31).
 */
export function movedTo(site: Located, handle: string, url: URL): string {
  const base = site.base.endsWith(`/${site.handle}`)
    ? `${site.base.slice(0, -site.handle.length)}${handle}`
    : site.base.replace(`//${site.handle}.`, `//${handle}.`);
  const path = site.path
    .split('/')
    .filter(Boolean)
    .map(encodeURIComponent)
    .join('/');
  return `${base}/${path}${url.search}`;
}

/** The bare domain and www, which belong to Levuche itself, not a site. */
export function isApex(url: URL, config: SitesConfig) {
  const host = url.hostname.toLowerCase();
  const domain = (config.SITES_DOMAIN || DEFAULT_DOMAIN).toLowerCase();
  return host === domain || host === `www.${domain}`;
}

function pagePath(parts: string[]) {
  return parts
    .map((part) => safeDecode(part).toLowerCase())
    .join('/')
    .slice(0, 200);
}

function safeDecode(part: string) {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/**
 * A page at a creator's own domain (#593): the handle comes from the
 * domain's row, the path from the URL, and the base is the domain itself.
 */
export function atOwnDomain(url: URL, handle: string): Located {
  const parts = url.pathname.split('/').filter(Boolean);
  return {
    handle,
    path: pagePath(parts),
    base: `https://${url.hostname.toLowerCase()}`,
  };
}

/** A handle's levuche.page address (or the dev host's), no trailing slash. */
export function handleBase(handle: string, config: SitesConfig) {
  if (config.SITES_PATH_HOST)
    return `https://${config.SITES_PATH_HOST}/${handle}`;
  return `https://${handle}.${config.SITES_DOMAIN || DEFAULT_DOMAIN}`;
}

/**
 * Where a page's orders, its buyers' sign-in and "Your purchases" stand: its
 * levuche.page address (or the dev host's), also when the page has a domain
 * of its own. Any other page's own address is that one already.
 */
export const buyersBase = (site: Located, config: SitesConfig) =>
  isOurHost(new URL(site.base), config)
    ? site.base
    : handleBase(site.handle, config);

/** A path that stands there: the order page, sign-in and what's under them. */
export const isBuyersPath = (path: string) =>
  /^(order|access|account|members)(\/|$)/.test(path);

/** Whether the host belongs to Levuche's own sites domain or dev host. */
export function isOurHost(url: URL, config: SitesConfig) {
  const host = url.hostname.toLowerCase();
  const domain = (config.SITES_DOMAIN || DEFAULT_DOMAIN).toLowerCase();
  return (
    host === domain ||
    host.endsWith(`.${domain}`) ||
    (config.SITES_PATH_HOST !== undefined &&
      host === config.SITES_PATH_HOST.toLowerCase())
  );
}
