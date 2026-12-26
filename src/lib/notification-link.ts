/**
 * Where a notification in the bell's panel leads (src/components/
 * notification-bell.tsx). Buildbase answers each one's `link` already
 * checked: another site's address goes through its own link check, and a
 * path inside the app comes as it was set. Its own billing notices name
 * Buildbase's usual billing screens, which Levuche doesn't have, so they
 * open the page's Payment row in Settings instead of "not found".
 */

/** Buildbase's own billing addresses (its notices of payments and plans). */
const BILLING = /^\/(?:settings|account)\/billing(?:[/?#]|$)/;

export type NotificationTarget = {
  href: string;
  /** Inside the app, so the router opens it without a full page load. */
  inApp: boolean;
};

/** What a press opens, or null for one that leads nowhere. */
export function notificationTarget(item: {
  link: string | null;
  workspaceId: string | null;
}): NotificationTarget | null {
  const { link, workspaceId } = item;
  if (!link) return null;
  // `//host` and `/\host` are other sites to a browser, not paths.
  if (/^\/(?![/\\])/.test(link)) {
    if (!BILLING.test(link)) return { href: link, inApp: true };
    return {
      href: workspaceId
        ? `/sites/${workspaceId}/settings?open=payment#payment`
        : '/',
      inApp: true,
    };
  }
  return /^https?:\/\//i.test(link) ? { href: link, inApp: false } : null;
}

/** The number on the bell: "7", or "9+", which keeps clear of Publish. */
export const bellCount = (unread: number) => (unread > 9 ? '9+' : `${unread}`);
