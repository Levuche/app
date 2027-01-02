// Discard for AI agents (app#1083, docs/AGENTS.md): what the Publish screen
// does with What changed (#1062) and Discard changes (#1061), as three
// tools. list_draft_changes reads the parts of the draft that differ from
// the live version; discard_draft_changes puts the named parts, or all of
// them when asked in so many words, back to the live version;
// put_back_discarded_changes undoes the last discard while nothing has
// changed the draft since. The store does the work (siteStore.sinceLive,
// discardDraft, putBackDraft), so an agent's discard is the screen's own:
// kept for putting back, refused on a draft that moved on, and noted as the
// agent's on the Publish screen.
import { defineMcpTool, McpToolError } from '@buildbase/sdk/mcp';
import { changeLines, type ChangeLine } from '../change-lines.ts';
import type { SiteSnapshot } from '../db.ts';
import { changesInWords, type DraftChange } from '../draft-changes.ts';
import { appUrl } from '../site.ts';
import {
  type AgentContext,
  agentActor,
  inputOf,
  openDraft,
  openSite,
  SCOPES,
  siteIdInput,
} from './tools.ts';
import { describeTool } from './tool-words.ts';

/** The most parts one discard names: more than a full page can change. */
const MAX_KEYS = 200;

const seenInput = {
  type: 'string',
  maxLength: 40,
  description:
    'seen from list_draft_changes: the draft as you read it. A draft that has changed since is not discarded.',
} as const;

/** A change as an agent reads it: the line of What changed, and its key. */
function changeOut(
  change: DraftChange,
  line: ChangeLine,
  draft: SiteSnapshot,
  live: SiteSnapshot
) {
  const page = change.pageId
    ? (draft.pages.find((one) => one.id === change.pageId) ??
      live.pages.find((one) => one.id === change.pageId))
    : undefined;
  return {
    change_key: change.key,
    part: line.label,
    ...(line.holds ? { holds: line.holds } : {}),
    ...(line.page ? { page: line.page } : {}),
    what: line.what,
    kind: change.kind,
    ...(page && change.kind !== 'page-order' ? { path: page.path ?? '' } : {}),
    ...(change.blockId
      ? { section_id: change.blockId, section_type: change.blockType ?? null }
      : {}),
    ...(change.screen ? { screen: change.screen } : {}),
  };
}

const lines = (
  changes: readonly DraftChange[],
  draft: SiteSnapshot,
  live: SiteSnapshot
) => {
  const worded = changeLines(changes, draft, live);
  return changes.map((change, at) =>
    changeOut(change, worded[at], draft, live)
  );
};

const publishUrl = (workspaceId: string) =>
  `${appUrl}/sites/${workspaceId}/publish`;

const NOT_LIVE =
  'Nothing is live yet, so there is no live version to go back to. Change the draft with the section and design tools instead.';
const NOT_COMPARABLE =
  'The live version can’t be read right now, so the draft can’t be compared with it. The creator can roll back to a version in Levuche.';

export const listDraftChanges = defineMcpTool<never, AgentContext>({
  name: 'list_draft_changes',
  title: 'List what the draft changes',
  description: describeTool(
    'Shows what has changed on a page but isn’t live yet, as the creator sees it before publishing.',
    'reads',
    'lists each part of the draft that differs from the live version, as the Publish screen does under What changed: sections added, changed or removed, the order of sections, the design and so on. Each has a change_key for discard_draft_changes, and seen says which draft was read. can_put_back says whether the last discard can still be undone with put_back_discarded_changes. A page that isn’t live yet has no changes to list. Written policies have drafts of their own, in list_policies, and publish_site says whether the draft is ready to publish.'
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
    const access = await openSite(ctx, site_id);
    const { site, store } = access;
    const base = {
      site_id,
      live_version: site.liveVersion,
      publish_url: publishUrl(site.workspaceId),
    };
    if (site.liveVersion === null)
      return { ...base, changes: [], can_put_back: null, note: NOT_LIVE };
    const found = await store.sinceLive(site.id);
    if (!found)
      return { ...base, changes: [], can_put_back: null, note: NOT_COMPARABLE };
    const kept = await store.discarded(site.id);
    return {
      ...base,
      seen: found.site.draftChangedAt,
      changes: lines(found.changes, found.draft, found.live),
      can_put_back: kept
        ? {
            discarded_at: kept.at,
            by_agent: Boolean(kept.agent),
            what: changesInWords(kept.changes) || 'a change',
          }
        : null,
    };
  },
});

export const discardDraftChanges = defineMcpTool<never, AgentContext>({
  name: 'discard_draft_changes',
  title: 'Discard changes in the draft',
  description: describeTool(
    'Throws away changes that aren’t live yet, so those parts of the page are again as visitors see them.',
    'Levuche doesn’t ask first, because visitors see no change. It can be undone, but only until someone changes the page again.',
    'an added section is taken off, a removed one comes back, a changed one reads as it does on the live page. Takes the seen that list_draft_changes gives, and either change_keys for some parts or all: true for every change. put_back_discarded_changes undoes the discard until anyone changes the draft, and the creator can too in Levuche. A policy’s own draft is not part of this (discard_policy_draft).'
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      seen: seenInput,
      change_keys: {
        type: 'array',
        items: { type: 'string', maxLength: 200 },
        minItems: 1,
        maxItems: MAX_KEYS,
        description:
          'The change_key of each part to discard, from list_draft_changes.',
      },
      all: {
        type: 'boolean',
        description:
          'true discards every change in the draft. Send it in place of change_keys, never with them.',
      },
    },
    required: ['site_id', 'seen'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const { site_id, seen, change_keys, all } = inputOf(input, [
      'site_id',
      'seen',
      'change_keys',
      'all',
    ]);
    const access = await openDraft(ctx, site_id);
    const { site, store } = access;
    if (typeof seen !== 'string' || !seen)
      throw new McpToolError(
        'seen is text, from list_draft_changes. Call it first.',
        { code: 'invalid_arguments' }
      );
    const everything = all === true;
    const named =
      Array.isArray(change_keys) &&
      change_keys.length > 0 &&
      change_keys.length <= MAX_KEYS &&
      change_keys.every((key) => typeof key === 'string' && key.length <= 200)
        ? [...new Set(change_keys as string[])]
        : null;
    if (change_keys !== undefined && !named)
      throw new McpToolError(
        `change_keys is a list of 1 to ${MAX_KEYS} change_key texts, from list_draft_changes.`,
        { code: 'invalid_arguments' }
      );
    if (all !== undefined && typeof all !== 'boolean')
      throw new McpToolError('all is true or left out.', {
        code: 'invalid_arguments',
      });
    // Leaving the parts out never means all of them.
    if (everything === Boolean(named))
      throw new McpToolError(
        'Send change_keys for the parts to discard, or all: true for every change. One of the two, not both.',
        { code: 'invalid_arguments' }
      );
    if (site.liveVersion === null)
      throw new McpToolError(NOT_LIVE, { code: 'conflict' });
    const found = await store.sinceLive(site.id);
    if (!found) throw new McpToolError(NOT_COMPARABLE, { code: 'conflict' });
    if (found.site.draftChangedAt !== seen) changed();
    if (named) {
      const now = new Set(found.changes.map((change) => change.key));
      const unknown = named.filter((key) => !now.has(key));
      if (unknown.length)
        throw new McpToolError(
          'Some change_keys name no change in the draft. Call list_draft_changes for the current ones. Nothing was discarded.',
          {
            code: 'invalid_arguments',
            details: { unknown_change_keys: unknown },
          }
        );
    } else if (found.changes.length === 0) nothing();
    const actor = agentActor(ctx);
    const result = await store.discardDraft(
      site.id,
      actor.userId,
      seen,
      named ?? undefined,
      actor.clientId ?? 'unknown'
    );
    if (!result.ok) {
      if (result.reason === 'changed') changed();
      if (result.reason === 'busy')
        throw new McpToolError(
          'The draft kept changing while it was read, so nothing was discarded. Try again in a moment.',
          { code: 'conflict', retryable: true }
        );
      if (result.reason === 'gone')
        throw new McpToolError(NOT_LIVE, { code: 'conflict' });
      nothing();
    }
    return {
      site_id,
      discarded: lines(result.changes, found.draft, found.live),
      still_changed: result.left.length,
      next:
        result.left.length === 0
          ? 'The draft is the live version again. put_back_discarded_changes undoes this while nothing changes the draft; tell the creator what you discarded.'
          : 'Those parts read as visitors see them; the rest of the draft is as it was. put_back_discarded_changes undoes this while nothing changes the draft; tell the creator what you discarded.',
      publish_url: publishUrl(site.workspaceId),
    };
  },
});

function changed(): never {
  throw new McpToolError(
    'The draft changed after you read it, so nothing was discarded. Call list_draft_changes again, look at what it holds now, then discard.',
    { code: 'conflict' }
  );
}

function nothing(): never {
  throw new McpToolError(
    'Those parts already are as visitors see them, so nothing was discarded.',
    { code: 'conflict' }
  );
}

export const putBackDiscardedChanges = defineMcpTool<never, AgentContext>({
  name: 'put_back_discarded_changes',
  title: 'Put discarded changes back',
  description: describeTool(
    'Undoes the last time changes were thrown away, by the creator or an assistant.',
    'draft',
    'the draft is again as it was just before the discard (discard_draft_changes). Only while nothing has changed the draft since and the same version is live; list_draft_changes says so in can_put_back. put_back_page brings back a page instead.'
  ),
  inputSchema: {
    type: 'object',
    properties: { site_id: siteIdInput },
    required: ['site_id'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const { site_id } = inputOf(input, ['site_id']);
    const access = await openDraft(ctx, site_id);
    const { site, store } = access;
    const result = await store.putBackDraft(site.id, agentActor(ctx).userId);
    if (!result.ok)
      throw new McpToolError(
        result.reason === 'busy'
          ? 'The draft changed while the discard was being put back, so nothing was put back. Call list_draft_changes to see what it holds now.'
          : 'There is no discard to put back: nothing was discarded, or the draft has changed since. Call list_draft_changes to see what the draft holds now.',
        { code: 'conflict' }
      );
    return {
      site_id,
      put_back: changesInWords(result.changes) || 'a change',
      next: 'The draft is as it was before the discard. Call list_draft_changes to see what it changes now.',
      publish_url: publishUrl(site.workspaceId),
    };
  },
});

export const discardTools = [
  listDraftChanges,
  discardDraftChanges,
  putBackDiscardedChanges,
];
