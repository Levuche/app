// A page's sign-ups on their way to its email tools, against a local D1 with
// the real migrations: connecting, what's kept, each try, when a connection
// stops, and that no key or email is anywhere it shouldn't be. What each tool
// is asked is in email-tool-calls.test.ts. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { migratedD1 } from '../test/d1.ts';
import { LISTS, standInEmailTools } from '../test/email-tool-stand-in.mjs';
import { siteStore } from './db.ts';
import {
  keyWords,
  sendWords,
  STANDING_WORDS,
  standingOf,
  stoppedWords,
  TOOL_HELP,
} from './email-tool-help.ts';
import { runEmailTools, toolStoppedMessage } from './email-tool-run.ts';
import {
  connectedEmailTools,
  EMAIL_TOOLS,
  type EmailToolId,
} from './email-tool-words.ts';
import {
  clearOldSignupSends,
  emailTools,
  queueSignup,
  sendSignup,
  sendSignups,
} from './email-tools.ts';
import { KEEP_SENDS_DAYS, RETRY_AFTER } from './event-sends.ts';
import { storeFormAnswer } from './forms.ts';
import { GUEST_RULES } from './guest.ts';
import { meets, type Need, ROLE_GRANTS, WHO_CAN } from './permissions.ts';
import { fromForm, guardWith } from './site-action.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-email-tools-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;
let site: string;
let other: string;
const WS = 'a'.repeat(24);
const SECRET = 'org:made-up-token';
const APP = 'https://app.example.test';
const T0 = new Date('2027-06-01T10:00:00.000Z');
const later = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);
const KEYS: Record<EmailToolId, string> = {
  mailchimp: 'good0000madeup-us21',
  kit: 'good-made-up-key',
  mailerlite: 'good-made-up-key',
  klaviyo: 'pk_good_made_up',
  beehiiv: 'good-made-up-key',
};

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
  site = (await siteStore(db, { workspaceId: WS }).create('maya'))!.id;
  other = (await siteStore(db, { workspaceId: 'b'.repeat(24) }).create('leo'))!
    .id;
});

let tools: ReturnType<typeof standInEmailTools>;
beforeEach(async () => {
  tools = standInEmailTools();
  await db.batch([
    db.prepare('DELETE FROM email_tool_sends'),
    db.prepare('DELETE FROM email_tools'),
    db.prepare('DELETE FROM news_signups'),
    db.prepare('DELETE FROM form_answers'),
    db.prepare("UPDATE sites SET status = 'live'"),
  ]);
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const at = (now = T0, secret: string | null = SECRET) => ({
  secret,
  fetchFn: tools.fetchFn as typeof fetch,
  now: () => now,
});
const store = (now = T0, id = site, secret: string | null = SECRET) =>
  emailTools(db, id, at(now, secret));

/** Connects a tool with its key and a list. */
async function connect(
  tool: EmailToolId = 'kit',
  { key = KEYS[tool], id = site, ask = false } = {}
) {
  const saved = await store(T0, id).saveKey(tool, key, 'u1');
  assert.ok(saved.ok);
  const picked = await store(T0, id).pickList(saved.id, LISTS[0].id, ask);
  assert.ok(picked.ok);
  tools.calls.length = 0;
  return saved.id;
}

/** A newsletter sign-up, as the sites Worker keeps it. */
const signup = (email: string, siteId = site) =>
  storeFormAnswer(db, {
    siteId,
    pagePath: '',
    blockId: 'n1',
    version: 1,
    answers: [{ label: 'Newsletter sign-up', type: 'email', value: email }],
  });

const only = async () => (await store().list())[0];
const sendsOf = async () => (await store().sends()).map(({ state }) => state);
/** What an address would be found by, anywhere in the two tables. */
const kept = async () =>
  JSON.stringify([
    (await db.prepare('SELECT * FROM email_tools').all()).results,
    (await db.prepare('SELECT * FROM email_tool_sends').all()).results,
  ]);

test('a key is checked, kept sealed, and only its end is ever given back', async () => {
  const saved = await store().saveKey('kit', ` ${KEYS.kit} `, 'u1');
  assert.ok(saved.ok);
  assert.equal(saved.account, 'Clay studio');
  assert.deepEqual(saved.lists, LISTS);
  assert.equal(JSON.stringify(saved).includes(KEYS.kit), false);
  const one = await only();
  assert.equal(one.keyEnd, KEYS.kit.slice(-4));
  assert.equal(JSON.stringify(one).includes(KEYS.kit), false);
  assert.equal((await kept()).includes(KEYS.kit), false);
  // Nothing goes there until a list is picked.
  assert.equal(standingOf(one), 'pick-list');
  assert.deepEqual(await connectedEmailTools(db, site), []);
  assert.deepEqual(await queueSignup(db, site, 'a1', T0), []);
});

test('a key that’s refused, or can’t be kept safely, saves nothing', async () => {
  assert.deepEqual(await store().saveKey('kit', 'wrong-made-up-key', 'u1'), {
    ok: false,
    why: 'key',
  });
  assert.deepEqual(await store(T0, site, null).saveKey('kit', KEYS.kit, 'u1'), {
    ok: false,
    why: 'no-secret',
  });
  assert.deepEqual(await store().list(), []);
  // A connection there is stays as it was.
  const id = await connect();
  await store().saveKey('kit', 'wrong-made-up-key', 'u1');
  assert.equal((await only()).keyEnd, KEYS.kit.slice(-4));
  assert.equal((await store().check(id)).ok, true);
});

test('only a list the account has can be picked', async () => {
  const saved = await store().saveKey('beehiiv', KEYS.beehiiv, 'u1');
  assert.ok(saved.ok);
  assert.deepEqual(await store().pickList(saved.id, '999', false), {
    ok: false,
    why: 'no-list',
    lists: LISTS,
  });
  assert.equal((await only()).listId, null);
  assert.ok((await store().pickList(saved.id, '102', true)).ok);
  const one = await only();
  assert.equal(one.listName, 'Market days');
  assert.equal(one.askToConfirm, true);
  assert.deepEqual(await connectedEmailTools(db, site), ['beehiiv']);
});

test('one page never reaches another page’s connection', async () => {
  const id = await connect();
  const theirs = store(T0, other);
  assert.deepEqual(await theirs.list(), []);
  assert.deepEqual(await theirs.lists(id), { ok: false, why: 'gone' });
  assert.deepEqual(await theirs.check(id), { ok: false, why: 'gone' });
  assert.deepEqual(await theirs.pickList(id, '102', false), {
    ok: false,
    why: 'gone',
  });
  assert.equal(await theirs.disconnect(id), false);
  assert.equal(tools.calls.length, 0);
  assert.equal((await store().list()).length, 1);
});

test('a sign-up goes to every tool that’s connected, once', async () => {
  for (const { id } of EMAIL_TOOLS) await connect(id);
  await connect('kit', { id: other });
  const answer = await signup('maya@example.com');
  await sendSignup(db, at(), site, answer);
  assert.deepEqual(await sendsOf(), Array(5).fill('sent'));
  const asked = tools.calls.length;
  // The same one again: a confirm link pressed twice.
  await sendSignup(db, at(), site, answer);
  assert.equal(tools.calls.length, asked);
  assert.equal((await store().sends()).length, 5);
  assert.deepEqual(
    await connectedEmailTools(db, site),
    EMAIL_TOOLS.map(({ id }) => id)
  );
  // Neither table holds who it was.
  assert.equal((await kept()).includes('maya@'), false);
});

test('someone who left is noted as that, and not sent again', async () => {
  await connect('klaviyo');
  await sendSignup(db, at(), site, await signup('left@example.com'));
  const [send] = await store().sends();
  assert.equal(send.state, 'left');
  assert.equal(
    sendWords('klaviyo', send.state, send.outcome),
    'Not added, because they had left your emails in Klaviyo'
  );
  assert.equal(standingOf(await only()), 'working');
  assert.equal(await store().again(send.id), false);
  assert.deepEqual(await sendSignups(db, at(later(6000))), {
    sent: 0,
    failed: 0,
  });
});

test('one who confirmed by Levuche’s email isn’t asked again', async () => {
  await connect('mailchimp', { ask: true });
  const answer = await signup('maya@example.com');
  await db
    .prepare(
      `INSERT INTO news_signups (id, site_id, answer_id, email_key,
       seller_name, wording_version, asked_at, confirmed_at)
       VALUES (lower(hex(randomblob(16))), ?1, ?2, ?3, 'Maya', '1', ?4, ?4)`
    )
    .bind(site, answer, 'a'.repeat(64), T0.toISOString())
    .run();
  await sendSignup(db, at(), site, answer);
  assert.equal(tools.calls.at(-1)?.body.status_if_new, 'subscribed');
  await sendSignup(db, at(), site, await signup('leo@example.com'));
  assert.equal(tools.calls.at(-1)?.body.status_if_new, 'pending');
});

test('a sign-up deleted before it went is never sent', async () => {
  await connect();
  const answer = await signup('maya@example.com');
  const ids = await queueSignup(db, site, answer, T0);
  await db.prepare('DELETE FROM form_answers WHERE id = ?1').bind(answer).run();
  await sendSignups(db, at(), { ids });
  assert.equal(tools.calls.length, 0);
  assert.deepEqual(await sendsOf(), ['gone']);
});

/** Breaks the connected tool, or mends it, by the key it was given. */
async function newKey(tool: EmailToolId, key: string) {
  const { sealKey } = await import('./email-tool-keys.ts');
  const one = await only();
  await db
    .prepare(
      'UPDATE email_tools SET key_sealed = ?2 WHERE id = ?1 AND tool = ?3'
    )
    .bind(
      one.id,
      await sealKey(SECRET, { id: one.id, siteId: site }, key),
      tool
    )
    .run();
}

test('a tool that’s down is tried again with growing waits, then given up', async () => {
  await connect();
  await newKey('kit', 'down-made-up-key');
  await sendSignup(db, at(), site, await signup('maya@example.com'));
  assert.equal(standingOf(await only()), 'failed');
  let now = 0;
  for (const wait of RETRY_AFTER) {
    tools.calls.length = 0;
    // Not a moment before it's due.
    await sendSignups(db, at(later(now + wait - 1)));
    assert.equal(tools.calls.length, 0);
    now += wait;
    assert.deepEqual(await sendSignups(db, at(later(now))), {
      sent: 0,
      failed: 1,
    });
  }
  const [send] = await store().sends();
  assert.equal(send.state, 'failed');
  assert.equal(
    sendWords('kit', send.state, send.outcome),
    'Not sent: Kit didn’t answer'
  );
  // By hand, once the tool is back.
  await newKey('kit', KEYS.kit);
  assert.equal(await store(later(now)).again(send.id), true);
  assert.deepEqual(await sendSignups(db, at(later(now)), { ids: [send.id] }), {
    sent: 1,
    failed: 0,
  });
});

test('too much at once: the whole connection waits as long as it was asked to', async () => {
  await connect();
  await newKey('kit', 'busy-made-up-key');
  for (const name of ['a', 'b', 'c'])
    await queueSignup(db, site, await signup(`${name}@example.com`), T0);
  await sendSignups(db, at());
  // One question, not three.
  assert.equal(tools.calls.length, 1);
  await newKey('kit', KEYS.kit);
  // The stand-in asks for 20 minutes; the first wait would be 5.
  await sendSignups(db, at(later(19)));
  assert.equal(tools.calls.length, 1);
  assert.deepEqual(await sendSignups(db, at(later(20))), {
    sent: 3,
    failed: 0,
  });
});

test('two runs at once never send one twice', async () => {
  await connect();
  for (const name of ['a', 'b', 'c'])
    await queueSignup(db, site, await signup(`${name}@example.com`), T0);
  const runs = await Promise.all([
    sendSignups(db, at()),
    sendSignups(db, at()),
  ]);
  assert.equal(runs[0].sent + runs[1].sent, 3);
  assert.equal(tools.calls.length, 6);
});

for (const [word, why] of [
  ['wrong', 'key'],
  ['readonly', 'access'],
] as const)
  test(`a key that’s refused (${why}) stops the connection, and what waited goes with a new one`, async () => {
    await connect();
    await newKey('kit', `${word}-made-up-key`);
    for (const name of ['a', 'b'])
      await queueSignup(db, site, await signup(`${name}@example.com`), T0);
    await sendSignups(db, at());
    assert.equal(tools.calls.length, 1);
    const one = await only();
    assert.equal(one.stoppedFor, why);
    assert.equal(one.waiting, 2);
    assert.equal(STANDING_WORDS[standingOf(one)], 'Needs connecting again');
    // It still counts for the page's privacy text, and new ones are kept.
    assert.deepEqual(await connectedEmailTools(db, site), ['kit']);
    await sendSignup(db, at(), site, await signup('c@example.com'));
    assert.equal(tools.calls.length, 1);
    if (why === 'access') {
      // Reading works, but that isn't what was refused.
      assert.deepEqual(await store().check(one.id), {
        ok: false,
        why: 'access',
      });
      assert.equal((await only()).stoppedFor, 'access');
    }
    const saved = await store(later(60)).saveKey('kit', KEYS.kit, 'u1');
    assert.ok(saved.ok && saved.kept);
    assert.deepEqual(await sendSignups(db, at(later(60))), {
      sent: 3,
      failed: 0,
    });
    assert.equal(standingOf(await only()), 'working');
  });

test('after another token, or a changed row, it asks to be connected again', async () => {
  const id = await connect();
  await queueSignup(db, site, await signup('maya@example.com'), T0);
  const run = await sendSignups(db, { ...at(), secret: 'org:another-token' });
  assert.deepEqual(run, { sent: 0, failed: 1 });
  assert.equal(tools.calls.length, 0);
  assert.equal((await only()).stoppedFor, 'key');
  assert.equal((await only()).waiting, 1);
  assert.deepEqual(await store(T0, site, 'org:another-token').check(id), {
    ok: false,
    why: 'key',
  });
  // With the token missing altogether, nothing is sent and nothing stops.
  await store().check(id);
  assert.equal((await only()).stoppedFor, null);
  await sendSignups(db, at(T0, null));
  assert.equal((await only()).stoppedFor, null);
  assert.equal((await only()).waiting, 1);
});

test('a list that’s gone stops it until another is picked', async () => {
  const id = await connect('mailerlite');
  tools.settings.gone = true;
  await sendSignup(db, at(), site, await signup('maya@example.com'));
  const one = await only();
  assert.equal(one.stoppedFor, 'list');
  assert.equal(standingOf(one), 'pick-list');
  tools.settings.gone = false;
  assert.ok((await store().pickList(id, '102', false)).ok);
  assert.deepEqual(await sendSignups(db, at()), { sent: 1, failed: 0 });
  // Checking finds a list that went without a sign-up to show it.
  tools.settings.lists = [LISTS[0]];
  assert.deepEqual(await store().check(id), { ok: false, why: 'list' });
  assert.equal((await only()).stoppedFor, 'list');
});

test('a key for another account asks for a list again, and holds what waits', async () => {
  await connect('kit');
  await newKey('kit', 'wrong-made-up-key');
  await sendSignup(db, at(), site, await signup('maya@example.com'));
  tools.settings.lists = [{ id: '900', name: 'Somewhere else' }];
  const saved = await store().saveKey('kit', 'another-made-up-key', 'u1');
  assert.ok(saved.ok && !saved.kept);
  assert.deepEqual(await sendSignups(db, at(later(10))), {
    sent: 0,
    failed: 0,
  });
  assert.ok((await store().pickList(saved.id, '900', false)).ok);
  assert.deepEqual(await sendSignups(db, at(later(10))), {
    sent: 1,
    failed: 0,
  });
});

test('disconnecting deletes the key and what was waiting, at once', async () => {
  const id = await connect();
  await queueSignup(db, site, await signup('maya@example.com'), T0);
  assert.equal(await store().disconnect(id), true);
  assert.equal(await kept(), '[[],[]]');
  assert.deepEqual(await connectedEmailTools(db, site), []);
  assert.equal(await store().disconnect(id), false);
  assert.deepEqual(await sendSignups(db, at(later(10))), {
    sent: 0,
    failed: 0,
  });
});

test('deleting a page deletes its keys at once, and only its own', async () => {
  const mine = siteStore(db, { workspaceId: 'c'.repeat(24) });
  const page = (await mine.create('ida'))!;
  await connect('kit', { id: page.id });
  await queueSignup(db, page.id, 'a1', T0);
  await connect('kit');
  // Someone else's page isn't theirs to delete, and keeps its key.
  assert.equal(await mine.deleteSite(site), false);
  assert.equal((await store().list()).length, 1);
  assert.equal(await mine.deleteSite(page.id), true);
  assert.deepEqual(await store(T0, page.id).list(), []);
  assert.deepEqual(await store(T0, page.id).sends(), []);
  assert.equal((await store().list()).length, 1);
});

test('a page kept because it sold keeps its email tool', async () => {
  const mine = siteStore(db, { workspaceId: 'd'.repeat(24) });
  const page = (await mine.create('sold'))!;
  await connect('kit', { id: page.id });
  await db
    .prepare('UPDATE sites SET first_order_at = ?2 WHERE id = ?1')
    .bind(page.id, T0.toISOString())
    .run();
  assert.equal(await mine.deleteSite(page.id, { unlessSold: true }), false);
  assert.equal((await store(T0, page.id).list()).length, 1);
});

test('the owner and admins are emailed once when a tool stops, with no key in it', async () => {
  await connect('mailchimp');
  await newKey('mailchimp', 'wrong0000madeup-us21');
  await queueSignup(db, site, await signup('maya@example.com'), T0);
  const mails: { to: { email: string }; subject: string; text: string }[] = [];
  const settings = (now: Date) => ({
    ...at(now),
    fetchFn: (async (url: string, init?: RequestInit) => {
      if (String(url).endsWith('/emails/send')) {
        mails.push(JSON.parse(String(init?.body)));
        return new Response('{}');
      }
      if (String(url).includes('/api/workspaces/'))
        return Response.json({
          createdBy: { _id: 'u1', email: 'owner@example.com' },
          users: [
            { _id: 'u2', email: 'ed@example.com', role: 'editor' },
            { _id: 'u3', email: 'ada@example.com', role: 'admin' },
          ],
        });
      return tools.fetchFn(url, init);
    }) as unknown as typeof fetch,
    appUrl: APP,
    addressOf: (handle: string) => `${handle}.levuche.page`,
    config: { serverUrl: 'https://api.example.test', token: SECRET },
  });
  assert.deepEqual(await runEmailTools(db, settings(T0)), {
    sent: 0,
    failed: 1,
    told: 1,
  });
  // The owner and the admin, never the editor.
  assert.deepEqual(mails.map((mail) => mail.to.email).sort(), [
    'ada@example.com',
    'owner@example.com',
  ]);
  assert.ok(mails[0].text.includes(`${APP}/sites/${WS}/email-tools`));
  assert.doesNotMatch(JSON.stringify(mails), /maya@|madeup/);
  assert.equal((await runEmailTools(db, settings(later(10)))).told, 0);
  assert.equal(mails.length, 2);
});

test('nothing is sent for a page that was deleted, and old sends are forgotten', async () => {
  await connect();
  await queueSignup(db, site, await signup('maya@example.com'), T0);
  await db
    .prepare("UPDATE sites SET status = 'deleted' WHERE id = ?1")
    .bind(site)
    .run();
  await sendSignups(db, at());
  assert.equal(tools.calls.length, 0);
  const day = 24 * 60;
  assert.equal(await clearOldSignupSends(db, later(KEEP_SENDS_DAYS * day)), 0);
  assert.equal(
    await clearOldSignupSends(db, later(KEEP_SENDS_DAYS * day + 1)),
    1
  );
});

test('no log line names a person or a key', async (t) => {
  const lines: unknown[] = [];
  for (const kind of ['log', 'warn', 'error'] as const)
    t.mock.method(console, kind, (...line: unknown[]) => lines.push(line));
  await connect();
  const answer = await signup('maya@example.com');
  const broken = {
    ...db,
    prepare: () => {
      throw new TypeError(`maya@example.com ${KEYS.kit}`);
    },
  } as unknown as D1Database;
  await sendSignup(broken, at(), site, answer);
  await newKey('kit', 'wrong-made-up-key');
  await sendSignup(db, at(), site, answer);
  assert.deepEqual(lines, [['email-tool-send-failed', 'TypeError']]);
});

test('connecting is for the owner and admins, and waits for a guest’s email', async () => {
  let ran = 0;
  const press = async (me: Parameters<typeof meets>[0], guest = false) => {
    const guard = guardWith(
      async () => ({ guest, may: (need: Need) => meets(me, need) }),
      {
        needsEmail: (access, action) =>
          access.guest ? GUEST_RULES[action] : null,
      }
    );
    const save = guard(
      'connectEmailTools',
      { workspace: fromForm, refused: (failed) => failed },
      async (_access, form: FormData) => {
        ran += 1;
        return String(form.get('workspaceId'));
      }
    );
    const form = new FormData();
    form.set('workspaceId', WS);
    return save(form);
  };
  const owner = { role: 'admin', isOwner: true, permissions: [] };
  assert.equal(await press(owner), WS);
  assert.equal(
    await press({ role: 'admin', permissions: ROLE_GRANTS.admin }),
    WS
  );
  assert.equal(ran, 2);
  for (const role of ['editor', 'viewer'] as const)
    assert.equal(
      await press({ role, permissions: ROLE_GRANTS[role] }),
      WHO_CAN.connectEmailTools
    );
  // Someone who may only look at the page's audience can't change it.
  assert.equal(
    await press({ role: 'helper', permissions: ['app:audience:view'] }),
    WHO_CAN.connectEmailTools
  );
  assert.equal(await press(owner, true), GUEST_RULES.connectEmailTools);
  assert.equal(ran, 2);
});

test('every tool has its words, for the screen, the email and a privacy policy', () => {
  for (const tool of EMAIL_TOOLS) {
    assert.match(tool.privacyUrl, /^https:\/\//);
    assert.ok(tool.sentence.includes(tool.name));
    assert.ok(tool.sentence.includes(tool.company));
    assert.match(tool.sentence, /email address/);
    const help = TOOL_HELP[tool.id];
    assert.ok(help.steps.length >= 3);
    assert.match(help.link, /^https:\/\//);
    for (const why of [
      'shape',
      'key',
      'access',
      'wait',
      'down',
      'gone',
    ] as const)
      assert.ok(keyWords(tool.id, why).includes(tool.name), why);
    for (const why of ['key', 'access', 'list'] as const) {
      assert.ok(stoppedWords(tool.id, why).includes(tool.name));
      const mail = toolStoppedMessage(tool.id, why, 'maya.levuche.page', APP);
      assert.ok(mail.subject.includes(tool.name));
      assert.ok(mail.text.includes(APP));
    }
  }
  assert.equal(new Set(EMAIL_TOOLS.map(({ id }) => id)).size, 5);
});
