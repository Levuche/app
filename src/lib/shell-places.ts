/**
 * The places in the app's menu (app#839): where each one leads, which
 * addresses count as being there, and the words the top bar shows. Pure, so
 * the side menu, the phone's tab bar and the top bar read the same answer,
 * and a test can check it (shell-places.test.ts).
 *
 * The words are dev's: the old tabs' names (Home, Page, Stats,
 * Answers, Settings), the Team menu's names and each screen's own heading.
 * Changes to them wait for app#864.
 */

/** Where a menu item leads, and the other addresses that are part of it. */
export type PlaceMatch = {
  href: string;
  /** Only this address, not the ones under it. */
  exact?: boolean;
  /** Addresses, and the ones under them, that count as this place too. */
  also?: readonly string[];
};

/**
 * The name of the page that's open, for the switcher, or null away from a
 * page: Buildbase's when its list has it (a new name shows there first),
 * else the one the server drew the screen with. So the name is there at
 * once, not after "Your pages" while the list loads, and never blank.
 */
export function openPageName(
  open: string | null,
  listed: { _id: string; name?: string | null } | null | undefined,
  page: { workspaceId: string; name: string } | null
): string | null {
  if (!open) return null;
  const buildbase = listed?._id === open ? listed.name?.trim() : '';
  return buildbase || (page?.workspaceId === open ? page.name : null);
}

const clean = (pathname: string) => pathname.replace(/\/+$/, '') || '/';

/** Whether the screen at `pathname` is part of `place`. */
export function isHere(pathname: string, place: PlaceMatch): boolean {
  const path = clean(pathname);
  const under = (base: string) =>
    path === base || path.startsWith(`${base === '/' ? '' : base}/`);
  if (place.exact ? path === clean(place.href) : under(clean(place.href)))
    return true;
  return (place.also ?? []).some((base) => under(clean(base)));
}

/** A page's places, in the order the menu lists them. */
export type SitePlace =
  'home' | 'page' | 'stats' | 'answers' | 'sales' | 'courses' | 'settings';

/** The address and the addresses under it for each of a page's places. */
export function sitePlace(workspaceId: string, place: SitePlace): PlaceMatch {
  const base = `/sites/${workspaceId}`;
  switch (place) {
    case 'home':
      return { href: base, exact: true };
    case 'sales':
      // Selling (#1065): its own area, Start selling in it, and the old
      // Sales tab's address, which redirects there.
      return { href: `${base}/selling`, also: [`${base}/sales`] };
    case 'courses':
      // Its own place only for those without the Store: an editor writes
      // lessons and sees no sales.
      return { href: `${base}/selling/courses` };
    case 'page':
      // The buyers of a section and the publish screen were the Page tab's;
      // Brand's old address goes to the editor's Design tab (#865).
      return {
        href: `${base}/edit`,
        also: [`${base}/buyers`, `${base}/publish`, `${base}/brand`],
      };
    case 'settings':
      return {
        href: `${base}/settings`,
        also: [`${base}/domain`, `${base}/policies`],
      };
    default:
      return { href: `${base}/${place}` };
  }
}

/** The Levuche team's screens, for staff only (src/lib/staff.ts). */
export const TEAM_PLACES = [
  { key: 'leads', label: 'Leads', href: '/staff/leads' },
  { key: 'showcases', label: 'Showcases', href: '/staff/showcases' },
  {
    key: 'reports',
    label: 'Reports and pauses',
    href: '/staff',
    exact: true,
    also: ['/staff/reports'],
  },
  { key: 'growth', label: 'Growth', href: '/staff/stats' },
  { key: 'tools', label: 'Tools on pages', href: '/staff/tools' },
  { key: 'cost', label: 'Running cost', href: '/staff/cost' },
] as const satisfies readonly (PlaceMatch & { key: string; label: string })[];

/**
 * The top bar's words for a screen that isn't a page's (the page's own
 * screens take their place's name): each screen's heading on dev.
 */
const SCREEN_TITLES: readonly (PlaceMatch & { title: string })[] = [
  { href: '/', exact: true, title: 'Your pages' },
  { href: '/new', title: 'Make a page' },
  { href: '/claim', title: 'Claim your page' },
  { href: '/agents', title: 'AI assistants' },
  { href: '/affiliates', title: 'Affiliate program' },
  ...TEAM_PLACES.map(({ label, ...match }) => ({ ...match, title: label })),
];

/** What the top bar calls a screen that isn't one of a page's, or ''. */
export function screenTitle(pathname: string): string {
  return SCREEN_TITLES.find((one) => isHere(pathname, one))?.title ?? '';
}

/** The page's workspace id in an address under /sites/<id>, or null. */
export function siteInPath(pathname: string): string | null {
  return /^\/sites\/([0-9a-f]{24})(?:\/|$)/.exec(pathname)?.[1] ?? null;
}
