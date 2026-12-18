// publish_site (docs/AGENTS.md): the hand-off from an AI agent to the
// creator. It never publishes. It checks the draft the way the Publish sheet
// does and gives the address where the creator looks the changes over and
// presses Publish themselves; that sheet lists what agents changed. For a
// page that sells or has pack sections it also runs the selling checks
// (#192), the same list as the sheet and publishSite, and reports their
// codes; for a page of free sections its answer is as it always was.
import { defineMcpTool } from '@buildbase/sdk/mcp';
import { hasDraftChanges } from '../db.ts';
import { keptFiles } from '../files.ts';
import { buildbase } from '../buildbase-config.ts';
import { exampleLeftovers } from '../example-leftovers.ts';
import { policyStore } from '../policy-store.ts';
import { PRIVACY_REMINDER_WORDS } from '../legal.ts';
import {
  draftFiles,
  draftPrivacyReminder,
  publishProblems,
} from '../publish.ts';
import { loadSellingContext, sellingSources } from '../selling.ts';
import { CREATOR_SELLING_WORDS } from '../selling-copy.ts';
import {
  gateLine,
  needsSellingCheck,
  type SellingCheck,
  type SellingContext,
} from '../selling/gates.ts';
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
    'Gets a site ready to publish: says what still needs fixing and gives publish_url, where the creator looks over what changed and presses Publish themselves. privacy_reminder, when there is one, says the page sells products or asks visitors for their details and has no Privacy policy yet: a reminder, never a block. example_content, when there is any, lists the sections that still show made-up words, sample links or sample pictures from the example the page began as: tell the creator before they publish, since visitors would take it for theirs. A reminder too, never a block. It never publishes: give the creator publish_url, or publish with publish_draft, which asks them first unless they chose otherwise. For a page that sells, selling.gates lists by code what holds it back; only the creator can fix those, in Levuche, and publish_draft refuses such a page.',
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
    const access = await openSite(ctx, site_id, 'publish');
    const { site, store } = access;
    const draft = await store.draft(site.id);
    const fixes = draft
      ? publishProblems(
          draft,
          await keptFiles(ctx.custom.db, site.id, draftFiles(draft))
        )
      : [];
    const changes = hasDraftChanges(site);
    const policies = draft
      ? await policyStore(ctx.custom.db, {
          workspaceId: site.workspaceId,
        }).list(site.id)
      : [];
    const selling =
      draft && needsSellingCheck(draft)
        ? await loadSellingContext({
            db: ctx.custom.db,
            workspaceId: site.workspaceId,
            site,
            draft,
            legal: draft.legal,
            policies,
            paid: access.paid,
            members: access.members,
            env: process.env,
            sources: sellingSources(
              {
                serverUrl: buildbase.serverUrl,
                sessionId: ctx.auth.sessionId,
                packs: access.packs,
              },
              ctx.custom.selling
            ),
          })
        : null;
    // The editor's and Publish screen's reminder to add a Privacy policy,
    // the same check (draftPrivacyReminder), only when there's one to give.
    const remind = draft ? draftPrivacyReminder(draft, policies) : null;
    // What the page still shows of the example it began as (#583), the
    // Publish screen's note: a reminder too.
    const leftovers = draft ? exampleLeftovers(draft) : [];
    const free = {
      site_id,
      publish_url: `${appUrl}/sites/${site.workspaceId}/publish`,
      has_unpublished_changes: changes,
      needs_fixing: fixes.map((fix) => ({
        section_id: fix.blockId,
        label: fix.label,
        problems: fix.problems,
      })),
      ...(remind
        ? {
            privacy_reminder: {
              why: remind,
              line: PRIVACY_REMINDER_WORDS[remind],
            },
          }
        : {}),
      ...(leftovers.length
        ? {
            example_content: leftovers.map((section) => ({
              section_id: section.blockId,
              label: section.label,
              still_has: section.what,
            })),
          }
        : {}),
      next: fixes.length
        ? 'Fix what needs_fixing lists, then call publish_site again.'
        : changes
          ? 'Give the creator publish_url. They look over the changes and press Publish.'
          : 'Nothing new to publish: the live page already shows this draft.',
    };
    if (!selling) return free;
    const held = sellingHeld(selling.check);
    return {
      ...free,
      selling: sellingOutput(site.workspaceId, selling),
      next: fixes.length
        ? free.next
        : selling.check.state === 'cant-check'
          ? `${CREATOR_SELLING_WORDS.publish.cantCheck.line}.`
          : held
            ? CREATOR_SELLING_WORDS.publish.agentFixFirst
            : free.next,
    };
  },
});

const sellingHeld = (check: SellingCheck) =>
  check.state === 'cant-check' ||
  (check.state === 'checked' && check.gates.length > 0);

/**
 * The selling checks as an agent reads them: each gate's code and the
 * line the creator reads, the same as the Publish sheet's.
 */
export function sellingOutput(
  workspaceId: string,
  { check, context }: { check: SellingCheck; context: SellingContext | null }
) {
  if (check.state !== 'checked')
    return {
      state: check.state,
      gates: [],
      line: CREATOR_SELLING_WORDS.publish.cantCheck.line,
    };
  return {
    state: check.state,
    gates: check.gates.map((gate) => {
      const shown = gateLine(gate, { workspaceId, prices: context?.prices });
      return {
        code: gate.code,
        section_id: gate.blockId,
        label: gate.section,
        line: shown.line,
        fix: shown.fix,
      };
    }),
    payouts_paused: check.payoutsPaused,
    goes_on_sale: check.gates.length ? 0 : check.sales.length,
  };
}
