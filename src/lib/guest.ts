// Guests (#1108): people who tapped Continue as guest on Buildbase's sign-in
// and design a page before they give an email. Server and browser alike.
import type { Action } from './permissions.ts';

/** What Buildbase gives a guest for an email: a placeholder, never shown. */
export const GUEST_EMAIL_DOMAIN = 'anonymous.invalid';

/** The name the app shows for a guest, in place of Buildbase's. */
export const GUEST_NAME = 'Guest';

/** The words a guest sees while they try Levuche (#1109). */
export const GUEST_WORDS = {
  banner: {
    title: 'You’re trying Levuche as a guest',
    body: 'Add your email at Buy to keep this page.',
  },
  save: 'Save my page',
  /** Refused to an agent sign-in made as a guest (#1108). */
  agents: 'Save your page first, then connect an agent.',
  /** Refused to a guest who changes anything about selling (#1275). */
  selling: 'Add your email first, then set up selling.',
} as const;

/**
 * What a guest may not do on their page until they give an email, by
 * permissions.ts's action, with what they're told (#1275): everything that
 * sets up selling or puts something on sale. Buying has its own email step
 * (buyNeedsEmail in guest-upgrade.ts), so it isn't here.
 */
const EMAIL_FIRST: Readonly<Partial<Record<Action, string>>> = {
  sell: GUEST_WORDS.selling,
  connectPayouts: GUEST_WORDS.selling,
};

/**
 * Why this person can't take `action` before they give an email, or null
 * when they can. `guest` is Buildbase's profile for this request (getSite),
 * never anything the browser sent. Whether their role lets them is asked
 * apart (permissions.ts).
 */
export function emailFirst(
  access: { guest: boolean },
  action: Action
): string | null {
  return access.guest === true ? (EMAIL_FIRST[action] ?? null) : null;
}

interface Person {
  isAnonymous?: boolean | null;
  email?: string | null;
  name?: string | null;
}

/**
 * Whether this person is a guest: Buildbase says so with `isAnonymous`.
 * Read from the profile Buildbase answers for the session (`getUser()`),
 * never from a cookie or a form. A missing field is not a guest.
 */
export function isGuest(user: Person | null | undefined): boolean {
  return user?.isAnonymous === true;
}

/**
 * Whether an agent's sign-in (Buildbase's app-token claims) is a guest's.
 * The claims may not carry `isAnonymous`, so Buildbase's placeholder
 * address counts too: a guest never connects an agent (#1108).
 */
export function isGuestGrant(
  claims: { isAnonymous?: unknown; email?: unknown } | null | undefined
): boolean {
  if (!claims) return false;
  if (claims.isAnonymous === true) return true;
  const email = typeof claims.email === 'string' ? claims.email : '';
  return email.trim().toLowerCase().endsWith(`@${GUEST_EMAIL_DOMAIN}`);
}

/**
 * An email that may be shown or written to: empty for a guest, and for
 * Buildbase's placeholder address, whoever it belongs to.
 */
export function shownEmail(user: Person | null | undefined): string {
  if (!user || isGuest(user)) return '';
  const email = (user.email ?? '').trim();
  return email.toLowerCase().endsWith(`@${GUEST_EMAIL_DOMAIN}`) ? '' : email;
}

/** The name to show: "Guest" for a guest, otherwise Buildbase's name. */
export function shownName(user: Person | null | undefined): string {
  if (!user) return '';
  return isGuest(user) ? GUEST_NAME : (user.name ?? '').trim();
}

/**
 * Where a guest keeps their page: the email step on the page's Publish
 * screen (#1111), or Your pages when no page is open.
 */
export function savePageHref(workspaceId: string | null | undefined): string {
  return workspaceId
    ? `/sites/${encodeURIComponent(workspaceId)}/publish?save=1`
    : '/';
}
