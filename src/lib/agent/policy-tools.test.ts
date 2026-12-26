// The policy tools (policy-tools.ts), against a local D1 with the real
// migrations: drafts and links as the Policies screens make them, the same
// checks, publishing and removing a published policy left to the creator,
// never another creator's site, and link changes listed for the Publish
// screen. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { IWorkspace, ScopedActions } from '@buildbase/sdk';
import { McpToolError } from '@buildbase/sdk/mcp';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import '../../test/load-ui.ts';
import { siteStore } from '../db.ts';
import { policyStore } from '../policy-store.ts';
import { migratedD1 } from '../../test/d1.ts';

const {
  createPolicy,
  discardPolicyDraft,
  getPolicy,
  listPolicies,
  policyTools,
  removePolicy,
  setFooter,
  setPolicyLink,
  updatePolicy,
} = await import('./policy-tools.ts');

const dir = mkdtempSync(join(tmpdir(), 'levuche-policies-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

const MINE = 'a'.repeat(24);
const OTHERS = 'b'.repeat(24);
const VIEWING = 'd'.repeat(24);

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
  assert.ok(await siteStore(db, { workspaceId: MINE }).create('maya'));
  await siteStore(db, { workspaceId: VIEWING }).create('mayaviews');
  await siteStore(db, { workspaceId: OTHERS }).create('notmaya');
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

/** Buildbase as a creator who edits MINE, only views VIEWING, not OTHERS. */
const workspace = {
  list: async () => [MINE, VIEWING].map((id) => ({ _id: id, name: id })),
  get: async (id: string) => {
    if (id === OTHERS)
      throw Object.assign(new Error('forbidden'), { status: 403 });
    return { _id: id, name: id } as IWorkspace;
  },
  permissions: async (id: string) => ({
    role: id === OTHERS ? null : id === VIEWING ? 'viewer' : 'editor',
    isOwner: false,
    permissions: id === MINE ? ['app:site:edit', 'app:site:publish'] : [],
  }),
} as unknown as ScopedActions['workspace'];

const ctx = () =>
  ({
    bb: { workspace } as unknown as ScopedActions,
    auth: {
      sessionId: 's1',
      userId: 'u1',
      scopes: ['sites:read', 'sites:edit'],
      claims: { client_id: 'c1' },
    },
    custom: { db },
  }) as never;

type Tool = { execute: (input: never, ctx: never) => unknown };

const call = async <T>(tool: Tool, input: unknown) =>
  (await tool.execute(input as never, ctx())) as T;

async function fails(tool: Tool, input: unknown, code: string) {
  await assert.rejects(
    async () => tool.execute(input as never, ctx()),
    (error: unknown) => error instanceof McpToolError && error.code === code
  );
}

type Made = { policy_id: string; title: string; slug: string; body: string };

test('create_policy starts a suggested policy as a draft, one of each kind', async () => {
  const made = await call<Made>(createPolicy, {
    site_id: MINE,
    kind: 'privacy',
  });
  assert.equal(made.title, 'Privacy policy');
  assert.equal(made.slug, 'privacy');
  assert.match(made.body, /^## Who runs this page/);
  await fails(createPolicy, { site_id: MINE, kind: 'privacy' }, 'conflict');

  const shipping = await call<Made>(createPolicy, {
    site_id: MINE,
    kind: 'other',
    title: 'Shipping & returns',
    body: '## Where I ship\nThe UK and the EU.',
  });
  assert.equal(shipping.slug, 'shipping-returns');

  const list = await call<{
    policies: { policy_id: string; has_draft: boolean; newest_version: null }[];
    links: Record<string, unknown>;
  }>(listPolicies, { site_id: MINE });
  assert.equal(list.policies.length, 2);
  assert.ok(list.policies.every((one) => one.has_draft));
  assert.ok(list.policies.every((one) => one.newest_version === null));
  assert.deepEqual(list.links.others, []);
});

test('update_policy keeps an address the policy had before Levuche kept it', async () => {
  const made = await call<Made>(createPolicy, {
    site_id: MINE,
    kind: 'other',
    title: 'Writing to me',
  });
  await db
    .prepare(
      "UPDATE policy_versions SET slug = 'messages' WHERE policy_id = ?1"
    )
    .bind(made.policy_id)
    .run();
  const changed = await call<Made>(updatePolicy, {
    site_id: MINE,
    policy_id: made.policy_id,
    title: 'Messages',
  });
  assert.equal(changed.title, 'Messages');
  assert.equal(changed.slug, 'messages');
  // A new one can't start there.
  await fails(
    createPolicy,
    { site_id: MINE, kind: 'other', title: 'Another', slug: 'receipts' },
    'invalid_arguments'
  );
});

test('create_policy and update_policy check fields as the editor does', async () => {
  for (const input of [
    { site_id: MINE, kind: 'cookies' },
    { site_id: MINE, kind: 'other' },
    { site_id: MINE, kind: 'other', title: 'x'.repeat(81) },
    { site_id: MINE, kind: 'other', title: 'Faq', slug: 'admin' },
    { site_id: MINE, kind: 'other', title: 'Faq', slug: 'privacy' },
    { site_id: MINE, kind: 'other', title: 'Faq', slug: 'Not OK' },
    { site_id: MINE, kind: 'other', title: 'Faq', body: 7 },
    { site_id: MINE, kind: 'terms', html: '<b>x</b>' },
  ])
    await fails(createPolicy, input, 'invalid_arguments');

  const { policies } = await call<{
    policies: { policy_id: string; slug: string }[];
  }>(listPolicies, { site_id: MINE });
  const privacy = policies.find((one) => one.slug === 'privacy');
  assert.ok(privacy);
  await fails(
    updatePolicy,
    { site_id: MINE, policy_id: privacy.policy_id },
    'invalid_arguments'
  );
  await fails(
    updatePolicy,
    { site_id: MINE, policy_id: privacy.policy_id, slug: 'shipping-returns' },
    'invalid_arguments'
  );
  const changed = await call<Made>(updatePolicy, {
    site_id: MINE,
    policy_id: privacy.policy_id,
    body: '## Who runs this page\nMaya Patel, Leeds.\n\n',
  });
  assert.equal(changed.title, 'Privacy policy');
  assert.equal(changed.body, '## Who runs this page\nMaya Patel, Leeds.');
  const read = await call<{ body: string; showing: string }>(getPolicy, {
    site_id: MINE,
    policy_id: privacy.policy_id,
  });
  assert.equal(read.showing, 'draft');
  assert.equal(read.body, changed.body);
});

test('publishing and removing a published policy stay with the creator', async () => {
  const store = policyStore(db, { workspaceId: MINE });
  const site = await siteStore(db, { workspaceId: MINE }).current();
  assert.ok(site);
  const made = await call<Made>(createPolicy, { site_id: MINE, kind: 'terms' });
  // Nothing to go back to before a version is published.
  await fails(
    discardPolicyDraft,
    { site_id: MINE, policy_id: made.policy_id },
    'conflict'
  );
  // The creator publishes version 1 in Levuche.
  assert.equal(
    await store.publish(site.id, made.policy_id, { note: null, by: 'u1' }),
    1
  );
  await fails(
    removePolicy,
    { site_id: MINE, policy_id: made.policy_id },
    'forbidden'
  );
  // A new draft from version 1, changed, then thrown away again.
  await call(updatePolicy, {
    site_id: MINE,
    policy_id: made.policy_id,
    title: 'Terms of sale',
  });
  const draft = await call<{ title: string; versions: unknown[] }>(getPolicy, {
    site_id: MINE,
    policy_id: made.policy_id,
  });
  assert.equal(draft.title, 'Terms of sale');
  assert.equal(draft.versions.length, 1);
  await call(discardPolicyDraft, {
    site_id: MINE,
    policy_id: made.policy_id,
  });
  const back = await call<{ title: string; showing: string }>(getPolicy, {
    site_id: MINE,
    policy_id: made.policy_id,
  });
  assert.equal(back.title, 'Terms');
  assert.equal(back.showing, 'newest published version');

  // A policy never published can go.
  const extra = await call<Made>(createPolicy, {
    site_id: MINE,
    kind: 'other',
    title: 'House rules',
  });
  await call(removePolicy, { site_id: MINE, policy_id: extra.policy_id });
  await fails(
    getPolicy,
    { site_id: MINE, policy_id: extra.policy_id },
    'not_found'
  );
});

test('set_policy_link links, changes and takes off the creator’s own pages', async () => {
  type Links = {
    links: {
      privacy: string | null;
      terms: string | null;
      others: { link_id: string; title: string; href: string }[];
    };
  };
  const one = await call<Links>(setPolicyLink, {
    site_id: MINE,
    kind: 'terms',
    href: 'https://maya.example/terms',
  });
  assert.equal(one.links.terms, 'https://maya.example/terms');
  const other = await call<Links>(setPolicyLink, {
    site_id: MINE,
    title: 'Care guide',
    href: 'https://maya.example/care',
  });
  const [care] = other.links.others;
  assert.equal(care.title, 'Care guide');
  await call(setPolicyLink, {
    site_id: MINE,
    link_id: care.link_id,
    href: 'https://maya.example/care-2',
  });
  const off = await call<Links>(setPolicyLink, {
    site_id: MINE,
    link_id: care.link_id,
    href: null,
  });
  assert.deepEqual(off.links.others, []);
  await fails(
    setPolicyLink,
    { site_id: MINE, link_id: care.link_id, href: null },
    'not_found'
  );
  for (const input of [
    { site_id: MINE, kind: 'terms', href: 'http://maya.example/terms' },
    { site_id: MINE, kind: 'terms', href: 'javascript:alert(1)' },
    { site_id: MINE, kind: 'cookies', href: 'https://maya.example/c' },
    { site_id: MINE, kind: 'terms', title: 'Mine', href: 'https://a.example' },
    { site_id: MINE, href: 'https://maya.example/x' },
    { site_id: MINE, title: 'Gone', href: null },
  ])
    await fails(setPolicyLink, input, 'invalid_arguments');
});

test('set_footer sets the site’s own footer, keeps its policy links, and checks every link', async () => {
  type Footer = {
    footer: {
      menu: { label: string; href: string }[];
      copyright: string | null;
      credits: string | null;
      layout: string;
      divider: boolean;
    };
    next: string;
  };
  await call(setPolicyLink, {
    site_id: MINE,
    kind: 'notice',
    href: 'https://maya.example/notice',
  });
  const set = await call<Footer>(setFooter, {
    site_id: MINE,
    menu: [
      { label: 'All guides', href: '/guides' },
      { label: 'Prefer email?', href: 'mailto:maya@example.com' },
    ],
    copyright: '© {year} Maya',
    layout: 'center',
  });
  assert.deepEqual(set.footer, {
    menu: [
      { label: 'All guides', href: '/guides' },
      { label: 'Prefer email?', href: 'mailto:maya@example.com' },
    ],
    copyright: '© {year} Maya',
    credits: null,
    layout: 'center',
    divider: true,
  });
  // Only the fields sent change; null clears one.
  const changed = await call<Footer>(setFooter, {
    site_id: MINE,
    credits: 'Photos by Ana',
    copyright: null,
  });
  assert.equal(changed.footer.copyright, null);
  assert.equal(changed.footer.credits, 'Photos by Ana');
  assert.equal(changed.footer.menu.length, 2);
  const same = await call<Footer>(setFooter, {
    site_id: MINE,
    credits: 'Photos by Ana',
  });
  assert.match(same.next, /Nothing changed/);
  // The policy links are still there, and list_policies shows the footer.
  const listed = await call<{
    links: { notice: string | null };
    footer: Footer['footer'];
  }>(listPolicies, { site_id: MINE });
  assert.equal(listed.links.notice, 'https://maya.example/notice');
  assert.equal(listed.footer.credits, 'Photos by Ana');
  // A policy link changed afterwards keeps the footer.
  await call(setPolicyLink, {
    site_id: MINE,
    kind: 'notice',
    href: 'https://maya.example/notice-2',
  });
  const after = await call<{ footer: Footer['footer'] }>(listPolicies, {
    site_id: MINE,
  });
  assert.equal(after.footer.menu.length, 2);
  for (const input of [
    { site_id: MINE },
    { site_id: MINE, menu: [{ label: 'Bad', href: 'javascript:alert(1)' }] },
    { site_id: MINE, menu: [{ label: '', href: '/x' }] },
    { site_id: MINE, copyright: 'x'.repeat(161) },
    { site_id: MINE, layout: 'diagonal' },
    { site_id: MINE, colour: 'red' },
  ])
    await fails(setFooter, input, 'invalid_arguments');
  await fails(setFooter, { site_id: VIEWING, credits: 'Hi' }, 'forbidden');
  // Clearing every part takes the footer off.
  const cleared = await call<Footer>(setFooter, {
    site_id: MINE,
    menu: null,
    credits: null,
    layout: null,
  });
  assert.deepEqual(cleared.footer, {
    menu: [],
    copyright: null,
    credits: null,
    layout: 'spread',
    divider: true,
  });
});

test('set_footer turns the line above the footer off and on again (#784)', async () => {
  type Footer = { footer: { divider: boolean; credits: string | null } };
  const schema = setFooter.inputSchema as {
    properties: Record<string, { anyOf: { type?: string }[] }>;
  };
  assert.equal(schema.properties.divider.anyOf[0].type, 'boolean');
  await call(setFooter, { site_id: MINE, credits: 'Photos by Ana' });
  const off = await call<Footer>(setFooter, { site_id: MINE, divider: false });
  assert.equal(off.footer.divider, false);
  assert.equal(off.footer.credits, 'Photos by Ana');
  const listed = await call<Footer>(listPolicies, { site_id: MINE });
  assert.equal(listed.footer.divider, false);
  // On is the default, so it isn't saved: the footer reads as before.
  const on = await call<Footer>(setFooter, { site_id: MINE, divider: true });
  assert.equal(on.footer.divider, true);
  await fails(
    setFooter,
    { site_id: MINE, divider: 'off' },
    'invalid_arguments'
  );
  await call(setFooter, { site_id: MINE, credits: null });
});

test("a creator who can only view a site, or isn't in it, can't change its policies", async () => {
  await fails(createPolicy, { site_id: VIEWING, kind: 'privacy' }, 'forbidden');
  await fails(
    setPolicyLink,
    { site_id: VIEWING, kind: 'terms', href: 'https://a.example/t' },
    'forbidden'
  );
  await fails(listPolicies, { site_id: OTHERS }, 'not_found');
  const { policies } = await call<{ policies: { policy_id: string }[] }>(
    listPolicies,
    { site_id: MINE }
  );
  // Another site's policy reads as missing.
  await fails(
    getPolicy,
    { site_id: VIEWING, policy_id: policies[0].policy_id },
    'not_found'
  );
});

test('the tools that change need sites:edit; the reads need sites:read', () => {
  for (const tool of policyTools) {
    const reads = tool.annotations?.readOnlyHint === true;
    assert.deepEqual(tool.requiredScopes, [
      reads ? 'sites:read' : 'sites:edit',
    ]);
    assert.equal(
      (tool.inputSchema as { additionalProperties?: boolean })
        .additionalProperties,
      false
    );
  }
});

test('the Publish screen lists policy links an agent changed, not drafts', async () => {
  const { agentChangeLines } = await import('../publish.ts');
  const sites = siteStore(db, { workspaceId: MINE });
  const site = await sites.current();
  assert.ok(site);
  const since = new Date().toISOString();
  await new Promise((done) => setTimeout(done, 5));
  await call(createPolicy, { site_id: MINE, kind: 'refund' });
  await call(setPolicyLink, {
    site_id: MINE,
    kind: 'privacy',
    href: 'https://maya.example/privacy',
  });
  await call(setPolicyLink, {
    site_id: MINE,
    kind: 'privacy',
    href: 'https://maya.example/privacy',
  }); // no change
  const changes = await sites.agentChanges(site.id, since);
  assert.deepEqual(
    changes.map((c) => c.action),
    ['policy']
  );
  const draft = await sites.draft(site.id);
  assert.ok(draft);
  assert.deepEqual(
    agentChangeLines(changes, draft).map((l) => [l.label, l.what]),
    [['Policy links', 'site']]
  );
});

test('the Publish screen lists a footer an agent changed as the footer (app#1171)', async () => {
  const { agentChangeLines } = await import('../publish.ts');
  const sites = siteStore(db, { workspaceId: MINE });
  const site = await sites.current();
  assert.ok(site);
  const since = new Date().toISOString();
  await new Promise((done) => setTimeout(done, 5));
  await call(setFooter, { site_id: MINE, credits: 'Site by Sam' });
  await call(setFooter, { site_id: MINE, credits: 'Site by Sam' }); // no change
  const changes = await sites.agentChanges(site.id, since);
  assert.deepEqual(
    changes.map((c) => c.action),
    ['footer']
  );
  const draft = await sites.draft(site.id);
  assert.ok(draft);
  assert.deepEqual(
    agentChangeLines(changes, draft).map((l) => [l.label, l.what]),
    [['Footer', 'site']]
  );
  // A policy link changed too: one line each, never one for both.
  await call(setPolicyLink, {
    site_id: MINE,
    kind: 'privacy',
    href: 'https://maya.example/privacy-2',
  });
  assert.deepEqual(
    agentChangeLines(await sites.agentChanges(site.id, since), draft).map(
      (l) => l.label
    ),
    ['Footer', 'Policy links']
  );
});
