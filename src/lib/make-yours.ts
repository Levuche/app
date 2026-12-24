/*
 * The part of an example page that sells Levuche (#1107): a showcase often
 * ends with a "Make yours" band whose button opens Make a page. On the
 * example it belongs there; on a page someone made from it, it would sell
 * Levuche in their name. So a copy leaves out every section that links to
 * Make a page (`/new`) or to "make a page like this one" (`/like/<handle>`)
 * on the app. Nothing is marked by hand, so every showcase is covered.
 *
 * In a section that lists things (links, cards), only the items that lead
 * there go, and the section stays for the rest.
 */
import { appUrl, PRODUCTION_APP_URL } from './site.ts';

const APP_HOSTS = new Set(
  [PRODUCTION_APP_URL, appUrl].map((url) => new URL(url).host)
);

/** Every web address in a string, as typed or inside rich text. */
const ADDRESS = /https?:\/\/[^\s"'<>()]+/gi;

/** Whether `href` opens Make a page on the app. */
export function isMakeYoursLink(href: string): boolean {
  const url = URL.parse(href);
  return (
    url !== null &&
    APP_HOSTS.has(url.host) &&
    (/^\/new\/?$/.test(url.pathname) || url.pathname.startsWith('/like/'))
  );
}

/** Whether anything inside `value`, however deep, links to Make a page. */
function leadsThere(value: unknown): boolean {
  if (typeof value === 'string')
    return (value.match(ADDRESS) ?? []).some(isMakeYoursLink);
  if (Array.isArray(value)) return value.some(leadsThere);
  return typeof value === 'object' && value !== null
    ? Object.values(value).some(leadsThere)
    : false;
}

/**
 * The section as a copy takes it: as it is when nothing in it links to Make
 * a page, without the items of its lists that do, or null when the section
 * itself does or no item is left.
 */
export function withoutMakeYours<T extends { props: unknown }>(
  block: T
): T | null {
  if (!leadsThere(block.props)) return block;
  if (typeof block.props !== 'object' || block.props === null) return null;
  const props: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(block.props)) {
    if (!leadsThere(value)) {
      props[name] = value;
      continue;
    }
    const left = Array.isArray(value)
      ? value.filter((item) => !leadsThere(item))
      : [];
    if (!left.length) return null;
    props[name] = left;
  }
  return { ...block, props };
}
