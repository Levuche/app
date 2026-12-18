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
  doNotContactFor,
  leadOfSite,
  leadShareLink,
  linkLeadSite,
  makeLeadShowcase,
  tooManyLinks,
} from '../lead-pages.ts';
import { isLeadPlatform, LEAD_PLATFORMS, type LeadActor } from '../leads.ts';
import { pageRefuse } from './lead-tools.ts';
import {
  parseShowcaseKey,
  readShowcaseFor,
  showcaseName,
  showcaseLinkPath,
} from '../showcase.ts';
import {
  currentShowcaseLink,
  makeShowcase,
  setShowcasePermanent,
  shareShowcase,
  type CurrentLink,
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

/** The team member behind the agent, as a lead's history records them. */
function agentOf(ctx: McpToolContext<AgentContext>, userId: string): LeadActor {
  const claims = ctx.auth.claims as { client_id?: unknown } | undefined;
  return {
    userId,
    via: 'agent',
    clientId: typeof claims?.client_id === 'string' ? claims.client_id : null,
  };
}

/** Refused when the page or account is a do-not-contact lead's (B9). */
async function refuseDoNotContact(
  db: AgentContext['db'],
  of: Parameters<typeof doNotContactFor>[1]
) {
  const blocked = await doNotContactFor(db, of);
  if (blocked)
    throw new McpToolError(
      `Refused: this is lead ${blocked.leadId} (${blocked.displayName}), marked Do not contact. No showcase or link is made for them.`,
      { code: 'not_allowed' }
    );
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
    'Levuche team only. Makes a page you made, and have never published, a showcase for a creator’s account on any platform (Instagram, TikTok, YouTube, X, Threads, LinkedIn, Facebook, a website or an email): it can’t be published, its address shows nothing, and it opens only at share links, with a Preview only badge, until the creator claims it by paying. It doesn’t end: it stays a showcase until it’s claimed, removed or made ordinary. Use only what the creator shows in public. Pass lead_id to make it for that lead: the page is linked to the lead (link_lead_site) and, with no account, the showcase is for the lead’s account to message first; a lead marked do_not_contact, or an account of one, is refused. Then make a link with share_showcase_link. Call it again on a showcase with `permanent` to keep it, or stop keeping it, as an example for levuche.com/showcases: nobody can claim or remove a permanent showcase, its link may be shown in public, and anyone can make a page as a copy of it.',
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      account: {
        type: 'string',
        description:
          'The creator’s account, as its profile link, or @name with `platform` (Instagram when left out). Leave out with lead_id to use the lead’s account to message first.',
        maxLength: 200,
      },
      platform: {
        type: 'string',
        enum: [...LEAD_PLATFORMS],
        description: 'The platform a bare @name is on.',
      },
      lead_id: {
        type: 'string',
        description: 'The lead it is for, from find_lead or list_leads.',
      },
      instagram: {
        type: 'string',
        description: 'Older name for `account`, for an Instagram account.',
        maxLength: 120,
      },
      permanent: {
        type: 'boolean',
        description:
          'true keeps it as an example (no claim or removal, its link may be shown in public); false makes it an ordinary showcase again (its links stop working at once, and it can be claimed). Leave out to keep it as it is.',
      },
    },
    required: ['site_id'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: false, openWorldHint: false },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const profile = await staffOnly(ctx);
    const actor = agentOf(ctx, profile.id);
    const {
      site_id,
      account: typedAccount,
      platform,
      lead_id,
      instagram,
      permanent: keep,
    } = inputOf(input, [
      'site_id',
      'account',
      'platform',
      'lead_id',
      'instagram',
      'permanent',
    ]);
    const typed = typedAccount ?? instagram;
    if (typed !== undefined && typeof typed !== 'string')
      throw new McpToolError('account is text.', { code: 'invalid_arguments' });
    const account = typed
      ? readShowcaseFor(typed, isLeadPlatform(platform) ? platform : undefined)
      : null;
    if (typed && !account)
      throw new McpToolError(
        'account is the creator’s profile link, or @name with platform.',
        { code: 'invalid_arguments' }
      );
    if (lead_id !== undefined && typeof lead_id !== 'string')
      throw new McpToolError('lead_id is text.', { code: 'invalid_arguments' });
    const { site } = await openSite(ctx, site_id, 'edit');
    const db = ctx.custom.db;
    // A page linked to a lead is always made for that lead (phase 2).
    const leadId = lead_id ?? (await leadOfSite(db, site.id))?.id ?? null;
    let madeFor = account;
    if (leadId) {
      const linked = await linkLeadSite(db, leadId, site.id, actor);
      if (!linked.ok) pageRefuse(linked);
      const made = await makeLeadShowcase(db, leadId, account, actor);
      if (!made.ok) pageRefuse(made);
      madeFor = made.account;
    } else if (
      !account &&
      typeof keep === 'boolean' &&
      parseShowcaseKey(site.showcaseFor)
    ) {
      // Called again on a showcase with only `permanent`, as the
      // description says: it stays made for the same account.
      madeFor = parseShowcaseKey(site.showcaseFor);
    } else {
      if (!account)
        throw new McpToolError(
          'Send the account it’s for, or the lead_id of the lead it’s for.',
          { code: 'invalid_arguments' }
        );
      await refuseDoNotContact(db, { siteId: site.id, account });
      const made = await makeShowcase(db, {
        siteId: site.id,
        account,
        by: profile.id,
      });
      if (made !== 'made')
        throw new McpToolError(MADE[made] ?? 'It can’t be a showcase now.', {
          code: 'not_now',
        });
    }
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
      made_for: showcaseName(madeFor!),
      ...(leadId ? { lead_id: leadId } : {}),
      ...(typeof keep === 'boolean' ? { permanent: keep } : {}),
      next: 'Make a link to send them with share_showcase_link.',
      screen: `${appUrl}/staff/showcases?q=${encodeURIComponent(site.handle)}`,
    };
  },
});

export const shareShowcaseLink = defineMcpTool<never, AgentContext>({
  name: 'share_showcase_link',
  title: 'Get a share link for a showcase (Levuche team only)',
  description:
    'Levuche team only. Gives the showcase’s working share link, so the same link is sent again, or makes one when none works (or when new_link is true). Links don’t end: a new link turns the older one off, and the team can turn links off on Showcase pages in the team’s screens. Send it only by direct message to the account it was made for. A page of a lead marked do_not_contact gets no link. Don’t post the link anywhere public, unless the showcase is permanent (make_showcase with permanent): then it is meant for levuche.com/showcases.',
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      new_link: {
        type: 'boolean',
        description:
          'true makes a new link even when one still works, and turns the older one off. Leave out to get the working one.',
      },
      lead_id: {
        type: 'string',
        description:
          'The lead the page is linked to, to check it is the right page.',
      },
    },
    required: ['site_id'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: false, openWorldHint: false },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const profile = await staffOnly(ctx);
    const actor = agentOf(ctx, profile.id);
    const { site_id, new_link, lead_id } = inputOf(input, [
      'site_id',
      'new_link',
      'lead_id',
    ]);
    const { site } = await openSite(ctx, site_id);
    const db = ctx.custom.db;
    const lead = await leadOfSite(db, site.id);
    if (lead_id !== undefined && lead?.id !== lead_id)
      throw new McpToolError(
        'That page isn’t linked to that lead. Link it with link_lead_site first.',
        { code: 'not_allowed' }
      );
    let made: CurrentLink | null;
    let kept = false;
    if (lead) {
      // The lead's history notes the link, and its limit applies (C8).
      const result = await leadShareLink(db, lead.id, actor, {
        fresh: new_link === true,
      });
      if (!result.ok) pageRefuse(result);
      made = result.link;
      kept = !result.madeNow;
    } else {
      const showcase = await db
        .prepare('SELECT showcase_for AS key FROM sites WHERE id = ?1')
        .bind(site.id)
        .first<{ key: string | null }>();
      await refuseDoNotContact(db, {
        siteId: site.id,
        account: parseShowcaseKey(showcase?.key ?? null),
      });
      const current =
        new_link === true ? null : await currentShowcaseLink(db, site.id);
      kept = Boolean(current);
      if (!current && (await tooManyLinks(db, profile.id)))
        pageRefuse({ ok: false, kind: 'too-many-links' });
      made = current ?? (await shareShowcase(db, site.id, profile.id));
    }
    if (!made)
      throw new McpToolError(
        'No link made: this page isn’t a showcase now, or it was removed or is paused.',
        { code: 'not_now' }
      );
    return {
      site_id,
      link: `${appUrl}${showcaseLinkPath(made.token, made.handle)}`,
      works_until: 'never: until it’s turned off or a new link replaces it',
      made_now: !kept,
      ...(lead ? { lead_id: lead.id } : {}),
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
  description: `Levuche team only. Brings back a showcase that a Levuche team member removed from its share link by mistake: it is a showcase again (not permanent), and you get a new link, which doesn’t end. Refused when the removal came from anyone who wasn’t signed in as the team, since that may have been the creator: those stay removed. The reason is kept in the team’s log.`,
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
      link: `${appUrl}${showcaseLinkPath(done.token, done.handle)}`,
      works_until: 'never: until it’s turned off or a new link replaces it',
      send_to: 'Only the account it was made for, by direct message.',
    };
  },
});

export const showcaseTools = [
  makeShowcaseTool,
  shareShowcaseLink,
  restoreShowcaseTool,
];
