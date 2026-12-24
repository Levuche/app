// Discard changes (app#1061): siteStore.discardDraft and putBackDraft
// against a local D1 with the real migrations applied.
// Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { hasDraftChanges, siteStore } from './db.ts';
import { draftSaveStore, PART } from './draft-saves.ts';
import { starterBlocks } from './starter.ts';
import { migratedD1 } from '../test/d1.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-discard-'));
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

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

let made = 0;
/** A published site with the starting sections, and its store. */
async function published(name = `discard-${++made}`) {
  const workspaceId = `ws-${name}`;
  const store = siteStore(db, { workspaceId });
  const site = await store.create(name, starterBlocks('Sam'));
  assert.ok(site);
  const [home] = await store.pages(site.id);
  assert.equal(await store.publish(site.id, 'sam', null), 1);
  await tick();
  return { workspaceId, store, siteId: site.id, home };
}

test('a batch that finds the draft changed writes nothing at all', async () => {
  // What discardDraft leans on: one statement that fails undoes the rest.
  const { store, siteId, home } = await published();
  const [header] = await store.blocks(home.id);
  await assert.rejects(
    db.batch([
      db
        .prepare("UPDATE blocks SET props = '{}' WHERE id = ?1")
        .bind(header.id),
      db.prepare("SELECT json('the draft changed')"),
    ]),
    /malformed JSON/
  );
  assert.deepEqual((await store.blocks(home.id))[0].props, { name: 'Sam' });
  const site = await store.get(siteId);
  assert.ok(site);
  assert.equal(hasDraftChanges(site), false);
});

test('discarding puts every part of the draft back to the live version', async () => {
  const { workspaceId, store, siteId, home } = await published();
  const before = await store.draft(siteId);
  assert.ok(before);
  const [header, second, third] = await store.blocks(home.id);

  // One of everything a publish would take live.
  await store.updateBlock(header.id, { name: 'Testing' });
  await store.removeBlock(second.id);
  const added = await store.addBlock(home.id, 'text', { text: 'Try' });
  assert.ok(added);
  await store.orderBlocks(home.id, [added.id, third.id, header.id]);
  await store.saveLayout(
    home.id,
    'phone',
    [{ i: header.id, x: 0, y: 0, w: 2, h: 2 }],
    null
  );
  await store.setFrame(home.id, 'column', 'beside');
  await store.setTheme(siteId, { look: 'night' });
  await store.setPageSharing(home.id, { title: 'Try', description: 'Me' });
  await store.setTagLinks(siteId, false);
  await store.setSharingLook(siteId, {
    picture: null,
    barColor: '#101010',
    icon: null,
  });
  await store.changeLegal(siteId, (links) => ({
    ...links,
    footer: { note: 'Try' },
  }));

  const found = await store.sinceLive(siteId);
  assert.ok(found);
  assert.deepEqual(found.changes.map((change) => change.kind).sort(), [
    'arrangement',
    'design',
    'footer',
    'frame',
    'order',
    'section-added',
    'section-changed',
    'section-removed',
    'sharing',
    'sharing-look',
    'tag-links',
  ]);
  let site = await store.get(siteId);
  assert.ok(site && hasDraftChanges(site));

  const result = await store.discardDraft(siteId, 'sam');
  assert.equal(result.ok, true);
  assert.deepEqual(await store.draft(siteId), before);
  site = await store.get(siteId);
  assert.ok(site);
  assert.equal(hasDraftChanges(site), false);
  assert.deepEqual((await store.sinceLive(siteId))?.changes, []);
  // The section that came back kept its id; the tried one is gone.
  assert.deepEqual(
    (await store.blocks(home.id)).map((block) => block.id),
    [header.id, second.id, third.id]
  );
  // Each part is noted as saved by the one who discarded.
  const saves = draftSaveStore(db, { workspaceId });
  for (const part of [
    PART.block(header.id),
    PART.block(second.id),
    PART.block(added.id),
    PART.order(home.id),
    PART.arrangement(home.id, 'phone'),
    PART.frame(home.id),
    PART.design(),
    PART.footer(),
    PART.sharing(),
    PART.tagLinks(),
  ])
    assert.deepEqual(
      [part.what, (await saves.last(siteId, part))?.userId],
      [part.what, 'sam']
    );

  // Nothing left to discard: a second press changes nothing.
  assert.deepEqual(await store.discardDraft(siteId, 'sam'), {
    ok: false,
    reason: 'nothing',
  });
});

test('a discarded draft comes back whole, until the draft changes again', async () => {
  const { store, siteId, home } = await published();
  const [header, second] = await store.blocks(home.id);
  await store.updateBlock(header.id, { name: 'Keep me' });
  await store.removeBlock(second.id);
  const added = await store.addBlock(home.id, 'text', { text: 'New' });
  assert.ok(added);
  await store.setTheme(siteId, { look: 'night' });
  const tried = await store.draft(siteId);

  assert.equal(await store.discarded(siteId), null);
  assert.equal((await store.discardDraft(siteId, 'sam')).ok, true);
  const kept = await store.discarded(siteId);
  assert.equal(kept?.by, 'sam');
  assert.ok(kept && !Number.isNaN(Date.parse(kept.at)));

  await tick();
  const back = await store.putBackDraft(siteId, 'sam');
  assert.equal(back.ok, true);
  assert.deepEqual(await store.draft(siteId), tried);
  const site = await store.get(siteId);
  assert.ok(site && hasDraftChanges(site));
  // The copy is used up.
  assert.equal(await store.discarded(siteId), null);
  assert.deepEqual(await store.putBackDraft(siteId, 'sam'), {
    ok: false,
    reason: 'gone',
  });

  // Discard again, then change the draft: the copy no longer fits.
  assert.equal((await store.discardDraft(siteId, 'sam')).ok, true);
  assert.ok(await store.discarded(siteId));
  await tick();
  await store.updateBlock(header.id, { name: 'After' });
  assert.equal(await store.discarded(siteId), null);
  assert.deepEqual(await store.putBackDraft(siteId, 'sam'), {
    ok: false,
    reason: 'gone',
  });
  assert.deepEqual((await store.blocks(home.id))[0].props, { name: 'After' });
});

test('a discarded draft can’t be put back once another version is live', async () => {
  const { store, siteId, home } = await published();
  const [header] = await store.blocks(home.id);
  await store.updateBlock(header.id, { name: 'Two' });
  assert.equal(await store.publish(siteId, 'sam', null), 2);
  await tick();
  await store.updateBlock(header.id, { name: 'Three' });
  assert.equal((await store.discardDraft(siteId, 'sam')).ok, true);
  assert.deepEqual((await store.blocks(home.id))[0].props, { name: 'Two' });
  assert.ok(await store.discarded(siteId));

  // Version 1 goes live again: the draft now differs from it, and the copy
  // was of a draft over version 2.
  assert.equal(await store.rollback(siteId, 1), true);
  assert.equal(await store.discarded(siteId), null);
  assert.equal((await store.putBackDraft(siteId, 'sam')).ok, false);
  // Discarding now goes back to version 1.
  assert.equal((await store.discardDraft(siteId, 'sam')).ok, true);
  assert.deepEqual((await store.blocks(home.id))[0].props, { name: 'Sam' });
});

test('nothing live, or another workspace’s site: nothing to discard', async () => {
  const store = siteStore(db, { workspaceId: 'ws-never' });
  const site = await store.create('never-live', starterBlocks('Sam'));
  assert.ok(site);
  assert.equal(await store.sinceLive(site.id), null);
  assert.deepEqual(await store.discardDraft(site.id, 'sam'), {
    ok: false,
    reason: 'gone',
  });

  const { store: mine, siteId, home } = await published();
  const [header] = await mine.blocks(home.id);
  await mine.updateBlock(header.id, { name: 'Mine' });
  const theirs = siteStore(db, { workspaceId: 'ws-someone-else' });
  assert.equal(await theirs.sinceLive(siteId), null);
  assert.deepEqual(await theirs.discardDraft(siteId, 'eve'), {
    ok: false,
    reason: 'gone',
  });
  assert.deepEqual((await mine.blocks(home.id))[0].props, { name: 'Mine' });

  assert.equal((await mine.discardDraft(siteId, 'sam')).ok, true);
  assert.equal(await theirs.discarded(siteId), null);
  assert.deepEqual(await theirs.putBackDraft(siteId, 'eve'), {
    ok: false,
    reason: 'gone',
  });
  assert.deepEqual((await mine.blocks(home.id))[0].props, { name: 'Sam' });
});

test('a screen opened before a discard can’t save over what it put back (#437)', async () => {
  const { workspaceId, store, siteId, home } = await published();
  const [header] = await store.blocks(home.id);
  const first = await store.updateBlockIf(
    header.id,
    { name: 'Testing' },
    header.updatedAt
  );
  assert.ok(first.ok);
  const theme = await store.savedTheme(siteId);
  assert.ok(theme !== null);
  assert.equal(await store.setTheme(siteId, { look: 'night' }, theme), true);
  const tried = await store.savedTheme(siteId);
  assert.ok(tried !== null);

  assert.equal((await store.discardDraft(siteId, 'ana')).ok, true);

  // Sam's editor still holds the section as it was before the discard.
  assert.deepEqual(
    await store.updateBlockIf(header.id, { name: 'Late' }, first.updatedAt),
    { ok: false, reason: 'changed' }
  );
  assert.equal(
    await store.setTheme(siteId, { look: 'late' }, tried),
    'changed'
  );
  assert.deepEqual((await store.blocks(home.id))[0].props, { name: 'Sam' });
  // And the refusal can say who: Ana discarded.
  const saves = draftSaveStore(db, { workspaceId });
  assert.equal(
    (await saves.last(siteId, PART.block(header.id)))?.userId,
    'ana'
  );
  assert.equal((await saves.last(siteId, PART.design()))?.via, 'person');
});

test('discards and saves at once never leave half of each', async () => {
  const { store, siteId, home } = await published();
  const live = await store.draft(siteId);
  assert.ok(live);
  const [header, second, third] = await store.blocks(home.id);

  for (let round = 0; round < 5; round++) {
    await store.updateBlock(header.id, { name: `Round ${round}` });
    await store.updateBlock(second.id, { round });
    await store.setTheme(siteId, { look: `look-${round}` });
    await tick();
    // Two people press Discard while a third keeps typing.
    const [one, two] = await Promise.all([
      store.discardDraft(siteId, 'sam'),
      store.discardDraft(siteId, 'ana'),
      store.updateBlock(third.id, { typing: round }),
    ]);
    for (const result of [one, two])
      assert.ok(
        result.ok || result.reason === 'nothing' || result.reason === 'busy',
        JSON.stringify(result)
      );
    // Whatever order they landed in, the draft is the live version, or the
    // live version with only the typing on top: never a mix of the tried
    // parts.
    const now = await store.draft(siteId);
    assert.ok(now);
    const typed = now.pages[0].blocks[2].props;
    now.pages[0].blocks[2].props = live.pages[0].blocks[2].props;
    assert.deepEqual(now, live, `round ${round}`);
    const site = await store.get(siteId);
    assert.ok(site);
    assert.equal(
      hasDraftChanges(site),
      JSON.stringify(typed) !== JSON.stringify(live.pages[0].blocks[2].props),
      `round ${round}`
    );
    // Settle for the next round.
    await store.discardDraft(siteId, 'sam');
  }
});

test('a discard confirmed on an old screen leaves a newer draft alone', async () => {
  const { store, siteId, home } = await published();
  const [header, second] = await store.blocks(home.id);
  await store.updateBlock(header.id, { name: 'Testing' });
  const shown = await store.get(siteId);
  assert.ok(shown);
  // A teammate saves after the screen was drawn.
  await tick();
  await store.updateBlock(second.id, { theirs: true });

  assert.deepEqual(
    await store.discardDraft(siteId, 'sam', shown.draftChangedAt),
    { ok: false, reason: 'changed' }
  );
  assert.deepEqual((await store.blocks(home.id))[1].props, { theirs: true });
  assert.equal(await store.discarded(siteId), null);

  // Shown again, with the teammate's change on it, it goes through.
  const again = await store.get(siteId);
  assert.ok(again);
  const result = await store.discardDraft(siteId, 'sam', again.draftChangedAt);
  assert.ok(result.ok);
  assert.equal(result.changes.length, 2);
});

test('a draft that keeps changing leaves the discard undone, and says so', async () => {
  const { workspaceId, siteId, home } = await published();
  // A database whose every read of the site is followed by someone's save.
  let saves = 0;
  // Whether the batch being put together is the write: it keeps the draft.
  let writing = false;
  const busy = new Proxy(db, {
    get(target, key) {
      if (key === 'prepare')
        return (sql: string) => {
          if (/^\s*INSERT INTO discarded_drafts/.test(sql)) writing = true;
          return target.prepare(sql);
        };
      if (key !== 'batch') {
        const value = Reflect.get(target, key);
        return typeof value === 'function' ? value.bind(target) : value;
      }
      return async (statements: unknown[]) => {
        if (writing)
          await target
            .prepare(
              `UPDATE sites SET draft_changed_at =
               strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+${++saves} seconds')
               WHERE id = ?1`
            )
            .bind(siteId)
            .run();
        writing = false;
        return target.batch(statements as never);
      };
    },
  }) as D1Database;
  const store = siteStore(busy, { workspaceId });
  const [header] = await store.blocks(home.id);
  await store.updateBlock(header.id, { name: 'Busy' });

  assert.deepEqual(await store.discardDraft(siteId, 'sam'), {
    ok: false,
    reason: 'busy',
  });
  assert.equal(saves, 3);
  // Nothing was written: the change and no kept copy.
  assert.deepEqual((await store.blocks(home.id))[0].props, { name: 'Busy' });
  const kept = await db
    .prepare('SELECT count(*) AS n FROM discarded_drafts WHERE site_id = ?1')
    .bind(siteId)
    .first<{ n: number }>();
  assert.equal(kept?.n, 0);
});

test('what an AI agent changed leaves the list when discarded, and returns when put back', async () => {
  const { store, siteId, home } = await published();
  const [header] = await store.blocks(home.id);
  const site = await store.get(siteId);
  assert.ok(site?.livePublishedAt);
  await store.updateBlock(header.id, { name: 'Agent' });
  await store.recordAgentChange(siteId, {
    pageId: home.id,
    blockId: header.id,
    blockType: 'creator-header',
    action: 'changed',
    clientId: 'client-1',
    userId: 'sam',
  });
  assert.equal(
    (await store.agentChanges(siteId, site.livePublishedAt)).length,
    1
  );

  assert.equal((await store.discardDraft(siteId, 'sam')).ok, true);
  assert.deepEqual(await store.agentChanges(siteId, site.livePublishedAt), []);

  assert.equal((await store.putBackDraft(siteId, 'sam')).ok, true);
  assert.equal(
    (await store.agentChanges(siteId, site.livePublishedAt)).length,
    1
  );
});

test('a discard an AI agent made is kept as the agent’s; a person’s is not (#1083)', async () => {
  const { store, siteId, home } = await published();
  const [header] = await store.blocks(home.id);
  await store.updateBlock(header.id, { name: 'Testing' });
  await store.setTheme(siteId, { look: 'night' });
  await tick();

  // One part, by an agent: who connected it, and which connection.
  const part = await store.discardDraft(
    siteId,
    'sam',
    (await store.get(siteId))?.draftChangedAt,
    [`block:${header.id}`],
    'client-1'
  );
  assert.equal(part.ok, true);
  let kept = await store.discarded(siteId);
  assert.equal(kept?.by, 'sam');
  assert.equal(kept?.agent, 'client-1');

  // The next discard, by a person, replaces it: no agent on the kept copy.
  await tick();
  assert.equal((await store.discardDraft(siteId, 'sam')).ok, true);
  kept = await store.discarded(siteId);
  assert.equal(kept?.by, 'sam');
  assert.equal(kept?.agent, null);
});

test('the contact details buyers see and a section’s own cover survive a discard', async () => {
  const { store, siteId, home } = await published();
  await store.changeLegal(
    siteId,
    (links) =>
      ({
        ...links,
        contact: { email: 'buyers' },
      }) as never
  );
  const video = await store.addBlock(home.id, 'youtube-video', {
    url: 'https://www.youtube.com/watch?v=abc',
  });
  assert.ok(video);
  assert.equal(await store.publish(siteId, 'sam', null), 2);
  await tick();
  // A cover copied for the video, as a publish leaves it in the version.
  await db
    .prepare(
      `INSERT INTO video_covers (site_id, video_id, file_id)
       VALUES (?1, 'abc', 'cover-file')`
    )
    .bind(siteId)
    .run();
  await db
    .prepare(
      `UPDATE versions SET snapshot = json_set(snapshot,
       '$.pages[0].blocks[#-1].props.poster', 'https://app.test/files/cover-file')
       WHERE site_id = ?1 AND number = 2`
    )
    .bind(siteId)
    .run();

  await store.changeLegal(
    siteId,
    (links) =>
      ({
        ...links,
        contact: { email: 'changed' },
        footer: { note: 'Try' },
      }) as never
  );
  const result = await store.discardDraft(siteId, 'sam');
  assert.ok(result.ok);
  assert.deepEqual(
    result.changes.map((change) => change.kind),
    ['footer']
  );
  const legal = (await store.legal(siteId)) as Record<string, unknown>;
  assert.deepEqual(legal.contact, { email: 'changed' });
  assert.equal(legal.footer, undefined);
  // The copied cover wasn't written into the draft's section.
  assert.deepEqual((await store.blocks(home.id)).at(-1)?.props, {
    url: 'https://www.youtube.com/watch?v=abc',
  });
});

test('a full page of sections discards in one go', async () => {
  const { store, siteId, home } = await published();
  const live = await store.draft(siteId);
  for (const block of await store.blocks(home.id))
    await store.removeBlock(block.id);
  for (let n = 0; n < 60; n++)
    assert.ok(await store.addBlock(home.id, 'text', { text: `Try ${n}` }));
  const found = await store.sinceLive(siteId);
  assert.equal(found?.changes.length, 63);
  assert.equal((await store.discardDraft(siteId, 'sam')).ok, true);
  assert.deepEqual(await store.draft(siteId), live);
  // And all 60 come back.
  assert.equal((await store.putBackDraft(siteId, 'sam')).ok, true);
  assert.equal((await store.blocks(home.id)).length, 60);
});

// Discard on one line of What changed (app#1062): discardDraft with keys.

/** One of every kind of change on a published site's draft. */
async function everyChange() {
  const made = await published();
  const { store, siteId, home } = made;
  const live = await store.draft(siteId);
  assert.ok(live);
  const [header, second, third] = await store.blocks(home.id);
  await store.updateBlock(header.id, { name: 'Testing' });
  await store.removeBlock(second.id);
  const added = await store.addBlock(home.id, 'text', { text: 'Try' });
  assert.ok(added);
  await store.orderBlocks(home.id, [added.id, third.id, header.id]);
  await store.saveLayout(
    home.id,
    'phone',
    [{ i: header.id, x: 0, y: 0, w: 2, h: 2 }],
    null
  );
  await store.setFrame(home.id, 'column', 'beside');
  await store.setTheme(siteId, { look: 'night' });
  await store.setPageSharing(home.id, { title: 'Try', description: 'Me' });
  await store.setTagLinks(siteId, false);
  await store.setSharingLook(siteId, {
    picture: null,
    barColor: '#101010',
    icon: null,
  });
  await store.changeLegal(siteId, (links) => ({
    ...links,
    footer: { note: 'Try' },
  }));
  await tick();
  return { ...made, live, header, second, third, added };
}

const keysNow = async (store: ReturnType<typeof siteStore>, siteId: string) =>
  ((await store.sinceLive(siteId))?.changes ?? []).map((c) => c.key);

test('discarding one change puts back that part alone, and the draft still reads as changed', async () => {
  const { store, siteId, home, header, third, added } = await everyChange();
  const all = await keysNow(store, siteId);
  assert.equal(all.length, 11);
  const tried = await store.draft(siteId);
  const seen = (await store.get(siteId))?.draftChangedAt;

  const result = await store.discardDraft(siteId, 'sam', seen, [
    `block:${header.id}`,
  ]);
  assert.ok(result.ok);
  assert.deepEqual(
    result.changes.map((change) => change.key),
    [`block:${header.id}`]
  );
  assert.equal(result.left.length, 10);
  assert.deepEqual(
    await keysNow(store, siteId),
    all.filter((key) => key !== `block:${header.id}`)
  );
  // The section is the live one again, in the place the draft gave it.
  assert.deepEqual(
    (await store.blocks(home.id)).map((block) => [block.id, block.props]),
    [
      [added.id, { text: 'Try' }],
      [third.id, third.props],
      [header.id, { name: 'Sam' }],
    ]
  );
  const site = await store.get(siteId);
  assert.ok(site?.livePublishedAt);
  assert.ok(hasDraftChanges(site));
  assert.ok(site.draftChangedAt > site.livePublishedAt);

  // What was discarded can be put back, and says what it is.
  const kept = await store.discarded(siteId);
  assert.equal(kept?.by, 'sam');
  assert.deepEqual(
    kept?.changes.map((change) => change.key),
    [`block:${header.id}`]
  );
  await tick();
  assert.equal((await store.putBackDraft(siteId, 'sam')).ok, true);
  assert.deepEqual(await store.draft(siteId), tried);
  assert.deepEqual(await keysNow(store, siteId), all);
  assert.equal(await store.discarded(siteId), null);
});

test('each kind of change can be discarded alone, one after another, down to the live version', async () => {
  const { store, siteId, live } = await everyChange();
  let left = await keysNow(store, siteId);
  while (left.length) {
    // The last one first, so sections go before the site's settings do.
    const key = left.at(-1) as string;
    const seen = (await store.get(siteId))?.draftChangedAt;
    const result = await store.discardDraft(siteId, 'sam', seen, [key]);
    assert.ok(result.ok, key);
    const now = await keysNow(store, siteId);
    assert.deepEqual(
      now,
      left.filter((other) => other !== key),
      key
    );
    const site = await store.get(siteId);
    assert.ok(site);
    assert.equal(hasDraftChanges(site), now.length > 0, key);
    left = now;
    await tick();
  }
  assert.deepEqual(await store.draft(siteId), live);
  // The last one discarded can still be put back.
  assert.equal((await store.discarded(siteId))?.changes.length, 1);
});

test('a removed section comes back under its own id, and an added one is taken off', async () => {
  const { store, siteId, home, header, second, third, added } =
    await everyChange();
  assert.ok(
    (
      await store.discardDraft(siteId, 'sam', undefined, [
        `block:${second.id}`,
        `block:${added.id}`,
      ])
    ).ok
  );
  // Back after the section that came before it live.
  assert.deepEqual(
    (await store.blocks(home.id)).map((block) => block.id),
    [third.id, header.id, second.id]
  );
  assert.deepEqual((await store.blocks(home.id)).at(-1)?.props, second.props);
  // The order is still the draft's own change.
  assert.ok((await keysNow(store, siteId)).includes(`order:${home.id}`));
});

test('several changes discarded at once are kept as one, to put back together', async () => {
  const { store, siteId, header, added } = await everyChange();
  const all = await keysNow(store, siteId);
  const tried = await store.draft(siteId);
  const some = ['design', 'footer', `block:${added.id}`];
  assert.ok((await store.discardDraft(siteId, 'sam', undefined, some)).ok);
  assert.deepEqual(
    await keysNow(store, siteId),
    all.filter((key) => !some.includes(key))
  );
  // A second discard keeps only itself: the first can no longer come back.
  await tick();
  assert.ok(
    (await store.discardDraft(siteId, 'ana', undefined, [`block:${header.id}`]))
      .ok
  );
  const kept = await store.discarded(siteId);
  assert.equal(kept?.by, 'ana');
  assert.equal(kept?.changes.length, 1);
  await tick();
  assert.ok((await store.putBackDraft(siteId, 'sam')).ok);
  const now = await store.draft(siteId);
  assert.ok(now && tried);
  assert.notDeepEqual(now, tried);
  assert.deepEqual(
    await keysNow(store, siteId),
    all.filter((key) => !some.includes(key))
  );
});

test('a part that is already live, an old screen and another workspace discard nothing', async () => {
  const { store, siteId, home, header } = await everyChange();
  const before = await store.draft(siteId);
  const seen = (await store.get(siteId))?.draftChangedAt;
  assert.deepEqual(
    await store.discardDraft(siteId, 'sam', seen, ['block:nope', 'x']),
    { ok: false, reason: 'nothing' }
  );
  assert.deepEqual(await store.discardDraft(siteId, 'sam', seen, []), {
    ok: false,
    reason: 'nothing',
  });
  // A teammate saves after the screen was drawn.
  await tick();
  await store.updateBlock(header.id, { name: 'Ana was here' });
  assert.deepEqual(await store.discardDraft(siteId, 'sam', seen, ['design']), {
    ok: false,
    reason: 'changed',
  });
  const other = siteStore(db, { workspaceId: 'ws-someone-else' });
  assert.deepEqual(
    await other.discardDraft(siteId, 'eve', undefined, ['design']),
    { ok: false, reason: 'gone' }
  );
  const now = await store.draft(siteId);
  assert.ok(now && before);
  assert.deepEqual((await store.blocks(home.id)).at(-1)?.props, {
    name: 'Ana was here',
  });
  now.pages[0].blocks = before.pages[0].blocks;
  assert.deepEqual(now, before);
});

test('two people who discard the same change at once: one does, the other had nothing left', async () => {
  const { store, siteId } = await everyChange();
  const all = await keysNow(store, siteId);
  for (const key of ['design', 'footer', 'tag-links']) {
    const results = await Promise.all([
      store.discardDraft(siteId, 'sam', undefined, [key]),
      store.discardDraft(siteId, 'ana', undefined, [key]),
    ]);
    assert.equal(results.filter((result) => result.ok).length, 1, key);
    const [lost] = results.filter((result) => !result.ok);
    assert.ok(!lost.ok && ['nothing', 'busy'].includes(lost.reason), key);
    await tick();
  }
  assert.deepEqual(
    await keysNow(store, siteId),
    all.filter((key) => !['design', 'footer', 'tag-links'].includes(key))
  );
});

test('two people who discard different changes at once never undo each other', async () => {
  const { store, siteId, header, added } = await everyChange();
  const all = await keysNow(store, siteId);
  const mine = `block:${header.id}`;
  const theirs = `block:${added.id}`;
  const [one, two] = await Promise.all([
    store.discardDraft(siteId, 'sam', undefined, [mine]),
    store.discardDraft(siteId, 'ana', undefined, [theirs]),
    store.setTheme(siteId, { look: 'dawn' }),
  ]);
  // Each either landed whole or is told it didn't: never half.
  const gone = [...(one.ok ? [mine] : []), ...(two.ok ? [theirs] : [])];
  for (const result of [one, two])
    assert.ok(result.ok || result.reason === 'busy', JSON.stringify(result));
  assert.deepEqual(
    await keysNow(store, siteId),
    all.filter((key) => !gone.includes(key))
  );
  assert.deepEqual((await store.draft(siteId))?.theme, { look: 'dawn' });
});

test('a screen opened before a part was discarded can’t save over it (#437)', async () => {
  const { workspaceId, store, siteId, header, third } = await everyChange();
  const opened = (await store.blocks((await store.pages(siteId))[0].id)).find(
    (block) => block.id === header.id
  );
  assert.ok(opened);
  await tick();
  assert.ok(
    (await store.discardDraft(siteId, 'ana', undefined, [`block:${header.id}`]))
      .ok
  );
  // The editor that still shows "Testing" is refused, and told who.
  assert.deepEqual(
    await store.updateBlockIf(header.id, { name: 'Late' }, opened.updatedAt),
    { ok: false, reason: 'changed' }
  );
  const saves = draftSaveStore(db, { workspaceId });
  assert.equal(
    (await saves.last(siteId, PART.block(header.id)))?.userId,
    'ana'
  );
  // A section nobody discarded still saves from that screen.
  assert.equal(
    (await store.updateBlockIf(third.id, { ok: 1 }, third.updatedAt)).ok,
    true
  );
});

test('an AI agent’s change leaves the list only when its own part is discarded', async () => {
  const { store, siteId, home, header, added } = await everyChange();
  const site = await store.get(siteId);
  assert.ok(site?.livePublishedAt);
  const since = site.livePublishedAt;
  const record = (
    action: Parameters<typeof store.recordAgentChange>[1]['action'],
    blockId: string | null = null,
    blockType: string | null = null
  ) =>
    store.recordAgentChange(siteId, {
      pageId: home.id,
      blockId,
      blockType,
      action,
      clientId: 'client-1',
      userId: 'sam',
    });
  await record('changed', header.id, 'creator-header');
  await record('added', added.id, 'text');
  await record('reordered');
  await record('design');
  await record('layout');
  await record('sharing');
  const actions = async () =>
    (await store.agentChanges(siteId, since)).map((change) => change.action);
  assert.deepEqual(await actions(), [
    'changed',
    'added',
    'reordered',
    'design',
    'layout',
    'sharing',
  ]);

  const discard = async (...keys: string[]) => {
    assert.ok((await store.discardDraft(siteId, 'sam', undefined, keys)).ok);
    await tick();
  };
  await discard(`block:${header.id}`);
  assert.deepEqual(await actions(), [
    'added',
    'reordered',
    'design',
    'layout',
    'sharing',
  ]);
  // Putting it back brings the agent's line back with it.
  assert.ok((await store.putBackDraft(siteId, 'sam')).ok);
  assert.equal((await actions()).length, 6);
  await tick();

  await discard('design', `order:${home.id}`);
  assert.deepEqual(await actions(), ['changed', 'added', 'layout', 'sharing']);
  await discard(`frame:${home.id}`);
  assert.deepEqual(await actions(), ['changed', 'added', 'sharing']);
  // Search and sharing is one line for three parts: it stays while any of
  // them still differs.
  await discard('tag-links');
  assert.deepEqual(await actions(), ['changed', 'added', 'sharing']);
  await discard('sharing-look');
  assert.deepEqual(await actions(), ['changed', 'added', 'sharing']);
  await discard(`sharing:${home.id}`);
  assert.deepEqual(await actions(), ['changed', 'added']);
  await discard(`block:${added.id}`);
  assert.deepEqual(await actions(), ['changed']);
});

test('an AI agent’s footer change and its policy link change leave the list apart (app#1171)', async () => {
  const { store, siteId, home } = await published();
  const site = await store.get(siteId);
  assert.ok(site?.livePublishedAt);
  const since = site.livePublishedAt;
  // What set_policy_link and set_footer do: the save, then its own note.
  const record = (action: 'policy' | 'footer') =>
    store.recordAgentChange(siteId, {
      pageId: home.id,
      blockId: null,
      blockType: null,
      action,
      clientId: 'client-1',
      userId: 'sam',
    });
  await store.changeLegal(siteId, (links) => ({
    ...links,
    terms: 'https://sam.example/terms',
  }));
  await record('policy');
  await store.changeLegal(siteId, (links) => ({
    ...links,
    footer: { note: 'Try' },
  }));
  await record('footer');
  await tick();
  assert.deepEqual(await keysNow(store, siteId), ['footer', 'policy-links']);
  const actions = async () =>
    (await store.agentChanges(siteId, since)).map((change) => change.action);
  assert.deepEqual(await actions(), ['policy', 'footer']);

  // The footer alone: its note goes, the policy links' stays.
  assert.ok(
    (await store.discardDraft(siteId, 'sam', undefined, ['footer'])).ok
  );
  assert.deepEqual(await keysNow(store, siteId), ['policy-links']);
  assert.deepEqual(await actions(), ['policy']);
  // Put back, the footer's note counts again.
  assert.ok((await store.putBackDraft(siteId, 'sam')).ok);
  assert.deepEqual(await actions(), ['policy', 'footer']);
  await tick();

  // The policy links alone: the footer's note stays.
  assert.ok(
    (await store.discardDraft(siteId, 'sam', undefined, ['policy-links'])).ok
  );
  assert.deepEqual(await keysNow(store, siteId), ['footer']);
  assert.deepEqual(await actions(), ['footer']);
});

test('a part discarded can’t be put back once the rest is published', async () => {
  const { store, siteId, header } = await everyChange();
  assert.ok(
    (await store.discardDraft(siteId, 'sam', undefined, [`block:${header.id}`]))
      .ok
  );
  assert.ok(await store.discarded(siteId));
  await tick();
  assert.equal(await store.publish(siteId, 'sam', null), 2);
  assert.equal(await store.discarded(siteId), null);
  assert.deepEqual(await store.putBackDraft(siteId, 'sam'), {
    ok: false,
    reason: 'gone',
  });
  assert.deepEqual(await keysNow(store, siteId), []);
});

test('the last change discarded leaves the draft as the live version', async () => {
  const { store, siteId, home } = await published();
  const live = await store.draft(siteId);
  const [header] = await store.blocks(home.id);
  await store.updateBlock(header.id, { name: 'Only this' });
  await tick();
  const result = await store.discardDraft(siteId, 'sam', undefined, [
    `block:${header.id}`,
  ]);
  assert.ok(result.ok);
  assert.deepEqual(result.left, []);
  const site = await store.get(siteId);
  assert.ok(site);
  assert.equal(hasDraftChanges(site), false);
  assert.deepEqual(await store.draft(siteId), live);
  // And it comes back like any discard.
  assert.equal((await store.discarded(siteId))?.changes.length, 1);
  assert.ok((await store.putBackDraft(siteId, 'sam')).ok);
  assert.deepEqual((await store.blocks(home.id))[0].props, {
    name: 'Only this',
  });
});
