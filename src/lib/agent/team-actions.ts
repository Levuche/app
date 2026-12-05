// The team group (docs/AGENTS.md, "Ask or Allow", permission sites:team):
// who works on a page, inviting someone, changing a teammate's role,
// removing a teammate, and withdrawing an invitation. The team lives in
// Buildbase (the page's workspace), as on the dashboard's Users tab, and
// only an admin of the page changes it, as there. An agent never removes
// the creator themselves, so it can't lock them out of their own page.
// While a page can sell, its account holder (selling/holder.ts, #187) is
// never removed or made anything but an admin, whether an agent asks or
// the creator approves the request in the dashboard: both run through
// prepare and run here.
import type { ScopedActions } from '@buildbase/sdk';
import { defineMcpTool, McpToolError } from '@buildbase/sdk/mcp';
import { buildbase } from '../buildbase-config.ts';
import { siteAddress } from '../handle.ts';
import type { Actor } from '../ops/access.ts';
import { CREATOR_SELLING_WORDS } from '../selling-copy.ts';
import { type HolderSite, holderChangeRefused } from '../selling/holder.ts';
import { actorSite, type HeldAction, heldTool } from './held.ts';
import {
  type AgentContext,
  agentActor,
  inputOf,
  siteIdInput,
} from './tools.ts';

/** The roles a page's team has (docs/SITES.md, "Roles and checks"). */
export const TEAM_ROLES = ['admin', 'editor', 'viewer'] as const;
type TeamRole = (typeof TEAM_ROLES)[number];

const ROLE_WORDS: Record<TeamRole, string> = {
  admin: 'an admin (everything, including the team and buying)',
  editor: 'an editor (changes and publishes the page)',
  viewer: 'a viewer (looks at the page, changes nothing)',
};

const address = (handle: string) => `https://${siteAddress(handle)}`;

const ROLE_INPUT = {
  type: 'string',
  enum: [...TEAM_ROLES],
  description:
    'admin (everything, including the team and buying), editor (changes and publishes the page) or viewer (looks at it).',
} as const;

const USER_INPUT = {
  type: 'string',
  description: 'The teammate’s user_id, from list_team.',
  pattern: '^[A-Za-z0-9_-]{1,64}$',
} as const;

function roleOf(value: unknown): TeamRole {
  if (!(TEAM_ROLES as readonly unknown[]).includes(value))
    throw new McpToolError('role is admin, editor or viewer.', {
      code: 'invalid_arguments',
    });
  return value as TeamRole;
}

function emailOf(value: unknown) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (
    email.length > 254 ||
    !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(email)
  )
    throw new McpToolError('email is one email address.', {
      code: 'invalid_arguments',
    });
  return email;
}

function userIdOf(value: unknown) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(value))
    throw new McpToolError('user_id is a teammate’s id, from list_team.', {
      code: 'invalid_arguments',
    });
  return value;
}

/** Buildbase's team calls for this actor, or the refusal. */
function teamOf(actor: Actor): Pick<ScopedActions, 'users' | 'invitations'> {
  if (!actor.team)
    throw new McpToolError('Levuche can’t reach the team from here.', {
      code: 'not_now',
    });
  return actor.team;
}

/** A teammate as an agent sees them. */
interface Teammate {
  user_id: string;
  name: string | null;
  email: string | null;
  role: string;
  is_you: boolean;
}

async function teammates(actor: Actor, workspaceId: string) {
  const rows = await teamOf(actor).users.list(workspaceId);
  return rows.map((row): Teammate => {
    const user = typeof row.user === 'string' ? null : row.user;
    const id = typeof row.user === 'string' ? row.user : row.user._id;
    return {
      user_id: id,
      name: user?.name || null,
      email: user?.email || null,
      role: row.role,
      is_you: id === actor.userId,
    };
  });
}

async function pendingInvitations(actor: Actor, workspaceId: string) {
  const rows = await teamOf(actor).invitations.list(workspaceId);
  return rows
    .filter((row) => row.status === 'invited')
    .map((row) => ({
      invitation_id: row._id,
      email: row.email,
      role: row.role,
      invited_at: row.invitedAt,
    }));
}

/** Buildbase's refusal, in the creator's words; anything else is rethrown. */
function teamRefusal(error: unknown): never {
  if (error instanceof McpToolError) throw error;
  const { status } = (error ?? {}) as { status?: number };
  if (status === 409)
    throw new McpToolError('That person is already on the team or invited.', {
      code: 'conflict',
    });
  if (status === 429)
    throw new McpToolError('Buildbase asks to wait a moment. Try again soon.', {
      code: 'rate_limited',
    });
  if (status === 400 || status === 403 || status === 404)
    throw new McpToolError(
      'Buildbase said no. A page keeps at least one admin, and some changes are only for its owner.',
      { code: 'forbidden' }
    );
  throw error;
}

/** The page's team: an admin's read, like the Users tab. */
export const listTeam = defineMcpTool<never, AgentContext>({
  name: 'list_team',
  title: 'See who works on a page',
  description:
    'The page’s teammates (user_id, name, email, role, and which one is the creator) and the invitations still waiting. Only an admin of the page can see the team.',
  inputSchema: {
    type: 'object',
    properties: { site_id: siteIdInput },
    required: ['site_id'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  requiredScopes: ['sites:team'],
  async execute(input, ctx) {
    const { site_id: siteId } = inputOf(input, ['site_id']);
    const actor = agentActor(ctx);
    const { site } = await actorSite(actor, ctx.custom.db, siteId, {
      admin: true,
    });
    try {
      const [members, invitations] = await Promise.all([
        teammates(actor, site.workspaceId),
        pendingInvitations(actor, site.workspaceId),
      ]);
      return { site_id: site.workspaceId, members, invitations };
    } catch (error) {
      teamRefusal(error);
    }
  },
});

export const inviteToTeam: HeldAction = {
  tool: 'invite_to_team',
  group: 'team',
  title: 'Invite someone to work on a page',
  description:
    'Emails someone an invitation to join the page’s team with a role. Only an admin of the page can.',
  properties: {
    site_id: siteIdInput,
    email: {
      type: 'string',
      description: 'Their email address, as the creator gave it.',
      maxLength: 254,
    },
    role: ROLE_INPUT,
  },
  required: ['site_id', 'email', 'role'],
  destructive: false,
  async prepare(actor, env, input) {
    const email = emailOf(input.email);
    const role = roleOf(input.role);
    const { site } = await actorSite(actor, env.db, input.site_id, {
      admin: true,
    });
    try {
      const [members, invitations] = await Promise.all([
        teammates(actor, site.workspaceId),
        pendingInvitations(actor, site.workspaceId),
      ]);
      if (members.some((one) => one.email?.toLowerCase() === email))
        throw new McpToolError(`${email} is already on the team.`, {
          code: 'nothing_to_change',
        });
      if (invitations.some((one) => one.email.toLowerCase() === email))
        throw new McpToolError(`${email} is already invited.`, {
          code: 'nothing_to_change',
        });
    } catch (error) {
      teamRefusal(error);
    }
    return {
      workspaceId: site.workspaceId,
      args: { site_id: site.workspaceId, email, role },
      summary: `Email ${email} an invitation to work on ${address(site.handle)} as ${ROLE_WORDS[role]}.`,
      basis: { invited: false, handle: site.handle },
    };
  },
  async run(actor, env, args) {
    const email = emailOf(args.email);
    const role = roleOf(args.role);
    const { site } = await actorSite(actor, env.db, args.site_id, {
      admin: true,
    });
    try {
      const sent = await teamOf(actor).invitations.create(
        site.workspaceId,
        email,
        role,
        buildbase.redirectUrl || undefined
      );
      return { invited: email, role, invitation_id: sent._id };
    } catch (error) {
      teamRefusal(error);
    }
  },
};

/** A teammate other than the creator, checked, or the refusal. */
async function otherTeammate(actor: Actor, workspaceId: string, id: string) {
  if (id === actor.userId)
    throw new McpToolError(
      'An agent can’t change or remove the creator themselves.',
      { code: 'forbidden' }
    );
  let found: Teammate | undefined;
  try {
    found = (await teammates(actor, workspaceId)).find(
      (one) => one.user_id === id
    );
  } catch (error) {
    teamRefusal(error);
  }
  if (!found)
    throw new McpToolError('No teammate with that user_id. Call list_team.', {
      code: 'not_found',
    });
  return found;
}

/**
 * Refuses a change that would remove the page's account holder for
 * selling, or make them anything but an admin, while the page can sell.
 */
function keepHolder(
  site: HolderSite,
  id: string,
  change: { remove: true } | { role: string }
) {
  if (holderChangeRefused(site, process.env, id, change))
    throw new McpToolError(CREATOR_SELLING_WORDS.holder.refused, {
      code: 'forbidden',
    });
}

const who = (one: Teammate) =>
  one.name && one.email
    ? `${one.name} (${one.email})`
    : (one.email ?? one.name ?? 'This teammate');

export const changeTeamRole: HeldAction = {
  tool: 'change_team_role',
  group: 'team',
  title: 'Change what a teammate can do',
  description:
    'Gives a teammate another role on the page. Only an admin of the page can, and never for the creator themselves.',
  properties: { site_id: siteIdInput, user_id: USER_INPUT, role: ROLE_INPUT },
  required: ['site_id', 'user_id', 'role'],
  destructive: false,
  async prepare(actor, env, input) {
    const id = userIdOf(input.user_id);
    const role = roleOf(input.role);
    const { site } = await actorSite(actor, env.db, input.site_id, {
      admin: true,
    });
    const one = await otherTeammate(actor, site.workspaceId, id);
    keepHolder(site, id, { role });
    if (one.role === role)
      throw new McpToolError(`They are already ${role}.`, {
        code: 'nothing_to_change',
      });
    return {
      workspaceId: site.workspaceId,
      args: { site_id: site.workspaceId, user_id: id, role },
      summary: `Make ${who(one)} ${ROLE_WORDS[role]} on ${address(site.handle)}, in place of ${one.role}.`,
      basis: { role: one.role, handle: site.handle },
    };
  },
  async run(actor, env, args) {
    const id = userIdOf(args.user_id);
    const role = roleOf(args.role);
    const { site } = await actorSite(actor, env.db, args.site_id, {
      admin: true,
    });
    await otherTeammate(actor, site.workspaceId, id);
    // Again when it runs: selling may have started since it was asked.
    keepHolder(site, id, { role });
    try {
      await teamOf(actor).users.updateRole(site.workspaceId, id, role);
    } catch (error) {
      teamRefusal(error);
    }
    return { user_id: id, role };
  },
};

export const removeFromTeam: HeldAction = {
  tool: 'remove_from_team',
  group: 'team',
  title: 'Remove a teammate',
  description:
    'Takes someone off the page’s team, so they can no longer open it in Levuche. Only an admin of the page can, and never the creator themselves.',
  properties: { site_id: siteIdInput, user_id: USER_INPUT },
  required: ['site_id', 'user_id'],
  destructive: true,
  async prepare(actor, env, input) {
    const id = userIdOf(input.user_id);
    const { site } = await actorSite(actor, env.db, input.site_id, {
      admin: true,
    });
    const one = await otherTeammate(actor, site.workspaceId, id);
    keepHolder(site, id, { remove: true });
    return {
      workspaceId: site.workspaceId,
      args: { site_id: site.workspaceId, user_id: id },
      summary: `Remove ${who(one)}, now ${one.role}, from ${address(site.handle)}. They can no longer open it in Levuche.`,
      basis: { role: one.role, member: true, handle: site.handle },
    };
  },
  async run(actor, env, args) {
    const id = userIdOf(args.user_id);
    const { site } = await actorSite(actor, env.db, args.site_id, {
      admin: true,
    });
    await otherTeammate(actor, site.workspaceId, id);
    keepHolder(site, id, { remove: true });
    try {
      await teamOf(actor).users.remove(site.workspaceId, id);
    } catch (error) {
      teamRefusal(error);
    }
    return { removed: id };
  },
};

function invitationIdOf(value: unknown) {
  if (typeof value !== 'string' || !/^[0-9a-f]{24}$/.test(value))
    throw new McpToolError('invitation_id is from list_team.', {
      code: 'invalid_arguments',
    });
  return value;
}

async function waitingInvitation(
  actor: Actor,
  workspaceId: string,
  id: string
) {
  let found;
  try {
    found = (await pendingInvitations(actor, workspaceId)).find(
      (one) => one.invitation_id === id
    );
  } catch (error) {
    teamRefusal(error);
  }
  if (!found)
    throw new McpToolError(
      'No invitation waiting with that invitation_id. Call list_team.',
      { code: 'not_found' }
    );
  return found;
}

export const withdrawInvitation: HeldAction = {
  tool: 'withdraw_invitation',
  group: 'team',
  title: 'Withdraw an invitation',
  description:
    'Withdraws an invitation that hasn’t been accepted, so its link stops working. Only an admin of the page can.',
  properties: {
    site_id: siteIdInput,
    invitation_id: {
      type: 'string',
      description: 'The invitation_id, from list_team.',
      pattern: '^[0-9a-f]{24}$',
    },
  },
  required: ['site_id', 'invitation_id'],
  destructive: false,
  async prepare(actor, env, input) {
    const id = invitationIdOf(input.invitation_id);
    const { site } = await actorSite(actor, env.db, input.site_id, {
      admin: true,
    });
    const one = await waitingInvitation(actor, site.workspaceId, id);
    return {
      workspaceId: site.workspaceId,
      args: { site_id: site.workspaceId, invitation_id: id },
      summary: `Withdraw the invitation for ${one.email} to work on ${address(site.handle)}. Its link stops working.`,
      basis: { invited: true, handle: site.handle },
    };
  },
  async run(actor, env, args) {
    const id = invitationIdOf(args.invitation_id);
    const { site } = await actorSite(actor, env.db, args.site_id, {
      admin: true,
    });
    await waitingInvitation(actor, site.workspaceId, id);
    try {
      await teamOf(actor).invitations.revoke(site.workspaceId, id);
    } catch (error) {
      teamRefusal(error);
    }
    return { withdrawn: id };
  },
};

export const teamActions = [
  inviteToTeam,
  changeTeamRole,
  removeFromTeam,
  withdrawInvitation,
];
export const teamTools = teamActions.map(heldTool);
