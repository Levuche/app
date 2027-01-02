// The pages group and the deleting group (docs/AGENTS.md, "Ask or Allow"),
// through the same gate as the live page group (held.ts). Your pages
// (sites:manage): make a new page, change a page's address, turn the private
// preview link on or off, ask the Levuche team to look again at a paused
// page. Deleting (sites:delete): delete a page, which can be brought back
// for RESTORE_DAYS, and bring it back. The same rules as the dashboard's
// buttons: admins change the address, delete and bring back; admins and
// editors do the rest. Nothing here deletes for good.
import {
  isPreviewDays,
  PREVIEW_DAYS,
  type PreviewDays,
} from '../preview-link.ts';
import { McpToolError } from '@buildbase/sdk/mcp';
import {
  HOLD_DAYS,
  MAX_HELD_HANDLES,
  RESTORE_DAYS,
  siteStore,
  takenHandles,
} from '../db.ts';
import { handleProblem, siteAddress } from '../handle.ts';
import { appeal, MAX_NOTE, pauseNotice } from '../moderation.ts';
import {
  type DeleteStop,
  deleteStop,
  hasSold,
  soldPagesStay,
} from '../selling/sold.ts';
import { CREATOR_SELLING_WORDS } from '../selling-copy.ts';
import { appUrl } from '../site.ts';
import { starterBlocks } from '../starter.ts';
import { actorSite, flag, type HeldAction, heldTool } from './held.ts';
import { siteIdInput } from './tools.ts';
import { logWorkspaceRefusal } from '../workspace-refusal.ts';

const NAME_LENGTH = 60;

const address = (handle: string) => `https://${siteAddress(handle)}`;

/** A handle argument, checked against the handle rules, or the refusal. */
function handleOf(value: unknown) {
  if (typeof value !== 'string')
    throw new McpToolError('handle is text: the part before .levuche.page.', {
      code: 'invalid_arguments',
    });
  const handle = value.trim().toLowerCase();
  const problem = handleProblem(handle);
  if (problem) throw new McpToolError(problem, { code: 'invalid_arguments' });
  return handle;
}

/**
 * Whether the text is this page's address: as list_sites gives it
 * (https://maya.levuche.page), without https://, or only its handle.
 */
function isAddressOf(value: unknown, handle: string) {
  if (typeof value !== 'string') return false;
  const typed = value
    .trim()
    .toLowerCase()
    .replace(/^https:\/\//, '')
    .replace(/\/$/, '');
  return typed === handle || typed === siteAddress(handle);
}

const taken = (handle: string) =>
  new McpToolError(`${siteAddress(handle)} is taken. Try another.`, {
    code: 'conflict',
  });

const HANDLE_INPUT = {
  type: 'string',
  description:
    'The address, the part before .levuche.page: lowercase letters, digits and hyphens.',
  minLength: 1,
  maxLength: 63,
} as const;

/** The page's name argument, or the refusal. */
function nameOf(value: unknown) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name || name.length > NAME_LENGTH)
    throw new McpToolError(
      `name is the page's name, 1 to ${NAME_LENGTH} characters.`,
      { code: 'invalid_arguments' }
    );
  return name;
}

/** Buildbase's refusal to make a workspace, in the creator's words. */
function workspaceRefusal(error: unknown): McpToolError | null {
  const { status, code } = (error ?? {}) as { status?: number; code?: string };
  if (status === 409)
    return new McpToolError(
      code === 'BUSY'
        ? 'The last page is still being made. Try again in a moment.'
        : 'The creator already has a page with that name. Pick another.',
      { code: code === 'BUSY' ? 'not_now' : 'conflict' }
    );
  if (status === 402 || status === 403) {
    logWorkspaceRefusal('agent', error);
    return new McpToolError(
      'The creator has made as many pages as their account allows.',
      { code: 'forbidden' }
    );
  }
  return null;
}

export const createSite: HeldAction = {
  tool: 'create_site',
  group: 'manage',
  title: 'Make a new page',
  description:
    'Makes a whole new site with a name and a levuche.page address of its own. Visitors can’t see it until it is published.',
  details:
    'Starts with Levuche’s first sections. When it is done, the answer gives its site_id. add_page adds a page, such as Shop, to a site the creator already has, and copy_page copies one.',
  properties: {
    name: {
      type: 'string',
      description: `The page's name, up to ${NAME_LENGTH} characters, as the creator wants it shown.`,
      minLength: 1,
      maxLength: NAME_LENGTH,
    },
    handle: HANDLE_INPUT,
  },
  required: ['name', 'handle'],
  destructive: false,
  async prepare(_actor, env, input) {
    const name = nameOf(input.name);
    const handle = handleOf(input.handle);
    if ((await takenHandles(env.db, [handle])).has(handle)) throw taken(handle);
    return {
      workspaceId: null,
      args: { name, handle },
      summary: `Make a new page named “${name}” at ${address(handle)}. It isn’t published until you publish it.`,
      basis: { handle },
    };
  },
  async run(actor, env, args) {
    const name = nameOf(args.name);
    const handle = handleOf(args.handle);
    if (!actor.workspace.create || !actor.workspace.delete)
      throw new McpToolError('Levuche can’t make a page from here.', {
        code: 'not_now',
      });
    let workspaceId: string;
    try {
      workspaceId = (await actor.workspace.create({ name }))._id;
    } catch (error) {
      throw workspaceRefusal(error) ?? error;
    }
    const remove = actor.workspace.delete;
    const site = await siteStore(env.db, { workspaceId })
      .create(handle, starterBlocks(name))
      .catch(async (error: unknown) => {
        await remove(workspaceId);
        throw error;
      });
    if (!site) {
      // A workspace never stands without its site.
      await remove(workspaceId);
      throw taken(handle);
    }
    return {
      site_id: workspaceId,
      address: address(handle),
      editor: `${appUrl}/sites/${workspaceId}/edit`,
    };
  },
};

export const changeAddress: HeldAction = {
  tool: 'change_address',
  group: 'manage',
  title: 'Change a page’s address',
  description: `Changes the site’s levuche.page address. The old address brings visitors to the new one for ${HOLD_DAYS} days. After that, another person can take the old address. Only the site’s owner or an admin can do this.`,
  details: 'A page inside the site gets its address from update_page.',
  properties: { site_id: siteIdInput, handle: HANDLE_INPUT },
  required: ['site_id', 'handle'],
  destructive: true,
  async prepare(actor, env, input) {
    const handle = handleOf(input.handle);
    const { site, store } = await actorSite(actor, env.db, input.site_id, {
      allow: 'manage',
    });
    if (site.status === 'paused')
      throw new McpToolError(
        'This page’s address can’t change while it’s paused.',
        { code: 'not_now' }
      );
    if (site.handle === handle)
      throw new McpToolError(`The page is already at ${siteAddress(handle)}.`, {
        code: 'nothing_to_change',
      });
    const held = await store.heldHandles(site.id);
    const takingBack = held.some((one) => one.handle === handle);
    if (!takingBack && (await takenHandles(env.db, [handle])).has(handle))
      throw taken(handle);
    if (!takingBack && held.length >= MAX_HELD_HANDLES)
      throw new McpToolError(
        `The page already keeps ${MAX_HELD_HANDLES} old addresses. Try again once one of them is freed.`,
        { code: 'not_now' }
      );
    return {
      workspaceId: site.workspaceId,
      args: { site_id: site.workspaceId, handle },
      summary: `Move ${address(site.handle)} to ${address(handle)}. Every link to the old address sends visitors on for ${HOLD_DAYS} days, then anyone can take it.`,
      basis: { handle: site.handle },
    };
  },
  async run(actor, env, args) {
    const handle = handleOf(args.handle);
    const { site, store } = await actorSite(actor, env.db, args.site_id, {
      allow: 'manage',
    });
    const changed = await store.changeHandle(site.id, handle);
    if (changed === true)
      return {
        address: address(handle),
        old_address: address(site.handle),
        old_address_until_days: HOLD_DAYS,
      };
    if (changed === 'taken') throw taken(handle);
    throw new McpToolError(
      changed === 'same'
        ? `The page is already at ${siteAddress(handle)}.`
        : changed === 'too-many'
          ? `The page already keeps ${MAX_HELD_HANDLES} old addresses.`
          : 'The address can’t change now.',
      { code: changed === 'same' ? 'nothing_to_change' : 'not_now' }
    );
  },
};

export const setPreviewLink: HeldAction = {
  tool: 'set_preview_link',
  group: 'manage',
  title: 'Make or end the preview link',
  description:
    'Makes a link that shows the unfinished site for a day or a week, or ends that link. Anyone who has the link can open it. The creator finds it in Settings, and the AI app never sees it.',
  details:
    'Anyone with the link can open the draft until it ends, marked as a preview, where forms don’t send. A new link ends the one before. The creator finds and shares the link in Settings; it isn’t given to agents. A short address that lasts, for the live page, is made with create_short_link.',
  properties: {
    site_id: siteIdInput,
    on: {
      type: 'boolean',
      description: 'true to make a new link, false to end the link now.',
    },
    days: {
      type: 'integer',
      enum: [...PREVIEW_DAYS],
      description:
        'How long a new link works: 1 (a day, the default) or 7 (a week, for showing a client).',
    },
  },
  required: ['site_id', 'on'],
  destructive: true,
  async prepare(actor, env, input) {
    const on = flag(input.on, 'on');
    const days = previewDays(input.days);
    const { site, store } = await actorSite(actor, env.db, input.site_id, {
      allow: 'publish',
    });
    // A showcase (#565) is seen only at its share links, with its banner.
    if (on && site.showcaseFor)
      throw new McpToolError(
        'This page is a showcase the Levuche team made for a creator: it stays unpublished, with no preview link, until the creator claims it.',
        { code: 'not_now' }
      );
    const [link, old] = await Promise.all([
      store.previewLink(site.id),
      store.oldPreviewLink(site.id),
    ]);
    const now = Boolean(link || old);
    if (!on && !now)
      throw new McpToolError('No preview link is working now.', {
        code: 'nothing_to_change',
      });
    const how = days === 7 ? 'a week' : 'a day';
    return {
      workspaceId: site.workspaceId,
      args: { site_id: site.workspaceId, on, days },
      summary: on
        ? link
          ? `Make a new preview link for the draft of ${address(site.handle)}, working for ${how}. The link you have now stops working.`
          : `Make a preview link for the draft of ${address(site.handle)}, working for ${how}. Anyone you give the link to can see the draft until then.`
        : `End the preview link for ${address(site.handle)} now. The link stops working.`,
      basis: { preview_on: now },
    };
  },
  async run(actor, env, args) {
    const on = flag(args.on, 'on');
    const { site, store } = await actorSite(actor, env.db, args.site_id, {
      allow: 'publish',
    });
    if (!on) {
      await store.endPreviewLink(site.id);
      return {
        preview_on: false,
        settings: `${appUrl}/sites/${site.workspaceId}/settings?open=private`,
      };
    }
    const link = await store.makePreviewLink(site.id, {
      days: previewDays(args.days),
      by: actor.userId,
    });
    return {
      preview_on: Boolean(link),
      ends_at: link?.endsAt ?? null,
      settings: `${appUrl}/sites/${site.workspaceId}/settings?open=private`,
    };
  },
};

/** A preview link's length from an agent's input: 1 unless 7 was asked. */
function previewDays(value: unknown): PreviewDays {
  if (value === undefined || value === null) return 1;
  if (!isPreviewDays(value))
    throw new McpToolError('days is 1 (a day) or 7 (a week).', {
      code: 'invalid_arguments',
    });
  return Number(value) as PreviewDays;
}

/** The note argument for a look-again request, or the refusal. */
function noteOf(value: unknown) {
  const note = typeof value === 'string' ? value.trim() : '';
  if (!note || note.length > MAX_NOTE)
    throw new McpToolError(
      `note says why the page should be looked at again, 1 to ${MAX_NOTE} characters.`,
      { code: 'invalid_arguments' }
    );
  return note;
}

export const askToLookAgain: HeldAction = {
  tool: 'ask_to_look_again',
  group: 'manage',
  title: 'Ask the Levuche team to look again at a paused page',
  description:
    'Asks the Levuche team to check a page again, after they closed it because someone reported it.',
  details: 'Once for each pause.',
  properties: {
    site_id: siteIdInput,
    note: {
      type: 'string',
      description: `In the creator's words, why the page should be live again, up to ${MAX_NOTE} characters.`,
      minLength: 1,
      maxLength: MAX_NOTE,
    },
  },
  required: ['site_id', 'note'],
  destructive: false,
  async prepare(actor, env, input) {
    const note = noteOf(input.note);
    const { site } = await actorSite(actor, env.db, input.site_id, {
      allow: 'edit',
    });
    const notice = await pauseNotice(env.db, site.workspaceId, site.id);
    if (!notice)
      throw new McpToolError('The page isn’t paused.', {
        code: 'nothing_to_change',
      });
    if (notice.appealedAt)
      throw new McpToolError(
        'The Levuche team was already asked to look again at this pause.',
        { code: 'nothing_to_change' }
      );
    return {
      workspaceId: site.workspaceId,
      args: { site_id: site.workspaceId, note },
      summary: `Ask the Levuche team to look again at ${address(site.handle)}, which they paused, with this note: “${note}”`,
      basis: { status: site.status },
    };
  },
  async run(actor, env, args) {
    const note = noteOf(args.note);
    const { site } = await actorSite(actor, env.db, args.site_id, {
      allow: 'edit',
    });
    const sent = await appeal(env.db, {
      workspaceId: site.workspaceId,
      siteId: site.id,
      note,
      actor: actor.userId,
    });
    if (!sent)
      throw new McpToolError('The page isn’t waiting to be looked at again.', {
        code: 'nothing_to_change',
      });
    return { asked: true };
  },
};

/** The refusal of a page that sold, or may have, in the dashboard's words. */
function keptBecause(why: DeleteStop) {
  const words = CREATOR_SELLING_WORDS.deletePage;
  if (why === 'busy')
    return new McpToolError(`${words.busy} ${words.tryAgain}.`, {
      code: 'not_now',
    });
  return new McpToolError(
    why === 'sold'
      ? `${words.sold} ${words.soldNext} levuche.com/contact.`
      : `${words.justSold} ${words.justSoldNext} levuche.com/contact.`,
    { code: 'not_allowed' }
  );
}

export const deleteSite: HeldAction = {
  tool: 'delete_site',
  group: 'delete',
  title: 'Delete a page',
  description: `Deletes a whole site, with every page on it. The creator can bring it back for ${RESTORE_DAYS} days. After that it is gone for good. Only the site’s owner can do this.`,
  details:
    'Visitors see that it was removed. restore_site brings it back as it was. confirm_address must be the page’s address, as a check that it’s the right page. remove_page takes one page off a site instead.',
  properties: {
    site_id: siteIdInput,
    confirm_address: {
      type: 'string',
      description:
        'The page’s address as list_sites gives it, or only the part before .levuche.page.',
    },
  },
  required: ['site_id', 'confirm_address'],
  destructive: true,
  async prepare(actor, env, input) {
    const { site } = await actorSite(actor, env.db, input.site_id, {
      allow: 'delete',
    });
    if (!isAddressOf(input.confirm_address, site.handle))
      throw new McpToolError(
        'confirm_address isn’t this page’s address. Check list_sites.',
        { code: 'invalid_arguments' }
      );
    if (hasSold(site)) throw keptBecause('sold');
    return {
      workspaceId: site.workspaceId,
      args: { site_id: site.workspaceId, confirm_address: site.handle },
      summary: `Delete ${address(site.handle)}. Visitors see that it was removed. You can bring it back as it was for ${RESTORE_DAYS} days, then it’s removed for good.`,
      basis: { handle: site.handle, status: site.status },
    };
  },
  async run(actor, env, args) {
    const { site, store } = await actorSite(actor, env.db, args.site_id, {
      allow: 'delete',
    });
    if (args.confirm_address !== site.handle)
      throw new McpToolError('The page’s address changed.', {
        code: 'not_now',
      });
    const why = await deleteStop(env.db, site, actor.stopUnsold);
    if (why) throw keptBecause(why);
    // An order that came since then keeps it too: another try says why.
    if (!(await store.deleteSite(site.id, { unlessSold: soldPagesStay() })))
      throw new McpToolError('The page wasn’t deleted. Try again.', {
        code: 'not_now',
      });
    return { deleted: true, restore_days: RESTORE_DAYS };
  },
};

export const restoreSite: HeldAction = {
  tool: 'restore_site',
  group: 'delete',
  title: 'Bring a deleted page back',
  description: `Brings back a whole site that was deleted in the last ${RESTORE_DAYS} days, as it was. If visitors could see it before, they can again. Only the site’s owner can do this.`,
  details:
    'A page taken off a site’s draft comes back with put_back_page, and one taken offline with set_offline.',
  properties: { site_id: siteIdInput },
  required: ['site_id'],
  destructive: false,
  async prepare(actor, env, input) {
    const { site } = await actorSite(actor, env.db, input.site_id, {
      allow: 'delete',
      allowDeleted: true,
    });
    if (site.status !== 'deleted')
      throw new McpToolError('The page isn’t deleted.', {
        code: 'nothing_to_change',
      });
    const since = Date.now() - RESTORE_DAYS * 86_400_000;
    if (!site.deletedAt || Date.parse(site.deletedAt) <= since)
      throw new McpToolError(
        `The page was deleted more than ${RESTORE_DAYS} days ago, so it can’t come back.`,
        { code: 'not_now' }
      );
    return {
      workspaceId: site.workspaceId,
      args: { site_id: site.workspaceId },
      summary: `Bring ${address(site.handle)} back as it was when it was deleted.`,
      basis: { status: site.status, handle: site.handle },
    };
  },
  async run(actor, env, args) {
    const { site, store } = await actorSite(actor, env.db, args.site_id, {
      allow: 'delete',
      allowDeleted: true,
    });
    if (!(await store.restoreSite(site.id)))
      throw new McpToolError('The page can’t come back now.', {
        code: 'not_now',
      });
    return { restored: true, address: address(site.handle) };
  },
};

export const manageActions = [
  createSite,
  changeAddress,
  setPreviewLink,
  askToLookAgain,
];
export const deleteActions = [deleteSite, restoreSite];

export const manageTools = manageActions.map(heldTool);
export const deleteTools = deleteActions.map(heldTool);
