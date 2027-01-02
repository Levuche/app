// The tools an AI agent can call at /mcp (docs/AGENTS.md). Each one acts
// as the creator who connected the agent: it checks the site through
// siteAccess with the creator's own Buildbase session, and answers with
// short JSON. Read tools need sites:read, and the tools that change a
// draft (draft-tools.ts) sites:edit. Nothing here publishes: a page goes
// live only when the creator presses Publish in the app.
import type { D1Database } from '@cloudflare/workers-types';
import type { ReaderConfig } from '../page-stats.ts';
import type { ShowcaseStories } from '../showcase-stories.ts';
import {
  defineMcpTool,
  McpToolError,
  type McpToolContext,
} from '@buildbase/sdk/mcp';
import { hasDraftChanges, type Page } from '../db.ts';
import type { FileBucket } from '../files.ts';
import type { FontQueue } from '../font-uploads.ts';
import { siteAddress } from '../handle.ts';
import { addOnsPricedIn, DEFAULT_CURRENCY } from '../place-currency.ts';
import { buildbase } from '../buildbase-config.ts';
import { domainsOf } from '../domain-store.ts';
import { type DomainRow, domainState } from '../domains.ts';
import type { Shooter } from '../page-screenshots.ts';
import type { SellingSources } from '../selling.ts';
import { askStopUnsold } from '../selling/sold.ts';
import type { SellerItemsApi } from '../selling/seller-items.ts';
import type { TeamNotice } from '../team-notices.ts';
import { type Actor, actorSites, siteAccess } from '../ops/access.ts';
import { ACTIONS, type Action, WHO_CAN } from '../permissions.ts';
import { describeTool } from './tool-words.ts';

/** What every tool gets besides Buildbase: the database, the pictures. */
export interface AgentContext {
  db: D1Database;
  /** The pictures' bucket (R2 `FILES`), for upload_picture. */
  files?: FileBucket;
  /**
   * The queue that checks uploaded fonts (app#1145), for upload_font; left
   * out or null, fonts are checked right away.
   */
  fontQueue?: FontQueue | null;
  /**
   * Stand-ins for the selling checks' sources (src/lib/selling.ts), for
   * tests only: left out, publish_site asks Buildbase.
   */
  selling?: Partial<SellingSources>;
  /**
   * A stand-in page stats reader (#463), for tests only: left out,
   * get_page_stats reads the Worker's settings (page-stats-env.ts).
   */
  stats?: ReaderConfig;
  /**
   * A stand-in for levuche.com's showcase stories, for tests only: left
   * out, the showcase story tools use the app's showcases key.
   */
  showcaseStories?: ShowcaseStories;
  /** A stand-in for fetching a picture by its address, for tests only. */
  pictureFetch?: typeof fetch;
  /**
   * A stand-in for the sites a section is read from (GitHub, npm, a blog),
   * for tests only.
   */
  webFetch?: typeof fetch;
  /**
   * A stand-in for Buildbase's seller routes for items, uploads and
   * releases (selling/seller-items.ts), for tests only: left out, the
   * product tools call Buildbase as the creator's session.
   */
  products?: SellerItemsApi;
  /** A stand-in for fetching a product's file by its address, for tests only. */
  fileFetch?: typeof fetch;
  /**
   * A stand-in for taking pictures of a page on the server (app#743), for
   * tests only: null means switched off. Left out, make_showcase_story uses
   * Cloudflare's browser service when its secrets are set
   * (src/lib/page-screenshots.ts).
   */
  shooter?: Shooter | null;
  /**
   * Tells the page's team what a held action did (src/lib/team-notices.ts),
   * as the creator's session, once the agent has its answer. Left out,
   * nobody is told.
   */
  tellTeam?: (
    sessionId: string,
    told: { workspaceId: string; by: string; notice: TeamNotice }
  ) => void;
}

/** The permissions agents ask for, as set in the Buildbase console. */
export const SCOPES = {
  read: 'sites:read',
  edit: 'sites:edit',
} as const;

/** The creator, acting through this agent. */
export function agentActor(ctx: McpToolContext<AgentContext>): Actor {
  const clientId = ctx.auth.claims?.client_id;
  return {
    userId: ctx.auth.userId ?? '',
    via: 'agent',
    clientId: typeof clientId === 'string' ? clientId : undefined,
    workspace: ctx.bb.workspace,
    team: { users: ctx.bb.users, invitations: ctx.bb.invitations },
    // An agent's call comes from its own servers, not from where the creator
    // is, so it reads dollars; the creator confirms in their own currency.
    addOns: addOnsPricedIn(ctx.bb.addOns, () => DEFAULT_CURRENCY),
    stopUnsold: (workspaceId) =>
      askStopUnsold(workspaceId, {
        serverUrl: buildbase.serverUrl,
        sessionId: ctx.auth.sessionId,
      }),
  };
}

/** A tool's input, checked: the object it was given, with no extra keys. */
export function inputOf(input: unknown, keys: readonly string[]) {
  const value = (input ?? {}) as Record<string, unknown>;
  if (typeof value !== 'object' || Array.isArray(value))
    throw new McpToolError('Send the arguments as an object.', {
      code: 'invalid_arguments',
    });
  const extra = Object.keys(value).filter((key) => !keys.includes(key));
  if (extra.length)
    throw new McpToolError(`Unknown argument: ${extra.join(', ')}.`, {
      code: 'invalid_arguments',
    });
  return value;
}

export const siteIdInput = {
  type: 'string',
  description: 'The site_id from list_sites.',
  pattern: '^[0-9a-f]{24}$',
} as const;

export const pathInput = {
  type: 'string',
  description:
    "The page's address after the site's, as 'about', or 'shop/cakes' for a page inside another (list_pages). Leave out for the home page.",
} as const;

/**
 * The refusal an agent passes on when the creator's role on the page doesn't
 * allow the action, followed by who can (a WHO_CAN line, or WHO_GIVES_ADMIN).
 * Every agent tool words it this way, so change it only here.
 */
export function roleRefusal(whoCan: string) {
  return `The creator's role on this page doesn't allow that. ${whoCan}`;
}

/** The refusal for an action from ACTIONS, in WHO_CAN's words. */
export function refusal(action: Action) {
  return roleRefusal(WHO_CAN[action]);
}

/**
 * A site the actor may reach, or the refusal: `not_found` for one that
 * isn't theirs, `forbidden` when `allow` names an action (permissions.ts)
 * their permissions don't cover. Never a role name: the same list as the
 * dashboard. Every tool and held action opens its site here.
 */
export async function actorSite(
  actor: Actor,
  db: D1Database,
  siteId: unknown,
  need: { allow?: Action; allowDeleted?: boolean } = {}
) {
  if (typeof siteId !== 'string')
    throw new McpToolError('site_id is text, from list_sites.', {
      code: 'invalid_arguments',
    });
  const access = await siteAccess(actor, db, siteId, {
    allowDeleted: need.allowDeleted,
  });
  if (!access.ok)
    throw new McpToolError(
      access.reason === 'deleted'
        ? 'That site was deleted. The creator can bring it back in Levuche.'
        : 'No site with that site_id. Call list_sites for the ones you can use.',
      { code: 'not_found' }
    );
  if (need.allow && !access.may(ACTIONS[need.allow]))
    throw new McpToolError(refusal(need.allow), { code: 'forbidden' });
  return access;
}

/**
 * The site an agent named, as the creator may reach it, or the tool's
 * error (`actorSite`), refused unless the creator may take `action`.
 */
export function openSite(
  ctx: McpToolContext<AgentContext>,
  siteId: unknown,
  action?: Action
) {
  return actorSite(agentActor(ctx), ctx.custom.db, siteId, { allow: action });
}

/** The site, when the creator may change its draft (the `edit` action). */
export function openDraft(ctx: McpToolContext<AgentContext>, siteId: unknown) {
  return openSite(ctx, siteId, 'edit');
}

type OpenSite = Awaited<ReturnType<typeof openSite>>;

/** A page of the site by its path ('' or left out for home), or the error. */
export async function findPage(access: OpenSite, path: unknown): Promise<Page> {
  if (path !== undefined && typeof path !== 'string')
    throw new McpToolError("path is text, as 'about'.", {
      code: 'invalid_arguments',
    });
  const pages = await access.store.pages(access.site.id);
  const wanted = (path ?? '').replace(/^\/+|\/+$/g, '');
  const page = pages.find((p) => !p.removed && p.path === wanted);
  if (!page)
    throw new McpToolError(
      `No page at that path. Pages: ${pages
        .filter((p) => !p.removed)
        .map((p) => (p.path ? `'${p.path}'` : 'home'))
        .join(', ')}.`,
      { code: 'not_found' }
    );
  return page;
}

/** A page's own domain as an agent is told it, or null. */
const ownDomain = (row: DomainRow | undefined) =>
  row
    ? {
        domain: row.hostname,
        // checking, pointing (setting up), live, or lapsed (the year
        // ended: it sends visitors to the levuche.page address).
        state: domainState(row),
      }
    : null;

export const listSites = defineMcpTool<never, AgentContext>({
  name: 'list_sites',
  title: 'List my pages',
  description: describeTool(
    'Shows all the creator’s Levuche sites: the name and address of each one, and whether visitors can see it yet.',
    'reads',
    'each has site_id (the page’s id in every other tool), name, address on levuche.page, its own domain and where that stands (only the creator changes it, in Levuche), whether it is live, and whether its draft has changes that aren’t live yet. The pages inside one site are in list_pages, and search finds a page by its words.'
  ),
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  annotations: { readOnlyHint: true, openWorldHint: false },
  requiredScopes: [SCOPES.read],
  async execute(input, ctx) {
    inputOf(input, []);
    const sites = await actorSites(agentActor(ctx), ctx.custom.db);
    // Each page's own domain (#591), read only.
    const domains = await domainsOf(
      ctx.custom.db,
      sites.map((site) => site.id)
    );
    return {
      sites: sites.map((site) => ({
        site_id: site.workspaceId,
        name: site.name,
        address: `https://${siteAddress(site.handle)}`,
        own_domain: ownDomain(domains.get(site.id)),
        status: site.status,
        has_unpublished_changes: hasDraftChanges(site),
      })),
    };
  },
});

export const getPage = defineMcpTool<never, AgentContext>({
  name: 'get_page',
  title: 'Read a page draft',
  description: describeTool(
    'Reads what is on one page: every section in order, with its words, links and pictures, and changes that aren’t live yet.',
    'reads',
    'reads the draft, not the live page (list_draft_changes has what differs); without path, the home page. Each section has its section_id (the one update_section, remove_section, reorder_sections and arrange_sections take), type and settings. Also the page’s layout, and where the sections were placed on each screen that has its own arrangement (arrange_sections). The site’s colours and fonts are in get_design. Settings are the creator’s own words and links.'
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      path: pathInput,
    },
    required: ['site_id'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  requiredScopes: [SCOPES.read],
  async execute(input, ctx) {
    const { site_id, path } = inputOf(input, ['site_id', 'path']);
    const access = await openSite(ctx, site_id);
    const page = await findPage(access, path);
    const blocks = await access.store.blocks(page.id);
    const layouts = await access.store.layouts(page.id);
    // A removed section's place can stay saved; pages don't draw it.
    const here = new Set(blocks.map((block) => block.id));
    return {
      site_id,
      page: {
        path: page.path,
        title: page.title,
        is_home: page.isHome,
        hidden: page.hidden,
        layout: page.frame,
      },
      // Where the creator (or arrange_sections) placed the sections on
      // each screen (#533); a screen that isn't here has the starting
      // arrangement.
      arrangements: Object.fromEntries(
        Object.entries(layouts).map(([screen, items]) => [
          screen,
          (
            (Array.isArray(items) ? items : []) as {
              i: string;
              x: number;
              y: number;
              w: number;
              h: number;
            }[]
          )
            .filter((item) => here.has(item.i))
            .map((item) => ({
              section_id: item.i,
              x: item.x,
              y: item.y,
              w: item.w,
              h: item.h,
            })),
        ])
      ),
      sections: blocks.map((block) => ({
        // What update_section, remove_section and reorder_sections take
        // (#519); id is the same, kept for agents that already read it.
        section_id: block.id,
        id: block.id,
        type: block.type,
        settings: block.props,
      })),
    };
  },
});

/** The read tools; stack.ts serves them with the draft tools. */
export const readTools = [listSites, getPage];
