// The tools an AI agent works on a site's policies with (docs/AGENTS.md):
// the policies written in Levuche, such as a Privacy policy or Terms, and
// links to the creator's own policy pages elsewhere. An agent writes and
// changes drafts and links, as the Policies screens do, through the same
// checks. Publishing a policy version and putting it on the live page now
// ask the creator first (link-policy-actions.ts); removing a policy that was
// ever published stays with the creator.
import {
  defineMcpTool,
  McpToolError,
  type McpToolContext,
} from '@buildbase/sdk/mcp';
import { isSafeHref, settingsToJsonSchema } from '@levuche/ui';
import {
  checkFooter,
  FOOTER_FIELDS,
  type FooterContent,
  readFooter,
  withFooter,
} from '../footer.ts';
import {
  checkLegalHref,
  customLinks,
  isLegalKind,
  LEGAL_KINDS,
  LEGAL_LABELS,
  type LegalLinks,
  MAX_CUSTOM_LINKS,
  MAX_CUSTOM_TITLE,
  MAX_LEGAL_HREF,
  readLegal,
  withLegalLink,
} from '../legal.ts';
import {
  checkPolicyFields,
  isPolicyKind,
  MAX_POLICIES,
  MAX_POLICY_DESCRIPTION,
  MAX_POLICY_SLUG,
  MAX_POLICY_TEXT,
  MAX_POLICY_TITLE,
  POLICY_KINDS,
  POLICY_SUGGESTIONS,
  type PolicyFields,
  freeSlug,
  slugFrom,
  STARTING_TEXT,
} from '../policies.ts';
import { policyStore, type PolicySummary } from '../policy-store.ts';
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

type Ctx = McpToolContext<AgentContext>;
type Site = Awaited<ReturnType<typeof openSite>>;

const policies = (ctx: Ctx, siteId: string) =>
  policyStore(ctx.custom.db, { workspaceId: siteId });

const policyIdInput = {
  type: 'string',
  description: 'The policy_id from list_policies.',
  pattern: '^[0-9a-f-]{36}$',
} as const;

const TEXT_FORMAT =
  "Plain text: a line starting '## ' is a heading, a blank line starts a new paragraph. No HTML or Markdown links.";

const fieldInputs = {
  title: {
    type: 'string',
    minLength: 1,
    maxLength: MAX_POLICY_TITLE,
    description: `The policy's title, at most ${MAX_POLICY_TITLE} characters.`,
  },
  description: {
    type: 'string',
    maxLength: MAX_POLICY_DESCRIPTION,
    description: 'One line under the title in the footer list.',
  },
  slug: {
    type: 'string',
    maxLength: MAX_POLICY_SLUG,
    description:
      "Its address on the page, as 'privacy': small letters, numbers and dashes.",
  },
  body: {
    type: 'string',
    maxLength: MAX_POLICY_TEXT,
    description: `The policy's text. ${TEXT_FORMAT}`,
  },
} as const;

const FIELDS = ['title', 'description', 'slug', 'body'] as const;

const summary = (one: PolicySummary) => ({
  policy_id: one.id,
  kind: one.kind,
  title: one.title,
  slug: one.slug,
  description: one.description,
  has_draft: one.draft,
  newest_version: one.newest?.number ?? null,
  live_version: one.live?.number ?? null,
});

const linksOut = (links: LegalLinks) => ({
  ...Object.fromEntries(LEGAL_KINDS.map((kind) => [kind, links[kind] ?? null])),
  others: (links.custom ?? []).map((one) => ({
    link_id: one.id,
    title: one.title,
    href: one.href,
  })),
});

/** The footer as an agent reads it: every field, null when unset. */
const footerOut = (footer: FooterContent) => ({
  menu: footer.menu ?? [],
  copyright: footer.copyright ?? null,
  credits: footer.credits ?? null,
  layout: footer.layout ?? 'spread',
  divider: footer.divider !== false,
});

function invalid(message: string, details?: Record<string, unknown>): never {
  throw new McpToolError(message, {
    code: 'invalid_arguments',
    ...(details ? { details } : {}),
  });
}

function notFound(): never {
  throw new McpToolError(
    'No policy with that policy_id. Call list_policies for the ones this site has.',
    { code: 'not_found' }
  );
}

/** Strings only, for the fields given; anything else is the agent's to fix. */
function fieldsGiven(input: Record<string, unknown>) {
  const given: Partial<PolicyFields> = {};
  for (const name of FIELDS) {
    const value = input[name];
    if (value === undefined) continue;
    if (typeof value !== 'string') invalid(`${name} is text.`);
    given[name] = value;
  }
  return given;
}

/** The checked fields, or every problem with them, as the editor shows. */
async function checked(
  ctx: Ctx,
  site: Site,
  siteId: string,
  fields: PolicyFields,
  policyId?: string
) {
  const store = policies(ctx, siteId);
  const [taken, own] = await Promise.all([
    store.takenSlugs(site.site.id, policyId),
    policyId ? store.ownSlugs(site.site.id, policyId) : undefined,
  ]);
  const result = checkPolicyFields({ ...fields }, taken, own);
  if (result.errors)
    invalid(
      `Nothing saved. ${Object.entries(result.errors)
        .map(([name, error]) => `${name}: ${error}`)
        .join(' ')}`,
      { fields: result.errors }
    );
  return result.fields;
}

/**
 * Notes a change to the policy links, or to the site's own footer, for the
 * Publish screen, as made by this agent. Each has its own kind (app#1171),
 * so the screen names the right part and a discard of one part sets aside
 * only that part's notes.
 */
async function noteLinks(
  ctx: Ctx,
  site: Site,
  action: 'policy' | 'footer' = 'policy'
) {
  const home = (await site.store.pages(site.site.id)).find((p) => p.isHome);
  if (!home) return;
  const actor = agentActor(ctx);
  await site.store.recordAgentChange(site.site.id, {
    pageId: home.id,
    blockId: null,
    blockType: null,
    action,
    clientId: actor.clientId ?? 'unknown',
    userId: actor.userId,
  });
}

export const listPolicies = defineMcpTool<never, AgentContext>({
  name: 'list_policies',
  title: 'List policies',
  description: describeTool(
    'Shows a site’s policies, such as Privacy and Refunds, and which ones visitors can read.',
    'reads',
    `each policy written in Levuche has its policy_id, kind, title, address, whether it has a draft, its newest published version and the version visitors see. Also the links to the creator’s own policy pages elsewhere, the site’s own footer (set_footer), and the kinds a new one can be. A page has at most ${MAX_POLICIES} policies and links together. The text of a policy is in get_policy; create_policy starts a new one. Titles and text are the creator’s own words.`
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
    const site = await openSite(ctx, site_id);
    const [written, legal] = await Promise.all([
      policies(ctx, site_id as string).list(site.site.id),
      site.store.legal(site.site.id),
    ]);
    return {
      site_id,
      policies: written.map(summary),
      links: linksOut(readLegal(legal, isSafeHref)),
      footer: footerOut(readFooter(legal)),
      kinds: POLICY_KINDS.map((kind) =>
        kind === 'other'
          ? { kind, title: 'Any other page, such as Shipping', one_only: false }
          : {
              kind,
              title: POLICY_SUGGESTIONS[kind].title,
              for: POLICY_SUGGESTIONS[kind].hint,
              one_only: true,
            }
      ),
      text_format: TEXT_FORMAT,
    };
  },
});

export const getPolicy = defineMcpTool<never, AgentContext>({
  name: 'get_policy',
  title: 'Read a policy',
  description: describeTool(
    'Reads the full text of one policy, such as the Privacy policy.',
    'reads',
    'its draft (title, description, address and text) or, with no draft, its newest published version, and its published versions’ numbers and notes. Every policy and its policy_id are in list_policies, and update_policy changes the draft. Of a policy page on another site there is only the link, in list_policies. The text is the creator’s own.'
  ),
  inputSchema: {
    type: 'object',
    properties: { site_id: siteIdInput, policy_id: policyIdInput },
    required: ['site_id', 'policy_id'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  requiredScopes: [SCOPES.read],
  async execute(input, ctx) {
    const { site_id, policy_id } = inputOf(input, ['site_id', 'policy_id']);
    const site = await openSite(ctx, site_id);
    if (typeof policy_id !== 'string') notFound();
    const store = policies(ctx, site_id as string);
    const policy = await store.get(site.site.id, policy_id);
    if (!policy) notFound();
    const newest = policy.history[0];
    const text =
      policy.draft ??
      (newest
        ? await store.version(site.site.id, policy_id, newest.number)
        : null);
    return {
      site_id,
      policy_id,
      kind: policy.kind,
      showing: policy.draft ? 'draft' : 'newest published version',
      title: text?.title ?? '',
      description: text?.description ?? '',
      slug: text?.slug ?? '',
      body: text?.body ?? '',
      versions: policy.history.map((one) => ({
        number: one.number,
        published_at: one.publishedAt,
        note: one.note,
      })),
      live_version: policy.liveNumber,
    };
  },
});

export const createPolicy = defineMcpTool<never, AgentContext>({
  name: 'create_policy',
  title: 'Write a new policy',
  description: describeTool(
    'Starts a new policy for the site, such as Privacy, Terms, Refunds or Shipping, with headings and hints to fill in.',
    'Levuche doesn’t ask first, because visitors don’t see it until the policy is published.',
    `privacy, terms, refund, notice or shipping (one of each, with its usual title and address) or other (any page, with a title). Anything left out starts as Levuche’s: the usual title and address, and headings with hints to replace. ${TEXT_FORMAT} publish_policy publishes it, with the page’s next publish or on the live page at once. The answer gives its policy_id. Each kind but other can be there once, and update_policy changes the one there is. A policy page on another site is linked with set_policy_link.`
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      kind: {
        type: 'string',
        enum: [...POLICY_KINDS],
        description:
          'What the policy is. other is any page the rest don’t name, and needs a title.',
      },
      ...fieldInputs,
    },
    required: ['site_id', 'kind'],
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
    const values = inputOf(input, ['site_id', 'kind', ...FIELDS]);
    const { site_id, kind } = values;
    if (!isPolicyKind(kind))
      invalid(`kind is one of ${POLICY_KINDS.join(', ')}.`);
    const given = fieldsGiven(values);
    if (kind === 'other' && !given.title?.trim())
      invalid('A policy of kind other needs a title, such as Shipping.');
    const site = await openDraft(ctx, site_id);
    const store = policies(ctx, site_id as string);
    const suggestion = kind === 'other' ? null : POLICY_SUGGESTIONS[kind];
    const title = given.title ?? suggestion?.title ?? '';
    let slug = given.slug;
    if (slug === undefined) {
      // A free address from the title, as the app picks one.
      const taken = await store.takenSlugs(site.site.id);
      slug = freeSlug(suggestion?.slug ?? slugFrom(title), taken);
    }
    const fields = await checked(ctx, site, site_id as string, {
      title,
      description: given.description ?? suggestion?.description ?? '',
      slug,
      body: given.body ?? STARTING_TEXT[kind],
    });
    const made = await store.create(site.site.id, kind, fields);
    if (made === 'full')
      throw new McpToolError(
        `This page has ${MAX_POLICIES} policies, as many as it can.`,
        { code: 'conflict' }
      );
    if (made === 'kind')
      throw new McpToolError(
        `This page already has a ${suggestion?.title ?? 'policy of this kind'}. Change it with update_policy.`,
        { code: 'conflict' }
      );
    if (!made)
      throw new McpToolError('That didn’t save. Try again.', {
        code: 'conflict',
      });
    return {
      site_id,
      policy_id: made.id,
      kind,
      ...fields,
      next: 'Saved as a draft. Visitors see it once this version is published with publish_policy, then with the page’s next publish or on_live_page_now.',
    };
  },
});

export const updatePolicy = defineMcpTool<never, AgentContext>({
  name: 'update_policy',
  title: 'Change a policy',
  description: describeTool(
    'Changes the words, title or address of a policy.',
    'Levuche doesn’t ask first, because visitors see the old words until the policy is published again.',
    `send only what to change; with no draft yet, one starts from the newest published version. ${TEXT_FORMAT} publish_policy publishes the draft as a new version. create_policy starts a policy the page doesn’t have, and discard_policy_draft drops the draft.`
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      policy_id: policyIdInput,
      ...fieldInputs,
    },
    required: ['site_id', 'policy_id'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const values = inputOf(input, ['site_id', 'policy_id', ...FIELDS]);
    const { site_id, policy_id } = values;
    const given = fieldsGiven(values);
    if (!Object.keys(given).length)
      invalid('Send title, description, slug or body.');
    const site = await openDraft(ctx, site_id);
    if (typeof policy_id !== 'string') notFound();
    const store = policies(ctx, site_id as string);
    const policy = await store.get(site.site.id, policy_id);
    if (!policy) notFound();
    const newest = policy.history[0];
    const now =
      policy.draft ??
      (newest
        ? await store.version(site.site.id, policy_id, newest.number)
        : null);
    if (!now) notFound();
    const fields = await checked(
      ctx,
      site,
      site_id as string,
      {
        title: given.title ?? now.title,
        description: given.description ?? now.description,
        slug: given.slug ?? now.slug,
        body: given.body ?? now.body,
      },
      policy_id
    );
    if (!(await store.saveDraft(site.site.id, policy_id, fields))) notFound();
    return {
      site_id,
      policy_id,
      ...fields,
      next: 'Saved as a draft. Publish this version with publish_policy.',
    };
  },
});

export const discardPolicyDraft = defineMcpTool<never, AgentContext>({
  name: 'discard_policy_draft',
  title: "Throw away a policy's draft",
  description: describeTool(
    'Throws away changes to a policy that aren’t published yet. The published policy stays as it is.',
    'Levuche doesn’t ask first, and the changes can’t be brought back.',
    'goes back to the newest published version. A policy that was never published has nothing to go back to, so it is refused; remove_policy removes one. discard_draft_changes does the same for the page’s own draft.'
  ),
  inputSchema: {
    type: 'object',
    properties: { site_id: siteIdInput, policy_id: policyIdInput },
    required: ['site_id', 'policy_id'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const { site_id, policy_id } = inputOf(input, ['site_id', 'policy_id']);
    const site = await openDraft(ctx, site_id);
    if (typeof policy_id !== 'string') notFound();
    const store = policies(ctx, site_id as string);
    const policy = await store.get(site.site.id, policy_id);
    if (!policy) notFound();
    if (!policy.draft)
      throw new McpToolError('This policy has no draft.', {
        code: 'conflict',
      });
    if (!(await store.discardDraft(site.site.id, policy_id)))
      throw new McpToolError(
        'This policy was never published, so its draft is all it has. Remove it with remove_policy.',
        { code: 'conflict' }
      );
    return { site_id, policy_id, discarded: true };
  },
});

export const removePolicy = defineMcpTool<never, AgentContext>({
  name: 'remove_policy',
  title: 'Remove a policy',
  description: describeTool(
    'Removes a policy that was never published.',
    'Visitors never saw it, so Levuche doesn’t ask first. It can’t be brought back.',
    'one that was published is refused: only the creator can remove it, in Levuche. discard_policy_draft drops only the changes to a published policy, set_policy_on_live_page takes one off the live page, and set_policy_link takes off a link to a policy page elsewhere.'
  ),
  inputSchema: {
    type: 'object',
    properties: { site_id: siteIdInput, policy_id: policyIdInput },
    required: ['site_id', 'policy_id'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const { site_id, policy_id } = inputOf(input, ['site_id', 'policy_id']);
    const site = await openDraft(ctx, site_id);
    if (typeof policy_id !== 'string') notFound();
    const store = policies(ctx, site_id as string);
    const policy = await store.get(site.site.id, policy_id);
    if (!policy) notFound();
    if (policy.history.length)
      throw new McpToolError(
        'This policy was published, so only the creator can remove it, in Levuche. You can change its draft with update_policy.',
        { code: 'forbidden' }
      );
    const removed = await store.remove(site.site.id, policy_id);
    if (removed !== 'removed') notFound();
    return { site_id, policy_id, removed: true };
  },
});

export const setPolicyLink = defineMcpTool<never, AgentContext>({
  name: 'set_policy_link',
  title: 'Link a policy page elsewhere',
  description: describeTool(
    'Adds a link at the bottom of the page to a policy the creator keeps on another website, or takes the link off.',
    'draft',
    `for one of ${LEGAL_KINDS.map((kind) => `${kind} (${LEGAL_LABELS[kind]})`).join(', ')} send kind; for any other page send title (up to ${MAX_CUSTOM_TITLE} characters) to add one, or link_id from list_policies to change or take one off. href is a full https link of up to ${MAX_LEGAL_HREF} characters, or null to take the link off. At most ${MAX_CUSTOM_LINKS} other pages. A policy written in Levuche is started with create_policy.`
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      kind: {
        type: 'string',
        enum: [...LEGAL_KINDS],
        description: 'Which usual policy the link is for. Not with link_id.',
      },
      link_id: {
        type: 'string',
        pattern: '^[a-z0-9]{1,24}$',
        description:
          'The other page to change or take off, from list_policies.',
      },
      title: {
        type: 'string',
        minLength: 1,
        maxLength: MAX_CUSTOM_TITLE,
        description: 'The words of a link to any other page. Not with kind.',
      },
      href: {
        type: ['string', 'null'],
        maxLength: MAX_LEGAL_HREF,
        description: 'The page’s full https address, or null to take it off.',
      },
    },
    required: ['site_id', 'href'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const { site_id, kind, link_id, title, href } = inputOf(input, [
      'site_id',
      'kind',
      'link_id',
      'title',
      'href',
    ]);
    if (kind !== undefined && !isLegalKind(kind))
      invalid(`kind is one of ${LEGAL_KINDS.join(', ')}.`);
    if (link_id !== undefined && typeof link_id !== 'string')
      invalid('link_id is text, from list_policies.');
    if (title !== undefined && typeof title !== 'string')
      invalid('title is text.');
    const name =
      typeof title === 'string' ? title.replace(/\s+/g, ' ').trim() : undefined;
    if (name !== undefined && (!name || name.length > MAX_CUSTOM_TITLE))
      invalid(`title is text of 1 to ${MAX_CUSTOM_TITLE} characters.`);
    if ([kind, link_id].filter((one) => one !== undefined).length > 1)
      invalid('Send kind or link_id, not both.');
    if (kind !== undefined && name !== undefined)
      invalid(`A ${kind} link takes its title from Levuche; leave title out.`);
    if (kind === undefined && link_id === undefined && name === undefined)
      invalid('Send kind, link_id, or title for a new page.');
    if (href !== null && typeof href !== 'string')
      invalid('href is a full https link, or null to take the link off.');
    let link: string | null = null;
    if (href !== null) {
      const check = checkLegalHref(href, isSafeHref);
      if (check.href === undefined) invalid(check.error);
      link = check.href;
    }
    if (link === null && kind === undefined && link_id === undefined)
      invalid('Send link_id to take a link to another page off.');

    const site = await openDraft(ctx, site_id);
    if (link_id === undefined && kind === undefined) {
      // A new other page counts toward the page's policies.
      const [written, legal] = await Promise.all([
        policies(ctx, site_id as string).list(site.site.id),
        site.store.legal(site.site.id),
      ]);
      if (
        written.length + customLinks(legal, isSafeHref).length >=
        MAX_POLICIES
      )
        throw new McpToolError(
          `This page has ${MAX_POLICIES} policies and pages, as many as it can.`,
          { code: 'conflict' }
        );
    }
    let changed = false;
    const saved = await site.store.changeLegal(site.site.id, (links) => {
      const next = withLegalLink(
        links,
        isLegalKind(kind)
          ? kind
          : {
              id:
                (link_id as string | undefined) ??
                crypto.randomUUID().replace(/-/g, '').slice(0, 12),
              ...(name !== undefined ? { title: name } : {}),
            },
        link
      );
      changed = next !== null && JSON.stringify(next) !== JSON.stringify(links);
      return next;
    });
    if (saved === null)
      throw new McpToolError(
        link_id !== undefined
          ? 'No link with that link_id. Call list_policies.'
          : `This page links to ${MAX_CUSTOM_LINKS} pages of the creator's, as many as it can.`,
        { code: link_id !== undefined ? 'not_found' : 'conflict' }
      );
    if (saved === false)
      throw new McpToolError('That didn’t save. Try again.', {
        code: 'conflict',
      });
    if (changed) await noteLinks(ctx, site);
    return {
      site_id,
      links: linksOut(readLegal(saved, isSafeHref)),
      next: 'Saved in the draft. Call publish_site when the page is ready, so the creator can publish it.',
    };
  },
});

const FOOTER_NAMES = [
  'menu',
  'copyright',
  'credits',
  'layout',
  'divider',
] as const;

/** set_footer's settings: each field may also be null, to clear it. */
const footerInputs = Object.fromEntries(
  Object.entries(
    (
      settingsToJsonSchema(FOOTER_FIELDS) as {
        properties: Record<string, Record<string, unknown>>;
      }
    ).properties
  ).map(([name, { description, ...schema }]) => [
    name,
    // The words sit on the argument itself: some AI apps don't look for
    // them inside anyOf.
    { description, anyOf: [schema, { type: 'null' }] },
  ])
);

export const setFooter = defineMcpTool<never, AgentContext>({
  name: 'set_footer',
  title: 'Set the footer',
  description: describeTool(
    'Changes the bottom of every page: small links, the copyright line and thank-yous, such as “Photos by Ana”.',
    'draft',
    'shown above the policy links and “Made with Levuche”. menu is small links (other pages of the site such as /guides, a full https address, a handle’s page, or mailto: with an email), copyright is a line (write {year} for this year, such as "© {year} Ana Silva"), credits is a line (such as "Photos by Ana"), layout is spread, or center for most link-in-bio pages, and divider is the thin line above the footer, on unless false. Send only the fields to change; null clears one. list_policies shows the footer as it is. The policy links under it are set with set_policy_link.'
  ),
  inputSchema: {
    type: 'object',
    properties: { site_id: siteIdInput, ...footerInputs },
    required: ['site_id'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const given = inputOf(input, ['site_id', ...FOOTER_NAMES]);
    const { site_id } = given;
    if (FOOTER_NAMES.every((name) => given[name] === undefined))
      invalid(`Send at least one of ${FOOTER_NAMES.join(', ')}.`);
    const site = await openDraft(ctx, site_id);
    let changed = false;
    let problems: Record<string, string> | undefined;
    const saved = await site.store.changeLegal(site.site.id, (links) => {
      const next: Record<string, unknown> = { ...readFooter(links) };
      for (const name of FOOTER_NAMES) {
        if (given[name] === undefined) continue;
        if (given[name] === null) delete next[name];
        else next[name] = given[name];
      }
      const checked = checkFooter(next);
      if (checked.errors) {
        problems = checked.errors;
        return null;
      }
      const result = withFooter(links, checked.footer);
      changed = JSON.stringify(result) !== JSON.stringify(links);
      return changed ? result : null;
    });
    if (problems)
      invalid(
        `Nothing saved. ${Object.entries(problems)
          .map(([name, error]) => `${name}: ${error}`)
          .join(' ')}`,
        { fields: problems }
      );
    if (saved === false)
      throw new McpToolError('That didn’t save. Try again.', {
        code: 'conflict',
      });
    if (changed) await noteLinks(ctx, site, 'footer');
    const legal = saved ?? (await site.store.legal(site.site.id));
    return {
      site_id,
      footer: footerOut(readFooter(legal)),
      next: changed
        ? 'Saved in the draft. Call publish_site when the page is ready, so the creator can publish it.'
        : 'Nothing changed: the footer already reads like this.',
    };
  },
});

/** The policy tools; stack.ts serves them. */
export const policyTools = [
  listPolicies,
  getPolicy,
  createPolicy,
  updatePolicy,
  discardPolicyDraft,
  removePolicy,
  setPolicyLink,
  setFooter,
];
