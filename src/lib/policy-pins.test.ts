// The policies a page shows (#10): the footer's links, and each policy's
// newest version for the preview link, against a local D1 with the real
// migrations. Run with `npm test`.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from './db.ts';
import {
  footerPolicyLinks,
  newestPolicies,
  privacyPolicyLink,
} from './policy-pins.ts';
import { policyStore } from './policy-store.ts';
import { starterBlocks } from './starter.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-pins-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

before(async () => {
  execFileSync(
    'npx',
    [
      'wrangler',
      'd1',
      'migrations',
      'apply',
      'DB',
      '--local',
      '--persist-to',
      dir,
    ],
    { env: { ...process.env, CI: '1' }, stdio: 'pipe' }
  );
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

test('the footer lists the four kinds in order, written or linked, then other pages', () => {
  assert.deepEqual(
    footerPolicyLinks(
      [
        { kind: 'other', title: 'House rules', slug: 'rules' },
        { kind: 'terms', title: 'Terms', slug: 'terms' },
        { kind: 'privacy', title: 'Privacy', slug: 'privacy' },
      ],
      [
        { kind: 'notice', label: 'Legal notice', href: 'https://a.com/n' },
        { kind: 'privacy', label: 'Privacy policy', href: 'https://a.com/p' },
        { kind: 'refund', label: 'Refund policy', href: 'https://a.com/r' },
      ],
      'https://sam.levuche.page',
      [{ title: 'Shipping', href: 'https://a.com/s' }]
    ),
    [
      // A written Privacy policy takes the place of the linked one.
      { label: 'Privacy', href: 'https://sam.levuche.page/privacy' },
      { label: 'Terms', href: 'https://sam.levuche.page/terms' },
      { label: 'Refund policy', href: 'https://a.com/r' },
      { label: 'Legal notice', href: 'https://a.com/n' },
      { label: 'House rules', href: 'https://sam.levuche.page/rules' },
      { label: 'Shipping', href: 'https://a.com/s' },
    ]
  );
  // A written other page never hides a link to another.
  assert.deepEqual(
    footerPolicyLinks(
      [{ kind: 'other', title: 'Rules', slug: 'rules' }],
      [],
      '',
      [{ title: 'Shipping', href: 'https://a.com/s' }]
    ),
    [
      { label: 'Rules', href: '/rules' },
      { label: 'Shipping', href: 'https://a.com/s' },
    ]
  );
  assert.deepEqual(footerPolicyLinks([], [], ''), []);
});

test('a form links the written Privacy policy, else the linked one, else none', () => {
  const linked = [
    { kind: 'terms', label: 'Terms', href: 'https://a.com/t' },
    { kind: 'privacy', label: 'Privacy policy', href: 'https://a.com/p' },
  ];
  assert.deepEqual(
    privacyPolicyLink(
      [{ kind: 'privacy', title: 'How I use your details', slug: 'privacy' }],
      linked,
      'https://sam.levuche.page'
    ),
    {
      label: 'How I use your details',
      href: 'https://sam.levuche.page/privacy',
    }
  );
  assert.deepEqual(
    privacyPolicyLink(
      [{ kind: 'terms', title: 'Terms', slug: 't' }],
      linked,
      ''
    ),
    { label: 'Privacy policy', href: 'https://a.com/p' }
  );
  assert.equal(privacyPolicyLink([], linked.slice(0, 1), ''), null);
});

test('the preview link shows each policy at its newest version, drafts included', async () => {
  const workspaceId = 'ws-newest';
  const site = await siteStore(db, { workspaceId }).create(
    'newest-one',
    starterBlocks('Newest')
  );
  assert.ok(site);
  const policies = policyStore(db, { workspaceId });
  const fields = (slug: string, body: string) => ({
    title: 'Terms',
    description: '',
    slug,
    body,
  });
  const terms = await policies.create(site.id, 'terms', fields('terms', 'One'));
  const notice = await policies.create(
    site.id,
    'notice',
    fields('notice', 'Draft only')
  );
  assert.ok(terms && typeof terms === 'object');
  assert.ok(notice && typeof notice === 'object');
  await policies.publish(site.id, terms.id, { note: null, by: 'u' });

  // Published, then a new draft over it: the draft shows.
  let shown = await newestPolicies(db, site.id);
  assert.deepEqual(
    shown.map((one) => [one.slug, one.number, one.body]),
    [
      ['terms', 1, 'One'],
      ['notice', null, 'Draft only'],
    ]
  );
  assert.ok(await policies.startDraft(site.id, terms.id));
  assert.ok(
    await policies.saveDraft(site.id, terms.id, fields('terms', 'Two'))
  );
  shown = await newestPolicies(db, site.id);
  assert.deepEqual(shown[0].number, null);
  assert.deepEqual(shown[0].body, 'Two');

  // A removed policy is left out, even one an older page version keeps.
  await db
    .prepare(
      "UPDATE policies SET removed_at = '2026-11-30T00:00:00.000Z' WHERE id = ?1"
    )
    .bind(notice.id)
    .run();
  assert.deepEqual(
    (await newestPolicies(db, site.id)).map((one) => one.slug),
    ['terms']
  );
});
