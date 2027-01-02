// More of what a creator sees in Levuche, for agents (docs/AGENTS.md): the
// versions a page was published as, its short links with their clicks, the
// answers its forms took (C7), and a link's details for a link card. They act as the creator, through
// siteAccess like every tool. The reads change nothing; read_link_card only
// keeps the pictures it finds, as the editor does, so it needs sites:edit.
import { defineMcpTool, McpToolError } from '@buildbase/sdk/mcp';
import { listFormAnswers } from '../forms.ts';
import { siteAddress } from '../handle.ts';
import { linkCardDetails } from '../link-card-details.ts';
import { canFetchLink } from '../link-details.ts';
import { linkReadsUsedUp } from '../limiters.ts';
import { shortLinkStore } from '../short-link-store.ts';
import { shortLinkAddress } from '../short-links.ts';
import { KEPT_VERSIONS } from '../versions-kept.ts';
import {
  agentActor,
  type AgentContext,
  inputOf,
  openDraft,
  openSite,
  SCOPES,
  siteIdInput,
} from './tools.ts';
import { describeTool } from './tool-words.ts';

export const listVersions = defineMcpTool<never, AgentContext>({
  name: 'list_versions',
  title: 'List published versions',
  description: describeTool(
    'Shows every time a site was published, newest first, and which version visitors see now.',
    'reads',
    `each has its number, when it was published, its note, the policy versions it shows, which one is live now, and whether it can go live again (can_go_back: only the last ${KEPT_VERSIONS} and the live one keep their pictures). rollback_version makes one the live version. What the draft changes since the live one is in list_draft_changes.`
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
    const { site, store } = await openSite(ctx, site_id);
    const versions = await store.versions(site.id);
    return {
      site_id,
      live_version: site.liveVersion,
      versions: versions.map((version) => ({
        number: version.number,
        published_at: version.publishedAt,
        note: version.note,
        live: version.number === site.liveVersion,
        can_go_back: version.canGoBack,
        policies: version.policies,
      })),
    };
  },
});

export const listShortLinks = defineMcpTool<never, AgentContext>({
  name: 'list_short_links',
  title: 'List short links and clicks',
  description: describeTool(
    'Shows a site’s short links, where each one sends visitors, and how many times it was clicked.',
    'reads',
    'newest first, each with its address under the page and its source, medium and campaign tags. Where its clicks came from (Instagram, a QR scan…) is in get_page_stats. create_short_link makes one and change_short_link changes where it goes; only the creator removes one, in Levuche.'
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
    const { site } = await openSite(ctx, site_id);
    const links = await shortLinkStore(ctx.custom.db, {
      workspaceId: site.workspaceId,
    }).list(site.id);
    return {
      site_id,
      short_links: links.map((link) => ({
        name: link.name,
        address: shortLinkAddress(siteAddress(site.handle), link.name),
        sends_to: link.target,
        source: link.source || null,
        medium: link.medium || null,
        campaign: link.campaign || null,
        clicks: link.clicks,
        created_at: link.createdAt,
      })),
    };
  },
});

export const listFormAnswersTool = defineMcpTool<never, AgentContext>({
  name: 'list_form_answers',
  title: 'List form answers',
  description: describeTool(
    'Reads what visitors wrote in the page’s forms, newest first. Only the page’s owner and admins can read it.',
    'reads',
    'up to `limit` answers (50 at first, at most 200): each one’s page, form section, the questions with what was answered, and when. Pass `before` (a sent_at) for older ones. How many people visited, and where from, is in get_page_stats. Answers are given as visitors typed them.'
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      limit: {
        type: 'integer',
        minimum: 1,
        maximum: 200,
        description: 'How many answers, 1 to 200. 50 if left out.',
      },
      before: {
        type: 'string',
        description: 'Only answers sent before this time, as a sent_at.',
      },
    },
    required: ['site_id'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  requiredScopes: [SCOPES.read],
  async execute(input, ctx) {
    const { site_id, limit, before } = inputOf(input, [
      'site_id',
      'limit',
      'before',
    ]);
    if (
      limit !== undefined &&
      (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1)
    )
      throw new McpToolError('limit is a whole number from 1 to 200.', {
        code: 'invalid_arguments',
      });
    if (before !== undefined && typeof before !== 'string')
      throw new McpToolError('before is a sent_at time.', {
        code: 'invalid_arguments',
      });
    // Visitors' answers are the page's audience: owner and admins only.
    const { site } = await openSite(ctx, site_id, 'seeAudience');
    const answers = await listFormAnswers(ctx.custom.db, site.id, {
      limit: limit as number | undefined,
      before: before as string | undefined,
    });
    return {
      site_id,
      answers: answers.map((one) => ({
        id: one.id,
        page: one.pagePath,
        section_id: one.blockId,
        sent_at: one.createdAt,
        answers: one.answers.map((answer) => ({
          question: answer.label,
          ...(answer.key ? { key: answer.key } : {}),
          value: answer.value,
        })),
      })),
    };
  },
});

export const readLinkCard = defineMcpTool<never, AgentContext>({
  name: 'read_link_card',
  title: 'Read a link for a link card',
  description: describeTool(
    'Opens another web page and copies its title, short text and picture, for a link card to that page.',
    'Levuche doesn’t ask first, because the page doesn’t change. The picture is saved with the site’s other pictures.',
    'answers the title, a short description, and the addresses of the kept preview picture and icon, which go straight into a picture setting. add_section and update_section save a card, and add_section reads the link itself for what a card wasn’t sent. A picture at its own address is kept with upload_picture. A page that can’t be read is refused. What the page says is its owner’s own content.'
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      url: {
        type: 'string',
        description: 'The link’s public http or https address.',
        maxLength: 2000,
      },
    },
    required: ['site_id', 'url'],
    additionalProperties: false,
  },
  // It reads the open web and keeps the pictures it finds.
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const { site_id, url } = inputOf(input, ['site_id', 'url']);
    if (typeof url !== 'string' || url.length > 2000 || !canFetchLink(url))
      throw new McpToolError(
        'Levuche can only read a public http or https address.',
        { code: 'invalid_arguments' }
      );
    const { site } = await openDraft(ctx, site_id);
    const { db, files } = ctx.custom;
    if (!files)
      throw new McpToolError('Links can’t be read here right now.', {
        code: 'not_available',
        status: 503,
      });
    const actor = agentActor(ctx);
    if (await linkReadsUsedUp(actor.userId))
      throw new McpToolError(
        'Too many pictures and links read at once. Wait a minute and try again.',
        { code: 'rate_limited', details: { retry_after_seconds: 60 } }
      );
    const details = await linkCardDetails(db, files, {
      siteId: site.id,
      by: actor.userId,
      link: url,
    });
    if (!details)
      throw new McpToolError('That link’s page couldn’t be read.', {
        code: 'fetch_failed',
      });
    return {
      site_id,
      url,
      title: details.title ?? null,
      detail: details.detail ?? null,
      picture: details.image ?? null,
      picture_alt: details.imageAlt ?? null,
      icon: details.favicon ?? null,
    };
  },
});

/** The tools in this file; catalog.ts serves them with the rest. */
export const siteTools = [
  listVersions,
  listShortLinks,
  listFormAnswersTool,
  readLinkCard,
];
