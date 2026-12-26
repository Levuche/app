'use client';

import { createContext, useContext, useId, useMemo } from 'react';
import {
  goneWords,
  offersPages,
  opensHere,
  ownPath,
  pageLink,
  type OwnSite,
} from '@/lib/own-links';
import { control } from './parts';

/**
 * The site the open settings belong to (#22), so a link can be picked from
 * its pages, and one to a page it hasn't got says so. `type` is the section's.
 * Null where a link can't go to a page, as in the design.
 */
export const OwnPages = createContext<{ site: OwnSite; type?: string } | null>(
  null
);

/** What a link box knows of the site's own pages. */
export function useOwnPages(setting: string, href: string) {
  const own = useContext(OwnPages);
  const site = own && offersPages(own.type, setting) ? own.site : null;
  const known = useMemo(() => new Set(site?.known), [site]);
  const path = site ? ownPath(href, site.addresses) : null;
  return {
    /** The pages to pick from: none on a site with Home alone. */
    pages: site && site.pages.length > 1 ? site.pages : [],
    path,
    /** What's said of a link to a page that isn't there, or null. */
    gone: path !== null && !opensHere(path, known) ? goneWords(path) : null,
  };
}

/**
 * The site's own pages, to pick one for a link instead of typing its
 * address. Shows the page the link goes to now, when it's one of them.
 */
export function PagePicker({
  pages,
  path,
  disabled,
  onPick,
}: {
  pages: OwnSite['pages'];
  /** The page the link goes to now, or null. */
  path: string | null;
  disabled?: boolean;
  /** Gets the link to the page, or '' when none is picked any more. */
  onPick: (href: string) => void;
}) {
  const id = useId();
  if (!pages.length) return null;
  return (
    <div data-page-picker className="flex flex-wrap items-center gap-x-3">
      <label htmlFor={id} className="text-lv-text-2 text-app-small">
        Or one of your pages
      </label>
      <select
        id={id}
        className={`${control} min-w-40 flex-1`}
        value={pages.some((page) => page.path === path) ? path! : NONE}
        disabled={disabled}
        onChange={(event) =>
          onPick(
            event.target.value === NONE ? '' : pageLink(event.target.value)
          )
        }
      >
        <option value={NONE}>Pick a page</option>
        {pages.map((page) => (
          <option key={page.path} value={page.path}>
            {page.path === '' ? 'Home' : page.title}
            {page.hidden ? ' (hidden from the menu)' : ''}
          </option>
        ))}
      </select>
    </div>
  );
}

/** No page picked: never a page's address, which has no `~` in it. */
const NONE = '~';
