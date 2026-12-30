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
  /** The banner's line before a guest has made a page (#1261). */
  noPage: 'Make a page, then add your email to keep it.',
  save: 'Save my page',
  /** In place of Settings > Team's invite button (#1273). */
  team: 'Add your email first, then invite people to help.',
  /** In place of Settings > Payment's receipts button (#1274). */
  payment: 'Add your email to buy your page. Your receipts go there too.',
  /** In place of joining the affiliate program (#1265). */
  affiliates: 'Save your page with an email to join.',
  /** Refused to an agent sign-in made as a guest (#1108). */
  agents: 'Save your page first, then connect an AI assistant.',
  /** Refused to a guest who changes anything about selling (#1275). */
  selling: 'Add your email first, then set up selling.',
  /** Refused to a guest who puts a version of their page online (#1276). */
  publish: 'Add your email first, then publish your page.',
  /** Refused to a guest who connects a domain of their own (#1276). */
  ownDomain: 'Add your email first, then connect your own domain.',
  /** Refused to a guest who sets up Google Search Console (#1620). */
  verifySearch: 'Add your email first, then see your searches on Google.',
  /** Refused to a guest who turns on a tool on their page (#1931). */
  pageTools: 'Add your email first, then turn on tools.',
  /** Refused to a guest who exports or emails a page's subscribers (#1276). */
  audience: 'Add your email first, then export what people sent you.',
  /** Refused to a guest who sends a page's events to other apps. */
  sendEvents: 'Add your email first, then connect your other apps.',
  /** Refused to a guest who connects an email tool (#1936). */
  emailTools: 'Add your email first, then connect your email tool.',
  /** In place of Pay and claim on /claim (#1276). */
  claim: 'Add your email first, then pay and claim this page.',
} as const;

/**
 * What each of permissions.ts's actions asks of a guest (#1275, #1276):
 * null for what they may do on their own page, or what they're told until
 * they give an email. The rule: a guest makes and previews a page, and
 * anything that spends money, reaches another person, connects an outside
 * service or goes public waits. Every action has a row, so a new one can't
 * be added without deciding (`Record`, and guest-rules.test.ts).
 */
export const GUEST_RULES: Readonly<Record<Action, string | null>> = {
  view: null,
  edit: null,
  publish: GUEST_WORDS.publish,
  rename: null,
  manage: null,
  ownDomain: GUEST_WORDS.ownDomain,
  verifySearch: GUEST_WORDS.verifySearch,
  pageTools: GUEST_WORDS.pageTools,
  delete: null,
  seeBought: null,
  buy: GUEST_WORDS.payment,
  // A guest has bought nothing, and a confirmation needs an email.
  cancelPurchase: GUEST_WORDS.payment,
  receipts: GUEST_WORDS.payment,
  connectPayouts: GUEST_WORDS.selling,
  sell: GUEST_WORDS.selling,
  seeSales: null,
  seeAudience: null,
  manageAudience: GUEST_WORDS.audience,
  sendEvents: GUEST_WORDS.sendEvents,
  connectEmailTools: GUEST_WORDS.emailTools,
  seeTeam: null,
  seeInvitations: null,
  invite: GUEST_WORDS.team,
  changeRole: GUEST_WORDS.team,
  removeMember: GUEST_WORDS.team,
  leave: null,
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
  return access.guest === true ? GUEST_RULES[action] : null;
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

/** Where a guest keeps this page: the email step on its Publish screen (#1111). */
export function savePageHref(workspaceId: string): string {
  return `/sites/${encodeURIComponent(workspaceId)}/publish?save=1`;
}

/**
 * The page Save my page keeps on a screen that isn't a page's own (#1261):
 * the newest one the guest made, or null while they have none.
 */
export function newestOwnPage(
  pages: readonly {
    workspaceId: string;
    isOwner: boolean;
    createdAt: string;
  }[]
): string | null {
  let newest: (typeof pages)[number] | null = null;
  for (const page of pages)
    if (page.isOwner && (!newest || page.createdAt > newest.createdAt))
      newest = page;
  return newest?.workspaceId ?? null;
}

/**
 * Buildbase's settings screens a guest never sees (#1262, #1263, #1274):
 * Members invites people and lists the guest's placeholder address, and the
 * others buy or list what was bought. Each waits for an email. Their own
 * Account and Security screens stay: Buildbase asks for the email there.
 */
export const GUEST_HIDDEN_SCREENS = {
  users: false,
  subscription: false,
  billing: false,
  credits: false,
  'connected-agents': false,
} as const;
