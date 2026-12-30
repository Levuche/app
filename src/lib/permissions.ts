// Who may do what on a Levuche page: the one list (docs/ROLES.md, #431,
// #433). The dashboard (getSite in sites.ts) and AI agents (siteAccess in
// ops/access.ts) both ask Buildbase for the person's `{ role, isOwner,
// permissions }` once per request and check it here, so a screen, a server
// function and an agent tool can't disagree. Check an action or a
// permission, never a role name: the only two rules that name a role are in
// `holds`: Buildbase locks every permission on for admins, and sales and
// money are for the owner and admins. Plain TypeScript with no imports, so
// node's test runner and the Worker both load it.

/** Change the draft: sections, design, brand, policies, short links… */
export const SITE_EDIT = 'app:site:edit';
/** Publish, roll back, schedule, and the private preview link (new, #432). */
export const SITE_PUBLISH = 'app:site:publish';
/** The address, own domain, taking the page down, read-only API keys (#432). */
export const SITE_MANAGE = 'app:site:manage';
/** See the inbox, subscribers and form answers (#432). */
export const AUDIENCE_VIEW = 'app:audience:view';
/** Export, email and send on subscribers (#432). */
export const AUDIENCE_MANAGE = 'app:audience:manage';
/** The page's name and picture. */
export const SETTINGS_EDIT = 'workspace:settings:edit';
/** Receipts. */
export const BILLING_VIEW = 'workspace:billing:view';
/** Buy the page or packs, agree to Levuche's terms. */
export const BILLING_MANAGE = 'workspace:billing:manage';
/** Sales, orders, buyers, payouts, revenue. */
export const SELLING_VIEW = 'workspace:selling:view';
/** Put on sale, prices, refunds, shipping. */
export const SELLING_MANAGE = 'workspace:selling:manage';
/** The team's names and roles. */
export const MEMBERS_VIEW = 'workspace:members:view';
/** Invite, resend and withdraw; see emails and pending invitations. */
export const MEMBERS_INVITE = 'workspace:members:invite';
/** Remove someone from the team. */
export const MEMBERS_REMOVE = 'workspace:members:remove';
/** Change someone's role. */
export const MEMBERS_ROLE_CHANGE = 'workspace:members:role-change';

/** Only the page's owner (Buildbase's `isOwner`), whatever their permissions. */
export const OWNER = 'owner';
/** Anyone on the page's team. */
export const MEMBER = 'member';
/** Anyone on the team but the owner, who can't leave. */
export const NOT_OWNER = 'member, not the owner';

/** What an action needs: one of the three above, or a permission. */
export type Need = typeof OWNER | typeof MEMBER | typeof NOT_OWNER | string;

/**
 * The role names Buildbase gives a page's team. Compare with these, never
 * a copy of the word, so a rename happens in one place.
 */
export const ROLE = {
  admin: 'admin',
  editor: 'editor',
  viewer: 'viewer',
} as const;

/**
 * Every action on a page and what it needs, one row of docs/ROLES.md's
 * matrix each. permissions.test.ts checks the matrix against this list.
 */
export const ACTIONS = {
  /** Open the page, draft, preview, versions and traffic; copy links. */
  view: MEMBER,
  /** Change the draft. */
  edit: SITE_EDIT,
  /** Publish, roll back, schedule, private preview link on, renew, off. */
  publish: SITE_PUBLISH,
  /** The page's name and picture. */
  rename: SETTINGS_EDIT,
  /** Address, take down and put back, read-only API keys. */
  manage: SITE_MANAGE,
  /** Connect, check and remove the page's own domain. */
  ownDomain: SITE_MANAGE,
  /** Prove the page is theirs to Google Search Console. */
  verifySearch: SITE_MANAGE,
  /** Turn on a chat button, visit counters and ad pixels by their ID. */
  pageTools: SITE_MANAGE,
  /** Delete the page and bring it back. */
  delete: OWNER,
  /** See whether the page and packs are bought. */
  seeBought: MEMBER,
  /** Buy the page or packs, agree to Levuche's terms. */
  buy: BILLING_MANAGE,
  /** Cancel what was bought from Levuche within 14 days of paying. */
  cancelPurchase: BILLING_MANAGE,
  /** Receipts. */
  receipts: BILLING_VIEW,
  /** Connect the Stripe account that gets paid, accept Seller terms. */
  connectPayouts: OWNER,
  /** Put on sale, prices, discounts, refunds, shipping. */
  sell: SELLING_MANAGE,
  /** Sales, orders, buyers, payouts, revenue. */
  seeSales: SELLING_VIEW,
  /** The inbox, subscribers and form answers. */
  seeAudience: AUDIENCE_VIEW,
  /** Export, email and send on subscribers. */
  manageAudience: AUDIENCE_MANAGE,
  /** See and set the other apps a page sends its events to. */
  sendEvents: AUDIENCE_MANAGE,
  /** Connect, change and disconnect the email tools sign-ups go to. */
  connectEmailTools: AUDIENCE_MANAGE,
  /** The team's names and roles. */
  seeTeam: MEMBERS_VIEW,
  /** The team's emails and pending invitations. */
  seeInvitations: MEMBERS_INVITE,
  /** Invite, resend, withdraw. */
  invite: MEMBERS_INVITE,
  /** Change someone's role. */
  changeRole: MEMBERS_ROLE_CHANGE,
  /** Remove someone but the owner. */
  removeMember: MEMBERS_REMOVE,
  /** Leave the page. */
  leave: NOT_OWNER,
} as const satisfies Record<string, Need>;

export type Action = keyof typeof ACTIONS;

/** Buildbase's answer to permissions/me for one person and one page. */
export interface Membership {
  /** Empty or missing when they aren't on the team. */
  role?: string | null;
  isOwner?: boolean;
  permissions?: readonly string[];
}

/**
 * The owner's membership, told from the workspace Buildbase listed for them,
 * so Your pages doesn't ask permissions/me once per page. The person who
 * made a page owns it (Buildbase's `isOwner`) and is an admin of it, which
 * holds every permission. Null for anyone else: ask Buildbase. Only for
 * what goes over many pages: Your pages, an agent's search and the owner's
 * affiliate code. A page itself is opened and changed through getSite.
 */
export function ownerMembership(
  userId: string,
  createdBy: string | { _id?: string; id?: string } | null | undefined
): Membership | null {
  const maker =
    typeof createdBy === 'string'
      ? createdBy
      : (createdBy?.id ?? createdBy?._id);
  return maker && maker === userId ? { role: ROLE.admin, isOwner: true } : null;
}

/** Orders, buyers and money: for the owner and admins (#431, #438). */
const OWNER_AND_ADMINS: ReadonlySet<string> = new Set([
  SELLING_VIEW,
  SELLING_MANAGE,
]);

/**
 * Whether the person holds a permission as Buildbase resolves it. Admins
 * hold every one: Buildbase locks admin on in the matrix, and a workspace
 * can't take one away from them. Sales and money are for the owner and
 * admins; here, so a screen, a server action, a route and an agent tool
 * all ask the one rule.
 */
export function holds(me: Membership, permission: string) {
  if (!me.role) return false;
  if (me.role === ROLE.admin) return true;
  if (OWNER_AND_ADMINS.has(permission) && me.isOwner !== true) return false;
  return (me.permissions ?? []).includes(permission);
}

/** Whether the person meets a need: a permission, the owner or the team. */
export function meets(me: Membership, need: Need) {
  if (!me.role) return false;
  if (need === MEMBER) return true;
  if (need === OWNER) return me.isOwner === true;
  if (need === NOT_OWNER) return me.isOwner !== true;
  return holds(me, need);
}

/** Whether the person may take an action on the page. */
export const allowed = (me: Membership, action: Action) =>
  meets(me, ACTIONS[action]);

/**
 * What Buildbase grants each built-in role, the same in development and
 * production (#432). Only for tests and docs: the app always asks
 * Buildbase, so a role made in the console gets exactly what it holds.
 */
export const ROLE_GRANTS: Readonly<Record<string, readonly string[]>> = {
  admin: [
    'workspace:settings:view',
    SETTINGS_EDIT,
    MEMBERS_VIEW,
    MEMBERS_INVITE,
    MEMBERS_REMOVE,
    MEMBERS_ROLE_CHANGE,
    'workspace:features:view',
    'workspace:features:edit',
    BILLING_VIEW,
    BILLING_MANAGE,
    'workspace:usage:view',
    'workspace:usage:record',
    SELLING_VIEW,
    SELLING_MANAGE,
    SITE_EDIT,
    SITE_PUBLISH,
    SITE_MANAGE,
    AUDIENCE_VIEW,
    AUDIENCE_MANAGE,
  ],
  editor: [
    'workspace:settings:view',
    MEMBERS_VIEW,
    'workspace:features:view',
    'workspace:usage:view',
    SITE_EDIT,
    SITE_PUBLISH,
  ],
  viewer: ['workspace:settings:view', MEMBERS_VIEW, 'workspace:features:view'],
};

/** What a role is called on screen; a role Levuche doesn't know keeps its name. */
export function roleName(role: string, isOwner = false) {
  if (isOwner) return 'Owner';
  const known: Record<string, string> = {
    admin: 'Admin',
    editor: 'Editor',
    viewer: 'Viewer',
  };
  return known[role] ?? role;
}

/** A role as it reads in a sentence: "an admin", "a viewer", "the owner". */
export function aRole(role: string, isOwner = false) {
  if (isOwner) return 'the owner';
  const named = roleName(role).toLowerCase();
  return `${/^[aeiou]/.test(named) ? 'an' : 'a'} ${named}`;
}

/** The roles someone can be given on a page; the owner is fixed. */
export const TEAM_ROLES = [ROLE.admin, ROLE.editor, ROLE.viewer] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];

/** Every permission an action in ACTIONS needs: what an admin holds. */
const EVERY_PERMISSION = [
  ...new Set(
    Object.values(ACTIONS).filter(
      (need: Need) => need !== OWNER && need !== MEMBER && need !== NOT_OWNER
    )
  ),
];

/**
 * The roles this person may give when they invite someone or change a
 * role (#434, #439): admin only from the owner and admins, so nobody gives
 * more than they hold. Someone with a role made in the console that can
 * change the team, but not everything, gives editor and viewer. Takes
 * `getSite()` on a screen or `siteAccess()` for an agent.
 */
export function rolesToGive(who: {
  isOwner: boolean;
  can: (permission: string) => boolean;
}): readonly TeamRole[] {
  return who.isOwner || EVERY_PERMISSION.every((need) => who.can(need))
    ? TEAM_ROLES
    : TEAM_ROLES.filter((role) => role !== ROLE.admin);
}

/** Who can make someone an admin, in a line, for a refusal (WHO_CAN's way). */
export const WHO_GIVES_ADMIN =
  'Only the owner and admins can make someone an admin.';

/**
 * What each role may do, as a phrase after its name ("an editor (changes
 * and publishes the page)"), for AI agents' team tools (#439). Says the
 * same as ROLES_IN_A_LINE and ROLE_LETS_YOU, which the screens use.
 */
export const ROLE_SCOPE: Record<TeamRole, string> = {
  admin: 'everything but deleting the page, the team and buying included',
  editor: 'changes and publishes the page',
  viewer: 'looks at the page and its traffic, changes nothing',
};

/** What each role does, in one line, for Settings → Team and invitations. */
export const ROLES_IN_A_LINE =
  'admins look after everything but deleting the page, editors change and publish it, and viewers look without changing anything';

/** What someone may do with their role, said to them once they've joined. */
export const ROLE_LETS_YOU: Record<string, string> = {
  admin: 'You can change everything but deleting it, the team included.',
  editor: 'You can change it and publish it.',
  viewer: 'You can look at it and its traffic.',
};

/** Who may, in a line, for a refusal or where a control would be. */
export const WHO_CAN: Record<Action, string> = {
  view: 'Only people on this page’s team can open it.',
  edit: 'You can look at this page, but not change it. An admin can make you an editor.',
  publish:
    'You can look at this page, but not publish it. An admin can make you an editor.',
  rename: 'Only the owner and admins can change the page’s name and picture.',
  manage:
    'Only the owner and admins can change the address or take the page down.',
  ownDomain: 'Only the owner and admins can change this page’s own domain.',
  verifySearch: 'Only the owner and admins can set up Google Search Console.',
  pageTools: 'Only the owner and admins can change this page’s tools.',
  delete: 'Only the owner can delete this page or bring it back.',
  seeBought: 'Only people on this page’s team can see this.',
  buy: 'Ask an admin to buy it.',
  cancelPurchase:
    'Only the owner and admins can cancel something bought for this page.',
  receipts: 'Only the owner and admins can see receipts.',
  connectPayouts:
    'Only the owner can connect the account that gets paid and accept the Seller terms.',
  sell: 'Only the owner and admins can change what’s on sale.',
  seeSales: 'Only the owner and admins can see sales and buyers.',
  seeAudience:
    'Only the owner and admins can see the inbox, subscribers and form answers.',
  manageAudience:
    'Only the owner and admins can export, delete or email subscribers and form answers.',
  sendEvents:
    'Only the owner and admins can send this page’s events to other apps.',
  connectEmailTools:
    'Only the owner and admins can send this page’s sign-ups to an email tool.',
  seeTeam: 'Only people on this page’s team can see it.',
  seeInvitations:
    'Only the owner and admins can see emails and pending invitations.',
  invite: 'Ask an admin to change the team.',
  changeRole: 'Ask an admin to change the team.',
  removeMember: 'Ask an admin to change the team.',
  leave: 'The owner can’t leave their own page.',
};
