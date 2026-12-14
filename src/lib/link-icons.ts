/*
 * The icon a link gets on a page (#685), for social icons and link rows:
 * the platform's own mark from @levuche/ui for a social account (so TikTok,
 * YouTube, X and LinkedIn each look like themselves), an envelope for
 * email, a play button for other video sites, the site's own icon when the
 * app already keeps one for the link, and a globe for the rest.
 *
 * A globe says nothing about which site it is, so two of them side by side
 * can't be told apart. Social icons show a globe link's name beside it
 * (`namedSocialLinks`); a link row already shows its words.
 *
 * Nothing here asks another site for anything: the site's icon is used only
 * when it's a picture kept in the app's own files (link-card-details.ts
 * copies one in when a link card reads its page), so a live page never
 * loads from the site it links to.
 */
import { createElement, type ReactNode } from 'react';
import {
  EmailIcon,
  GlobeIcon,
  SocialPlatformIcon,
  socialPlatformFromHref,
  Thumb,
  VideoIcon,
} from '@levuche/ui';
import { appUrl } from './site.ts';

/** A kept file's id (files.ts isFileId), here so the editor's code stays small. */
const FILE_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** What a link's icon shows. */
export type LinkIconKind = 'email' | 'platform' | 'video' | 'favicon' | 'globe';

/**
 * Whether `src` is a picture kept in the app's own files,
 * `<app>/files/<id>`, as keepPicture saves it: on this app's address or
 * another Levuche app's (a live page is drawn by the sites Worker, which
 * may not know the app's address). Any other address, such as a site's own
 * icon on its own server, is never drawn, so the page loads nothing from it.
 */
export function isKeptPicture(src: unknown): src is string {
  if (typeof src !== 'string') return false;
  const url = URL.parse(src.trim());
  if (!url || url.search || url.hash || url.username || url.password)
    return false;
  const app = URL.parse(appUrl);
  const ours =
    url.origin === app?.origin ||
    (url.protocol === 'https:' &&
      (url.hostname === 'levuche.com' ||
        url.hostname.endsWith('.levuche.com')));
  if (!ours) return false;
  const match = /^\/files\/([^/]+)$/.exec(url.pathname);
  return Boolean(match && FILE_ID.test(match[1]));
}

/** What `href`'s icon shows, given the site icon the app keeps for it. */
export function linkIconKind(href: string, favicon?: unknown): LinkIconKind {
  const address = href.toLowerCase();
  if (address.startsWith('mailto:')) return 'email';
  if (socialPlatformFromHref(href)) return 'platform';
  if (/vimeo\.com/.test(address)) return 'video';
  if (isKeptPicture(favicon)) return 'favicon';
  return 'globe';
}

/** The icon for `href`, as linkIconKind picks it. */
export function linkIcon(
  href: string,
  size = 20,
  favicon?: unknown
): ReactNode {
  switch (linkIconKind(href, favicon)) {
    case 'email':
      return createElement(EmailIcon, { size });
    case 'platform': {
      const platform = socialPlatformFromHref(href)!;
      return createElement(SocialPlatformIcon, { platform, size });
    }
    case 'video':
      return createElement(VideoIcon, { size });
    case 'favicon':
      // The site's own icon, from the app's files; the link names it.
      return createElement(Thumb, {
        src: favicon as string,
        ratio: 'square',
        fit: 'contain',
        sizes: `${size}px`,
        className: 'rounded-none',
        style: { width: size, height: size },
      });
    default:
      return createElement(GlobeIcon, { size });
  }
}

/** A link as a list or social icons hold it. */
interface IconLink {
  href: string;
  label?: string;
  favicon?: unknown;
}

/** Every link with its icon, for link rows: their words name each one. */
export const withIcons = <T extends IconLink>(links: T[]) =>
  links.map((link) => ({
    ...link,
    icon: linkIcon(link.href, 20, link.favicon),
  }));

/**
 * Marks a social icon that shows its name beside the globe, so the section
 * can widen it from a round icon to a pill (page-blocks.tsx).
 */
export const NAMED_LINK = 'data-link-named';

/**
 * Social icons, each with its icon. A link that would show only a globe
 * shows its name beside it, so two sites can be told apart by looking
 * (#685); the platforms, email and video sites keep their own mark alone,
 * named for screen readers as before.
 */
export function namedSocialLinks<T extends IconLink>(links: T[]) {
  return links.map((link) => {
    const icon = linkIcon(link.href, 20, link.favicon);
    const name = link.label?.trim();
    if (linkIconKind(link.href, link.favicon) !== 'globe' || !name)
      return { ...link, icon };
    return {
      ...link,
      [NAMED_LINK]: '',
      icon: createElement(
        'span',
        { className: 'inline-flex min-w-0 items-center gap-1.5' },
        icon,
        // The link's own name says the same to screen readers.
        createElement(
          'span',
          {
            'aria-hidden': true,
            'data-link-name': '',
            className: 'max-w-40 truncate text-sm font-medium',
          },
          name
        )
      ),
    };
  });
}
