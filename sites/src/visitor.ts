// What a creator site sends with every page, and what it tells about the
// visitor's browser (#23). No React here, so it's tested on its own.

import { CATALOGUE_FONT_ORIGIN } from '../../src/lib/font-origin.ts';

/**
 * The browser built into a social app (Instagram, Facebook, TikTok and the
 * like), where links from a bio open. Those browsers keep the visitor
 * inside the app, with no address bar, so the page offers its own way out.
 * Null for any other browser.
 */
export function inAppBrowser(
  userAgent: string | null
): 'android' | 'ios' | null {
  const ua = userAgent ?? '';
  const inApp =
    /\b(Instagram|FBAN|FBAV|FB_IAB|FBIOS|musical_ly|BytedanceWebview|TikTok|Snapchat|LinkedInApp|Pinterest|Line\/|Threads|Barcelona)\b/i.test(
      ua
    );
  if (!inApp) return null;
  if (/Android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  return null;
}

/**
 * An address that asks Android to open the page in the phone's own
 * browser, falling back to the page itself.
 */
export function androidOpenUrl(pageUrl: string) {
  const url = new URL(pageUrl);
  return `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=https;S.browser_fallback_url=${encodeURIComponent(url.href)};end`;
}

/**
 * Where a player plays from, on the page itself or in a sheet or pop-up
 * (ui#364, app#996; in place since ui 0.30.0, #1223): on a live page it's
 * an <object> that loads only when the visitor opens its cover or its
 * sheet, so the page lets these sites, and only these, load in it. Amazon
 * Music plays from the country site its link is on (#1245). The same list
 * as ui's IN_PAGE_PLAYER_ORIGINS (a test checks they match), kept here so
 * this file stays free of React.
 */
export const PLAYER_ORIGINS = [
  'https://www.youtube-nocookie.com',
  'https://open.spotify.com',
  'https://www.tiktok.com',
  'https://www.instagram.com',
  'https://player.vimeo.com',
  'https://w.soundcloud.com',
  'https://www.loom.com',
  'https://embed.music.apple.com',
  'https://widget.deezer.com',
  'https://embed.podcasts.apple.com',
  'https://platform.twitter.com',
  'https://www.threads.com',
  'https://music.amazon.com',
  'https://music.amazon.co.uk',
  'https://music.amazon.de',
  'https://music.amazon.fr',
  'https://music.amazon.it',
  'https://music.amazon.es',
  'https://music.amazon.co.jp',
  'https://music.amazon.in',
  'https://music.amazon.ca',
  'https://music.amazon.com.au',
  'https://music.amazon.com.br',
  'https://music.amazon.com.mx',
] as const;

/**
 * Headers for every answer from a creator site. The page runs no scripts
 * and loads nothing but its pictures and videos from https addresses, a
 * player the visitor opened from the players' own sites (PLAYER_ORIGINS), and
 * fonts the creator uploaded from the app and free catalogue fonts from
 * fonts.levuche.page (securityHeaders), so a
 * creator's words can never become code. Nothing from the Levuche app
 * reaches it: levuche.page is a site of its own, so the app's session
 * cookie (levuche.com) is never sent here, and nothing here sets one.
 */
export const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': [
    "default-src 'none'",
    // A link's ping (#457) goes to the page's own address; scripts stay off.
    "connect-src 'self'",
    "style-src 'unsafe-inline'",
    'img-src https: data:',
    'media-src https:',
    // A player in a sheet (app#996): only the players' own sites.
    `object-src ${PLAYER_ORIGINS.join(' ')}`,
    `frame-src ${PLAYER_ORIGINS.join(' ')}`,
    "base-uri 'none'",
    // A form section posts to its own page (C7); nothing else posts.
    "form-action 'self'",
    "frame-ancestors 'none'",
    'upgrade-insecure-requests',
  ].join('; '),
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy':
    'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-site',
};

/**
 * The page's Content-Security-Policy with fonts allowed from the app (C11),
 * where a creator's uploaded fonts are served, and from the free catalogue
 * (#1137, CATALOGUE_FONT_ORIGIN), and from nowhere else. With
 * `ownPictures` (PICTURES_FROM_APP_ONLY), pictures load only from the app,
 * where a picture from another site is copied at publish
 * (src/lib/kept-pictures.ts), this page and data: addresses. Turned on
 * once pages published before
 * copying have their copies (keepLivePictures); videos are unchanged.
 */
export function securityHeaders(
  app: string,
  { ownPictures = false }: { ownPictures?: boolean } = {}
): Record<string, string> {
  const parsed = URL.parse(app);
  const origin = parsed?.origin;
  if (!origin?.startsWith('https://') && !origin?.startsWith('http://'))
    return SECURITY_HEADERS;
  let policy = SECURITY_HEADERS['Content-Security-Policy'].replace(
    "style-src 'unsafe-inline'",
    `style-src 'unsafe-inline'; font-src ${origin} ${CATALOGUE_FONT_ORIGIN}`
  );
  if (ownPictures)
    policy = policy.replace(
      'img-src https: data:',
      `img-src 'self' ${origin} data:`
    );
  // Running on this computer over plain http (wrangler dev and the browser
  // tests): Safari would move every link and form on the page to https,
  // which nothing here answers. Live pages are always https.
  if (parsed?.protocol === 'http:' && LOOPBACK.has(parsed.hostname))
    policy = policy.replace('; upgrade-insecure-requests', '');
  return { ...SECURITY_HEADERS, 'Content-Security-Policy': policy };
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

export interface SitemapPage {
  path: string;
  hidden: boolean;
  /** When what it says last changed; left out of the sitemap when unknown. */
  changed?: string | null;
}

/**
 * robots.txt: a live site can be crawled, with its sitemap (left out for a
 * site hidden from search, whose pages say noindex); any other address
 * can't.
 */
export function robotsTxt(base: string | null, sitemap = true) {
  if (!base) return 'User-agent: *\nDisallow: /\n';
  return sitemap
    ? `User-agent: *\nAllow: /\n\nSitemap: ${base}/sitemap.xml\n`
    : 'User-agent: *\nAllow: /\n';
}

/**
 * sitemap.xml: a live site's pages, leaving out the ones kept to their link
 * (hidden). Each has its own date, or none: Google stops reading a site's
 * dates once they turn out wrong.
 */
export function sitemapXml(base: string, pages: SitemapPage[]) {
  const escape = (text: string) =>
    text.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const urls = pages
    .filter((page) => !page.hidden)
    .map(
      (page) =>
        `  <url><loc>${escape(page.path ? `${base}/${page.path}` : `${base}/`)}</loc>${page.changed ? `<lastmod>${escape(page.changed)}</lastmod>` : ''}</url>`
    );
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

/** The most sitemaps one list may name (sitemaps.org, Google). */
export const MAX_SITEMAPS = 50_000;

/**
 * levuche.page's own robots.txt: its list of every page's sitemap may be
 * read, the introduction there (levuche.com says it better) and everything
 * else may not.
 */
export const homeRobotsTxt = (home: string) =>
  `User-agent: *\nAllow: /sitemap.xml$\nDisallow: /\n\nSitemap: ${home}sitemap.xml\n`;

/** A list of sitemaps, one for each site, each with when it last changed. */
export function sitemapIndexXml(sites: { base: string; changed: string }[]) {
  const all = sites.map(
    ({ base, changed }) =>
      `  <sitemap><loc>${base}/sitemap.xml</loc><lastmod>${changed}</lastmod></sitemap>`
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${all.join('\n')}\n</sitemapindex>\n`;
}

/** The types worth compressing: pages, robots.txt, the sitemap and the SVG icon. */
const COMPRESSIBLE = /^(text\/|application\/xml|image\/svg\+xml)/;

/** The best encoding the browser takes, of the two the Worker can make. */
export function pickEncoding(
  acceptEncoding: string | null
): 'br' | 'gzip' | null {
  const taken = new Set(
    (acceptEncoding ?? '')
      .split(',')
      .map((part) => part.trim().toLowerCase().split(';'))
      .filter(([, q]) => !/^\s*q\s*=\s*0(\.0*)?\s*$/.test(q ?? ''))
      .map(([name]) => name.trim())
  );
  if (taken.has('br')) return 'br';
  if (taken.has('gzip') || taken.has('*')) return 'gzip';
  return null;
}

/**
 * The last touch on every answer. `no-transform` tells Cloudflare not to
 * change it on the way out, so nothing a zone setting adds (the Web
 * Analytics beacon, email obfuscation, Rocket Loader) lands on a page whose
 * policy runs no scripts, where the browser would only block it. That also
 * turns off Cloudflare's own compression, so the Worker compresses text
 * itself: the runtime encodes the body to match the Content-Encoding set
 * here.
 */
export function finish(
  response: Response,
  request: { method: string; acceptEncoding: string | null }
): Response {
  const headers = new Headers(response.headers);
  const cacheControl = headers.get('Cache-Control');
  if (!/\bno-transform\b/i.test(cacheControl ?? ''))
    headers.set(
      'Cache-Control',
      cacheControl ? `${cacheControl}, no-transform` : 'no-transform'
    );
  const hasBody = response.body !== null || request.method === 'HEAD';
  const encoding =
    hasBody &&
    response.status !== 304 &&
    !headers.has('Content-Encoding') &&
    COMPRESSIBLE.test(headers.get('Content-Type') ?? '')
      ? pickEncoding(request.acceptEncoding)
      : null;
  if (hasBody && COMPRESSIBLE.test(headers.get('Content-Type') ?? '')) {
    const vary = headers.get('Vary');
    if (!/\baccept-encoding\b/i.test(vary ?? ''))
      headers.set(
        'Vary',
        vary ? `${vary}, Accept-Encoding` : 'Accept-Encoding'
      );
  }
  if (encoding) {
    headers.set('Content-Encoding', encoding);
    headers.delete('Content-Length');
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/**
 * The other sites a page's pictures come from (#3), to connect to while the
 * page is still being read: an uploaded or ready background picture, a
 * profile photo or a link's picture are on the app, not on the creator's
 * own address, so the browser would otherwise only start the connection
 * when it reaches them. Reads `src` attributes and CSS `url()`s in the
 * page's HTML, never plain links, and gives at most `most` origins, in the
 * order they first appear, leaving out the page's own.
 */
export function pictureOrigins(html: string, own: string, most = 2): string[] {
  const origins: string[] = [];
  const found =
    /(?:\ssrc(?:set)?="|url\((?:&quot;|"|')?)(https:\/\/[^/"'&\s)]+)/gi;
  for (const [, address] of html.matchAll(found)) {
    let origin: string;
    try {
      origin = new URL(address).origin;
    } catch {
      continue;
    }
    if (origin === own || origins.includes(origin)) continue;
    origins.push(origin);
    if (origins.length >= most) break;
  }
  return origins;
}
