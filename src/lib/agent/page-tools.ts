// A site's pages for AI agents (#1499, docs/AGENTS.md): what the strip of
// pages above the editor does (page-actions.ts), as tools. Adding, copying,
// naming, showing, moving, removing and putting back a page of the draft,
// through the same store (page-store.ts) and the same rules (site-pages.ts).
// Nothing here changes the live site: that waits for Publish, and each
// change is on the Publish screen as made by an agent.
import {
  defineMcpTool,
  McpToolError,
  type McpToolContext,
} from '@buildbase/sdk/mcp';
import { mustBuyFor, PAGES_FEATURE } from '../billing.ts';
import type { AgentChange, Page } from '../db.ts';
import { siteAddress } from '../handle.ts';
import { pageStore } from '../page-store.ts';
import {
  cleanShareText,
  MAX_SHARE_DESCRIPTION,
  MAX_SHARE_TITLE,
} from '../sharing.ts';
import {
  freePagePath,
  isPageKind,
  MAX_PAGE_TITLE,
  MAX_PAGES,
  ORDER_OF_PAGES,
  PAGE_KINDS,
  PAGE_TAKEN,
  pagePathError,
  PAGES_FULL,
  PAGES_NOT_YET,
  pageStart,
  pageState,
  pageTitle,
  pageTitleError,
  sitePagesOn,
} from '../site-pages.ts';
import {
  agentActor,
  type AgentContext,
  findPage,
  inputOf,
  openDraft,
  openSite,
  pathInput,
  SCOPES,
  siteIdInput,
} from './tools.ts';
import { describeTool } from './tool-words.ts';

type Ctx = McpToolContext<AgentContext>;
type Site = Awaited<ReturnType<typeof openSite>>;

/** Tries at a free address while other pages are being added. */
const TRIES = 5;

/** What several pages mean for going live, for the creator to hear first. */
export const PAGES_COST =
  'Building several pages is free. Going live with more than one takes buying them once: the creator sees the price and pays on the Publish screen in Levuche. Tell them before they get there.';

const refuse = (message: string, code: string): never => {
  throw new McpToolError(message, { code });
};

const storeOf = (ctx: Ctx, site: Site) =>
  pageStore(ctx.custom.db, { workspaceId: site.site.workspaceId });

/** Notes a change to the pages for the Publish screen, as this agent's. */
async function notePage(
  ctx: Ctx,
  site: Site,
  pageId: string,
  action: AgentChange['action']
) {
  const actor = agentActor(ctx);
  await site.store.recordAgentChange(site.site.id, {
    pageId,
    blockId: null,
    blockType: action === 'reordered' ? ORDER_OF_PAGES : null,
    action,
    clientId: actor.clientId ?? 'unknown',
    userId: actor.userId,
  });
}

/** The site's pages in the menu's order, removed ones after, as they are now. */
async function pagesNow(ctx: Ctx, site: Site) {
  const [pages, livePages] = await Promise.all([
    site.store.pages(site.site.id),
    storeOf(ctx, site).live(site.site.id),
  ]);
  const live = new Set(livePages.map((page) => page.id));
  const address = `https://${siteAddress(site.site.handle)}`;
  const out = (page: Page, position?: number) => ({
    page_id: page.id,
    name: page.title,
    // A removed page's address may be another's by now.
    ...(page.removed
      ? {}
      : {
          path: page.path,
          address: page.path ? `${address}/${page.path}` : address,
          position,
        }),
    is_home: page.isHome,
    in_menu: !page.hidden && !page.removed,
    // Home's are in get_design, with the rest of its sharing look.
    ...(page.isHome
      ? {}
      : {
          share_title: page.shareTitle,
          share_description: page.shareDescription,
        }),
    state: pageState({ ...page, live: live.has(page.id) }),
  });
  const kept = pages.filter((page) => !page.removed);
  return {
    kept,
    answer: {
      site_id: site.site.workspaceId,
      pages: kept.map(out),
      removed_pages: pages
        .filter((page) => page.removed)
        .map((page) => out(page)),
      ...(mustBuyFor(site, kept.length) === PAGES_FEATURE
        ? { going_live: PAGES_COST }
        : {}),
    },
  };
}

/** What a change answers: the page it made or changed, and all of them. */
async function changedPage(
  ctx: Ctx,
  site: Site,
  pageId: string,
  next?: string
) {
  const { answer } = await pagesNow(ctx, site);
  const page = [...answer.pages, ...answer.removed_pages].find(
    (one) => one.page_id === pageId
  );
  return { ...answer, page, ...(next ? { next } : {}) };
}

const mustBeOffered = () => {
  if (!sitePagesOn(process.env)) refuse(PAGES_NOT_YET, 'not_now');
};

/** What the store said to adding or copying a page, as its id or an error. */
function madeId(made: { id: string } | 'full' | 'taken' | null): string {
  if (made === 'full') return refuse(PAGES_FULL, 'conflict');
  if (made === 'taken') return refuse(PAGE_TAKEN, 'conflict');
  if (!made)
    return refuse('That page is gone. Call list_pages again.', 'not_found');
  return made.id;
}

function nameOf(value: unknown): string {
  const name = pageTitle(value);
  const problem = pageTitleError(name);
  return problem ? refuse(problem, 'invalid_arguments') : name;
}

/** Words for search and sharing as sent: undefined leaves them, null clears. */
function shareWords(value: unknown, name: string, most: number) {
  if (value === undefined || value === null) return value;
  if (typeof value !== 'string' || value.trim().length > most)
    return refuse(
      `${name} is up to ${most} characters, or null.`,
      'invalid_arguments'
    );
  return cleanShareText(value, most);
}

function yesOrNo(value: unknown, name: string): boolean | undefined {
  if (value === undefined || typeof value === 'boolean') return value;
  return refuse(`${name} is true or false.`, 'invalid_arguments');
}

const nameInput = {
  type: 'string',
  maxLength: MAX_PAGE_TITLE,
  description: `The page’s name, as the menu shows it. At most ${MAX_PAGE_TITLE} characters.`,
} as const;

const inMenuInput = {
  type: 'boolean',
  description:
    'Whether visitors see it in the site’s menu. Out of the menu, a published page still opens at its address.',
} as const;

const CHANGES = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} as const;

export const listPages = defineMcpTool<never, AgentContext>({
  name: 'list_pages',
  title: 'List a site’s pages',
  description: describeTool(
    'Shows the pages inside one site, such as Home, Shop and About, in the order of its menu.',
    'reads',
    `each has page_id, name, path (what get_page, add_section and the other tools take), address, place, whether it is in the menu and whether visitors can open it now. Also the removed ones, which put_back_page brings back until the next publish. A site holds up to ${MAX_PAGES} pages; can_add says whether add_page and copy_page can make another. What is on a page is in get_page, and the sites themselves are in list_sites.`
  ),
  inputSchema: {
    type: 'object',
    properties: { site_id: siteIdInput },
    required: ['site_id'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  requiredScopes: [SCOPES.read],
  async execute(input, ctx) {
    const { site_id } = inputOf(input, ['site_id']);
    const site = await openSite(ctx, site_id);
    const { kept, answer } = await pagesNow(ctx, site);
    return {
      ...answer,
      most_pages: MAX_PAGES,
      can_add: sitePagesOn(process.env) && kept.length < MAX_PAGES,
    };
  },
});

export const addPage = defineMcpTool<never, AgentContext>({
  name: 'add_page',
  title: 'Add a page to a site',
  description: describeTool(
    'Adds a new page, such as Shop or About, to a site the creator already has.',
    'draft',
    `goes after the site’s other pages and opens with a heading of its name (an About page with a contact form too). The answer gives its path, which add_section takes. Out of the menu unless in_menu is true. A site holds up to ${MAX_PAGES} pages, and the design and footer are the site’s, the same on each. Going live with several pages costs more than one. create_site makes a site of its own instead, and copy_page starts from a page the site has.`
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      name: nameInput,
      path: {
        type: 'string',
        description:
          'Its address after the site’s, as "shop": small letters, numbers and dashes. "shop/cakes" puts it inside the page at shop, which has to be there and not inside another itself. Left out, it is made from the name.',
      },
      kind: {
        type: 'string',
        enum: PAGE_KINDS.map((kind) => kind.id),
        description: `What it starts as: ${PAGE_KINDS.map((kind) => `${kind.id} (${kind.hint})`).join(', ')}. Left out, other.`,
      },
      in_menu: inMenuInput,
    },
    required: ['site_id', 'name'],
    additionalProperties: false,
  },
  annotations: CHANGES,
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const args = inputOf(input, ['site_id', 'name', 'path', 'kind', 'in_menu']);
    const site = await openDraft(ctx, args.site_id);
    mustBeOffered();
    const title = nameOf(args.name);
    const kind = args.kind ?? 'other';
    if (!isPageKind(kind))
      return refuse(
        `kind is one of ${PAGE_KINDS.map((one) => one.id).join(', ')}.`,
        'invalid_arguments'
      );
    const inMenu = yesOrNo(args.in_menu, 'in_menu') ?? false;
    const store = storeOf(ctx, site);
    const siteId = site.site.id;
    const asked =
      args.path === undefined
        ? null
        : String(args.path).replace(/^\/|\/$/g, '');
    if (asked !== null) {
      const problem = pagePathError(asked, await store.taken(siteId));
      if (problem) refuse(problem, 'invalid_arguments');
    }
    let made: Awaited<ReturnType<typeof store.add>> = 'taken';
    let path = '';
    for (let tries = 0; made === 'taken' && tries < TRIES; tries++) {
      path = asked ?? freePagePath(title, await store.taken(siteId));
      made = await store.add(siteId, { title, path }, pageStart(kind, title));
      if (asked !== null) break;
    }
    const id = madeId(made);
    if (inMenu)
      await store.save(
        id,
        { title, path, hidden: false },
        { title, path, hidden: true }
      );
    await notePage(ctx, site, id, 'added');
    return changedPage(
      ctx,
      site,
      id,
      `Fill it with add_section and path '${path}'. ${
        inMenu
          ? 'It is in the menu once the creator publishes.'
          : 'It is out of the menu until update_page sends in_menu true.'
      }`
    );
  },
});

export const copyPage = defineMcpTool<never, AgentContext>({
  name: 'copy_page',
  title: 'Copy a page of a site',
  description: describeTool(
    'Makes a copy of one page, with everything on it, to change into something new.',
    'draft',
    'the copy goes right after the page it copies, with its sections where they were placed, under a free name and address (the answer gives them), out of the menu. A section that sells comes without its product. update_page changes its name and address and puts it in the menu; add_page makes a new page instead. Going live with several pages costs more than one.'
  ),
  inputSchema: {
    type: 'object',
    properties: { site_id: siteIdInput, path: pathInput },
    required: ['site_id'],
    additionalProperties: false,
  },
  annotations: CHANGES,
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const { site_id, path } = inputOf(input, ['site_id', 'path']);
    const site = await openDraft(ctx, site_id);
    mustBeOffered();
    const from = await findPage(site, path);
    const store = storeOf(ctx, site);
    let made = await store.copy(from.id);
    for (let tries = 1; made === 'taken' && tries < TRIES; tries++)
      made = await store.copy(from.id);
    const id = madeId(made);
    await notePage(ctx, site, id, 'added');
    return changedPage(
      ctx,
      site,
      id,
      'Rename it and show it in the menu with update_page.'
    );
  },
});

export const updatePage = defineMcpTool<never, AgentContext>({
  name: 'update_page',
  title: 'Name, show or move a page',
  description: describeTool(
    'Renames a page, changes its address, moves it, or takes it out of the menu. A page out of the menu still opens at its address.',
    'draft',
    'also the title and description its link shows when shared and in search. Send only what to change. Home can be renamed, but keeps its address and stays first and in the menu; its title and description are set with set_sharing. Once published, an old address sends visitors on to the new one. Its layout is changed with set_page_layout, and its sections with update_section.'
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      path: {
        ...pathInput,
        description:
          "The page to change, by its address now, as 'about'. Leave out for the home page.",
      },
      name: nameInput,
      new_path: {
        type: 'string',
        description:
          'Its new address after the site’s: small letters, numbers and dashes, or "shop/cakes" to put it inside the page at shop. The pages inside it move with it.',
      },
      in_menu: inMenuInput,
      position: {
        type: 'integer',
        minimum: 1,
        maximum: MAX_PAGES - 1,
        description:
          'Its place among the pages: Home is always 0, so 1 is right after Home.',
      },
      make_home: {
        type: 'boolean',
        description:
          'true makes it the site’s Home: it opens at the site’s own address, first in the menu, and the Home until now becomes the page after it.',
      },
      share_title: {
        type: ['string', 'null'],
        maxLength: MAX_SHARE_TITLE,
        description:
          'The title its link shows when shared and in search. null goes back to the page’s name and the site’s.',
      },
      share_description: {
        type: ['string', 'null'],
        maxLength: MAX_SHARE_DESCRIPTION,
        description: 'The line or two under that title. null shows none.',
      },
    },
    required: ['site_id'],
    additionalProperties: false,
  },
  annotations: { ...CHANGES, idempotentHint: true },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const args = inputOf(input, [
      'site_id',
      'path',
      'name',
      'new_path',
      'in_menu',
      'position',
      'make_home',
      'share_title',
      'share_description',
    ]);
    const site = await openDraft(ctx, args.site_id);
    const page = await findPage(site, args.path);
    const store = storeOf(ctx, site);
    const inMenu = yesOrNo(args.in_menu, 'in_menu');
    const { position } = args;
    const makeHome = yesOrNo(args.make_home, 'make_home');
    const shareTitle = shareWords(
      args.share_title,
      'share_title',
      MAX_SHARE_TITLE
    );
    const shareDescription = shareWords(
      args.share_description,
      'share_description',
      MAX_SHARE_DESCRIPTION
    );
    if (
      [
        args.name,
        args.new_path,
        inMenu,
        position,
        makeHome,
        shareTitle,
        shareDescription,
      ].every((one) => one === undefined)
    )
      refuse(
        'Send what to change: name, new_path, in_menu, position, make_home, share_title or share_description.',
        'invalid_arguments'
      );
    if (
      page.isHome &&
      (args.new_path !== undefined ||
        inMenu === false ||
        position !== undefined)
    )
      refuse(
        'Home keeps its address and stays first and in the menu. Only its name can change.',
        'invalid_arguments'
      );
    if (
      position !== undefined &&
      (!Number.isInteger(position) || (position as number) < 1)
    )
      refuse(
        'position is a whole number from 1, right after Home.',
        'invalid_arguments'
      );
    if (makeHome === false)
      refuse(
        'A site always has a Home. Send make_home true for the page that should be it.',
        'invalid_arguments'
      );
    if (
      makeHome &&
      (args.new_path !== undefined ||
        inMenu === false ||
        position !== undefined)
    )
      refuse(
        'Home has the site’s own address and is first in the menu, so send make_home without new_path, in_menu or position.',
        'invalid_arguments'
      );
    if (
      page.isHome &&
      (shareTitle !== undefined || shareDescription !== undefined)
    )
      refuse(
        'Home’s title and description are set with set_sharing.',
        'invalid_arguments'
      );
    const seen = {
      title: page.title,
      path: page.path,
      hidden: page.hidden,
      shareTitle: page.shareTitle,
      shareDescription: page.shareDescription,
    };
    const fields = {
      title: args.name === undefined ? page.title : nameOf(args.name),
      path:
        args.new_path === undefined
          ? page.path
          : String(args.new_path).replace(/^\/|\/$/g, ''),
      hidden: inMenu === undefined ? page.hidden : !inMenu,
      shareTitle: shareTitle === undefined ? page.shareTitle : shareTitle,
      shareDescription:
        shareDescription === undefined
          ? page.shareDescription
          : shareDescription,
    };
    if (fields.path !== page.path) {
      const problem = pagePathError(
        fields.path,
        await store.taken(site.site.id, page.id),
        page.path
      );
      if (problem) refuse(problem, 'invalid_arguments');
    }
    if (
      fields.title !== seen.title ||
      fields.path !== seen.path ||
      fields.hidden !== seen.hidden ||
      fields.shareTitle !== seen.shareTitle ||
      fields.shareDescription !== seen.shareDescription
    ) {
      const saved = await store.save(page.id, fields, seen);
      if (saved === 'taken') refuse(PAGE_TAKEN, 'conflict');
      if (saved !== true)
        refuse(
          'Someone else changed this page at the same time, so nothing was saved. Call list_pages and try again.',
          'conflict'
        );
      await notePage(ctx, site, page.id, 'changed');
    }
    if (position !== undefined) {
      if (!(await store.move(page.id, position as number)))
        refuse('That page is gone. Call list_pages again.', 'not_found');
      await notePage(ctx, site, page.id, 'reordered');
    }
    if (makeHome && !page.isHome) {
      if (!(await store.makeHome(page.id)))
        refuse(
          'The pages changed at the same time, so Home is still the same page. Call list_pages and try again.',
          'conflict'
        );
      await notePage(ctx, site, page.id, 'changed');
    }
    return changedPage(ctx, site, page.id);
  },
});

export const removePage = defineMcpTool<never, AgentContext>({
  name: 'remove_page',
  title: 'Take a page off a site',
  description: describeTool(
    'Takes one page off a site, with everything on it.',
    'Levuche doesn’t ask first, because visitors can still open the page until the site is published. Until then it can be put back.',
    'put_back_page brings it back as it was. Home can’t be removed; delete_site deletes a whole site.'
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      path: {
        ...pathInput,
        description: "The page's address after the site's, as 'about'.",
      },
    },
    required: ['site_id', 'path'],
    additionalProperties: false,
  },
  annotations: { ...CHANGES, destructiveHint: true },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const { site_id, path } = inputOf(input, ['site_id', 'path']);
    const site = await openDraft(ctx, site_id);
    const page = await findPage(site, path);
    if (page.isHome)
      refuse(
        'Home can’t be removed. A site always has it.',
        'invalid_arguments'
      );
    if (!(await storeOf(ctx, site).setRemoved(page.id, true)))
      refuse('That page is gone. Call list_pages again.', 'not_found');
    await notePage(ctx, site, page.id, 'removed');
    return changedPage(
      ctx,
      site,
      page.id,
      'put_back_page with its page_id brings it back until the creator publishes. Look for links to it on the other pages.'
    );
  },
});

export const putBackPage = defineMcpTool<never, AgentContext>({
  name: 'put_back_page',
  title: 'Put a removed page back',
  description: describeTool(
    'Brings back a page that was taken off a site, with everything that was on it.',
    'draft',
    'works for a page taken off the draft (remove_page), as long as the creator hasn’t published since. If another page took its address meanwhile, it gets a free one; the answer gives it. restore_site brings back a whole deleted site, and put_back_discarded_changes undoes a discard.'
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      page_id: {
        type: 'string',
        description: 'The page_id of one of list_pages’ removed_pages.',
      },
    },
    required: ['site_id', 'page_id'],
    additionalProperties: false,
  },
  annotations: { ...CHANGES, idempotentHint: true },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const { site_id, page_id } = inputOf(input, ['site_id', 'page_id']);
    const site = await openDraft(ctx, site_id);
    const page = (await site.store.pages(site.site.id)).find(
      (one) => one.id === page_id
    );
    if (!page)
      return refuse(
        'No page with that page_id on this site. Call list_pages for its removed_pages.',
        'not_found'
      );
    const back = await storeOf(ctx, site).setRemoved(page.id, false);
    if (back === 'full') refuse(PAGES_FULL, 'conflict');
    if (!back && !page.isHome)
      refuse('That page is gone. Call list_pages again.', 'not_found');
    if (page.removed) await notePage(ctx, site, page.id, 'removed');
    return changedPage(ctx, site, page.id);
  },
});

export const pageTools = [
  listPages,
  addPage,
  copyPage,
  updatePage,
  removePage,
  putBackPage,
];
