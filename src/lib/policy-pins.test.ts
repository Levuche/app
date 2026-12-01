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
import { footerPolicyLinks, newestPolicies } from './policy-pins.ts';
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

test('the footer lists written policies first, then links for the kinds not written', () => {
  assert.deepEqual(
    footerPolicyLinks(
      [{ kind: 'privacy', title: 'Privacy', slug: 'privacy' }],
      [
        { kind: 'privacy', label: 'Privacy policy', href: 'https://a.com/p' },
        { kind: 'terms', label: 'Terms', href: 'https://a.com/t' },
      ],
      'https://sam.levuche.page'
    ),
    [
      { label: 'Privacy', href: 'https://sam.levuche.page/privacy' },
      { label: 'Terms', href: 'https://a.com/t' },
    ]
  );
  assert.deepEqual(footerPolicyLinks([], [], ''), []);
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
