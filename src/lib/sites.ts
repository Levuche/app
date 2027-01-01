// A creator's sites. Each site is one Buildbase workspace (docs/SITES.md):
// Buildbase keeps its name, picture, members and roles; the app's database
// keeps the site itself (src/lib/db.ts). Server code only.
import {
  ApiVersion,
  actionableInvitations,
  environmentId,
  entitlementIsKnown,
  type IWorkspace,
  WorkspaceApi,
} from '@buildbase/sdk';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { refresh } from 'next/cache';
import { agentRequests } from '@/lib/agent/requests';
import { aiStore } from '@/lib/ai/store';
import { addOnOffer, hasPages, isPaid } from '@/lib/billing';
import { bb, bbWrites, currentSessionId, requireUser } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import { addOnsHere } from '@/lib/currency-here';
import { emailFirst, isGuest } from '@/lib/guest';
import { type Site, sitesByWorkspace, siteStore } from '@/lib/db';
import type { SellingEnv } from '@/lib/selling/db';
import { purgeDeletedSites, removePurgedWorkspace } from '@/lib/delete-site';
import { keepGuestPages } from '@/lib/guest-cleanup';
import {
  type ArchiveEntry,
  type ArchiveBucket,
  keepTexts,
} from '@/lib/text-archive';
import {
  type Action,
  allowed,
  holds,
  type Membership,
  meets,
  type Need,
  ownerMembership,
  SITE_EDIT,
} from '@/lib/permissions';
import { retryBusy } from '@/lib/busy-retry';
import { policyStore } from '@/lib/policy-store';
import { savesUsedUp } from '@/lib/limiters';
import { guardWith } from '@/lib/site-action';
import { ownsNoBadge } from '@/lib/owns-no-badge';
import { type FileBucket, withPublicFonts } from '@/lib/files';
import type { FontQueue } from '@/lib/font-uploads';
import { usableFontQueue } from '@/lib/font-queue';

/** What each action needs (docs/ROLES.md): the one list is permissions.ts. */
export { SITE_EDIT, SITE_MANAGE, SITE_PUBLISH } from '@/lib/permissions';

export type CreatorSite = Site &
  Pick<IWorkspace, 'name' | 'image'> & { workspaceId: string };

/** What `sellingDb` asks for the selling tables; `database()` for the rest. */
export async function databases() {
  const { env } = await getCloudflareContext({ async: true });
  return env as unknown as SellingEnv;
}

/** The app's D1 database (the DB binding in wrangler.jsonc). */
export async function database() {
  return (await databases()).DB;
}

/**
 * The queue that checks uploaded fonts (the FONT_QUEUE binding, app#1145),
 * or null where it isn't bound or FONT_CHECKS is "worker", so fonts are
 * checked in the Worker.
 */
export async function fontQueue() {
  const { env } = await getCloudflareContext({ async: true });
  return usableFontQueue(
    (env as unknown as { FONT_QUEUE?: FontQueue }).FONT_QUEUE,
    process.env.FONT_CHECKS
  );
}

/**
 * The bucket uploaded pictures and fonts are kept in (the FILES binding,
 * #24). Where the app also has the bucket that serves fonts.levuche.page
 * (the PUBLIC_FONTS binding, app#1148), every font kept here is kept there
 * too (`withPublicFonts`).
 */
export async function fileBucket(): Promise<FileBucket> {
  const { env } = await getCloudflareContext({ async: true });
  const { FILES, PUBLIC_FONTS } = env as unknown as {
    FILES: FileBucket;
    PUBLIC_FONTS?: FileBucket;
  };
  return PUBLIC_FONTS ? withPublicFonts(FILES, PUBLIC_FONTS) : FILES;
}

/**
 * The terms archive (the TERMS_ARCHIVE binding, #1550), or null where the
 * Worker has none: then nothing can be agreed (keepTexts fails closed).
 */
export async function termsArchive(): Promise<ArchiveBucket | null> {
  const { env } = await getCloudflareContext({ async: true });
  return (
    (env as unknown as { TERMS_ARCHIVE?: ArchiveBucket }).TERMS_ARCHIVE ?? null
  );
}

/**
 * Keeps the texts of an agreement in the terms archive before it's
 * recorded: false when they can't be, and nothing is recorded.
 */
export async function keepBeforeAgreeing(
  entries: readonly ArchiveEntry[]
): Promise<boolean> {
  return keepTexts(await termsArchive().catch(() => null), entries);
}

/**
 * The files bucket and the fonts.levuche.page bucket as they are, for
 * moving a font kept before app#1148 there; null for the second where the
 * app doesn't have it.
 */
export async function fontBuckets() {
  const { env } = await getCloudflareContext({ async: true });
  const { FILES, PUBLIC_FONTS } = env as unknown as {
    FILES: FileBucket;
    PUBLIC_FONTS?: FileBucket;
  };
  return { files: FILES, fonts: PUBLIC_FONTS ?? null };
}

const withWorkspace = (
  site: Site,
  { _id, name, image }: IWorkspace
): CreatorSite => ({ ...site, workspaceId: _id, name, image });

/**
 * The signed-in creator's sites, in the order Buildbase lists them,
 * deleted ones included while they can be brought back (#26). A workspace
 * whose deleted site is gone for good is deleted in Buildbase here, when
 * the creator is one of its admins, since only their session can.
 */
/**
 * Whether any invitation is waiting for the signed-in person (#435), asked
 * of Buildbase on the server, so Your pages knows before it renders whether
 * to show them or go on to make a page. False when Buildbase can't say:
 * Your pages lists them again once there is a page.
 */
export async function hasInvitationsWaiting() {
  const sessionId = await currentSessionId();
  if (!sessionId) return false;
  // The server client has no "my invitations", so this is the SDK's own
  // workspace API (the one PendingInvitations reads), as this person.
  const api = new WorkspaceApi({
    serverUrl: buildbase.serverUrl,
    version: ApiVersion.V1,
    orgId: environmentId(buildbase.orgId, buildbase.environment),
    environment: buildbase.environment,
    sessionId,
  });
  try {
    return actionableInvitations(await api.myInvitations()).length > 0;
  } catch (error) {
    console.error('Buildbase did not list the invitations', error);
    return false;
  }
}

export const listSites = cache(async () => {
  const user = await requireUser();
  const [workspaces, db] = await Promise.all([bb.workspace.list(), database()]);
  const [found] = await Promise.all([
    // Every page in one read, not one trip to the database a page.
    sitesByWorkspace(
      db,
      workspaces.map((workspace) => workspace._id)
    ),
    // A guest who gave an email (#1111) keeps every page they made as a
    // guest: none of them is freed with idle guests any more (#1113).
    isGuest(user) ? undefined : keepGuestPages(db, user.id),
  ]);
  const sites = await Promise.all(
    workspaces.map(async (workspace) => {
      const site = found.get(workspace._id);
      if (site) {
        // Their role on each page, for its card (#436): known at once for
        // a page they made, asked of Buildbase for the rest. Without an
        // answer the card says nothing about it rather than guess.
        const me =
          ownerMembership(user.id, workspace.createdBy) ??
          (await bb.workspace
            .permissions(workspace._id)
            .catch((): Membership => ({ role: '', isOwner: false })));
        return {
          ...withWorkspace(site, workspace),
          role: me.role ?? '',
          isOwner: me.isOwner === true,
          /** Whether they can change it, so its card says Edit or View. */
          canEdit: holds(me, SITE_EDIT),
          /**
           * Whether they may sell from it (an owner or admin), for which
           * agents' requests wait on them (#786).
           */
          canSell: allowed(me, 'sell'),
        };
      }
      await removePurgedWorkspace(db, workspace._id, (id) =>
        bbWrites.workspace.delete(id)
      );
      return undefined;
    })
  );
  return sites.filter((site) => site !== undefined);
});

/**
 * Removes, for good, a few sites deleted longer ago than they can be
 * brought back (#26), and agents' requests older than KEEP_REQUEST_DAYS.
 * Called now and then while creators use the app;
 * never stops the page that calls it.
 */
export async function purgeOldSites() {
  try {
    const env = await databases();
    await purgeDeletedSites(env, await fileBucket());
    await agentRequests(env.DB).purge();
    await aiStore(env.DB).purge();
  } catch (error) {
    console.error(
      JSON.stringify({
        message: 'Could not remove deleted sites',
        error: error instanceof Error ? error.message : 'unknown',
      })
    );
  }
}

/** The name of the person who made the workspace, from its member list. */
function ownerNameOf({ createdBy, users }: IWorkspace) {
  if (createdBy && typeof createdBy === 'object') return createdBy.name || null;
  const owner = (users ?? []).find(
    (user) => ((user as { id?: string }).id ?? user._id) === createdBy
  );
  return owner?.name || null;
}

/**
 * The site at /sites/<workspace id> and what the signed-in creator may do
 * there, asked of Buildbase once per request. To anyone who isn't a member
 * of its workspace, it's "not found", as if it didn't exist. A deleted
 * site (#26) only comes back with `deleted: true`, for its overview, which
 * offers to bring it back; anywhere else it goes to that overview.
 */
export async function getSite(workspaceId: string, deleted = false) {
  const found = await loadSite(workspaceId);
  if (found.site.status === 'deleted' && !deleted)
    redirect(`/sites/${workspaceId}`);
  return found;
}

/** getSite's one ask of Buildbase per request, deleted or not. */
const loadSite = cache(async (workspaceId: string) => {
  if (!/^[0-9a-f]{24}$/.test(workspaceId)) notFound();
  const user = await requireUser();
  const [workspace, me, db] = await Promise.all([
    retryBusy(() => bb.workspace.get(workspaceId)),
    retryBusy(() => bb.workspace.permissions(workspaceId)),
    database(),
  ]).catch((error: { status?: number }) => {
    if (error.status === 403 || error.status === 404) notFound();
    throw error;
  });
  if (!me.role) notFound();
  const site = await siteStore(db, { workspaceId }).current();
  if (!site) notFound();
  const memberNames = new Map(
    (workspace.users ?? []).map((one) => [
      (one as { id?: string }).id ?? one._id,
      one.name,
    ])
  );

  return {
    site: withWorkspace(site, workspace),
    role: me.role,
    /** The signed-in person's Buildbase user id, for who saved what. */
    userId: user.id,
    /**
     * Whether they are a guest (#1109), from Buildbase's profile: a guest
     * gives an email before buying (#1111).
     */
    guest: isGuest(user),
    /** Whether the signed-in person made the page (Buildbase's isOwner). */
    isOwner: me.isOwner === true,
    /**
     * Whether the site has been bought (#19), from Buildbase's answer for
     * this request: it can't go live until it has.
     */
    paid: isPaid(workspace),
    /** Whether it may go live with several pages (#6), from the same answer. */
    pagesOwned: hasPages(workspace),
    /**
     * Whether Buildbase answered about the page's entitlement at all. With
     * no answer, `paid` is false but not known, so the page isn't sold.
     */
    paidKnown: entitlementIsKnown(workspace.entitlement),
    /**
     * Whether the page holds the no-badge add-on (#8), from the same
     * answer: null when Buildbase didn't say (fail closed).
     */
    noBadge: ownsNoBadge(workspace.entitlement),
    /** The workspace's members' names, by Buildbase user id. */
    memberNames,
    /**
     * Who someone is, said to the signed-in person (#437): "you", a
     * teammate's name, or "a former teammate" for someone no longer on the
     * team (or no one known). For "Published by …" and "… changed this".
     */
    who: (userId: string | null | undefined) =>
      userId === user.id
        ? 'you'
        : (userId && memberNames.get(userId)) || 'a former teammate',
    /**
     * The owner's name, to say who to ask when something isn't theirs to
     * change (#436); null when Buildbase doesn't list it.
     */
    ownerName: ownerNameOf(workspace),
    /** A permission as Buildbase resolves it; admins hold every one. */
    can: (permission: string) => holds(me, permission),
    /** A need from permissions.ts: a permission, the owner or the team. */
    may: (need: Need) => meets(me, need),
    /** Whether they may take one of permissions.ts's actions, by its name. */
    allows: (action: Action) => allowed(me, action),
  };
});

/**
 * The page's policies (policyStore's `list`), read once per request: the
 * shell and the screen inside it both show whether something isn't live
 * yet. Only with a site getSite() answered.
 */
export const sitePolicies = cache(async (workspaceId: string, siteId: string) =>
  policyStore(await database(), { workspaceId }).list(siteId)
);

/**
 * The add-ons Buildbase offers the workspace now (#19), such as the page,
 * priced for the place the person is in, or in the currency the page already
 * paid in (place-currency.ts). Null when
 * Buildbase couldn't say, so nothing is shown for sale.
 */
export async function listAddOns(workspaceId: string) {
  try {
    return (await addOnsHere.list(workspaceId)).offers ?? [];
  } catch (error) {
    console.error('Buildbase did not list the add-ons', error);
    return null;
  }
}

/**
 * The add-on that switches `feature` on for this workspace (the page's
 * `site`, several pages' `pages` or a pack's `pack-<name>`), found by what
 * it grants; `paid` says whether the page is bought already. Null when
 * none is on sale or Buildbase couldn't say.
 */
export async function addOnFor(
  workspaceId: string,
  feature: string,
  how?: { paid: boolean }
) {
  const offers = await listAddOns(workspaceId);
  return offers ? addOnOffer(offers, feature, how) : null;
}

/** One page's access, as getSite answers it and siteAction hands it on. */
export type SiteAccess = Awaited<ReturnType<typeof getSite>>;

/**
 * Guards a server action on one page (#436): `siteAction('edit', { workspace,
 * refused }, run)` is the action, run with getSite's answer only for someone
 * who may take it (site-action.ts). A refusal also refreshes the screen, so
 * a role lowered while the page was open redraws it read-only (#437).
 */
export const siteAction = guardWith(getSite, {
  onRefused: () => {
    try {
      refresh();
    } catch {
      // In a route there is no screen to refresh, and Next.js throws: the
      // refusal itself is the answer.
    }
  },
  // Saves a minute per person (SAVE_LIMITER): a stuck script is refused.
  tooFast: (access) => savesUsedUp(access.userId),
  // What a guest gives an email for first (#1275, #1276): GUEST_RULES.
  needsEmail: emailFirst,
});
