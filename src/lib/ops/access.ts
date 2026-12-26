// Who is acting, and which sites they may reach. The dashboard and AI
// agents (docs/AGENTS.md) both go through here, so the rules are the same
// for both. Nothing here reads a cookie or uses Next's navigation
// interrupts: the caller passes the Buildbase actions for its own session
// (the cookie's for the dashboard, the token's for an agent) and gets an
// answer back, never a redirect.
import type { IWorkspace, ScopedActions } from '@buildbase/sdk';
import type { D1Database } from '@cloudflare/workers-types';
import { hasPages, isPaid } from '../billing.ts';
import { holds, meets, type Need, ownerMembership } from '../permissions.ts';
import { ownedPacks } from '../owned-packs.ts';
import type { OwnedPacks } from '../packs.ts';
import { type Site, sitesByWorkspace, siteStore } from '../db.ts';
import type { StopUnsold } from '../selling/sold.ts';

/** Changing, publishing and managing a page: the one list is permissions.ts. */
export { SITE_EDIT, SITE_MANAGE, SITE_PUBLISH } from '../permissions.ts';

/** A workspace id: 24 hex characters. */
export const isWorkspaceId = (value: string) => /^[0-9a-f]{24}$/.test(value);

/**
 * The Buildbase calls a site check needs, for this session, and the two a
 * new page needs (making its workspace, and removing it again if the page
 * can't be made).
 */
export type WorkspaceActions = Pick<
  ScopedActions['workspace'],
  'list' | 'get' | 'permissions'
> &
  Partial<Pick<ScopedActions['workspace'], 'create' | 'delete'>>;

/** Who is acting: the creator, from the dashboard or through an agent. */
export interface Actor {
  /** The creator's Buildbase user id. */
  userId: string;
  via: 'dashboard' | 'agent';
  /** The agent's Buildbase client id, when `via` is 'agent'. */
  clientId?: string;
  /** Buildbase, as this creator's session. */
  workspace: WorkspaceActions;
  /** Buildbase's team calls, as this creator's session, where they're needed. */
  team?: Pick<ScopedActions, 'users' | 'invitations'>;
  /** Buildbase's add-on calls, to buy a page, where they're needed. */
  addOns?: ScopedActions['addOns'];
  /** Ends a page's open checkouts before it is deleted (selling/sold.ts). */
  stopUnsold?: (workspaceId: string) => Promise<StopUnsold>;
}

export type ActorSite = Site &
  Pick<IWorkspace, 'name' | 'image'> & { workspaceId: string };

const withWorkspace = (
  site: Site,
  { _id, name, image }: IWorkspace
): ActorSite => ({
  ...site,
  workspaceId: _id,
  name,
  image,
});

/**
 * The creator's sites, in the order Buildbase lists their workspaces,
 * deleted ones included while they can be brought back. Unlike the
 * dashboard's list, it never cleans anything up.
 */
export async function actorSites(
  actor: Actor,
  db: D1Database
): Promise<ActorSite[]> {
  return (await listed(actor, db)).map(({ site }) => site);
}

/** Those sites with their workspaces, read from the database at once. */
async function listed(actor: Actor, db: D1Database) {
  const workspaces = await actor.workspace.list();
  const sites = await sitesByWorkspace(
    db,
    workspaces.map((workspace) => workspace._id)
  );
  return workspaces.flatMap((workspace) => {
    const site = sites.get(workspace._id);
    return site ? [{ site: withWorkspace(site, workspace), workspace }] : [];
  });
}

/**
 * The sites whose drafts the actor may read, deleted ones left out: the ones
 * siteAccess lets in, without asking Buildbase twice about each. A page the
 * actor made is theirs (ownerMembership); their role on a page shared with
 * them is still asked.
 */
export async function readableSites(
  actor: Actor,
  db: D1Database
): Promise<ActorSite[]> {
  const found = (await listed(actor, db)).filter(
    ({ site }) => site.status !== 'deleted'
  );
  const roles = await Promise.all(
    found.map(async ({ workspace }) => {
      const owner = ownerMembership(actor.userId, workspace.createdBy);
      if (owner) return owner.role;
      try {
        return (await actor.workspace.permissions(workspace._id)).role;
      } catch (error) {
        const status = (error as { status?: number }).status;
        if (status === 403 || status === 404) return null;
        throw error;
      }
    })
  );
  return found.flatMap(({ site }, at) => (roles[at] ? [site] : []));
}

export type SiteAccess =
  | {
      ok: true;
      site: ActorSite;
      role: string;
      /** Whether the actor made the page (Buildbase's isOwner). */
      isOwner: boolean;
      /** The owner's user id, to mark them on the team (#439). */
      ownerId: string | null;
      /** Whether the site has been bought (#19): it can't go live until then. */
      paid: boolean;
      /** Whether it may go live with several pages (#6). */
      pagesOwned: boolean;
      /** The section packs it owns (#196), read with strictAbsent. */
      packs: OwnedPacks;
      /** A permission as Buildbase resolves it; admins hold every one. */
      can: (permission: string) => boolean;
      /** A need from permissions.ts: a permission, the owner or the team. */
      may: (need: Need) => boolean;
      store: ReturnType<typeof siteStore>;
      /** The workspace's members' user ids (the selling checks' holder). */
      members: ReadonlySet<string>;
    }
  | {
      ok: false;
      /**
       * `not_found`: no such site, or the actor isn't a member of its
       * workspace (the same answer, so it says nothing about other people's
       * sites). `deleted`: theirs, but deleted and waiting to be removed
       * (asked with `allowDeleted`, a deleted site comes back instead, for
       * bringing it back).
       */
      reason: 'not_found' | 'deleted';
    };

/** The page owner's user id, as Buildbase gives it (an id or a user). */
function ownerIdOf({ createdBy }: IWorkspace): string | null {
  if (!createdBy) return null;
  return typeof createdBy === 'string' ? createdBy : createdBy._id || null;
}

/**
 * A site and what the actor may do there, asked of Buildbase as the
 * actor's own session. Every agent tool that touches a site starts here.
 */
export async function siteAccess(
  actor: Actor,
  db: D1Database,
  workspaceId: string,
  { allowDeleted = false }: { allowDeleted?: boolean } = {}
): Promise<SiteAccess> {
  if (!isWorkspaceId(workspaceId)) return { ok: false, reason: 'not_found' };
  let workspace: IWorkspace;
  let me: Awaited<ReturnType<WorkspaceActions['permissions']>>;
  try {
    [workspace, me] = await Promise.all([
      actor.workspace.get(workspaceId),
      actor.workspace.permissions(workspaceId),
    ]);
  } catch (error) {
    const status = (error as { status?: number }).status;
    if (status === 403 || status === 404)
      return { ok: false, reason: 'not_found' };
    throw error;
  }
  if (!me.role) return { ok: false, reason: 'not_found' };
  const store = siteStore(db, { workspaceId });
  const site = await store.current();
  if (!site) return { ok: false, reason: 'not_found' };
  if (site.status === 'deleted' && !allowDeleted)
    return { ok: false, reason: 'deleted' };
  const role = me.role;
  return {
    ok: true,
    site: withWorkspace(site, workspace),
    role,
    isOwner: me.isOwner === true,
    ownerId: ownerIdOf(workspace),
    paid: isPaid(workspace),
    pagesOwned: hasPages(workspace),
    packs: ownedPacks(workspace.entitlement),
    can: (permission) => holds(me, permission),
    may: (need) => meets(me, need),
    store,
    members: new Set(
      (workspace.users ?? []).map(
        (user) => (user as { id?: string }).id ?? user._id
      )
    ),
  };
}
