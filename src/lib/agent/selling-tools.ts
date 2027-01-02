// get_selling_status (#193, docs/AGENTS.md): what an AI agent may know
// about a page's selling, read only. Agents draft and creators commit
// (levuche-selling D10): an agent may draft a download product, its price,
// files and release and pick it in a draft section (product-tools.ts,
// #787), but no tool accepts terms, sets up payments, puts anything on
// sale, publishes a product, buys or refunds. This one reads where selling
// stands, so the agent can tell the creator what's left for them to do in
// Levuche.
import { defineMcpTool } from '@buildbase/sdk/mcp';
import { buildbase } from '../buildbase-config.ts';
import { policyStore } from '../policy-store.ts';
import { sectionName } from '../section-menu.ts';
import { loadSellingStatus, sellingSources } from '../selling.ts';
import { CREATOR_SELLING_WORDS } from '../selling-copy.ts';
import { sellingSections } from '../selling/gates.ts';
import { sellingRecords } from '../selling/records.ts';
import { addedByAgents, saleNote } from '../selling/sale-note.ts';
import { sellingVisible } from '../selling/switches.ts';
import { sellingOutput } from './publish-tool.ts';
import {
  type AgentContext,
  inputOf,
  openSite,
  SCOPES,
  siteIdInput,
} from './tools.ts';
import { describeTool } from './tool-words.ts';

/**
 * What the fee is made of, by name only: the creator sees the numbers in
 * Levuche, from the page's fee rule, before anything goes on sale. No
 * number is ever written here (levuche-selling rule 2).
 */
export const FEE_RULE_SHAPE = {
  charged: 'on_each_sale',
  split: ['buyer_pays', 'levuche_fee', 'card_fee_about', 'you_get_about'],
  numbers: 'shown_to_the_creator_in_levuche',
  line: CREATOR_SELLING_WORDS.agent.status.feeRule,
} as const;

export const getSellingStatus = defineMcpTool<never, AgentContext>({
  name: 'get_selling_status',
  title: 'Read where selling stands on a page',
  description: describeTool(
    'Shows whether a site is ready to take orders, and what is still left for the creator to do.',
    'reads',
    'whether the page sells at all, whether the creator is ready to sell, whether their Seller terms are current, which sections are on the live page for buyers, each selling section of the draft and what holds it back, and what the fee is made of. Only the creator takes the next steps, in Levuche. The products themselves are in list_products, and publish_site says whether the whole draft is ready to publish.'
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
    const words = CREATOR_SELLING_WORDS.agent.status;
    // A page whose selling staff turned off sells nothing: nothing more
    // is read. The not-in-pilot name stays, so clients keep working.
    if (!sellingVisible(site, process.env))
      return {
        site_id,
        selling: 'not-in-pilot',
        line: words.notInPilot,
        fee_rule: FEE_RULE_SHAPE,
      };

    const draft = (await store.draft(site.id)) ?? { pages: [], legal: null };
    const [status, changes, live] = await Promise.all([
      loadSellingStatus({
        db: ctx.custom.db,
        workspaceId: site.workspaceId,
        site,
        draft,
        legal: draft.legal,
        policies: await policyStore(ctx.custom.db, {
          workspaceId: site.workspaceId,
        }).list(site.id),
        paid: access.paid,
        members: access.members,
        env: process.env,
        sources: sellingSources(
          {
            serverUrl: buildbase.serverUrl,
            sessionId: ctx.auth.sessionId,
          },
          ctx.custom.selling
        ),
      }),
      store.agentChanges(site.id, site.livePublishedAt),
      site.liveVersion === null
        ? Promise.resolve([])
        : sellingRecords(ctx.custom.db, site.workspaceId).pinnedSales(
            site.id,
            site.liveVersion
          ),
    ]);
    if (!status)
      return {
        site_id,
        selling: 'cant-check',
        line: CREATOR_SELLING_WORDS.publish.cantCheck.line,
        fee_rule: FEE_RULE_SHAPE,
      };

    const { check, context } = status;
    const added = addedByAgents(changes);
    const blocks = new Map(
      draft.pages.flatMap((page) => page.blocks.map((b) => [b.id, b]))
    );
    const checks =
      check.state === 'free'
        ? null
        : sellingOutput(site.workspaceId, { check, context });
    const sales = new Set(
      check.state === 'checked' ? check.sales.map((sale) => sale.blockId) : []
    );
    return {
      site_id,
      selling: 'checked',
      takes_orders: context.open,
      seller: context.seller
        ? context.seller.canSell
          ? 'ready'
          : 'not-ready'
        : 'not-set-up',
      payouts_paused: Boolean(
        context.seller?.canSell && context.seller.payoutsPaused
      ),
      account_holder: context.holder,
      terms: context.terms.current
        ? { current: true, version: context.terms.version }
        : {
            current: false,
            reason: context.terms.reason,
            version: context.terms.version,
          },
      policies: context.policies,
      live: {
        version: site.liveVersion,
        sections_on_sale: live.map((sale) => ({
          section_id: sale.blockId,
          name: sectionName(blocks.get(sale.blockId)?.type ?? 'featured-pack'),
        })),
      },
      draft_sections: sellingSections(draft).map((section) => {
        const block = blocks.get(section.blockId);
        const note = block ? saleNote(block, added.has(section.blockId)) : null;
        return {
          section_id: section.blockId,
          name: section.label,
          state:
            section.sell === undefined
              ? 'not-on-sale'
              : sales.has(section.blockId)
                ? 'goes-on-sale'
                : 'needs-fix',
          added_by_assistant: added.has(section.blockId),
          ...(note ? { note } : {}),
        };
      }),
      ...(checks ? { checks } : {}),
      fee_rule: FEE_RULE_SHAPE,
      next: words.next,
    };
  },
});

/** The selling tools: one, and it only reads. */
export const sellingTools = [getSellingStatus];
