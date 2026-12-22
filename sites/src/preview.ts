/*
 * Preview links (src/lib/preview-link.ts) on this Worker: the draft at
 * <sites address>/preview/<handle>/<code>, on levuche.page itself on
 * production and on the dev host (SITES_PATH_HOST) on dev, the same code
 * on both. serve.ts draws the page; this file reads the address and says
 * how the answer is sent. A preview is drawn for whoever has the link,
 * never kept, counted or listed: no pings, no forms sent, nothing bought.
 */
import { isHandle } from '../../src/lib/handle.ts';
import { isPreviewCode } from '../../src/lib/preview-link.ts';
import { isApex } from './locate.ts';

export interface PreviewAt {
  handle: string;
  code: string;
  /** A page or policy of the site, '' for the home page. */
  path: string;
  /** The preview's own address, no slash at the end: links inside it. */
  base: string;
}

/**
 * The preview an address asks for, or null for any other address. Only
 * levuche.page itself and the dev host take previews; a page's own
 * address or domain never does, so a preview can't pass for the page.
 */
export function previewAt(
  url: URL,
  env: { SITES_DOMAIN?: string; SITES_PATH_HOST?: string }
): PreviewAt | null {
  const pathHost = env.SITES_PATH_HOST?.toLowerCase();
  const onPathHost = !!pathHost && url.hostname.toLowerCase() === pathHost;
  if (!onPathHost && !isApex(url, env)) return null;
  const [first, handle = '', code = '', ...rest] = url.pathname
    .split('/')
    .filter(Boolean);
  if (first !== 'preview') return null;
  // Any other handle or code finds nothing, and says so as an address
  // with no page.
  const name = isHandle(handle.toLowerCase()) ? handle.toLowerCase() : '';
  return {
    handle: name,
    code: isPreviewCode(code) ? code : '',
    path: rest
      .map((part) => part.toLowerCase())
      .join('/')
      .slice(0, 200),
    base: `${url.origin}/preview/${name}/${isPreviewCode(code) ? code : ''}`,
  };
}

/**
 * A preview's headers over the page's own: never kept or listed, no
 * address sent on as a referrer, no form sent anywhere, and the page in a
 * sandbox of its own origin, where no form is sent.
 */
export function previewHeaders(page: Headers) {
  const all = new Headers(page);
  all.set('Cache-Control', 'no-store');
  all.set('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
  all.set('Referrer-Policy', 'no-referrer');
  const policy = (all.get('Content-Security-Policy') ?? '').replace(
    "form-action 'self'",
    "form-action 'none'"
  );
  all.set('Content-Security-Policy', `${policy}; ${PREVIEW_SANDBOX}`);
  return all;
}

/**
 * Links still open, in this tab or a new one. No forms, no same origin.
 * allow-scripts runs nothing here: the page's own policy has no script-src
 * (default-src 'none'), as on a live page. It's there so tools that read
 * the page, like a browser's reader and the browser tests, still can.
 */
export const PREVIEW_SANDBOX =
  'sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation';
