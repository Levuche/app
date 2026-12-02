// publish_site (docs/AGENTS.md): the hand-off from an AI agent to the
// creator. It never publishes. It checks the draft the way the Publish sheet
// does and gives the address where the creator looks the changes over and
// presses Publish themselves; that sheet lists what agents changed.
import { defineMcpTool } from '@buildbase/sdk/mcp';
import { hasDraftChanges } from '../db.ts';
import { keptFiles } from '../files.ts';
import { draftFiles, publishProblems } from '../publish.ts';
import { appUrl } from '../site.ts';
import {
  type AgentContext,
  inputOf,
  openSite,
  SCOPES,
  siteIdInput,
} from './tools.ts';

export const publishSite = defineMcpTool<never, AgentContext>({
  name: 'publish_site',
  title: 'Ask the creator to publish',
  description:
    'Gets a site ready to publish: says what still needs fixing and gives publish_url, where the creator looks over what changed and presses Publish themselves. It never publishes: give the creator publish_url, or publish with publish_draft, which asks them first unless they chose otherwise.',
  inputSchema: {
    type: 'object',
    properties: { site_id: siteIdInput },
    required: ['site_id'],
    additionalProperties: false,
  },
  // It changes nothing, but only someone who can publish may ask.
  annotations: { readOnlyHint: true, openWorldHint: false },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const { site_id } = inputOf(input, ['site_id']);
    const { site, store } = await openSite(ctx, site_id, true);
    const draft = await store.draft(site.id);
    const fixes = draft
      ? publishProblems(
          draft,
          await keptFiles(ctx.custom.db, site.id, draftFiles(draft))
        )
      : [];
    const changes = hasDraftChanges(site);
    return {
      site_id,
      publish_url: `${appUrl}/sites/${site.workspaceId}/publish`,
      has_unpublished_changes: changes,
      needs_fixing: fixes.map((fix) => ({
        section_id: fix.blockId,
        label: fix.label,
        problems: fix.problems,
      })),
      next: fixes.length
        ? 'Fix what needs_fixing lists, then call publish_site again.'
        : changes
          ? 'Give the creator publish_url. They look over the changes and press Publish.'
          : 'Nothing new to publish: the live page already shows this draft.',
    };
  },
});
