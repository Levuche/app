// The rest of the live page group (docs/AGENTS.md, "Ask or Allow",
// permission sites:live): short links and published policies, which change
// what visitors get at once. The same rules as the dashboard's forms
// (short-link-actions.ts, policies/policy-actions.ts): admins and editors
// make and change short links and publish policies; a policy goes on the
// live page now only when the page is bought and has a live version.
// Removing a short link or a published policy stays with the creator, as
// neither can be undone.
import { isSafeHref } from '@levuche/ui';
import { McpToolError } from '@buildbase/sdk/mcp';
import { draftSaveStore, PART } from '../draft-saves.ts';
import { fullLink } from '../full-link.ts';
import { siteAddress } from '../handle.ts';
import { hintsLeft, policyNote } from '../policies.ts';
import { canRepublish, policyStore } from '../policy-store.ts';
import { shortLinkStore } from '../short-link-store.ts';
import {
  checkShortLink,
  LINK_TAGS,
  type LinkTag,
  MAX_LINK_NAME,
  MAX_LINK_TAG,
  MAX_LINK_TARGET,
  MAX_SHORT_LINKS,
  shortLinkAddress,
  type ShortLinkFields,
} from '../short-links.ts';
import type { Actor } from '../ops/access.ts';
import { SITE_PUBLISH } from '../permissions.ts';
import {
  type ActionEnv,
  actorSite,
  flag,
  type HeldAction,
  heldTool,
  refusal,
} from './held.ts';
import { siteIdInput } from './tools.ts';

const NOTE_LENGTH = 200;

const address = (handle: string) => `https://${siteAddress(handle)}`;

const invalid = (message: string) =>
  new McpToolError(message, { code: 'invalid_arguments' });

/* Short links */

const nameInput = {
  type: 'string',
  maxLength: MAX_LINK_NAME,
  description:
    'The short link’s name, the part after /go/: small letters, numbers and dashes, such as spring-sale.',
};

const tagInput = (tag: LinkTag) => ({
  type: ['string', 'null'],
  maxLength: MAX_LINK_TAG,
  description: `The utm_${tag} tag added to the address, such as ${
    { source: 'instagram', medium: 'bio', campaign: 'spring-sale' }[tag]
  }.`,
});

const tagInputs = Object.fromEntries(
  LINK_TAGS.map((tag) => [tag, tagInput(tag)])
);

/** Text, or nothing (undefined); null empties it. */
function textOf(value: unknown, name: string): string | undefined {
  if (value === undefined) return undefined;
  if (value === null) return '';
  if (typeof value !== 'string') throw invalid(`${name} is text or null.`);
  return value;
}

/** The checked fields, or a refusal naming what to fix. */
function checkedLink(
  form: Record<string, string>,
  options: { taken?: ReadonlySet<string>; withName: boolean }
): ShortLinkFields {
  const checked = checkShortLink(form, { isSafeHref, ...options });
  if (checked.errors)
    throw new McpToolError(
      Object.entries(checked.errors)
        .map(
          ([field, why]) => `${field === 'target' ? 'sends_to' : field}: ${why}`
        )
        .join(' '),
      { code: 'invalid_arguments' }
    );
  return checked.fields;
}

const tagsSaid = (fields: Pick<ShortLinkFields, LinkTag>) => {
  const set = LINK_TAGS.filter((tag) => fields[tag]).map(
    (tag) => `${tag} ${fields[tag]}`
  );
  return set.length ? `, tagged ${set.join(', ')}` : '';
};

async function newLink(
  actor: Actor,
  env: ActionEnv,
  input: Record<string, unknown>
) {
  const access = await actorSite(actor, env.db, input.site_id, {
    allow: 'edit',
  });
  const { site } = access;
  const target = textOf(input.sends_to, 'sends_to') ?? '';
  const form: Record<string, string> = {
    name: textOf(input.name, 'name') ?? '',
    target: fullLink(target.trim()),
  };
  for (const tag of LINK_TAGS) form[tag] = textOf(input[tag], tag) ?? '';
  const links = shortLinkStore(env.db, { workspaceId: site.workspaceId });
  const existing = await links.list(site.id);
  const fields = checkedLink(form, {
    taken: new Set(existing.map((link) => link.name)),
    withName: true,
  });
  if (existing.length >= MAX_SHORT_LINKS)
    throw new McpToolError(
      `A page has up to ${MAX_SHORT_LINKS} short links. The creator can remove one they don’t use in Levuche.`,
      { code: 'not_now' }
    );
  return { site, links, fields };
}

export const createShortLink: HeldAction = {
  tool: 'create_short_link',
  group: 'live',
  title: 'Make a short link',
  description:
    'Makes a short link, such as maya.levuche.page/go/spring, that is easy to share and counts its clicks.',
  details:
    'Sends visitors on to another https address, with optional tracking tags. It works while the page is live. Its name can’t change later, but change_short_link changes where it goes. list_short_links lists the ones there are.',
  properties: {
    site_id: siteIdInput,
    name: nameInput,
    sends_to: {
      type: 'string',
      maxLength: MAX_LINK_TARGET,
      description:
        'The full https address visitors go on to. Not another short link.',
    },
    ...tagInputs,
  },
  required: ['site_id', 'name', 'sends_to'],
  destructive: false,
  async prepare(actor, env, input) {
    const { site, fields } = await newLink(actor, env, input);
    const at = shortLinkAddress(siteAddress(site.handle), fields.name);
    return {
      workspaceId: site.workspaceId,
      args: {
        site_id: site.workspaceId,
        name: fields.name,
        sends_to: fields.target,
        source: fields.source,
        medium: fields.medium,
        campaign: fields.campaign,
      },
      summary: `Make the short link ${at}, sending visitors to ${fields.target}${tagsSaid(fields)}. It works at once while the page is live.`,
      basis: { handle: site.handle },
    };
  },
  async run(actor, env, args) {
    const { site, links, fields } = await newLink(actor, env, args);
    const made = await links.create(site.id, fields, actor.userId);
    if (made === 'taken')
      throw new McpToolError('Another short link has this name now.', {
        code: 'not_now',
      });
    if (made === 'full' || !made)
      throw new McpToolError('The short link wasn’t made. Try again.', {
        code: 'not_now',
      });
    return {
      name: made.name,
      address: shortLinkAddress(siteAddress(site.handle), made.name),
      sends_to: made.target,
    };
  },
};

async function changedLink(
  actor: Actor,
  env: ActionEnv,
  input: Record<string, unknown>
) {
  const access = await actorSite(actor, env.db, input.site_id, {
    allow: 'edit',
  });
  const { site } = access;
  const name = textOf(input.name, 'name');
  if (!name)
    throw invalid('name is the short link’s name, from list_short_links.');
  const links = shortLinkStore(env.db, { workspaceId: site.workspaceId });
  const link = (await links.list(site.id)).find((one) => one.name === name);
  if (!link)
    throw new McpToolError(
      'No short link with that name. Call list_short_links for them.',
      { code: 'not_found' }
    );
  const target = textOf(input.sends_to, 'sends_to');
  const form: Record<string, string> = {
    target: target === undefined ? link.target : fullLink(target.trim()),
  };
  for (const tag of LINK_TAGS) form[tag] = textOf(input[tag], tag) ?? link[tag];
  const fields = checkedLink(form, { withName: false });
  const was = {
    target: link.target,
    source: link.source,
    medium: link.medium,
    campaign: link.campaign,
  };
  if (
    fields.target === was.target &&
    LINK_TAGS.every((tag) => fields[tag] === was[tag])
  )
    throw new McpToolError(
      'The short link already goes there, so nothing changes.',
      {
        code: 'nothing_to_change',
      }
    );
  return { site, links, link, fields, was };
}

export const changeShortLink: HeldAction = {
  tool: 'change_short_link',
  group: 'live',
  title: 'Change where a short link goes',
  description:
    'Changes where a short link sends visitors. The short link and its number of clicks are kept.',
  details:
    'Also its tracking tags. Leave out what stays the same; null empties a tag. It works while the page is live. create_short_link makes a new one.',
  properties: {
    site_id: siteIdInput,
    name: {
      ...nameInput,
      description: 'The short link’s name, from list_short_links.',
    },
    sends_to: {
      type: 'string',
      maxLength: MAX_LINK_TARGET,
      description: 'The new full https address visitors go on to.',
    },
    ...tagInputs,
  },
  required: ['site_id', 'name'],
  destructive: true,
  async prepare(actor, env, input) {
    const { site, link, fields, was } = await changedLink(actor, env, input);
    const at = shortLinkAddress(siteAddress(site.handle), link.name);
    return {
      workspaceId: site.workspaceId,
      args: {
        site_id: site.workspaceId,
        name: link.name,
        sends_to: fields.target,
        source: fields.source,
        medium: fields.medium,
        campaign: fields.campaign,
      },
      summary: `Change ${at} to send visitors to ${fields.target}${tagsSaid(fields)}, in place of ${was.target}${tagsSaid(was)}. It works at once while the page is live.`,
      basis: { handle: site.handle, short_link: was },
    };
  },
  async run(actor, env, args) {
    const { site, links, link, fields } = await changedLink(actor, env, args);
    const { target, source, medium, campaign } = fields;
    if (
      !(await links.update(site.id, link.id, {
        target,
        source,
        medium,
        campaign,
      }))
    )
      throw new McpToolError('The short link didn’t change. Try again.', {
        code: 'not_now',
      });
    // So a teammate's save over it names this person's agent (#437).
    await draftSaveStore(env.db, { workspaceId: site.workspaceId }).stamp(
      site.id,
      PART.shortLink(link.id),
      actor.userId,
      'agent'
    );
    return {
      name: link.name,
      address: shortLinkAddress(siteAddress(site.handle), link.name),
      sends_to: fields.target,
    };
  },
};

/* Published policies */

const policyIdInput = {
  type: 'string',
  description: 'The policy’s id, from list_policies.',
};

async function openPolicy(
  actor: Actor,
  env: ActionEnv,
  input: Record<string, unknown>
) {
  const access = await actorSite(actor, env.db, input.site_id, {
    allow: 'edit',
  });
  const { site } = access;
  if (typeof input.policy_id !== 'string')
    throw invalid('policy_id is text, from list_policies.');
  const policies = policyStore(env.db, { workspaceId: site.workspaceId });
  const policy = await policies.get(site.id, input.policy_id);
  if (!policy)
    throw new McpToolError(
      'No policy with that policy_id. Call list_policies for them.',
      { code: 'not_found' }
    );
  return { access, policies, policy };
}

/** Whether the live page can take a policy now, or the refusal. */
function onLivePageNow(access: Awaited<ReturnType<typeof actorSite>>) {
  // A new page version is publishing, so it needs SITE_PUBLISH too.
  if (!access.can(SITE_PUBLISH))
    throw new McpToolError(refusal('publish'), { code: 'forbidden' });
  if (!access.paid)
    throw new McpToolError(
      'This page hasn’t been bought yet, so nothing goes on the live page. The creator can buy it on the Publish screen in Levuche.',
      { code: 'needs_buying' }
    );
  if (!canRepublish(access.site))
    throw new McpToolError(
      'The page has no live version yet, so the policy shows once the page is published (publish_draft).',
      { code: 'not_now' }
    );
}

const noteOf = (value: unknown) => {
  // null is what a request keeps for "no note", read again on Confirm.
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.length > NOTE_LENGTH)
    throw invalid(`note is text of up to ${NOTE_LENGTH} characters.`);
  return policyNote(value);
};

async function publishable(
  actor: Actor,
  env: ActionEnv,
  input: Record<string, unknown>
) {
  const now =
    input.on_live_page_now === undefined || input.on_live_page_now === null
      ? false
      : flag(input.on_live_page_now, 'on_live_page_now');
  const note = noteOf(input.note);
  const opened = await openPolicy(actor, env, input);
  const { access, policy } = opened;
  if (!policy.draft)
    throw new McpToolError(
      'This policy has no draft to publish. Change it with update_policy first.',
      { code: 'nothing_to_publish' }
    );
  // The starting hints are for the creator, never for visitors (#517).
  const left = hintsLeft(policy.draft.body);
  if (left.length)
    throw new McpToolError(
      `The draft still has the starting hints under ${left.map((one) => `“${one}”`).join(', ')}. Ask the creator what to write there and change it with update_policy first.`,
      { code: 'invalid_arguments' }
    );
  if (now) onLivePageNow(access);
  const number = (policy.history[0]?.number ?? 0) + 1;
  return { ...opened, now, note, number, title: policy.draft.title };
}

export const publishPolicy: HeldAction = {
  tool: 'publish_policy',
  group: 'live',
  title: 'Publish a policy',
  description:
    'Publishes a policy, such as the Privacy policy. Visitors see it right away or the next time the site is published; the creator sees which before saying yes.',
  details:
    'Publishes its draft as its next version. Visitors see it with the page’s next publish, or at once with on_live_page_now: true, as a new page version with only this policy changed (unfinished page edits never go out). Requires an existing policy draft with none of the starting hints left in it. A version already published goes on or off the live page with set_policy_on_live_page.',
  properties: {
    site_id: siteIdInput,
    policy_id: policyIdInput,
    note: {
      type: ['string', 'null'],
      maxLength: NOTE_LENGTH,
      description: `A short note for the policy's list of versions, up to ${NOTE_LENGTH} characters.`,
    },
    on_live_page_now: {
      type: ['boolean', 'null'],
      description:
        'true to put it on the live page at once; leave out for the next publish.',
    },
  },
  required: ['site_id', 'policy_id'],
  destructive: true,
  async prepare(actor, env, input) {
    const { access, policy, now, note, number, title } = await publishable(
      actor,
      env,
      input
    );
    const { site } = access;
    return {
      workspaceId: site.workspaceId,
      args: {
        site_id: site.workspaceId,
        policy_id: policy.id,
        note,
        on_live_page_now: now,
      },
      summary: now
        ? `Publish “${title}” as version ${number} and put it on ${address(site.handle)} now, as a new page version with only this policy changed.`
        : `Publish “${title}” as version ${number}. Visitors to ${address(site.handle)} see it with your next publish.`,
      basis: {
        handle: site.handle,
        policy_draft: policy.draft?.updatedAt ?? null,
        policy_newest: policy.history[0]?.number ?? null,
        ...(now ? { live_version: site.liveVersion } : {}),
      },
    };
  },
  async run(actor, env, args) {
    const { access, policies, policy, now, note, title } = await publishable(
      actor,
      env,
      args
    );
    const { site, store } = access;
    const number = await policies.publish(site.id, policy.id, {
      note: note
        ? `${note} (by an AI assistant)`
        : 'Published by an AI assistant',
      by: actor.userId,
    });
    if (!number)
      throw new McpToolError('The policy wasn’t published. Try again.', {
        code: 'not_now',
      });
    const live = now
      ? await store.republish(
          site.id,
          actor.userId,
          `${title}, version ${number}`,
          {
            policyId: policy.id,
            keep: true,
          }
        )
      : null;
    return {
      policy_id: policy.id,
      version: number,
      on_live_page: now ? Boolean(live) : false,
      ...(live ? { live_version: live } : {}),
    };
  },
};

async function liveable(
  actor: Actor,
  env: ActionEnv,
  input: Record<string, unknown>
) {
  const keep = flag(input.on_live_page, 'on_live_page');
  const opened = await openPolicy(actor, env, input);
  const { access, policy } = opened;
  onLivePageNow(access);
  const newest = policy.history[0] ?? null;
  if (keep && !newest)
    throw new McpToolError(
      'This policy was never published. Publish it with publish_policy.',
      { code: 'not_now' }
    );
  if (keep && policy.liveNumber === newest!.number)
    throw new McpToolError(
      `The live page already shows version ${newest!.number}.`,
      { code: 'nothing_to_change' }
    );
  if (!keep && policy.liveNumber === null)
    throw new McpToolError('The live page doesn’t show this policy.', {
      code: 'nothing_to_change',
    });
  const title = newest?.title ?? policy.draft?.title ?? 'Policy';
  return { ...opened, keep, newest, title };
}

export const setPolicyOnLivePage: HeldAction = {
  tool: 'set_policy_on_live_page',
  group: 'live',
  title: 'Put a policy on the live page, or take it off',
  description:
    'Puts a policy on the page visitors see now, or takes it off. Nothing else on the page changes.',
  details:
    'Puts the policy’s newest published version there, as a new page version with only this policy changed; unfinished page edits never go out. A policy’s unpublished draft is published with publish_policy, which can put it on the live page too.',
  properties: {
    site_id: siteIdInput,
    policy_id: policyIdInput,
    on_live_page: {
      type: 'boolean',
      description:
        'true to put its newest version on the live page, false to take it off.',
    },
  },
  required: ['site_id', 'policy_id', 'on_live_page'],
  destructive: true,
  async prepare(actor, env, input) {
    const { access, policy, keep, newest, title } = await liveable(
      actor,
      env,
      input
    );
    const { site } = access;
    return {
      workspaceId: site.workspaceId,
      args: {
        site_id: site.workspaceId,
        policy_id: policy.id,
        on_live_page: keep,
      },
      summary: keep
        ? `Put version ${newest!.number} of “${title}” on ${address(site.handle)} now, as a new page version with only this policy changed.`
        : `Take “${title}” off ${address(site.handle)} now, as a new page version with only this policy changed.`,
      basis: {
        handle: site.handle,
        live_version: site.liveVersion,
        policy_newest: newest?.number ?? null,
        policy_live: policy.liveNumber,
      },
    };
  },
  async run(actor, env, args) {
    const { access, policy, keep, newest, title } = await liveable(
      actor,
      env,
      args
    );
    const { site, store } = access;
    const number = await store.republish(
      site.id,
      actor.userId,
      keep ? `${title}, version ${newest!.number}` : `${title} taken off`,
      { policyId: policy.id, keep }
    );
    if (!number)
      throw new McpToolError('The live page didn’t change. Try again.', {
        code: 'not_now',
      });
    return { policy_id: policy.id, on_live_page: keep, live_version: number };
  },
};

export const linkPolicyActions = [
  createShortLink,
  changeShortLink,
  publishPolicy,
  setPolicyOnLivePage,
];

export const linkPolicyTools = linkPolicyActions.map(heldTool);
