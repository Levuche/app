// The live page group (docs/AGENTS.md, "Ask or Allow", permission
// sites:live): publish the draft, make another version the live one, take
// the page offline or back, and hide it from search. The same rules as the
// dashboard's buttons (publish/actions.ts, actions.ts): admins and editors
// publish, roll back and hide; only admins take a page offline; nothing goes
// live on a page that hasn't been bought (#19).
import { McpToolError } from '@buildbase/sdk/mcp';
import { hasDraftChanges } from '../db.ts';
import { keptFiles, sweepFiles } from '../files.ts';
import { mustBuyFor } from '../billing.ts';
import { siteAddress } from '../handle.ts';
import { policiesChanged, policyStore } from '../policy-store.ts';
import { draftFiles, publishProblems } from '../publish.ts';
import { CREATOR_SELLING_WORDS } from '../selling-copy.ts';
import { needsSellingCheck } from '../selling/gates.ts';
import { sellingRecords } from '../selling/records.ts';
import { appUrl } from '../site.ts';
import {
  keepOutsidePictures,
  picturesLeftOut,
  withKeptPictures,
} from '../kept-pictures.ts';
import { videoCovers } from '../video-covers.ts';
import type { Actor } from '../ops/access.ts';
import {
  type ActionEnv,
  actorSite,
  flag,
  type HeldAction,
  heldTool,
} from './held.ts';
import { siteIdInput } from './tools.ts';
import { KEPT_VERSIONS } from '../versions-kept.ts';

const NOTE_LENGTH = 200;

const needsBuying = () =>
  new McpToolError(
    `This page hasn't been bought yet, so it can't go live. The creator can buy it on the Publish screen in Levuche.`,
    { code: 'needs_buying' }
  );

const needsPages = () =>
  new McpToolError(
    'This site has several pages, which takes buying them once before they can go live. The creator can buy them on the Publish screen in Levuche.',
    { code: 'needs_buying' }
  );

const address = (handle: string) => `https://${siteAddress(handle)}`;

/**
 * Refuses when any of these published versions puts something on sale
 * (its pinned Put on sale presses, version_sales): publishing over it or
 * going back to or from it changes what buyers can buy, and only the
 * creator does that (#193, levuche-selling D10).
 */
async function refuseSellingVersions(
  env: ActionEnv,
  site: { id: string; workspaceId: string },
  versions: readonly (number | null)[]
) {
  const records = sellingRecords(env.db, site.workspaceId);
  for (const version of versions)
    if (
      version !== null &&
      (await records.pinnedSales(site.id, version)).length > 0
    )
      throw new McpToolError(CREATOR_SELLING_WORDS.agent.liveSells, {
        code: 'selling_needs_creator',
        details: { publish_url: publishScreen(site.workspaceId) },
      });
}

/** The site, checked for a publish: editable, bought, publishable, fixed. */
async function publishable(actor: Actor, env: ActionEnv, siteId: unknown) {
  const access = await actorSite(actor, env.db, siteId, { allow: 'publish' });
  const { site, store } = access;
  if (site.status === 'paused')
    throw new McpToolError(
      'The Levuche team paused this page after a report, so it can’t be published. The creator can ask them to look again in Levuche.',
      { code: 'not_now' }
    );
  // A showcase (#565) is never public before it's claimed.
  if (site.showcaseFor)
    throw new McpToolError(
      'This page is a showcase the Levuche team made for a creator: it stays unpublished, with no preview link, until the creator claims it.',
      { code: 'not_now' }
    );
  if (!access.paid) throw needsBuying();
  const draft = await store.draft(site.id);
  if (!draft)
    throw new McpToolError('This page has no draft to publish.', {
      code: 'not_now',
    });
  if (mustBuyFor(access, draft.pages.length)) throw needsPages();
  // A page that sells, or has sections from a pack, is published by a
  // person on the Publish screen, after the selling checks (#192): never by
  // an agent, even with the creator's Confirm (levuche-selling, D10).
  if (needsSellingCheck(draft))
    throw new McpToolError(CREATOR_SELLING_WORDS.publish.agentRefused, {
      code: 'selling_needs_creator',
      details: { publish_url: publishScreen(site.workspaceId) },
    });
  // Nor over a live version that sells: publishing would take it off sale.
  await refuseSellingVersions(env, site, [site.liveVersion]);
  const fixes = publishProblems(
    draft,
    await keptFiles(env.db, site.id, draftFiles(draft))
  );
  if (fixes.length)
    throw new McpToolError(
      `The draft needs a fix before it can go live: ${fixes
        .map(
          (fix) =>
            `${fix.label}${fix.page && fix.blockId ? ` on ${fix.page.title}` : ''}: ${fix.problems.join(' ')}`
        )
        .join(' ')}`,
      {
        code: 'needs_fix',
        details: {
          fixes: fixes.map((fix) => ({
            section_id: fix.blockId,
            label: fix.label,
            ...(fix.page ? { page: fix.page.title } : {}),
            problems: fix.problems,
          })),
        },
      }
    );
  const policies = await policyStore(env.db, {
    workspaceId: site.workspaceId,
  }).list(site.id);
  if (!hasDraftChanges(site) && !policiesChanged(policies))
    throw new McpToolError(
      'The draft is the same as the live page, so there is nothing to publish.',
      { code: 'nothing_to_publish' }
    );
  return { ...access, draft };
}

const noteOf = (value: unknown) => {
  // null is what a request keeps for "no note", read again on Confirm.
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.length > NOTE_LENGTH)
    throw new McpToolError(`note is text of up to ${NOTE_LENGTH} characters.`, {
      code: 'invalid_arguments',
    });
  return value.trim() || null;
};

export const publishDraft: HeldAction = {
  tool: 'publish_draft',
  group: 'live',
  title: 'Publish the page',
  description:
    'Publishes the site, so visitors see the newest changes. A site that sells can only be published by the creator, in Levuche.',
  details:
    'Makes the draft the live page’s next version. Fails with a list of problems if the draft does not pass the Publish checks. The page has to be bought already, and a page that sells is published only by the creator, in Levuche. publish_site checks the draft and publishes nothing; publish_policy publishes one policy alone.',
  properties: {
    site_id: siteIdInput,
    note: {
      type: 'string',
      description: `A short note for the creator's list of versions, up to ${NOTE_LENGTH} characters.`,
      maxLength: NOTE_LENGTH,
    },
  },
  required: ['site_id'],
  destructive: true,
  // Pictures and video covers on other sites are copied in as it runs.
  openWorld: true,
  async prepare(actor, env, input) {
    const note = noteOf(input.note);
    const { site } = await publishable(actor, env, input.site_id);
    return {
      workspaceId: site.workspaceId,
      args: { site_id: site.workspaceId, note },
      summary: `Publish the draft of ${address(site.handle)} as its next version, so visitors see it.`,
      basis: {
        draft_changed_at: site.draftChangedAt,
        live_version: site.liveVersion,
        handle: site.handle,
      },
    };
  },
  async run(actor, env, args) {
    const { site, store, draft } = await publishable(actor, env, args.site_id);
    const note =
      typeof args.note === 'string' && args.note
        ? `${args.note} (by an AI assistant)`
        : 'Published by an AI assistant';
    // YouTube's covers, copied so the live page loads nothing from Google.
    const covers = env.files
      ? await videoCovers(env.db, env.files, {
          siteId: site.id,
          by: actor.userId,
          snapshot: draft,
        })
      : {};
    // Pictures from other sites, copied so the live page loads them from
    // here; one that can't be copied is left out, and the answer says so.
    const pictures = env.files
      ? await keepOutsidePictures(env.db, env.files, {
          siteId: site.id,
          by: actor.userId,
          snapshot: draft,
        })
      : undefined;
    const number = await store.publish(
      site.id,
      actor.userId,
      note,
      undefined,
      [],
      covers,
      pictures && ((snapshot) => withKeptPictures(snapshot, pictures.kept))
    );
    if (!number)
      throw new McpToolError('The page couldn’t be published. Try again.', {
        code: 'not_now',
      });
    if (env.files) await sweepFiles(env.db, env.files, site.id);
    return {
      live_version: number,
      address: address(site.handle),
      ...(pictures?.missed
        ? {
            pictures_left_out: pictures.missed,
            left_out_of: picturesLeftOut(
              withKeptPictures(draft, pictures.kept)
            ).map((left) => ({
              section_id: left.blockId,
              label: left.label,
              ...(left.page ? { page: left.page.title } : {}),
            })),
            note: 'Pictures from other sites are copied into the page when it’s published. These couldn’t be copied, so the live page leaves them out: upload them instead.',
          }
        : {}),
    };
  },
};

/** The version number argument, or the refusal. */
function versionNumber(value: unknown) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1)
    throw new McpToolError('number is a version number, from list_versions.', {
      code: 'invalid_arguments',
    });
  return value;
}

async function rollbackable(
  actor: Actor,
  env: ActionEnv,
  input: Record<string, unknown>
) {
  const number = versionNumber(input.number);
  const access = await actorSite(actor, env.db, input.site_id, {
    allow: 'publish',
  });
  const { site, store } = access;
  if (!access.paid) throw needsBuying();
  if (site.status !== 'live' && site.status !== 'offline')
    throw new McpToolError(
      'Only a published page can go back to another version.',
      { code: 'not_now' }
    );
  if (site.liveVersion === number)
    throw new McpToolError(`Version ${number} is already the live one.`, {
      code: 'nothing_to_change',
    });
  const version = (await store.versions(site.id)).find(
    (v) => v.number === number
  );
  if (!version)
    throw new McpToolError(
      'No version with that number. Call list_versions for them.',
      { code: 'not_found' }
    );
  if (!version.canGoBack)
    throw new McpToolError(
      `Version ${number} is too old to go back to: only the last ${KEPT_VERSIONS} versions and the live one keep their pictures. Call list_versions for the ones with can_go_back.`,
      { code: 'not_now' }
    );
  const older = await store.versionSnapshot(site.id, number);
  if (older && mustBuyFor(access, older.pages.length)) throw needsPages();
  await refuseSellingVersions(env, site, [site.liveVersion, number]);
  return { access, number };
}

export const rollbackVersion: HeldAction = {
  tool: 'rollback_version',
  group: 'live',
  title: 'Make another version the live one',
  description:
    'Shows visitors an earlier version of the site again, for example after a mistake. Unfinished changes are kept, and stay hidden.',
  details: `Makes an earlier (or later) published version the live one; the draft stays as it is. Only the last ${KEPT_VERSIONS} versions and the live one can go live again, the ones list_versions marks can_go_back.`,
  properties: {
    site_id: siteIdInput,
    number: {
      type: 'integer',
      minimum: 1,
      description: 'The version to make live, from list_versions.',
    },
  },
  required: ['site_id', 'number'],
  destructive: true,
  async prepare(actor, env, input) {
    const { access, number } = await rollbackable(actor, env, input);
    const { site } = access;
    return {
      workspaceId: site.workspaceId,
      args: { site_id: site.workspaceId, number },
      summary: `Make version ${number} the live version of ${address(site.handle)}, in place of version ${site.liveVersion}. The draft stays as it is.`,
      basis: { live_version: site.liveVersion, handle: site.handle },
    };
  },
  async run(actor, env, args) {
    const { access, number } = await rollbackable(actor, env, args);
    if (!(await access.store.rollback(access.site.id, number)))
      throw new McpToolError('The live version didn’t change. Try again.', {
        code: 'not_now',
      });
    return { live_version: number, address: address(access.site.handle) };
  },
};

async function offlineable(
  actor: Actor,
  env: ActionEnv,
  input: Record<string, unknown>
) {
  const offline = flag(input.offline, 'offline');
  const access = await actorSite(actor, env.db, input.site_id, {
    allow: 'manage',
  });
  const { site } = access;
  if (offline && site.status !== 'live')
    throw new McpToolError(
      site.status === 'offline'
        ? 'The page is already offline.'
        : 'Only a live page can be taken offline.',
      { code: 'nothing_to_change' }
    );
  if (!offline && site.status !== 'offline')
    throw new McpToolError('The page isn’t offline.', {
      code: 'nothing_to_change',
    });
  // Back online is going live again, which needs the page bought (#19).
  if (!offline && !access.paid) throw needsBuying();
  // With as many pages as the version that comes back has (#6).
  if (!offline && mustBuyFor(access, await access.store.livePageCount(site.id)))
    throw needsPages();
  return { access, offline };
}

export const setOffline: HeldAction = {
  tool: 'set_offline',
  group: 'live',
  title: 'Take the page offline, or back online',
  description:
    'Closes the whole site to visitors, or opens it again. It stays closed until someone opens it. Only the site’s owner or an admin can do this.',
  details:
    'Offline, visitors see that it’s offline; back online, it has the version it had. set_hidden_from_search leaves it open and only keeps it out of search, and delete_site removes it.',
  properties: {
    site_id: siteIdInput,
    offline: {
      type: 'boolean',
      description: 'true to take it offline, false to put it back online.',
    },
  },
  required: ['site_id', 'offline'],
  destructive: true,
  async prepare(actor, env, input) {
    const { access, offline } = await offlineable(actor, env, input);
    const { site } = access;
    return {
      workspaceId: site.workspaceId,
      args: { site_id: site.workspaceId, offline },
      summary: offline
        ? `Take ${address(site.handle)} offline. Visitors see that it’s offline until you put it back.`
        : `Put ${address(site.handle)} back online, with version ${site.liveVersion}.`,
      basis: { status: site.status, handle: site.handle },
    };
  },
  async run(actor, env, args) {
    const { access, offline } = await offlineable(actor, env, args);
    if (!(await access.store.setOffline(access.site.id, offline)))
      throw new McpToolError('The page didn’t change. Try again.', {
        code: 'not_now',
      });
    return { offline, address: address(access.site.handle) };
  },
};

export const setHiddenFromSearch: HeldAction = {
  tool: 'set_hidden_from_search',
  group: 'live',
  title: 'Hide the page from search engines',
  description:
    'Asks Google and other search engines not to show the page, or to show it again. Anyone with the link can still open it.',
  details:
    'Applies to the live page, with no publish. set_offline closes the page to visitors, and set_sharing changes the words search shows.',
  properties: {
    site_id: siteIdInput,
    hidden: {
      type: 'boolean',
      description: 'true to hide it from search, false to let search list it.',
    },
  },
  required: ['site_id', 'hidden'],
  destructive: true,
  async prepare(actor, env, input) {
    const hidden = flag(input.hidden, 'hidden');
    const { site } = await actorSite(actor, env.db, input.site_id, {
      allow: 'edit',
    });
    if (site.hideFromSearch === hidden)
      throw new McpToolError(
        hidden
          ? 'The page is already hidden from search.'
          : 'Search engines can already list the page.',
        { code: 'nothing_to_change' }
      );
    return {
      workspaceId: site.workspaceId,
      args: { site_id: site.workspaceId, hidden },
      summary: hidden
        ? `Ask search engines not to list ${address(site.handle)}.`
        : `Let search engines list ${address(site.handle)} again.`,
      basis: { hidden: site.hideFromSearch, handle: site.handle },
    };
  },
  async run(actor, env, args) {
    const hidden = flag(args.hidden, 'hidden');
    const { site, store } = await actorSite(actor, env.db, args.site_id, {
      allow: 'edit',
    });
    if (!(await store.setHiddenFromSearch(site.id, hidden)))
      throw new McpToolError('That didn’t change. Try again.', {
        code: 'not_now',
      });
    return { hidden, address: address(site.handle) };
  },
};

export const liveActions = [
  publishDraft,
  rollbackVersion,
  setOffline,
  setHiddenFromSearch,
];

export const liveTools = liveActions.map(heldTool);

/** The publish screen, for the creator to look over the draft. */
export const publishScreen = (workspaceId: string) =>
  `${appUrl}/sites/${workspaceId}/publish`;
