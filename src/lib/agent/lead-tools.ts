// The lead dashboard for the Levuche team's own agents (owner's plan, 10
// Dec 2026, phase 1): look a creator up before saving them, save leads
// with their accounts, move them along the work, and list them. Only
// someone on the team (src/lib/staff.ts, checked again on every call from
// their Buildbase profile) gets anything. Every change is in the lead's
// history as made by an agent, with the client's id. An agent may mark a
// lead messaged once its DM has gone out, saying where it went (owner's
// decision, 21 Dec 2026); it is refused the statuses only a person sets
// (replied, declined, do not contact).
import { defineMcpTool, McpToolError } from '@buildbase/sdk/mcp';
import type { McpToolContext } from '@buildbase/sdk/mcp';
import {
  createLead,
  findLeads,
  getLead,
  LEAD_VIEWS,
  listLeads,
  setStatus,
  startBatch,
  addAccount,
  updateLead,
  type AccountInput,
  type ChangeLead,
  type CreateLead,
  type SetStatus,
  type LeadView,
} from '../lead-store.ts';
import {
  allowedMoves,
  isLeadPlatform,
  isLeadStatus,
  LEAD_PLATFORMS,
  LEAD_STATUSES,
  PERSON_ONLY,
  type LeadActor,
} from '../leads.ts';
import {
  leadPage,
  leadTest,
  LINKS_PER_TEN_MINUTES,
  linkLeadSite,
  recordShowcaseTest,
  syncLeadShowcases,
  unlinkLeadSite,
  type LeadLink,
  type LeadShowcase,
  type LinkSite,
} from '../lead-pages.ts';
import { FOREVER, showcaseLinkPath } from '../showcase.ts';
import { appUrl } from '../site.ts';
import { isStaff } from '../staff.ts';
import {
  type AgentContext,
  inputOf,
  openSite,
  SCOPES,
  siteIdInput,
} from './tools.ts';

/** The team member behind the agent, as the lead's history records them. */
async function teamAgent(
  ctx: McpToolContext<AgentContext>
): Promise<LeadActor> {
  const profile = await ctx.bb.users.getProfile().catch(() => null);
  if (!profile || !isStaff(profile))
    throw new McpToolError(
      'This tool is for the Levuche team only. Your account isn’t on the team.',
      { code: 'forbidden' }
    );
  const claims = ctx.auth.claims as { client_id?: unknown } | undefined;
  return {
    userId: profile.id,
    via: 'agent',
    clientId: typeof claims?.client_id === 'string' ? claims.client_id : null,
    name: profile.name,
  };
}

const screen = (id?: string) =>
  `${appUrl}/staff/leads${id ? `/${encodeURIComponent(id)}` : ''}`;

/** Throws the store's refusal in words an agent can act on. */
function refuse(
  result: Exclude<CreateLead | ChangeLead | SetStatus, { ok: true }>
): never {
  switch (result.kind) {
    case 'duplicate': {
      const lead = result.matches[0];
      throw new McpToolError(
        `Already in the dashboard: ${lead?.platform}:${lead?.handle} is lead ${lead?.leadId} (${lead?.displayName}, ${lead?.status}). Add to that lead instead of making a new one.`,
        { code: 'duplicate' }
      );
    }
    case 'invalid':
      throw new McpToolError(
        result.problems.map((p) => `${p.field}: ${p.problem}`).join(' '),
        { code: 'invalid_arguments' }
      );
    case 'refused':
      throw new McpToolError(
        `${result.problem} From here it can go to: ${result.allowed.join(', ') || 'nothing an agent can set'}.`,
        { code: 'not_allowed' }
      );
    case 'no-batch':
      throw new McpToolError(
        'No research batch with that id. Start one with start_research_batch.',
        {
          code: 'invalid_arguments',
        }
      );
    case 'not-found':
      throw new McpToolError(
        'No lead with that id. Look it up with find_lead.',
        {
          code: 'not_found',
        }
      );
    case 'locked':
      throw new McpToolError(
        'This lead is marked Do not contact: nothing can be changed or made for it.',
        { code: 'not_allowed' }
      );
    case 'changed':
      throw new McpToolError(
        'Someone changed this lead just now. Read it again and retry.',
        {
          code: 'not_now',
        }
      );
    case 'limited':
      throw new McpToolError(
        'Too many changes this minute. Wait a minute and go on.',
        {
          code: 'rate_limited',
        }
      );
  }
}

const text = (value: unknown, name: string): string | undefined => {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string')
    throw new McpToolError(`${name} is text.`, { code: 'invalid_arguments' });
  return value;
};

const accountSchema = {
  type: 'object',
  properties: {
    link: {
      type: 'string',
      description:
        'The profile link, or the handle with `platform`. An email address for email.',
      examples: ['https://www.instagram.com/example.creator/'],
    },
    platform: { type: 'string', enum: [...LEAD_PLATFORMS] },
    followers: {
      type: 'integer',
      minimum: 0,
      description: 'Followers as the profile shows them now.',
    },
    source: {
      type: 'string',
      description:
        'Where the follower figure came from, e.g. the profile page.',
    },
    is_primary: {
      type: 'boolean',
      description: 'The account to message first.',
    },
    has_link_page: {
      type: 'boolean',
      description: 'The bio already links to a link page.',
    },
    can_message: { type: 'string', enum: ['yes', 'no', 'unknown'] },
  },
  required: ['link'],
  additionalProperties: false,
} as const;

function accountOf(value: unknown): AccountInput {
  const a = inputOf(value, Object.keys(accountSchema.properties));
  return {
    link: text(a.link, 'link') ?? '',
    platform: text(a.platform, 'platform') ?? null,
    followers: typeof a.followers === 'number' ? a.followers : null,
    source: text(a.source, 'source') ?? null,
    isPrimary: a.is_primary === true,
    hasLinkPage: a.has_link_page === true,
    canMessage: text(a.can_message, 'can_message') ?? null,
  };
}

const leadIdInput = {
  type: 'string',
  description: 'The lead’s id, from find_lead, create_lead or list_leads.',
} as const;

export const findLeadTool = defineMcpTool<never, AgentContext>({
  name: 'find_lead',
  title: 'Find a lead (Levuche team only)',
  description:
    'Levuche team only. Looks creators up in the team’s lead dashboard by profile link, handle or name, before you save one, so nobody is researched or messaged twice. Every way of typing an account matches (capitals, @, a trailing slash, ?igsh=). Returns each lead with its status and accounts. Call it with every link and handle you have before create_lead; a lead marked do_not_contact must not be contacted again.',
  inputSchema: {
    type: 'object',
    properties: {
      queries: {
        type: 'array',
        items: { type: 'string' },
        minItems: 1,
        maxItems: 20,
        description: 'Profile links, handles or names.',
        examples: [
          ['https://www.instagram.com/example.creator/', 'Example Creator'],
        ],
      },
      platform: {
        type: 'string',
        enum: [...LEAD_PLATFORMS],
        description: 'The platform bare handles are on.',
      },
    },
    required: ['queries'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  requiredScopes: [SCOPES.read],
  async execute(input, ctx) {
    await teamAgent(ctx);
    const { queries, platform } = inputOf(input, ['queries', 'platform']);
    if (
      !Array.isArray(queries) ||
      !queries.every((q) => typeof q === 'string') ||
      !queries.length
    )
      throw new McpToolError('queries is a list of links, handles or names.', {
        code: 'invalid_arguments',
      });
    const leads = await findLeads(
      ctx.custom.db,
      queries as string[],
      isLeadPlatform(platform) ? platform : null
    );
    return {
      leads: leads.map((lead) => ({ ...lead, screen: screen(lead.id) })),
      found: leads.length,
    };
  },
});

const leadFields = {
  display_name: {
    type: 'string',
    description: 'The creator’s name as they show it.',
  },
  niche: { type: 'string', description: 'e.g. personal finance, AI tools.' },
  language: { type: 'string', description: 'The language they post in.' },
  country: { type: 'string' },
  priority: { type: 'string', enum: ['low', 'medium', 'high'] },
  notes: {
    type: 'string',
    description: 'Up to 2000 characters, for the team.',
  },
} as const;

export const createLeadTool = defineMcpTool<never, AgentContext>({
  name: 'create_lead',
  title: 'Save a new lead (Levuche team only)',
  description:
    'Levuche team only. Saves a creator as a new lead in the team’s dashboard, as researched, with all their social accounts at once (Instagram and YouTube for one person is one lead). Keep only what the creator shows in public. Refused, saving nothing, when any account is already a lead: the error gives that lead’s id, to add to it instead. Pass research_batch_id from start_research_batch so the batch counts new leads and ones already there.',
  inputSchema: {
    type: 'object',
    properties: {
      ...leadFields,
      accounts: {
        type: 'array',
        items: accountSchema,
        minItems: 1,
        maxItems: 12,
      },
      research_batch_id: { type: 'string' },
    },
    required: ['display_name', 'accounts'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: false,
    openWorldHint: false,
    idempotentHint: false,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const actor = await teamAgent(ctx);
    const value = inputOf(input, [
      ...Object.keys(leadFields),
      'accounts',
      'research_batch_id',
    ]);
    if (!Array.isArray(value.accounts))
      throw new McpToolError('accounts is a list of the creator’s accounts.', {
        code: 'invalid_arguments',
      });
    const result = await createLead(
      ctx.custom.db,
      {
        displayName: text(value.display_name, 'display_name') ?? null,
        niche: text(value.niche, 'niche'),
        language: text(value.language, 'language'),
        country: text(value.country, 'country'),
        priority: text(value.priority, 'priority'),
        notes: text(value.notes, 'notes'),
        researchBatchId: text(value.research_batch_id, 'research_batch_id'),
        accounts: value.accounts.map(accountOf),
      },
      actor
    );
    if (!result.ok) refuse(result);
    return {
      lead_id: result.id,
      status: 'researched',
      screen: screen(result.id),
      ...(result.doNotContactSameName.length
        ? {
            warning:
              'A lead with the same name is marked Do not contact. If this is the same person, tell the team and stop: do not make a page or a message for them.',
            same_name: result.doNotContactSameName,
          }
        : {}),
      next: 'Move it to qualified with set_lead_status once it fits the brief.',
    };
  },
});

export const updateLeadTool = defineMcpTool<never, AgentContext>({
  name: 'update_lead',
  title: 'Change a lead’s details (Levuche team only)',
  description:
    'Levuche team only. Changes a lead’s name, niche, language, country, priority or notes; only the fields you pass. Each change is kept in the lead’s history. Refused for a lead marked do not contact.',
  inputSchema: {
    type: 'object',
    properties: { lead_id: leadIdInput, ...leadFields },
    required: ['lead_id'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: false,
    openWorldHint: false,
    idempotentHint: true,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const actor = await teamAgent(ctx);
    const value = inputOf(input, ['lead_id', ...Object.keys(leadFields)]);
    const fields: Record<string, string | undefined> = {
      displayName: text(value.display_name, 'display_name'),
      niche: text(value.niche, 'niche'),
      language: text(value.language, 'language'),
      country: text(value.country, 'country'),
      priority: text(value.priority, 'priority'),
      notes: text(value.notes, 'notes'),
    };
    for (const key of Object.keys(fields))
      if (fields[key] === undefined) delete fields[key];
    const id = text(value.lead_id, 'lead_id') ?? '';
    const result = await updateLead(ctx.custom.db, id, fields, actor);
    if (!result.ok) refuse(result);
    return { lead_id: id, changed: result.changed, screen: screen(id) };
  },
});

export const addLeadAccountTool = defineMcpTool<never, AgentContext>({
  name: 'add_lead_account',
  title: 'Add an account to a lead (Levuche team only)',
  description:
    'Levuche team only. Adds one social account to a lead, such as their YouTube channel next to their Instagram. Refused when the account is already any lead’s (the error names which), and for a lead marked do not contact.',
  inputSchema: {
    type: 'object',
    properties: { lead_id: leadIdInput, account: accountSchema },
    required: ['lead_id', 'account'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: false,
    openWorldHint: false,
    idempotentHint: false,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const actor = await teamAgent(ctx);
    const value = inputOf(input, ['lead_id', 'account']);
    const id = text(value.lead_id, 'lead_id') ?? '';
    const result = await addAccount(
      ctx.custom.db,
      id,
      accountOf(value.account),
      actor
    );
    if (!result.ok) refuse(result);
    const detail = await getLead(ctx.custom.db, id);
    return {
      lead_id: id,
      accounts: detail?.accounts.map((a) => ({
        platform: a.platform,
        handle: a.handle,
        url: a.url,
      })),
    };
  },
});

export const setLeadStatusTool = defineMcpTool<never, AgentContext>({
  name: 'set_lead_status',
  title: 'Move a lead to a new status (Levuche team only)',
  description: `Levuche team only. Moves a lead along the work: researched, qualified, page_created, page_ready, showcase_ready, messaged, or to rejected, on_hold (with a reason, and look_again_on if you like) or not_reachable. Only the next steps from its status are allowed. Set messaged only after the DM to the creator has really gone out, never before or for a message you only drafted, with a reason saying where it went (the platform and the team account it was sent from); it records the time as the lead's last contact. An agent can never set ${PERSON_ONLY.join(', ')}: only a team member does, by hand. claimed and expired come from the showcase itself.`,
  inputSchema: {
    type: 'object',
    properties: {
      lead_id: leadIdInput,
      status: {
        type: 'string',
        enum: LEAD_STATUSES.filter((s) => !PERSON_ONLY.includes(s)),
      },
      reason: {
        type: 'string',
        description:
          'Why. Needed for rejected and on_hold; for messaged, where the DM went (platform and the account it was sent from).',
      },
      look_again_on: {
        type: 'string',
        description: 'For on_hold: the day to look again, as YYYY-MM-DD.',
      },
    },
    required: ['lead_id', 'status'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: false,
    openWorldHint: false,
    idempotentHint: false,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const actor = await teamAgent(ctx);
    const value = inputOf(input, [
      'lead_id',
      'status',
      'reason',
      'look_again_on',
    ]);
    const id = text(value.lead_id, 'lead_id') ?? '';
    const result = await setStatus(
      ctx.custom.db,
      id,
      {
        status: text(value.status, 'status') ?? '',
        reason: text(value.reason, 'reason') ?? null,
        lookAgainOn: text(value.look_again_on, 'look_again_on') ?? null,
      },
      actor
    );
    if (!result.ok) refuse(result);
    return {
      lead_id: id,
      status: result.status,
      next_allowed: allowedMoves(result.status, actor),
      screen: screen(id),
    };
  },
});

export const listLeadsTool = defineMcpTool<never, AgentContext>({
  name: 'list_leads',
  title: 'List leads (Levuche team only)',
  description: `Levuche team only. Lists the team’s leads with the dashboard’s filters, 50 a page, newest first: statuses, platform, niche, language, created in the last days, a research batch, or a saved view (${Object.keys(LEAD_VIEWS).join(', ')}).`,
  inputSchema: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: 'Words in the name, niche or a handle.',
      },
      statuses: {
        type: 'array',
        items: { type: 'string', enum: [...LEAD_STATUSES] },
      },
      platform: { type: 'string', enum: [...LEAD_PLATFORMS] },
      niche: { type: 'string' },
      language: { type: 'string' },
      created_within_days: { type: 'integer', minimum: 1, maximum: 365 },
      research_batch_id: { type: 'string' },
      view: { type: 'string', enum: Object.keys(LEAD_VIEWS) },
      page: { type: 'integer', minimum: 1 },
    },
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  requiredScopes: [SCOPES.read],
  async execute(input, ctx) {
    await teamAgent(ctx);
    const v = inputOf(input, [
      'query',
      'statuses',
      'platform',
      'niche',
      'language',
      'created_within_days',
      'research_batch_id',
      'view',
      'page',
    ]);
    await syncLeadShowcases(ctx.custom.db);
    const list = await listLeads(
      ctx.custom.db,
      {
        q: text(v.query, 'query'),
        statuses: Array.isArray(v.statuses)
          ? v.statuses.filter(isLeadStatus)
          : [],
        platform: isLeadPlatform(v.platform) ? v.platform : null,
        niche: text(v.niche, 'niche') ?? null,
        language: text(v.language, 'language') ?? null,
        createdDays:
          typeof v.created_within_days === 'number'
            ? v.created_within_days
            : null,
        researchBatchId: text(v.research_batch_id, 'research_batch_id') ?? null,
        view:
          typeof v.view === 'string' && v.view in LEAD_VIEWS
            ? (v.view as LeadView)
            : null,
      },
      typeof v.page === 'number' ? v.page : 1,
      50
    );
    return {
      leads: list.rows.map((row) => ({
        lead_id: row.id,
        name: row.displayName,
        status: row.status,
        niche: row.niche,
        language: row.language,
        primary: row.primary,
        platforms: row.platforms,
        followers: row.followers,
        last_contacted_at: row.lastContactedAt,
      })),
      total: list.total,
      page: list.page,
      pages: list.pages,
      screen: screen(),
    };
  },
});

export const startResearchBatchTool = defineMcpTool<never, AgentContext>({
  name: 'start_research_batch',
  title: 'Start a research batch (Levuche team only)',
  description:
    'Levuche team only. Saves the team member’s research brief in their words and returns a batch id. Pass it to create_lead for every creator you find, so the batch shows how many were new and how many were already in the dashboard.',
  inputSchema: {
    type: 'object',
    properties: {
      brief: {
        type: 'string',
        description: 'The brief as the team member gave it.',
        examples: [
          'Personal finance creators posting in Hindi, 10k to 200k followers',
        ],
      },
    },
    required: ['brief'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: false,
    openWorldHint: false,
    idempotentHint: false,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const actor = await teamAgent(ctx);
    const { brief } = inputOf(input, ['brief']);
    const result = await startBatch(
      ctx.custom.db,
      text(brief, 'brief') ?? '',
      actor
    );
    if (!result.ok)
      throw new McpToolError(
        'problem' in result
          ? result.problem
          : 'Too many changes this minute. Wait a minute and go on.',
        { code: 'problem' in result ? 'invalid_arguments' : 'rate_limited' }
      );
    return { research_batch_id: result.id };
  },
});

// Phase 2 (owner's plan, 10 Dec 2026): a lead's page, its showcase, the
// team's check of it and its share link. make_showcase and
// share_showcase_link (showcase-tools.ts) take lead_id too.

type PageResult = Exclude<
  | LinkSite
  | LeadShowcase
  | LeadLink
  | Awaited<ReturnType<typeof recordShowcaseTest>>
  | Awaited<ReturnType<typeof unlinkLeadSite>>,
  { ok: true }
>;

const NOT_MADE: Record<string, string> = {
  'no-page': 'That page is paused or deleted, so it can’t be a showcase.',
  published:
    'That page has been published, so it is public already and can’t be a showcase. Make a new page for the creator instead.',
  'removed-before':
    'That account asked for a page made for it to come down, so it can’t be a showcase again.',
};

/** Throws a page, showcase or share-link refusal in words to act on. */
export function pageRefuse(result: PageResult): never {
  switch (result.kind) {
    case 'not-found':
    case 'locked':
    case 'limited':
      return refuse({ ok: false, kind: result.kind });
    case 'no-site':
      throw new McpToolError('That page is deleted or doesn’t exist.', {
        code: 'not_found',
      });
    case 'has-site':
      throw new McpToolError(
        'This lead has another page already. Unlink it with link_lead_site and unlink true first.',
        { code: 'not_allowed' }
      );
    case 'taken':
    case 'other-lead':
      throw new McpToolError(
        `That ${result.kind === 'taken' ? 'page' : 'account'} belongs to another lead: ${result.lead.leadId} (${result.lead.displayName}). A page and an account are for one lead only.`,
        { code: 'duplicate' }
      );
    case 'no-page':
      throw new McpToolError(
        'This lead has no page, or its page is paused or deleted. Make one with create_site, then link it with link_lead_site.',
        { code: 'not_now' }
      );
    case 'no-account':
      throw new McpToolError(
        'Give the account the showcase is for: the lead has none.',
        { code: 'invalid_arguments' }
      );
    case 'not-made':
      throw new McpToolError(
        NOT_MADE[result.why] ?? 'It can’t be a showcase now.',
        {
          code: 'not_now',
        }
      );
    case 'no-showcase':
      throw new McpToolError(
        'No link made: this page isn’t a showcase now, or it has ended or is paused.',
        { code: 'not_now' }
      );
    case 'too-many-links':
      throw new McpToolError(
        `Too many share links made in ten minutes (${LINKS_PER_TEN_MINUTES}). Wait, and send the working link instead of making new ones.`,
        { code: 'rate_limited' }
      );
    case 'invalid':
      throw new McpToolError(result.problem, { code: 'invalid_arguments' });
  }
}

export { teamAgent };

export const linkLeadSiteTool = defineMcpTool<never, AgentContext>({
  name: 'link_lead_site',
  title: 'Link a page to a lead (Levuche team only)',
  description:
    'Levuche team only. Links a page you made (its site_id from create_site or list_sites) to a lead, so the team sees which page is whose. A lead at researched or qualified moves to page_created. A page is on one lead only, and a lead marked do_not_contact gets none. With unlink true, takes the page off the lead (the page itself stays). Then make it a showcase with make_showcase and lead_id.',
  inputSchema: {
    type: 'object',
    properties: {
      lead_id: leadIdInput,
      site_id: siteIdInput,
      unlink: {
        type: 'boolean',
        description: 'true takes the lead’s page off it instead.',
      },
    },
    required: ['lead_id'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: false, openWorldHint: false },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const actor = await teamAgent(ctx);
    const { lead_id, site_id, unlink } = inputOf(input, [
      'lead_id',
      'site_id',
      'unlink',
    ]);
    const id = text(lead_id, 'lead_id') ?? '';
    if (unlink === true) {
      const result = await unlinkLeadSite(ctx.custom.db, id, actor);
      if (!result.ok) pageRefuse(result);
      return { lead_id: id, unlinked: result.changed, screen: screen(id) };
    }
    if (site_id === undefined)
      throw new McpToolError('Send the site_id of the page to link.', {
        code: 'invalid_arguments',
      });
    const { site } = await openSite(ctx, site_id, 'edit');
    const result = await linkLeadSite(ctx.custom.db, id, site.id, actor);
    if (!result.ok) pageRefuse(result);
    return {
      lead_id: id,
      site_id,
      linked: true,
      status: result.status,
      next: 'Make it a showcase with make_showcase and this lead_id.',
      screen: screen(id),
    };
  },
});

export const getLeadPageTool = defineMcpTool<never, AgentContext>({
  name: 'get_lead_page',
  title: 'A lead’s page, showcase and share link (Levuche team only)',
  description:
    'Levuche team only. Shows a lead’s page, its showcase (the account it is for, where it stands, when it ends), whether the team checked it on every screen, and its working share link, or when the last one ended. Claimed and expired are set from the showcase itself.',
  inputSchema: {
    type: 'object',
    properties: { lead_id: leadIdInput },
    required: ['lead_id'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  requiredScopes: [SCOPES.read],
  async execute(input, ctx) {
    await teamAgent(ctx);
    const { lead_id } = inputOf(input, ['lead_id']);
    const id = text(lead_id, 'lead_id') ?? '';
    await syncLeadShowcases(ctx.custom.db);
    const lead = await getLead(ctx.custom.db, id);
    const tested = lead ? await leadTest(ctx.custom.db, id) : null;
    if (!lead || !tested) refuse({ ok: false, kind: 'not-found' });
    const page = await leadPage(ctx.custom.db, tested, { withLink: true });
    return {
      lead_id: id,
      status: lead.lead.status,
      page: page && {
        missing: page.missing,
        address: page.handle,
        claimed: page.claimed,
        showcase: page.showcase && {
          made_for: page.showcase.name,
          state: page.showcase.state,
          ends_at:
            page.showcase.permanent || page.showcase.endsAt === FOREVER
              ? 'never'
              : page.showcase.endsAt,
        },
        checked: page.tested && {
          at: page.tested.at,
          notes: page.tested.notes,
        },
        share_link: page.link && {
          link: `${appUrl}${showcaseLinkPath(page.link.token, page.handle)}`,
          works_until:
            page.link.permanent || page.link.endsAt === FOREVER
              ? 'never'
              : page.link.endsAt,
        },
        last_link_ended_at: page.lastLinkEndedAt,
      },
      screen: screen(id),
    };
  },
});

export const recordShowcaseTestTool = defineMcpTool<never, AgentContext>({
  name: 'record_showcase_test',
  title: 'Record a showcase check (Levuche team only)',
  description:
    'Levuche team only. Records that the lead’s showcase was checked on a phone, a tablet and a computer, with what was seen (e.g. email card hidden, all links work). Only after you have actually looked.',
  inputSchema: {
    type: 'object',
    properties: {
      lead_id: leadIdInput,
      notes: { type: 'string', maxLength: 2000 },
    },
    required: ['lead_id'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: false, openWorldHint: false },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const actor = await teamAgent(ctx);
    const { lead_id, notes } = inputOf(input, ['lead_id', 'notes']);
    const id = text(lead_id, 'lead_id') ?? '';
    const result = await recordShowcaseTest(ctx.custom.db, id, notes, actor);
    if (!result.ok) pageRefuse(result);
    return { lead_id: id, checked_at: result.testedAt, screen: screen(id) };
  },
});

export const leadTools = [
  findLeadTool,
  createLeadTool,
  updateLeadTool,
  addLeadAccountTool,
  setLeadStatusTool,
  listLeadsTool,
  startResearchBatchTool,
  linkLeadSiteTool,
  getLeadPageTool,
  recordShowcaseTestTool,
];
