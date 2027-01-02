// The team group (docs/AGENTS.md, "Ask or Allow", permission sites:team):
// who works on a page, inviting someone, changing a teammate's role,
// removing a teammate, and withdrawing an invitation. The team lives in
// Buildbase (the page's workspace), as on Settings → Team (#434), and only
// the owner or an admin changes it, as there. An agent never removes the
// creator themselves, so it can't lock them out of their own page. Roles
// are worded from permissions.ts, as on the Team screen (#439), and only
// the owner and admins make someone an admin (`rolesToGive`).
import type { ScopedActions } from '@buildbase/sdk';
import { defineMcpTool, McpToolError } from '@buildbase/sdk/mcp';
import { buildbase } from '../buildbase-config.ts';
import { shownEmail } from '../guest.ts';
import { siteAddress } from '../handle.ts';
import type { Actor } from '../ops/access.ts';
import {
  aRole,
  ROLE_SCOPE,
  rolesToGive,
  TEAM_ROLES,
  type TeamRole,
  WHO_GIVES_ADMIN,
} from '../permissions.ts';
import { actorSite, type HeldAction, heldTool } from './held.ts';
import {
  type AgentContext,
  agentActor,
  inputOf,
  roleRefusal,
  siteIdInput,
} from './tools.ts';
import { describeTool } from './tool-words.ts';

/** A role and what it may do: "an editor (changes and publishes the page)". */
const roleWords = (role: TeamRole) => `${aRole(role)} (${ROLE_SCOPE[role]})`;

const address = (handle: string) => `https://${siteAddress(handle)}`;

const ROLE_INPUT = {
  type: 'string',
  enum: [...TEAM_ROLES],
  description: `${TEAM_ROLES.map((role) => `${role} (${ROLE_SCOPE[role]})`).join(', ')}. ${WHO_GIVES_ADMIN}`,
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

/**
 * The role, when the creator may give it on this page, or the refusal: only
 * the owner and admins make someone an admin (#434, #439).
 */
function givable(
  access: Parameters<typeof rolesToGive>[0],
  role: TeamRole
): TeamRole {
  if (!rolesToGive(access).includes(role))
    throw new McpToolError(roleRefusal(WHO_GIVES_ADMIN), {
      code: 'forbidden',
    });
  return role;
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
  /** The page's owner, who can't be changed or removed. */
  is_owner: boolean;
  is_you: boolean;
}

async function teammates(
  actor: Actor,
  workspaceId: string,
  ownerId: string | null
) {
  const rows = await teamOf(actor).users.list(workspaceId);
  return rows.map((row): Teammate => {
    const user = typeof row.user === 'string' ? null : row.user;
    const id = typeof row.user === 'string' ? row.user : row.user._id;
    return {
      user_id: id,
      name: user?.name || null,
      // A guest's address is a placeholder (#1109), never shown.
      email: shownEmail(user) || null,
      role: row.role,
      is_owner: id === ownerId,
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
  description: describeTool(
    'Shows who works on a page, what each person can do, and which invitations are still waiting. Only the page’s owner and admins can see it.',
    'reads',
    'each teammate has user_id, name, email, role, which one is the page’s owner and which one is the creator you act for. change_team_role and remove_from_team take a user_id from here, and withdraw_invitation an invitation_id; invite_to_team adds someone.'
  ),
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
    const { site, ownerId } = await actorSite(actor, ctx.custom.db, siteId, {
      allow: 'seeInvitations',
    });
    try {
      const [members, invitations] = await Promise.all([
        teammates(actor, site.workspaceId, ownerId),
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
    'Emails someone an invitation to help with the site. The creator sees what that person will be able to do before saying yes. Only the site’s owner or an admin can do this.',
  details:
    'They join with the role sent. Someone already on the team or invited is refused: change_team_role changes a teammate’s role, and withdraw_invitation takes back an invitation.',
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
  openWorld: true,
  async prepare(actor, env, input) {
    const email = emailOf(input.email);
    const access = await actorSite(actor, env.db, input.site_id, {
      allow: 'invite',
    });
    const { site, ownerId } = access;
    const role = givable(access, roleOf(input.role));
    try {
      const [members, invitations] = await Promise.all([
        teammates(actor, site.workspaceId, ownerId),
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
      summary: `Email ${email} an invitation to work on ${address(site.handle)} as ${roleWords(role)}.`,
      basis: { invited: false, handle: site.handle },
    };
  },
  async run(actor, env, args) {
    const email = emailOf(args.email);
    const access = await actorSite(actor, env.db, args.site_id, {
      allow: 'invite',
    });
    const { site } = access;
    const role = givable(access, roleOf(args.role));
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

/**
 * A teammate other than the creator and the page's owner, checked, or the
 * refusal: nobody changes the owner's role or removes them (#439).
 */
async function otherTeammate(
  actor: Actor,
  workspaceId: string,
  id: string,
  ownerId: string | null
) {
  if (id === actor.userId)
    throw new McpToolError(
      'An agent can’t change or remove the creator themselves.',
      { code: 'forbidden' }
    );
  if (id === ownerId)
    throw new McpToolError(
      'That’s the page’s owner. Nobody can change their role or remove them.',
      { code: 'forbidden' }
    );
  let found: Teammate | undefined;
  try {
    found = (await teammates(actor, workspaceId, ownerId)).find(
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

const who = (one: Teammate) =>
  one.name && one.email
    ? `${one.name} (${one.email})`
    : (one.email ?? one.name ?? 'This teammate');

export const changeTeamRole: HeldAction = {
  tool: 'change_team_role',
  group: 'team',
  title: 'Change what a teammate can do',
  description:
    'Changes what a teammate can do on the page, such as editing or only looking. Only the site’s owner or an admin can do this.',
  details:
    'Gives them another role, never the creator themselves. remove_from_team takes them off the page.',
  properties: { site_id: siteIdInput, user_id: USER_INPUT, role: ROLE_INPUT },
  required: ['site_id', 'user_id', 'role'],
  destructive: true,
  async prepare(actor, env, input) {
    const id = userIdOf(input.user_id);
    const access = await actorSite(actor, env.db, input.site_id, {
      allow: 'changeRole',
    });
    const { site, ownerId } = access;
    const role = givable(access, roleOf(input.role));
    const one = await otherTeammate(actor, site.workspaceId, id, ownerId);
    if (one.role === role)
      throw new McpToolError(`They are already ${role}.`, {
        code: 'nothing_to_change',
      });
    return {
      workspaceId: site.workspaceId,
      args: { site_id: site.workspaceId, user_id: id, role },
      summary: `Make ${who(one)} ${roleWords(role)} on ${address(site.handle)}, in place of ${one.role}.`,
      basis: { role: one.role, handle: site.handle },
    };
  },
  async run(actor, env, args) {
    const id = userIdOf(args.user_id);
    const access = await actorSite(actor, env.db, args.site_id, {
      allow: 'changeRole',
    });
    const { site, ownerId } = access;
    const role = givable(access, roleOf(args.role));
    await otherTeammate(actor, site.workspaceId, id, ownerId);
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
    'Takes someone off the page’s team, so they can’t open it in Levuche any more. Only the site’s owner or an admin can do this.',
  details:
    'Never the creator themselves. change_team_role lets them do less instead.',
  properties: { site_id: siteIdInput, user_id: USER_INPUT },
  required: ['site_id', 'user_id'],
  destructive: true,
  async prepare(actor, env, input) {
    const id = userIdOf(input.user_id);
    const { site, ownerId } = await actorSite(actor, env.db, input.site_id, {
      allow: 'removeMember',
    });
    const one = await otherTeammate(actor, site.workspaceId, id, ownerId);
    return {
      workspaceId: site.workspaceId,
      args: { site_id: site.workspaceId, user_id: id },
      summary: `Remove ${who(one)}, now ${one.role}, from ${address(site.handle)}. They can no longer open it in Levuche.`,
      basis: { role: one.role, member: true, handle: site.handle },
    };
  },
  async run(actor, env, args) {
    const id = userIdOf(args.user_id);
    const { site, ownerId } = await actorSite(actor, env.db, args.site_id, {
      allow: 'removeMember',
    });
    await otherTeammate(actor, site.workspaceId, id, ownerId);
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
    'Takes back an invitation that wasn’t accepted yet, so its link stops working. Only the site’s owner or an admin can do this.',
  details: 'Someone who has joined is taken off with remove_from_team.',
  properties: {
    site_id: siteIdInput,
    invitation_id: {
      type: 'string',
      description: 'The invitation_id, from list_team.',
      pattern: '^[0-9a-f]{24}$',
    },
  },
  required: ['site_id', 'invitation_id'],
  destructive: true,
  async prepare(actor, env, input) {
    const id = invitationIdOf(input.invitation_id);
    const { site } = await actorSite(actor, env.db, input.site_id, {
      allow: 'invite',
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
      allow: 'invite',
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
