// Discard for AI agents (discard-tools.ts, app#1083), against a local D1
// with the real migrations: the list an agent reads is the Publish screen's
// What changed, a discard takes only the named parts or all of them when
// asked in so many words, never a draft that moved on after it was read,
// the kept copy says an agent discarded it, and putting back works as on
// the screen. Run with `npm test`.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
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
import { starterBlocks } from '../starter.ts';

const {
  discardDraftChanges,
  discardTools,
  listDraftChanges,
  putBackDiscardedChanges,
} = await import('./discard-tools.ts');
const { addSection, removeSection, updateSection } =
  await import('./draft-tools.ts');
const { setDesign } = await import('./design-tools.ts');

const dir = mkdtempSync(join(tmpdir(), 'levuche-agent-discard-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

const MINE = 'a'.repeat(24);
const OTHERS = 'b'.repeat(24);
const UNPUBLISHED = 'c'.repeat(24);
const VIEWING = 'd'.repeat(24);

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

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
  for (const [workspaceId, name] of [
    [MINE, 'maya'],
    [VIEWING, 'mayaviews'],
    [OTHERS, 'notmaya'],
  ]) {
    const store = siteStore(db, { workspaceId });
    const site = await store.create(name, starterBlocks('Maya'));
    assert.ok(site);
    assert.equal(await store.publish(site.id, 'u1', null), 1);
  }
  assert.ok(
    await siteStore(db, { workspaceId: UNPUBLISHED }).create(
      'mayadraft',
      starterBlocks('Maya')
    )
  );
  await tick();
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

/** Buildbase as a creator who edits MINE and UNPUBLISHED, views VIEWING. */
const workspace = {
  list: async () =>
    [MINE, UNPUBLISHED, VIEWING].map((id) => ({ _id: id, name: id })),
  get: async (id: string) => {
    if (id === OTHERS)
      throw Object.assign(new Error('forbidden'), { status: 403 });
    return { _id: id, name: id } as IWorkspace;
  },
  permissions: async (id: string) => ({
    role: id === OTHERS ? null : id === VIEWING ? 'viewer' : 'editor',
    isOwner: false,
    permissions:
      id === MINE || id === UNPUBLISHED
        ? ['app:site:edit', 'app:site:publish']
        : [],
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
  let caught: unknown;
  await assert.rejects(
    async () => tool.execute(input as never, ctx()),
    (error: unknown) => {
      caught = error;
      return error instanceof McpToolError && error.code === code;
    }
  );
  return caught as McpToolError;
}

type Change = {
  change_key: string;
  part: string;
  holds?: string;
  what: string;
  kind: string;
  path?: string;
  section_id?: string;
  section_type?: string | null;
};
type Listed = {
  site_id: string;
  live_version: number | null;
  publish_url: string;
  seen?: string;
  changes: Change[];
  can_put_back: {
    discarded_at: string;
    by_agent: boolean;
    what: string;
  } | null;
  note?: string;
};
type Discarded = {
  discarded: Change[];
  still_changed: number;
  next: string;
  publish_url: string;
};
type Section = { section_id: string; type: string };

const list = (site_id = MINE) => call<Listed>(listDraftChanges, { site_id });

const store = () => siteStore(db, { workspaceId: MINE });

async function homeBlocks() {
  const site = await store().current();
  assert.ok(site);
  const [home] = await store().pages(site.id);
  return store().blocks(home.id);
}

/** A heading the agent adds, a starter section it changes, and the design. */
async function threeChanges() {
  const { section } = await call<{ section: Section }>(addSection, {
    site_id: MINE,
    type: 'section-heading',
    settings: { title: 'Only testing' },
  });
  const [header] = await homeBlocks();
  await call(updateSection, {
    site_id: MINE,
    section_id: header.id,
    settings: { name: 'Maya, testing' },
  });
  await call(setDesign, { site_id: MINE, look: 'soft' });
  await tick();
  return { added: section.section_id, header: header.id };
}

test('a live page with an untouched draft lists nothing, and nothing to put back', async () => {
  const listed = await list();
  assert.equal(listed.live_version, 1);
  assert.deepEqual(listed.changes, []);
  assert.equal(listed.can_put_back, null);
  assert.equal(typeof listed.seen, 'string');
  assert.match(listed.publish_url, new RegExp(`/sites/${MINE}/publish$`));
  // All of nothing is nothing: said, not done.
  await fails(
    discardDraftChanges,
    { site_id: MINE, seen: listed.seen, all: true },
    'conflict'
  );
  await fails(putBackDiscardedChanges, { site_id: MINE }, 'conflict');
});

test('the list is the Publish screen’s What changed, each part with its key', async () => {
  const { added, header } = await threeChanges();
  const listed = await list();
  const keys = listed.changes.map((change) => change.change_key);
  assert.deepEqual(
    [...keys].sort(),
    [`block:${added}`, `block:${header}`, 'design'].sort()
  );
  const section = listed.changes.find(
    (change) => change.change_key === `block:${added}`
  );
  assert.ok(section);
  assert.equal(section.kind, 'section-added');
  assert.equal(section.section_id, added);
  assert.equal(section.section_type, 'section-heading');
  assert.equal(section.path, '');
  assert.equal(section.what, 'Added');
  const design = listed.changes.find((change) => change.kind === 'design');
  assert.ok(design);
  assert.equal(design.part, 'Design');
  assert.equal('section_id' in design, false);
  // Every line has the words a creator reads.
  for (const change of listed.changes) {
    assert.ok(change.part, change.change_key);
    assert.ok(change.what, change.change_key);
  }
});

test('a discard takes only the parts it names, and says what is left', async () => {
  const before = await list();
  assert.equal(before.changes.length, 3);
  const design = before.changes.find((change) => change.kind === 'design');
  assert.ok(design);
  const result = await call<Discarded>(discardDraftChanges, {
    site_id: MINE,
    seen: before.seen,
    change_keys: ['design'],
  });
  assert.deepEqual(
    result.discarded.map((change) => change.change_key),
    ['design']
  );
  assert.equal(result.still_changed, 2);
  assert.match(result.next, /rest of the draft is as it was/);

  const after = await list();
  assert.deepEqual(
    after.changes.map((change) => change.change_key).sort(),
    before.changes
      .map((change) => change.change_key)
      .filter((key) => key !== 'design')
      .sort()
  );
  assert.notEqual(after.seen, before.seen);
  // The kept copy says an agent discarded it, and by which connection.
  assert.ok(after.can_put_back);
  assert.equal(after.can_put_back.by_agent, true);
  assert.equal(after.can_put_back.what, 'the design');
  const site = await store().current();
  assert.ok(site);
  const kept = await store().discarded(site.id);
  assert.ok(kept);
  assert.equal(kept.by, 'u1');
  assert.equal(kept.agent, 'c1');
});

test('putting back undoes the last discard, once', async () => {
  const back = await call<{ put_back: string; next: string }>(
    putBackDiscardedChanges,
    { site_id: MINE }
  );
  assert.equal(back.put_back, 'the design');
  const listed = await list();
  assert.equal(listed.changes.length, 3);
  assert.ok(listed.changes.some((change) => change.kind === 'design'));
  assert.equal(listed.can_put_back, null);
  await fails(putBackDiscardedChanges, { site_id: MINE }, 'conflict');
});

test('a draft that changed after it was read is left alone', async () => {
  const read = await list();
  const { section } = await call<{ section: Section }>(addSection, {
    site_id: MINE,
    type: 'section-heading',
    settings: { title: 'Added after the read' },
  });
  await tick();
  const refused = await fails(
    discardDraftChanges,
    { site_id: MINE, seen: read.seen, all: true },
    'conflict'
  );
  assert.match(refused.message, /changed after you read it/);
  await fails(
    discardDraftChanges,
    { site_id: MINE, seen: read.seen, change_keys: ['design'] },
    'conflict'
  );
  assert.equal((await list()).changes.length, 4);
  await call(removeSection, { site_id: MINE, section_id: section.section_id });
  await tick();
  assert.equal((await list()).changes.length, 3);
});

test('all of it is asked for in so many words, never implied', async () => {
  const { seen } = await list();
  for (const input of [
    // Neither the parts nor all.
    { site_id: MINE, seen },
    // Both.
    { site_id: MINE, seen, change_keys: ['design'], all: true },
    { site_id: MINE, seen, all: false },
    { site_id: MINE, seen, all: 'yes' },
    { site_id: MINE, seen, change_keys: [] },
    { site_id: MINE, seen, change_keys: 'design' },
    { site_id: MINE, seen, change_keys: [7] },
    { site_id: MINE, seen, change_keys: Array(201).fill('design') },
    // No read first.
    { site_id: MINE, all: true },
    { site_id: MINE, seen: 7, all: true },
    { site_id: MINE, seen, all: true, force: true },
  ])
    await fails(discardDraftChanges, input, 'invalid_arguments');
  assert.equal((await list()).changes.length, 3);
});

test('a key that names no change discards nothing, and says which', async () => {
  const { seen } = await list();
  const refused = await fails(
    discardDraftChanges,
    { site_id: MINE, seen, change_keys: ['design', 'block:nosuchsection'] },
    'invalid_arguments'
  );
  assert.deepEqual(
    (refused.details as { unknown_change_keys: string[] }).unknown_change_keys,
    ['block:nosuchsection']
  );
  assert.equal((await list()).changes.length, 3);
});

test('several parts go in one discard and come back together', async () => {
  const before = await list();
  const sections = before.changes
    .filter((change) => change.section_id)
    .map((change) => change.change_key);
  assert.equal(sections.length, 2);
  const result = await call<Discarded>(discardDraftChanges, {
    site_id: MINE,
    seen: before.seen,
    // Named twice counts once.
    change_keys: [...sections, sections[0]],
  });
  assert.equal(result.discarded.length, 2);
  assert.equal(result.still_changed, 1);
  const [header] = await homeBlocks();
  assert.equal(header.props.name, 'Maya');
  assert.equal(
    (await homeBlocks()).some((block) => block.props.title === 'Only testing'),
    false
  );
  await call(putBackDiscardedChanges, { site_id: MINE });
  assert.equal((await list()).changes.length, 3);
  assert.equal((await homeBlocks())[0].props.name, 'Maya, testing');
});

test('all: true puts the whole draft back to the live version', async () => {
  const before = await list();
  const result = await call<Discarded>(discardDraftChanges, {
    site_id: MINE,
    seen: before.seen,
    all: true,
  });
  assert.equal(result.discarded.length, 3);
  assert.equal(result.still_changed, 0);
  assert.match(result.next, /live version again/);
  const after = await list();
  assert.deepEqual(after.changes, []);
  assert.ok(after.can_put_back);
  assert.equal(after.can_put_back.by_agent, true);
  // The same discard again has nothing to do.
  await fails(
    discardDraftChanges,
    { site_id: MINE, seen: after.seen, all: true },
    'conflict'
  );
  // A change to the draft ends the chance to put the discard back.
  await call(setDesign, { site_id: MINE, look: 'soft' });
  await tick();
  assert.equal((await list()).can_put_back, null);
  await fails(putBackDiscardedChanges, { site_id: MINE }, 'conflict');
});

test('a discard a person made reads as theirs, and an agent may put it back', async () => {
  const site = await store().current();
  assert.ok(site);
  const done = await store().discardDraft(site.id, 'u1');
  assert.equal(done.ok, true);
  const listed = await list();
  assert.ok(listed.can_put_back);
  assert.equal(listed.can_put_back.by_agent, false);
  const kept = await store().discarded(site.id);
  assert.equal(kept?.agent, null);
  await call(putBackDiscardedChanges, { site_id: MINE });
  assert.equal((await list()).changes.length, 1);
});

test('a page that isn’t live has nothing to list or discard', async () => {
  const listed = await list(UNPUBLISHED);
  assert.equal(listed.live_version, null);
  assert.deepEqual(listed.changes, []);
  assert.equal(listed.can_put_back, null);
  assert.match(listed.note ?? '', /Nothing is live yet/);
  assert.equal('seen' in listed, false);
  await fails(
    discardDraftChanges,
    { site_id: UNPUBLISHED, seen: 'x', all: true },
    'conflict'
  );
  await fails(putBackDiscardedChanges, { site_id: UNPUBLISHED }, 'conflict');
});

test('a viewer reads the list and discards nothing; another creator’s page is not found', async () => {
  const listed = await list(VIEWING);
  assert.deepEqual(listed.changes, []);
  await fails(
    discardDraftChanges,
    { site_id: VIEWING, seen: listed.seen, all: true },
    'forbidden'
  );
  await fails(putBackDiscardedChanges, { site_id: VIEWING }, 'forbidden');
  for (const tool of discardTools) {
    const input =
      tool === discardDraftChanges
        ? { site_id: OTHERS, seen: 'x', all: true }
        : { site_id: OTHERS };
    await fails(tool, input, 'not_found');
  }
});

test('discarding and putting back need sites:edit; the list reads', () => {
  assert.deepEqual(listDraftChanges.requiredScopes, ['sites:read']);
  assert.equal(listDraftChanges.annotations?.readOnlyHint, true);
  for (const tool of [discardDraftChanges, putBackDiscardedChanges]) {
    assert.deepEqual(tool.requiredScopes, ['sites:edit']);
    assert.equal(tool.annotations?.readOnlyHint, false);
  }
  assert.equal(discardDraftChanges.annotations?.destructiveHint, true);
  for (const tool of discardTools)
    assert.equal(
      (tool.inputSchema as { additionalProperties?: boolean })
        .additionalProperties,
      false
    );
});
