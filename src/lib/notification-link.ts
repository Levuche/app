/**
 * Where a notification in the bell's panel leads (src/components/
 * notification-bell.tsx). Buildbase answers each one's `link` already
 * checked: another site's address goes through its own link check, and a
 * path inside the app comes as it was set. Three things are settled here:
 * - an address on this app opens in it, without that check's extra stop;
 * - Buildbase's own billing notices name its usual billing screens, which
 *   Levuche doesn't have, so they open the page's Payment row in Settings
 *   instead of "not found" (`BILLING_REDIRECTS` for one pressed outside
 *   the bell);
 * - one that came with no link opens the screen for what it's about.
 */

/** Buildbase's own billing addresses (its notices of payments and plans). */
const BILLING = /^\/(?:settings|account)\/billing(?:[/?#]|$)/;

/**
 * The same addresses opened from a push notification, which says no page:
 * Your pages, which goes straight to the page of someone with one
 * (`redirects` in next.config.ts).
 */
export const BILLING_REDIRECTS = ['/settings/billing', '/account/billing'].map(
  (source) => ({ source, destination: '/', permanent: false })
);

/**
 * The screen each kind of Buildbase's notices is about, under a page, for
 * one sent without a link. The screen itself checks who may see it, as for
 * anyone who types its address.
 */
const SCREENS: Record<string, string> = {
  'selling:sale': '/selling/orders',
  'selling:refund_failed': '/selling/orders',
  'selling:dispute': '/selling/orders',
  'booking.confirmed': '/selling/bookings',
  'booking.cancelled': '/selling/bookings',
  'booking.rescheduled': '/selling/bookings',
  'booking.requested': '/selling/bookings',
  'booking.expired': '/selling/bookings',
  // The team's own notices (src/lib/team-notices.ts).
  page_published: '',
  page_version_live: '',
  page_offline: '',
  page_online: '',
  page_address_changed: '',
  page_domain_ready: '/domain',
  page_deleted: '',
  page_restored: '',
  'workspace.member_added': '',
  'workspace.member_role_changed': '',
  'workspace.invitation_accepted': '/settings?open=team#team',
  'workspace.invitation_declined': '/settings?open=team#team',
  'workspace.invitation_expired': '/settings?open=team#team',
};

export type NotificationTarget = {
  href: string;
  /** Inside the app, so the router opens it without a full page load. */
  inApp: boolean;
};

// `//host` and `/\host` are other sites to a browser, not paths.
const isPath = (link: string) => /^\/(?![/\\])/.test(link);

/** The path of an address on this app, or null for any other. */
function pathHere(url: string | null | undefined, origin: string) {
  if (!url || !/^https?:\/\//i.test(url) || !URL.canParse(url)) return null;
  const { origin: its, pathname, search, hash } = new URL(url);
  const path = pathname + search + hash;
  return its === origin && isPath(path) ? path : null;
}

/** What a press opens, or null for one that leads nowhere. */
export function notificationTarget(
  item: {
    link: string | null;
    /** The address as it was set, before Buildbase's link check. */
    url?: string | null;
    event?: string;
    workspaceId: string | null;
  },
  /** This app's own address (`window.location.origin`). */
  origin = ''
): NotificationTarget | null {
  const { link, workspaceId } = item;
  const page = workspaceId ? `/sites/${workspaceId}` : null;
  if (!link) {
    const screen =
      item.event && Object.hasOwn(SCREENS, item.event)
        ? SCREENS[item.event]
        : null;
    return page && screen !== null
      ? { href: page + screen, inApp: true }
      : null;
  }
  const path = isPath(link) ? link : pathHere(item.url, origin);
  if (path) {
    if (!BILLING.test(path)) return { href: path, inApp: true };
    return {
      href: page ? `${page}/settings?open=payment#payment` : '/',
      inApp: true,
    };
  }
  return /^https?:\/\//i.test(link) ? { href: link, inApp: false } : null;
}

/** The number on the bell: "7", or "9+", which keeps clear of Publish. */
export const bellCount = (unread: number) => (unread > 9 ? '9+' : `${unread}`);
