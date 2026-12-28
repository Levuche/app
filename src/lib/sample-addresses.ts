/*
 * The made-up addresses and sample pictures an example or a page from the
 * home page starts with, for its owner to replace. On its own, with no
 * section in it, so the browser code that reads such a page stays small.
 */
import { PRODUCTION_WEBSITE_URL, websiteUrl } from './site.ts';

/** example.com, example.org, example.net and their subdomains. */
const SAMPLE_HOST = /^(?:[a-z0-9-]+\.)*example\.(?:com|org|net)$/i;

/** The social sites an example's links point at, with a made-up profile. */
const SOCIAL_HOST =
  /(?:^|\.)(?:instagram|tiktok|youtube|twitch|pinterest|soundcloud|spotify|facebook|threads|linkedin|twitter|x)\.(?:com|tv|net)$/i;

const SAMPLE_PROFILE = /^\/@?example\/?$/i;

/** Whether `href` goes to a made-up example address. */
export function isSampleLink(href: string): boolean {
  const clean = href.replace(/[.,;:!?]+$/, '');
  if (/^mailto:/i.test(clean)) {
    const host = clean.slice(7).split('?')[0].split('@')[1] ?? '';
    return SAMPLE_HOST.test(host);
  }
  const url = URL.parse(clean);
  if (!url || (url.protocol !== 'https:' && url.protocol !== 'http:'))
    return false;
  return (
    SAMPLE_HOST.test(url.hostname) ||
    (SOCIAL_HOST.test(url.hostname) && SAMPLE_PROFILE.test(url.pathname))
  );
}

const SAMPLE_PICTURE_PREFIXES = [
  `${PRODUCTION_WEBSITE_URL}/examples/`,
  `${websiteUrl}/examples/`,
  '/examples/',
  // A page kept from the home page starts with its pictures.
  `${PRODUCTION_WEBSITE_URL}/home/pages/`,
  `${websiteUrl}/home/pages/`,
];

/** Whether `src` is one of the sample pictures an example brings. */
export function isSamplePicture(src: string): boolean {
  return SAMPLE_PICTURE_PREFIXES.some((prefix) => src.startsWith(prefix));
}
