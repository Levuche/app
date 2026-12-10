// Showcase pages for the Levuche team's own agents (#565, owner 8 Dec
// 2026): make a page the team member made into a showcase for a creator's
// Instagram account, and make a share link for it to send by direct
// message. Only someone on the team (src/lib/staff.ts, checked again on
// every call from their Buildbase profile) gets anything; everyone else is
// told the tool isn't for them. The team member must be on the page's team
// too, as on the Showcases screen they made it from their own account.
import { defineMcpTool, McpToolError } from '@buildbase/sdk/mcp';
import { siteAddress } from '../handle.ts';
import {
  readShowcaseFor,
  showcaseName,
  SHARE_FOR,
  SHOWCASE_DAYS,
} from '../showcase.ts';
import {
  currentShowcaseLink,
  makeShowcase,
  setShowcasePermanent,
  shareShowcase,
} from '../showcase-store.ts';
import { restoreShowcase } from '../showcase-takedowns.ts';
import { appUrl } from '../site.ts';
import { isStaff } from '../staff.ts';
import {
  type AgentContext,
  inputOf,
  openSite,
  SCOPES,
  siteIdInput,
} from './tools.ts';
import type { McpToolContext } from '@buildbase/sdk/mcp';

/** The person behind the agent, when they're on the Levuche team. */
async function staffOnly(ctx: McpToolContext<AgentContext>) {
  const profile = await ctx.bb.users.getProfile().catch(() => null);
  if (!profile || !isStaff(profile))
    throw new McpToolError(
      'This tool is for the Levuche team only. Your account isn’t on the team.',
      { code: 'forbidden' }
    );
  return profile;
}

const MADE: Record<string, string> = {
  'no-page': 'That page is paused or deleted, so it can’t be a showcase.',
  published:
    'That page has been published, so it is public already and can’t be a showcase. Make a new page for the creator instead.',
  'removed-before':
    'That account asked for a page made for it to come down, so it can’t be a showcase again.',
};

export const makeShowcaseTool = defineMcpTool<never, AgentContext>({
  name: 'make_showcase',
  title: 'Make a page a showcase (Levuche team only)',
  description:
    'Levuche team only. Makes a page you made, and have never published, a showcase for a creator’s Instagram account: it can’t be published, its address shows nothing, and it opens only at share links, with a Preview only badge, until the creator claims it by paying. It ends 30 days later if nobody claims it. Use only what the creator shows in public. Then make a link with share_showcase_link. Call it again on a showcase with `permanent` to keep it, or stop keeping it, as an example for levuche.com/showcases: a permanent showcase never ends, its links never end, nobody can claim or remove it, and anyone can make a page as a copy of it.',
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      instagram: {
        type: 'string',
        description:
          'The creator’s Instagram account, as @name or its profile link.',
        maxLength: 120,
      },
      permanent: {
        type: 'boolean',
        description:
          'true keeps it for good as an example (no end date, share links that never end, no claim or removal); false makes it an ordinary showcase again (ends in 30 days, links in 15 days, can be claimed). Leave out to keep it as it is.',
      },
    },
    required: ['site_id', 'instagram'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: false, openWorldHint: false },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const profile = await staffOnly(ctx);
    const {
      site_id,
      instagram,
      permanent: keep,
    } = inputOf(input, ['site_id', 'instagram', 'permanent']);
    const account = readShowcaseFor(instagram);
    if (!account)
      throw new McpToolError(
        'instagram is the account as @name or its profile link.',
        { code: 'invalid_arguments' }
      );
    const { site } = await openSite(ctx, site_id, 'edit');
    const made = await makeShowcase(ctx.custom.db, {
      siteId: site.id,
      account,
      by: profile.id,
    });
    if (made !== 'made')
      throw new McpToolError(MADE[made] ?? 'It can’t be a showcase now.', {
        code: 'not_now',
      });
    if (
      typeof keep === 'boolean' &&
      (await setShowcasePermanent(ctx.custom.db, site.id, keep)) ===
        'claim-paying'
    )
      throw new McpToolError(
        'It wasn’t made permanent: someone is at the checkout for this page now. A page a creator is claiming is never made permanent (app#739).',
        { code: 'not_now' }
      );
    return {
      site_id,
      address: siteAddress(site.handle),
      made_for: showcaseName(account),
      ...(typeof keep === 'boolean' ? { permanent: keep } : {}),
      next: 'Make a link to send them with share_showcase_link.',
      screen: `${appUrl}/staff/showcases?q=${encodeURIComponent(site.handle)}`,
    };
  },
});

export const shareShowcaseLink = defineMcpTool<never, AgentContext>({
  name: 'share_showcase_link',
  title: 'Get a share link for a showcase (Levuche team only)',
  description: `Levuche team only. Gives the showcase’s working share link that ends last, so the same link is sent again, or makes one when none works (or when new_link is true). A new link works for ${SHARE_FOR} (never past the showcase’s own end). Send it only by direct message to the account it was made for. Older links end on their own time. Don’t post the link anywhere public, unless the showcase is permanent (make_showcase with permanent): then the link never ends and is meant for levuche.com/showcases.`,
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      new_link: {
        type: 'boolean',
        description:
          'true makes a new link even when one still works. Leave out to get the working one.',
      },
    },
    required: ['site_id'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: false, openWorldHint: false },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const profile = await staffOnly(ctx);
    const { site_id, new_link } = inputOf(input, ['site_id', 'new_link']);
    const { site } = await openSite(ctx, site_id);
    const kept =
      new_link === true
        ? null
        : await currentShowcaseLink(ctx.custom.db, site.id);
    const made =
      kept ?? (await shareShowcase(ctx.custom.db, site.id, profile.id));
    if (!made)
      throw new McpToolError(
        'No link made: this page isn’t a showcase now, or it has ended or is paused.',
        { code: 'not_now' }
      );
    return {
      site_id,
      link: `${appUrl}/showcase/${made.token}`,
      works_until: made.permanent ? 'never (permanent)' : made.endsAt,
      made_now: !kept,
      send_to: made.permanent
        ? 'Anywhere public, such as levuche.com/showcases: it’s a permanent example.'
        : 'Only the account it was made for, by direct message.',
    };
  },
});

const NOT_RESTORED: Record<string, string> = {
  'not-removed': 'That page isn’t removed now, so there is nothing to restore.',
  'not-team':
    'Not restored: someone who wasn’t signed in as the Levuche team removed it, and it may have been the creator. A removal like that stays. Only a Levuche admin can override it, on Showcase pages in the team’s screens, with a written reason.',
  'reason-needed': 'Give a reason, so the log says why.',
  'not-now': 'Not restored: the page is paused, deleted or claimed now.',
};

export const restoreShowcaseTool = defineMcpTool<never, AgentContext>({
  name: 'restore_showcase',
  title: 'Restore a removed showcase (Levuche team only)',
  description: `Levuche team only. Brings back a showcase that a Levuche team member removed from its share link by mistake: it is a showcase again (not permanent) with its old end date, or ${SHOWCASE_DAYS} days from now if that has passed, and you get a new link that works for ${SHARE_FOR}. Refused when the removal came from anyone who wasn’t signed in as the team, since that may have been the creator: those stay removed. The reason is kept in the team’s log.`,
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      reason: {
        type: 'string',
        description: 'Why it’s being restored, for the team’s log.',
        minLength: 3,
        maxLength: 500,
      },
    },
    required: ['site_id', 'reason'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: false, openWorldHint: false },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const profile = await staffOnly(ctx);
    const { site_id, reason } = inputOf(input, ['site_id', 'reason']);
    if (typeof reason !== 'string' || reason.trim().length < 3)
      throw new McpToolError('Give a reason, so the log says why.', {
        code: 'invalid_arguments',
      });
    const { site } = await openSite(ctx, site_id);
    const done = await restoreShowcase(ctx.custom.db, {
      siteId: site.id,
      by: profile.id,
      reason,
    });
    if (done.result !== 'restored')
      throw new McpToolError(
        NOT_RESTORED[done.result] ?? NOT_RESTORED['not-now'],
        { code: done.result === 'not-team' ? 'forbidden' : 'not_now' }
      );
    return {
      site_id,
      restored: true,
      link: `${appUrl}/showcase/${done.token}`,
      works_until: done.endsAt,
      send_to: 'Only the account it was made for, by direct message.',
    };
  },
});

export const showcaseTools = [
  makeShowcaseTool,
  shareShowcaseLink,
  restoreShowcaseTool,
];
