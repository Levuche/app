// Carrying an ad click through a Levuche-owned page to the app (Christmas
// ads, app#269). An ad sends a visitor to one of Levuche's own pages on
// levuche.page; its "Make yours" link goes on to levuche.com or the app,
// where sign-up and purchase are counted (Buildbase Tracking & tags,
// docs/DEPLOY.md "Meta ads"). levuche.page and levuche.com are different
// sites, so the app never sees the ad's click id or its utm_ tags, and Meta
// and Google can't tie the sale to the ad.
//
// For the handles listed in the Worker var AD_TAGS_SITES only (Levuche's
// own pages, never a creator's), the Worker copies the visit's utm_ tags and
// ad click ids onto the page's links to Levuche's own hosts, and names the
// page in utm_content when nothing else does. Nothing is stored and no
// script or cookie is added: the tags only ride on the link, and the app
// keeps them only after the visitor's yes to marketing cookies (bb_attr).
//
// Off until the var is set (docs/DEPLOY.md, "Christmas ads"), because
// passing a click id on is a change the privacy page must cover first
// (docs/ANALYTICS.md 10.3 point 5).
//
// The page is our own React output (every attribute double-quoted and
// escaped), so a small scan reads its links exactly and is tested in node.

import { UTM_KEYS } from './stats.ts';

/** The ad networks' click ids the app's Buildbase SDK reads (bb_attr). */
export const CLICK_IDS = [
  'fbclid',
  'gclid',
  'gbraid',
  'wbraid',
  'ttclid',
  'msclkid',
] as const;

/** The handles whose pages carry ad tags on: "christmas,levuche". */
export function adTagSites(value: string | undefined): Set<string> {
  return new Set(
    (value ?? '')
      .split(',')
      .map((one) => one.trim().toLowerCase())
      .filter((one) => /^[a-z0-9-]{1,63}$/.test(one))
  );
}

/** A query parameter by name in any case (UTM_Source shows up). */
function param(url: URL, name: string) {
  for (const [key, value] of url.searchParams)
    if (key.toLowerCase() === name) return value;
  return null;
}

/** A utm_ value as it may travel: printable, 100 characters at most. */
const cleanUtm = (value: string) =>
  value
    .replace(/[\u0000-\u001f\u007f<>"]/g, '')
    .trim()
    .slice(0, 100);

/** A click id as the ad networks write them, or null for anything else. */
const cleanClickId = (value: string) =>
  /^[A-Za-z0-9_.~-]{1,500}$/.test(value) ? value : null;

/**
 * The tags a visit brings that may ride on to Levuche's own links, or null
 * when the site isn't listed or the visit brings none.
 */
export function carriedAdTags(
  sites: string | undefined,
  handle: string,
  url: URL
): Map<string, string> | null {
  if (!adTagSites(sites).has(handle.toLowerCase())) return null;
  const out = new Map<string, string>();
  for (const key of UTM_KEYS) {
    const value = param(url, key);
    const clean = value === null ? '' : cleanUtm(value);
    if (clean) out.set(key, clean);
  }
  for (const key of CLICK_IDS) {
    const value = param(url, key);
    const clean = value === null ? null : cleanClickId(value);
    if (clean) out.set(key, clean);
  }
  return out.size ? out : null;
}

/** The page's name for utm_content: its path, or "home". */
export function pageName(path: string) {
  const name = path.replace(/^\/+|\/+$/g, '');
  return (name || 'home').slice(0, 100);
}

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
 * The page with the visit's tags on each link to one of `hosts`. A tag the
 * visit brings replaces the link's own; utm_content names the page when
 * neither has one. Skipped: links that aren't http(s), links to any other
 * host, and Levuche's footer links (utm_source=levuche_page), which name
 * their own slot.
 */
export function carryAdTags(
  html: string,
  options: {
    tags: Map<string, string>;
    /** Levuche's own hosts: levuche.com, www.levuche.com, app.levuche.com. */
    hosts: readonly string[];
    /** The page's path inside the site, '' for the home page. */
    path: string;
  }
): string {
  const hosts = new Set(options.hosts.map((one) => one.toLowerCase()));
  return html.replace(/<a\b[^>]*>/gi, (tag) => {
    const m = /\shref="([^"]*)"/i.exec(tag);
    if (!m) return tag;
    let url: URL;
    try {
      url = new URL(decode(m[1]));
    } catch {
      return tag;
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return tag;
    if (!hosts.has(url.hostname.toLowerCase())) return tag;
    if (url.searchParams.get('utm_source') === 'levuche_page') return tag;
    for (const [key, value] of options.tags) url.searchParams.set(key, value);
    if (!url.searchParams.get('utm_content'))
      url.searchParams.set('utm_content', pageName(options.path));
    return tag.replace(m[0], ` href="${escapeAttr(url.href)}"`);
  });
}

/** Levuche's own hosts, from the app's and the website's addresses. */
export function levucheHosts(...addresses: string[]): string[] {
  const out = new Set<string>();
  for (const address of addresses) {
    try {
      const host = new URL(address).hostname.toLowerCase();
      out.add(host);
      out.add(host.startsWith('www.') ? host.slice(4) : `www.${host}`);
    } catch {
      // Not an address: nothing to add.
    }
  }
  return [...out];
}
