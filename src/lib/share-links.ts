/*
 * Short Share links (#249). The apps' Share buttons give a short link
 * (spotify.link/…, on.soundcloud.com/…, vm.tiktok.com/…) that only sends
 * the browser on to the full one. ui's players need the full link, so a
 * short one pasted on the page is opened here first: the server follows
 * its redirects, one at a time, and keeps the first address on the way
 * that the service's own player takes.
 *
 * Each address is checked before it's asked for (canFetchLink, as a link
 * card's page), only the first few hops are followed, and nothing but an
 * address the player takes comes back, so a short link can't lead the
 * editor anywhere else. A page that sends the browser on with a script
 * (some Share services do) is read only for its own canonical address.
 *
 * Plain functions with `fetch` passed in, so they run in the Worker and in
 * tests.
 */
import { embedFor, youtubeId, type EmbedService } from '@levuche/ui';
import {
  canFetchLink,
  FETCH_MS,
  type FetchOptions,
  readUpTo,
} from './link-details.ts';
import { shortShareService } from './section-links.ts';

/** Hops followed before giving up: Share links take one to three. */
const MAX_HOPS = 5;
/** How much of a last page is read for its canonical address. */
const MAX_HEAD_BYTES = 128 * 1024;

/** Whether `service`'s own player takes `link`. */
const plays = (link: string, service: EmbedService) =>
  embedFor(link, { youtubeId })?.service === service;

/**
 * Share trackers the apps add to a full link (who shared it, from where).
 * They're taken off when the link still plays without them, so a page
 * doesn't carry the creator's share details.
 */
const TRACKERS =
  /^(utm_.+|si|_r|_t|is_from_webapp|sender_device|sender_web_id|share_.+|ref_src|deferred_deeplink)$/i;

function withoutTrackers(link: string, service: EmbedService): string {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return link;
  }
  for (const name of [...url.searchParams.keys()])
    if (TRACKERS.test(name)) url.searchParams.delete(name);
  const clean = url.toString().replace(/\?$/, '');
  return plays(clean, service) ? clean : link;
}

/** The canonical address a page names for itself, from its head. */
function canonicalOf(html: string, base: string): string | null {
  const tags = html.match(/<(?:link|meta)\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    const canonical =
      /\brel\s*=\s*["']?canonical\b/i.test(tag) ||
      /\bproperty\s*=\s*["']?og:url\b/i.test(tag);
    if (!canonical) continue;
    const value = /\b(?:href|content)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    if (!value) continue;
    try {
      return new URL(value.replace(/&amp;/g, '&'), base).toString();
    } catch {
      continue;
    }
  }
  return null;
}

/**
 * The full link a short Share link leads to, when its service's player
 * takes it, or null: when the text isn't a short Share link, can't be
 * fetched, leads somewhere else or never reaches a link that plays.
 */
export async function openShareLink(
  link: string,
  options: FetchOptions = {}
): Promise<string | null> {
  const service = shortShareService(link);
  if (!service) return null;
  const run = options.fetch ?? fetch;
  let url = link.trim();
  for (let hop = 0; hop <= MAX_HOPS; hop += 1) {
    if (hop > 0 && plays(url, service)) return withoutTrackers(url, service);
    if (!canFetchLink(url)) return null;
    let response: Response;
    try {
      response = await run(url, {
        redirect: 'manual',
        headers: {
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
          'User-Agent': 'Mozilla/5.0 (compatible; LevucheLinkCard/1.0)',
        },
        signal: AbortSignal.timeout(options.timeoutMs ?? FETCH_MS),
      });
    } catch {
      return null;
    }
    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get('location');
      await response.body?.cancel().catch(() => {});
      if (!next) return null;
      try {
        url = new URL(next, url).toString();
      } catch {
        return null;
      }
      continue;
    }
    // The end of the chain: a page that may name the full link itself.
    const type = response.headers.get('content-type') ?? '';
    if (!response.ok || !/text\/html|application\/xhtml\+xml/i.test(type)) {
      await response.body?.cancel().catch(() => {});
      return null;
    }
    const bytes = await readUpTo(response, MAX_HEAD_BYTES, false, (text) =>
      /<\/head\s*>|<body[\s>]/i.test(text)
    );
    const named = bytes && canonicalOf(new TextDecoder().decode(bytes), url);
    return named && plays(named, service)
      ? withoutTrackers(named, service)
      : null;
  }
  return null;
}
