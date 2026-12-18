// Who saved what in a draft (#437): the words a refused save and the
// Publish screens use, and every save that now refuses a stale write,
// against a local D1 with the real migrations applied. Run with `npm test`.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { agentPart, siteStore } from './db.ts';
import {
  ago,
  changedMeanwhile,
  type DraftSave,
  draftSaveStore,
  PART,
  recentTeammates,
  teammatesNote,
} from './draft-saves.ts';
import { shortLinkStore } from './short-link-store.ts';

const NOW = new Date('2026-12-07T12:00:00.000Z');
const minutesAgo = (minutes: number) =>
  new Date(NOW.getTime() - minutes * 60_000).toISOString();
const names: Record<string, string> = { sam: 'Sam', ana: 'Ana', me: 'Me' };
/** As getSite's `who`, signed in as "me". */
const who = (userId: string) =>
  userId === 'me' ? 'you' : (names[userId] ?? 'a former teammate');
const save = (
  userId: string,
  minutes: number,
  via: DraftSave['via'] = 'person'
): DraftSave => ({ what: 'design', userId, via, savedAt: minutesAgo(minutes) });

test('how long ago reads as people say it', () => {
  assert.equal(ago(minutesAgo(0), NOW), 'just now');
  assert.equal(ago(minutesAgo(1), NOW), 'a minute ago');
  assert.equal(ago(minutesAgo(5), NOW), '5 minutes ago');
  assert.equal(ago(minutesAgo(70), NOW), 'an hour ago');
  assert.equal(ago(minutesAgo(5 * 60), NOW), '5 hours ago');
  assert.equal(ago(minutesAgo(30 * 60), NOW), 'yesterday');
  assert.equal(ago(minutesAgo(4 * 24 * 60), NOW), '4 days ago');
  // A clock a little ahead never says "in the future".
  assert.equal(ago(minutesAgo(-1), NOW), 'just now');
});

test('a refused save names who changed the part, and how', () => {
  const part = PART.block('b1');
  assert.equal(
    changedMeanwhile(part, save('sam', 1), who, NOW),
    'Sam changed this section a minute ago, so your last change wasn’t saved. Copy anything you want to keep, then reload to see the latest.'
  );
  assert.match(
    changedMeanwhile(part, save('sam', 3, 'agent'), who, NOW),
    /^Sam’s AI agent changed this section 3 minutes ago,/
  );
  assert.match(
    changedMeanwhile(part, save('me', 0), who, NOW),
    /^You, in another tab or window, changed this section just now,/
  );
  assert.match(
    changedMeanwhile(part, save('me', 2, 'agent'), who, NOW),
    /^Your AI agent changed this section 2 minutes ago,/
  );
  assert.match(
    changedMeanwhile(part, save('gone', 2), who, NOW),
    /^A former teammate changed this section/
  );
  assert.match(
    changedMeanwhile(PART.design(), null, who, NOW),
    /^Someone else changed the design since you opened it,/
  );
});

test('the Publish note names teammates of the last few minutes, not me or agents', () => {
  const saves = [
    save('me', 1),
    save('sam', 2),
    save('sam', 4),
    save('ana', 30),
    save('ana', 1, 'agent'),
  ];
  assert.deepEqual(
    recentTeammates(saves, 'me', NOW).map((one) => one.userId),
    ['sam']
  );
  assert.equal(
    teammatesNote(saves, 'me', who, NOW),
    'Sam changed this draft 2 minutes ago. They may still be working on it: publishing puts what they’ve saved live too.'
  );
  assert.match(
    teammatesNote([...saves, save('ana', 5)], 'me', who, NOW) ?? '',
    /^Sam and Ana changed this draft in the last 10 minutes\. They each/
  );
  assert.equal(teammatesNote([save('me', 1)], 'me', who, NOW), null);
});

test('an agent’s change names the part a person saves', () => {
  const page = { pageId: 'p1', blockId: null };
  assert.equal(
    agentPart({ action: 'changed', pageId: 'p1', blockId: 'b1' }).what,
    'block:b1'
  );
  assert.equal(agentPart({ action: 'reordered', ...page }).what, 'order:p1');
  assert.equal(agentPart({ action: 'design', ...page }).what, 'design');
  assert.equal(agentPart({ action: 'layout', ...page }).what, 'frame:p1');
  assert.equal(agentPart({ action: 'sharing', ...page }).what, 'sharing');
  assert.equal(agentPart({ action: 'policy', ...page }).what, 'policy-links');
  assert.equal(agentPart({ action: 'footer', ...page }).what, 'footer');
});

/* Against D1 */

const dir = mkdtempSync(join(tmpdir(), 'levuche-saves-'));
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

/** A new site of `workspaceId`, with its home page. */
async function newSite(workspaceId: string, handle: string) {
  const store = siteStore(db, { workspaceId });
  const site = await store.create(handle);
  assert.ok(site);
  const [home] = await store.pages(site.id);
  return { store, site, home };
}

test('the last save of a part is kept per site, and only for its workspace', async () => {
  const { site } = await newSite('ws-saves', 'saves');
  const saves = draftSaveStore(db, { workspaceId: 'ws-saves' });
  await saves.stamp(site.id, PART.design(), 'sam', 'person');
  await saves.stamp(site.id, PART.design(), 'ana', 'agent');
  const last = await saves.last(site.id, PART.design());
  assert.equal(last?.userId, 'ana');
  assert.equal(last?.via, 'agent');
  assert.equal(await saves.last(site.id, PART.footer()), null);
  assert.equal((await saves.since(site.id, '')).length, 1);

  const theirs = draftSaveStore(db, { workspaceId: 'ws-other' });
  assert.equal(await theirs.last(site.id, PART.design()), null);
  await theirs.stamp(site.id, PART.footer(), 'mallory', 'person');
  assert.equal(await saves.last(site.id, PART.footer()), null);
});

test('an AI agent’s change is the last save of its part', async () => {
  const { store, site, home } = await newSite('ws-agent-save', 'agentsave');
  await store.recordAgentChange(site.id, {
    pageId: home.id,
    blockId: null,
    blockType: null,
    action: 'design',
    clientId: 'client',
    userId: 'sam',
  });
  const last = await draftSaveStore(db, { workspaceId: 'ws-agent-save' }).last(
    site.id,
    PART.design()
  );
  assert.equal(last?.userId, 'sam');
  assert.equal(last?.via, 'agent');
});

test('sharing words and look save only over what the screen showed', async () => {
  const { store, site, home } = await newSite('ws-share', 'share');
  const none = { title: null, description: null };
  const mine = { title: 'Mine', description: 'My page' };
  assert.equal(await store.setPageSharing(home.id, mine, none), true);
  // A teammate saved "Mine" meanwhile; my old screen showed nothing.
  assert.equal(
    await store.setPageSharing(
      home.id,
      { title: 'Old', description: null },
      none
    ),
    'changed'
  );
  assert.deepEqual(await store.pageSharing(home.id), mine);
  // Saving the very words already there is no clash.
  assert.equal(await store.setPageSharing(home.id, mine, none), true);

  const blank = { picture: null, barColor: null, icon: null };
  const look = { ...blank, barColor: '#f6f0e6' };
  assert.equal(await store.setSharingLook(site.id, look, blank), true);
  assert.equal(
    await store.setSharingLook(
      site.id,
      { ...blank, barColor: '#000000' },
      blank
    ),
    'changed'
  );
  assert.deepEqual(await store.sharingLook(site.id), look);
  // Without `seen` (an AI agent), it saves as before.
  assert.equal(await store.setSharingLook(site.id, blank), true);
  assert.equal(
    await siteStore(db, { workspaceId: 'ws-other' }).setSharingLook(
      site.id,
      look,
      blank
    ),
    false
  );
});

test('link tagging and the page layout save only over what the screen showed', async () => {
  const { store, site, home } = await newSite('ws-tags', 'tags');
  const on = (await store.get(site.id))?.tagLinks;
  assert.equal(typeof on, 'boolean');
  assert.equal(await store.setTagLinks(site.id, !on, on), true);
  assert.equal(await store.setTagLinks(site.id, Boolean(on), on), 'changed');
  assert.equal((await store.get(site.id))?.tagLinks, !on);

  assert.equal(await store.setFrame(home.id, 'column', 'beside'), true);
  assert.equal(await store.setFrame(home.id, 'beside', 'beside'), 'changed');
  assert.equal(await store.setFrame(home.id, 'column', 'beside'), true);
  assert.equal((await store.pages(site.id))[0].frame, 'column');
  assert.equal(
    await siteStore(db, { workspaceId: 'ws-other' }).setFrame(
      home.id,
      'beside',
      'column'
    ),
    false
  );
});

test('a short link changes or goes only as the screen showed it', async () => {
  const { site } = await newSite('ws-links', 'links');
  const links = shortLinkStore(db, { workspaceId: 'ws-links' });
  const made = await links.create(
    site.id,
    {
      name: 'spring',
      target: 'https://shop.example/a',
      source: '',
      medium: '',
      campaign: '',
    },
    'sam'
  );
  assert.ok(made && typeof made === 'object');
  const fields = {
    target: 'https://shop.example/b',
    source: '',
    medium: '',
    campaign: '',
  };
  const seen = made.updatedAt;
  // Wait so the next saved time differs from the one the screen showed.
  await new Promise((done) => setTimeout(done, 5));
  const saved = await links.update(site.id, made.id, fields, seen);
  assert.equal(typeof saved, 'string');
  assert.notEqual(saved, seen);
  assert.equal(
    await links.update(
      site.id,
      made.id,
      { ...fields, target: 'https://x.example' },
      seen
    ),
    'changed'
  );
  assert.equal(await links.remove(site.id, made.id, seen), 'changed');
  assert.equal(await links.remove(site.id, made.id, saved as string), true);
  assert.equal(await links.update(site.id, made.id, fields, seen), false);
  assert.equal(await links.remove(site.id, made.id, seen), false);
});
