// policyStore against a local D1 with the real migrations applied: drafts,
// publishing, frozen versions, removing, and that one workspace can't read
// or change another's policies. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { hasDraftChanges, siteStore } from './db.ts';
import { MAX_POLICIES, STARTING_TEXT, type PolicyFields } from './policies.ts';
import { newestPolicies } from './policy-pins.ts';
import { policyStore } from './policy-store.ts';
import { migratedD1 } from '../test/d1.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-policies-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const privacy: PolicyFields = {
  title: 'Privacy policy',
  description: 'How I use what you share with me.',
  slug: 'privacy',
  body: STARTING_TEXT.privacy,
};

async function newSite(workspaceId: string, handle: string) {
  const site = await siteStore(db, { workspaceId }).create(handle);
  assert.ok(site);
  return { site, store: policyStore(db, { workspaceId }) };
}

test('a page’s policies, held addresses and reports are looked up, not searched for', async () => {
  const { site, store } = await newSite('ws-pol-plan', 'polplan');
  const asked: string[] = [];
  const watched = {
    prepare: (sql: string) => {
      asked.push(sql);
      return db.prepare(sql);
    },
    batch: (statements: Parameters<D1Database['batch']>[0]) =>
      db.batch(statements),
  } as D1Database;
  const made = await store.create(site.id, 'privacy', privacy);
  assert.ok(made && typeof made === 'object');
  const reads = policyStore(watched, { workspaceId: 'ws-pol-plan' });
  assert.equal((await reads.list(site.id)).length, 1);
  assert.ok(await reads.get(site.id, made.id));
  await reads.takenSlugs(site.id);
  await reads.ownSlugs(site.id, made.id);
  await newestPolicies(watched, site.id);
  await siteStore(watched, { workspaceId: 'ws-pol-plan' }).heldHandles(site.id);
  asked.push('SELECT 1 FROM reports r WHERE r.site_id = ?1');
  assert.ok(asked.length >= 8);
  for (const sql of asked) {
    const { results } = await db
      .prepare(`EXPLAIN QUERY PLAN ${sql}`)
      .bind(
        ...(sql.match(/\?\d/g) ?? []).reduce<string[]>(
          (args, one) =>
            args.length < Number(one.slice(1))
              ? [
                  ...args,
                  ...Array(Number(one.slice(1)) - args.length).fill('x'),
                ]
              : args,
          []
        )
      )
      .all<{ detail: string }>();
    // Every table by an index, never row by row through everyone's.
    for (const { detail } of results) assert.doesNotMatch(detail, /^SCAN/, sql);
  }
});

test('a new policy starts as a draft, not on the page', async () => {
  const { site, store } = await newSite('ws-pol-new', 'polnew');
  const made = await store.create(site.id, 'privacy', privacy);
  assert.ok(made && typeof made === 'object');
  const [listed] = await store.list(site.id);
  assert.equal(listed?.title, 'Privacy policy');
  assert.equal(listed?.slug, 'privacy');
  assert.equal(listed?.draft, true);
  assert.equal(listed?.newest, null);
  assert.equal(listed?.live, null);
  const policy = await store.get(site.id, made.id);
  assert.equal(policy?.draft?.body, STARTING_TEXT.privacy);
  assert.deepEqual(policy?.history, []);
  assert.equal(policy?.liveNumber, null);
});

test('a page has one policy of each suggested kind, and many others', async () => {
  const { site, store } = await newSite('ws-pol-kind', 'polkind');
  assert.ok(
    typeof (await store.create(site.id, 'terms', privacy)) === 'object'
  );
  assert.equal(await store.create(site.id, 'terms', privacy), 'kind');
  // Shipping and returns (#349) is one of its own kind too, though the
  // table keeps it as another page with a topic (migration 0066).
  const shipping = { ...privacy, slug: 'sending' };
  const made = await store.create(site.id, 'shipping', shipping);
  assert.ok(made && typeof made === 'object');
  assert.equal(await store.create(site.id, 'shipping', shipping), 'kind');
  assert.equal((await store.get(site.id, made.id))?.kind, 'shipping');
  for (const slug of ['shipping', 'cookies'])
    assert.ok(
      typeof (await store.create(site.id, 'other', {
        ...privacy,
        title: slug,
        slug,
      })) === 'object'
    );
  assert.deepEqual(
    (await store.list(site.id)).map((one) => one.kind),
    ['terms', 'shipping', 'other', 'other']
  );
});

test(`a page has at most ${MAX_POLICIES} policies`, async () => {
  const { site, store } = await newSite('ws-pol-full', 'polfull');
  for (let i = 0; i < MAX_POLICIES; i++)
    assert.ok(
      typeof (await store.create(site.id, 'other', {
        ...privacy,
        slug: `p${i}x`,
      })) === 'object'
    );
  assert.equal(await store.create(site.id, 'other', privacy), 'full');
});

test('publishing freezes the draft as the next number', async () => {
  const { site, store } = await newSite('ws-pol-pub', 'polpub');
  const made = await store.create(site.id, 'privacy', privacy);
  assert.ok(made && typeof made === 'object');
  assert.equal(
    await store.publish(site.id, made.id, { note: 'First', by: 'user-1' }),
    1
  );
  // No draft left to publish.
  assert.equal(
    await store.publish(site.id, made.id, { note: null, by: 'user-1' }),
    null
  );
  let policy = await store.get(site.id, made.id);
  assert.equal(policy?.draft, null);
  assert.equal(policy?.history[0]?.number, 1);
  assert.equal(policy?.history[0]?.note, 'First');
  assert.equal(policy?.history[0]?.publishedBy, 'user-1');

  // A published version can't change, even straight in the database.
  await assert.rejects(
    db
      .prepare("UPDATE policy_versions SET body = 'changed' WHERE number = 1")
      .run(),
    /cannot change/
  );

  // Editing starts a new draft; publishing it makes version 2.
  assert.ok(
    await store.saveDraft(site.id, made.id, { ...privacy, body: 'New text' })
  );
  policy = await store.get(site.id, made.id);
  assert.equal(policy?.draft?.body, 'New text');
  assert.equal(
    (await store.version(site.id, made.id, 1))?.body,
    STARTING_TEXT.privacy
  );
  assert.equal(
    await store.publish(site.id, made.id, { note: null, by: 'user-1' }),
    2
  );
  const [listed] = await store.list(site.id);
  assert.equal(listed?.newest?.number, 2);
  assert.equal(listed?.draft, false);
  assert.equal(listed?.live, null);
});

test('a new version starts from the newest, and can be thrown away', async () => {
  const { site, store } = await newSite('ws-pol-start', 'polstart');
  const made = await store.create(site.id, 'privacy', privacy);
  assert.ok(made && typeof made === 'object');
  // A draft with nothing published can't be thrown away.
  assert.equal(await store.discardDraft(site.id, made.id), false);
  await store.publish(site.id, made.id, { note: null, by: 'user-1' });
  assert.equal(await store.startDraft(site.id, made.id), true);
  assert.equal(
    (await store.get(site.id, made.id))?.draft?.body,
    STARTING_TEXT.privacy
  );
  // A second start keeps the one draft.
  await store.saveDraft(site.id, made.id, { ...privacy, body: 'Edited' });
  await store.startDraft(site.id, made.id);
  assert.equal((await store.get(site.id, made.id))?.draft?.body, 'Edited');
  assert.equal(await store.discardDraft(site.id, made.id), true);
  assert.equal((await store.get(site.id, made.id))?.draft, null);
});

test('a draft saved elsewhere is never quietly overwritten (#437)', async () => {
  const { site, store } = await newSite('ws-pol-stale', 'polstale');
  const made = await store.create(site.id, 'privacy', privacy);
  assert.ok(made && typeof made === 'object');
  const opened = (await store.get(site.id, made.id))?.draft?.updatedAt;
  assert.ok(opened);

  // Two tabs open the same draft; the first saves, then saves again.
  const first = await store.saveDraft(
    site.id,
    made.id,
    { ...privacy, body: 'Mine' },
    opened
  );
  assert.ok(first && typeof first === 'object');
  assert.notEqual(first.updatedAt, opened);
  const again = await store.saveDraft(
    site.id,
    made.id,
    { ...privacy, body: 'Mine, longer' },
    first.updatedAt
  );
  assert.ok(again && typeof again === 'object');

  // The second tab still names the time it opened: nothing changes.
  assert.equal(
    await store.saveDraft(
      site.id,
      made.id,
      { ...privacy, body: 'Theirs' },
      opened
    ),
    'changed'
  );
  // Nor does a tab that saw no draft, now that there is one.
  assert.equal(
    await store.saveDraft(site.id, made.id, { ...privacy, body: 'New' }, ''),
    'changed'
  );
  assert.equal(
    (await store.get(site.id, made.id))?.draft?.body,
    'Mine, longer'
  );

  // Published meanwhile, the draft is gone, so the words start a new one.
  await store.publish(site.id, made.id, { note: null, by: 'user-1' });
  const after = await store.saveDraft(
    site.id,
    made.id,
    { ...privacy, body: 'Next' },
    again.updatedAt
  );
  assert.ok(after && typeof after === 'object');
  assert.equal((await store.get(site.id, made.id))?.draft?.body, 'Next');
});

test('addresses other policies and pages have are taken', async () => {
  const { site, store } = await newSite('ws-pol-slug', 'polslug');
  const made = await store.create(site.id, 'privacy', privacy);
  assert.ok(made && typeof made === 'object');
  await store.publish(site.id, made.id, { note: null, by: 'user-1' });
  await store.saveDraft(site.id, made.id, { ...privacy, slug: 'my-privacy' });
  const taken = await store.takenSlugs(site.id);
  // Its old address too, which keeps sending visitors on.
  assert.equal(taken.has('privacy'), true);
  assert.equal(taken.has('my-privacy'), true);
  assert.equal((await store.takenSlugs(site.id, made.id)).size, 0);
  // What it has is its own to keep, and nobody else's.
  assert.deepEqual([...(await store.ownSlugs(site.id, made.id))], [...taken]);
  assert.equal((await store.ownSlugs(site.id, 'another')).size, 0);
});

test('a policy the live page shows is taken off with a publish first', async () => {
  const { site, store } = await newSite('ws-pol-live', 'pollive');
  const made = await store.create(site.id, 'privacy', privacy);
  assert.ok(made && typeof made === 'object');
  await store.publish(site.id, made.id, { note: null, by: 'user-1' });
  const number = await siteStore(db, { workspaceId: 'ws-pol-live' }).publish(
    site.id,
    'user-1',
    null
  );
  assert.equal(number, 1);
  const [listed] = await store.list(site.id);
  assert.equal(listed?.live?.number, 1);
  assert.equal((await store.get(site.id, made.id))?.liveNumber, 1);
  assert.equal(await store.remove(site.id, made.id), 'live');

  // Once a newer page version leaves it off, it's kept for going back.
  await siteStore(db, { workspaceId: 'ws-pol-live' }).publish(
    site.id,
    'user-1',
    null,
    []
  );
  assert.equal(await store.remove(site.id, made.id), 'removed');
  assert.deepEqual(await store.list(site.id), []);
  const kept = await db
    .prepare('SELECT removed_at FROM policies WHERE id = ?1')
    .bind(made.id)
    .first<{ removed_at: string | null }>();
  assert.ok(kept?.removed_at);
});

test('a policy no page version shows goes for good', async () => {
  const { site, store } = await newSite('ws-pol-gone', 'polgone');
  const made = await store.create(site.id, 'privacy', privacy);
  assert.ok(made && typeof made === 'object');
  assert.equal(await store.remove(site.id, made.id), 'removed');
  const left = await db
    .prepare('SELECT count(*) AS n FROM policy_versions WHERE policy_id = ?1')
    .bind(made.id)
    .first<{ n: number }>();
  assert.equal(left?.n, 0);
  // Its kind is free again.
  assert.ok(
    typeof (await store.create(site.id, 'privacy', privacy)) === 'object'
  );
});

test("one workspace can't read or change another's policies", async () => {
  const { site, store } = await newSite('ws-pol-own', 'polown');
  const made = await store.create(site.id, 'privacy', privacy);
  assert.ok(made && typeof made === 'object');
  const other = policyStore(db, { workspaceId: 'ws-pol-other' });
  assert.deepEqual(await other.list(site.id), []);
  assert.equal(await other.get(site.id, made.id), null);
  assert.equal(await other.create(site.id, 'terms', privacy), null);
  assert.equal(await other.saveDraft(site.id, made.id, privacy), false);
  assert.equal(await other.startDraft(site.id, made.id), false);
  assert.equal(await other.discardDraft(site.id, made.id), false);
  assert.equal(
    await other.publish(site.id, made.id, { note: null, by: 'x' }),
    null
  );
  assert.equal(await other.remove(site.id, made.id), null);
  assert.equal((await other.takenSlugs(site.id)).size, 0);
  assert.equal(await other.version(site.id, made.id, 1), null);
});

test("a deleted page's policies can't change until it's back", async () => {
  const { site, store } = await newSite('ws-pol-del', 'poldel');
  const made = await store.create(site.id, 'privacy', privacy);
  assert.ok(made && typeof made === 'object');
  assert.equal(
    await siteStore(db, { workspaceId: 'ws-pol-del' }).deleteSite(site.id),
    true
  );
  assert.equal(await store.saveDraft(site.id, made.id, privacy), false);
  assert.equal(await store.create(site.id, 'terms', privacy), null);
});

/** A site with a published Privacy policy and Terms, and a draft-only one. */
async function siteWithPolicies(workspaceId: string, handle: string) {
  const { site, store } = await newSite(workspaceId, handle);
  const pages = siteStore(db, { workspaceId });
  const made = async (kind: 'privacy' | 'terms' | 'refund', title: string) => {
    const one = await store.create(site.id, kind, {
      ...privacy,
      title,
      slug: kind,
    });
    assert.ok(one && typeof one === 'object');
    return one.id;
  };
  const ids = {
    privacy: await made('privacy', 'Privacy policy'),
    terms: await made('terms', 'Terms'),
    refund: await made('refund', 'Refund policy'),
  };
  await store.publish(site.id, ids.privacy, { note: null, by: 'user-1' });
  await store.publish(site.id, ids.terms, { note: null, by: 'user-1' });
  return { site, store, pages, ids };
}

const liveNumbers = async (
  store: ReturnType<typeof policyStore>,
  siteId: string
) =>
  Object.fromEntries(
    (await store.list(siteId)).map((one) => [one.title, one.live?.number])
  );

test('a page version pins the ticked policies at their newest version', async () => {
  const { site, store, pages, ids } = await siteWithPolicies(
    'ws-pol-pins',
    'polpins'
  );
  // Every published one, by default; a draft-only one can't go out.
  assert.equal(await pages.publish(site.id, 'user-1', null), 1);
  assert.deepEqual(await liveNumbers(store, site.id), {
    'Privacy policy': 1,
    Terms: 1,
    'Refund policy': undefined,
  });
  // Only the ticked ones, and another site's policy is never pinned.
  const other = await siteWithPolicies('ws-pol-pins-2', 'polpins2');
  await store.startDraft(site.id, ids.privacy);
  await store.publish(site.id, ids.privacy, { note: null, by: 'user-1' });
  assert.equal(
    await pages.publish(site.id, 'user-1', null, [
      ids.privacy,
      ids.refund,
      other.ids.terms,
    ]),
    2
  );
  assert.deepEqual(await liveNumbers(store, site.id), {
    'Privacy policy': 2,
    Terms: undefined,
    'Refund policy': undefined,
  });
  const [second, first] = await pages.versions(site.id);
  assert.deepEqual(second?.policies, [{ title: 'Privacy policy', number: 2 }]);
  assert.deepEqual(first?.policies, [
    { title: 'Privacy policy', number: 1 },
    { title: 'Terms', number: 1 },
  ]);

  // Going back to version 1 brings back its policies too.
  assert.equal(await pages.rollback(site.id, 1), true);
  assert.deepEqual(await liveNumbers(store, site.id), {
    'Privacy policy': 1,
    Terms: 1,
    'Refund policy': undefined,
  });
});

test('putting a policy on the live page keeps every sale the page had (#192)', async () => {
  const { site, pages, store, ids } = await siteWithPolicies(
    'ws-pol-sales',
    'polsales'
  );
  const confirmation = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO sale_confirmations (id, site_id, block_id, item_id,
       variant_id, price_id, amount, currency, type_key, fee_rule_hash,
       terms_version, user_id)
       VALUES (?1, ?2, 'block-1', 'item-1', 'default', 'p1', 1200, 'usd',
       'download', ?3, 't1', 'user-1')`
    )
    .bind(confirmation, site.id, 'a'.repeat(64))
    .run();
  assert.equal(
    await pages.publish(site.id, 'user-1', null, undefined, [confirmation]),
    1
  );
  const pinned = async (version: number) =>
    (
      await db
        .prepare(
          'SELECT confirmation_id AS id FROM version_sales WHERE site_id = ?1 AND version = ?2'
        )
        .bind(site.id, version)
        .all<{ id: string }>()
    ).results.map((one) => one.id);
  assert.deepEqual(await pinned(1), [confirmation]);

  // Putting the refund policy on, then taking Terms off: still on sale.
  await store.publish(site.id, ids.refund, { note: null, by: 'user-1' });
  assert.equal(
    await pages.republish(site.id, 'user-1', null, {
      policyId: ids.refund,
      keep: true,
    }),
    2
  );
  assert.deepEqual(await pinned(2), [confirmation]);
  assert.equal(
    await pages.republish(site.id, 'user-1', null, {
      policyId: ids.terms,
      keep: false,
    }),
    3
  );
  assert.deepEqual(await pinned(3), [confirmation]);
});

test('"Put it on my live page now" changes only that policy', async () => {
  const { site, store, pages, ids } = await siteWithPolicies(
    'ws-pol-now',
    'polnow'
  );
  // Nothing is live yet, so there's nothing to put it on.
  assert.equal(
    await pages.republish(site.id, 'user-1', null, {
      policyId: ids.privacy,
      keep: true,
    }),
    null
  );
  assert.equal(await pages.publish(site.id, 'user-1', null), 1);
  const before = await pages.current();
  assert.ok(before);

  // An unfinished page edit stays in the draft.
  const [page] = await pages.pages(site.id);
  assert.ok(page);
  await pages.addBlock(page.id, 'text', { text: 'Not yet' });
  await store.startDraft(site.id, ids.privacy);
  await store.publish(site.id, ids.privacy, {
    note: 'Added EU visitors',
    by: 'user-1',
  });
  assert.equal(
    await pages.republish(site.id, 'user-2', 'Privacy policy, version 2', {
      policyId: ids.privacy,
      keep: true,
    }),
    2
  );
  assert.deepEqual(await liveNumbers(store, site.id), {
    'Privacy policy': 2,
    Terms: 1,
    'Refund policy': undefined,
  });
  const snapshots = await db
    .prepare('SELECT number, snapshot FROM versions WHERE site_id = ?1')
    .bind(site.id)
    .all<{ number: number; snapshot: string }>();
  const [one, two] = snapshots.results;
  assert.equal(two?.snapshot, one?.snapshot);
  const after = await pages.current();
  assert.ok(after && hasDraftChanges(after));

  // Taking one off leaves the rest; a draft that matched still matches.
  await pages.publish(site.id, 'user-1', null);
  assert.equal(
    await pages.republish(site.id, 'user-1', null, {
      policyId: ids.terms,
      keep: false,
    }),
    4
  );
  assert.deepEqual(await liveNumbers(store, site.id), {
    'Privacy policy': 2,
    Terms: undefined,
    'Refund policy': undefined,
  });
  const latest = await pages.current();
  assert.ok(latest && !hasDraftChanges(latest));

  // Another workspace can't.
  assert.equal(
    await siteStore(db, { workspaceId: 'ws-someone-else' }).republish(
      site.id,
      'user-9',
      null,
      { policyId: ids.terms, keep: true }
    ),
    null
  );
});
