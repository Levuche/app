// Events to a page's other apps, against a local D1 with the real
// migrations: who gets what, the signature, each try, when an address
// stops, and that nothing kept or sent names a buyer. Run with `npm test`.
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { migratedD1 } from '../test/d1.ts';
import { siteStore } from './db.ts';
import { runEventSends } from './event-send-run.ts';
import {
  answerData,
  cleanSendUrl,
  clearOldSends,
  eventAddresses,
  EVENTS,
  eventSendsOn,
  isEventName,
  MAX_ADDRESSES,
  pickedEvents,
  queueEvent,
  RETRY_AFTER,
  sendDue,
  sendEvent,
  TESTS_PER_HOUR,
} from './event-sends.ts';
import { pageSend, sellingSend } from './event-sources.ts';
import { storeFormAnswer } from './forms.ts';
import { readSellingEvent } from './selling-events.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-event-sends-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;
let site: string;
let other: string;
const WS = 'a'.repeat(24);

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

beforeEach(async () => {
  await db.batch([
    db.prepare('DELETE FROM event_sends'),
    db.prepare('DELETE FROM event_addresses'),
    db.prepare("UPDATE sites SET status = 'live'"),
  ]);
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const HOOK = 'https://hooks.example.com/catch/1';
const APP = 'https://app.example.test';
const T0 = new Date('2027-06-01T10:00:00.000Z');
const later = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);

/** What a send says. */
interface Body {
  id: string;
  event: string;
  page: string;
  link: string;
  data: Record<string, unknown>;
}

/** The other app: answers each post with the next status, then the last. */
function app(...statuses: number[]) {
  const got: { url: string; init: RequestInit; body: Body }[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    got.push({ url, init, body: JSON.parse(String(init.body)) });
    const status = statuses[Math.min(got.length, statuses.length) - 1] ?? 200;
    if (status === 0) throw new Error('no answer');
    return new Response(null, { status });
  }) as unknown as typeof fetch;
  return { got, fetchFn };
}

const at = (fetchFn: typeof fetch, now = T0) => ({
  appUrl: APP,
  addressOf: (handle: string) => `${handle}.levuche.page`,
  fetchFn,
  now: () => now,
});

const add = async (events = Object.keys(EVENTS), url = HOOK, id = site) => {
  const added = await eventAddresses(db, id).add(
    url,
    pickedEvents(events),
    'u1',
    T0
  );
  assert.ok(typeof added === 'object');
  return added;
};

test('only an https address on the open web can be used', () => {
  assert.equal(cleanSendUrl(` ${HOOK}#part `), HOOK);
  for (const bad of [
    '',
    'hooks.example.com',
    'http://hooks.example.com/a',
    'https://localhost/a',
    'https://127.0.0.1/a',
    'https://10.0.0.8/a',
    'https://[::1]/a',
    'https://0x7f.1/a',
    'https://box.internal/a',
    'https://me:pw@hooks.example.com/a',
    'https://hooks.example.com:8443/a',
    'javascript:alert(1)',
    `https://hooks.example.com/${'a'.repeat(2000)}`,
  ])
    assert.equal(cleanSendUrl(bad), null, bad);
});

test('an event goes to each address that asked for it, signed', async () => {
  const { secret } = await add(['page.published']);
  await add(['page.offline'], 'https://two.example.com/a');
  await add(['page.published'], 'https://three.example.com/a', other);
  const { got, fetchFn } = app(200);
  const ids = await queueEvent(db, site, 'page.published', 'p1', {}, T0);
  assert.equal(ids.length, 1);
  assert.deepEqual(await sendDue(db, at(fetchFn), { ids }), {
    sent: 1,
    failed: 0,
  });
  assert.equal(got.length, 1);
  const [{ url, init, body }] = got;
  assert.equal(url, HOOK);
  assert.equal(init.redirect, 'manual');
  assert.deepEqual(body, {
    id: ids[0],
    event: 'page.published',
    sent_at: T0.toISOString(),
    page: 'maya.levuche.page',
    link: `${APP}/sites/${WS}`,
    data: {},
  });
  // As the Standard Webhooks libraries check it.
  const headers = init.headers as Record<string, string>;
  const signed = `${headers['webhook-id']}.${headers['webhook-timestamp']}.${init.body}`;
  assert.equal(
    headers['webhook-signature'],
    `v1,${createHmac('sha256', Buffer.from(secret.slice(6), 'base64'))
      .update(signed)
      .digest('base64')}`
  );
  // Sent once: nothing is left for the timer.
  assert.deepEqual(await sendDue(db, at(fetchFn, later(60))), {
    sent: 0,
    failed: 0,
  });
});

test('the same event twice is sent once', async () => {
  await add();
  const { got, fetchFn } = app(200);
  // A clock behind the real one: the send is due by the clock it's sent by.
  const past = at(fetchFn, new Date('2026-12-01T09:00:00.000Z'));
  await sendEvent(db, past, site, 'order.paid', 'evt_1');
  await sendEvent(db, past, site, 'order.paid', 'evt_1');
  assert.equal(got.length, 1);
});

test('the timer and the request never send one twice at the same time', async () => {
  await add();
  const { got, fetchFn } = app(200);
  await queueEvent(db, site, 'page.online', 'p1', {}, T0);
  await Promise.all([sendDue(db, at(fetchFn)), sendDue(db, at(fetchFn))]);
  assert.equal(got.length, 1);
});

test('a send that fails is tried again for about a day, then given up', async () => {
  await add();
  const { got, fetchFn } = app(500, 0, 302, 404, 500, 503);
  await queueEvent(db, site, 'page.offline', 'p1', {}, T0);
  let minutes = 0;
  for (const wait of [0, ...RETRY_AFTER]) {
    minutes += wait;
    // Not a minute before its time.
    if (wait) {
      const early = await sendDue(db, at(fetchFn, later(minutes - 1)));
      assert.equal(early.failed, 0);
    }
    const run = await sendDue(db, at(fetchFn, later(minutes)));
    assert.deepEqual(run, { sent: 0, failed: 1 });
  }
  assert.equal(got.length, RETRY_AFTER.length + 1);
  assert.ok(minutes >= 24 * 60 && minutes < 36 * 60);
  // The other app can tell every try is the same one.
  assert.equal(new Set(got.map(({ body }) => body.id)).size, 1);
  const [send] = await eventAddresses(db, site).sends();
  assert.equal(send.state, 'failed');
  assert.equal(send.answer, 503);
  assert.equal(
    (await sendDue(db, at(fetchFn, later(99_999)))).failed,
    0,
    'given up'
  );

  // The owner sends it again by hand, and it goes.
  const store = eventAddresses(db, site);
  assert.equal(await eventAddresses(db, other).again(send.id), false);
  assert.equal(await store.again(send.id, later(5000)), true);
  const works = app(200);
  assert.equal(
    (await sendDue(db, at(works.fetchFn, later(5000)), { ids: [send.id] }))
      .sent,
    1
  );
  assert.equal(await store.again(send.id), false, 'sent already');
  assert.equal((await store.list())[0].failingSince, null);
});

test('an address that says it’s gone stops, and its team hears once', async () => {
  const { id } = await add();
  const { fetchFn } = app(410);
  await queueEvent(db, site, 'page.offline', 'p1', {}, T0);
  const mails: { to: { email: string }; text: string }[] = [];
  const both = (async (url: string, init?: RequestInit) => {
    if (String(url).endsWith('/emails/send')) {
      mails.push(JSON.parse(String(init?.body)));
      return new Response('{}');
    }
    if (String(url).includes('/api/workspaces/'))
      return Response.json({
        createdBy: { _id: 'u1', email: 'maya@example.com' },
        users: [
          { _id: 'u2', email: 'ed@example.com', role: 'editor' },
          { _id: 'u3', email: 'ada@example.com', role: 'admin' },
        ],
      });
    return fetchFn(url, init);
  }) as typeof fetch;
  const settings = {
    ...at(both),
    on: 'on',
    config: { serverUrl: 'https://api.example.test', token: 'org:key' },
  };
  assert.deepEqual(await runEventSends(db, settings), {
    sent: 0,
    failed: 1,
    told: 1,
  });
  // The owner and the admin, never the editor.
  assert.deepEqual(mails.map((mail) => mail.to.email).sort(), [
    'ada@example.com',
    'maya@example.com',
  ]);
  assert.match(mails[0].text, new RegExp(`/sites/${WS}/other-apps`));
  // The address can hold a key of the other app's: only its host is named.
  assert.doesNotMatch(JSON.stringify(mails), /catch\/1/);
  assert.equal((await runEventSends(db, settings)).told, 0);
  assert.equal(mails.length, 2);

  const store = eventAddresses(db, site);
  assert.ok((await store.list())[0].pausedAt);
  assert.deepEqual(await queueEvent(db, site, 'page.online', 'p2'), []);
  assert.equal(await store.resume(id), true);
  assert.equal((await queueEvent(db, site, 'page.online', 'p3')).length, 1);
});

test('one that only fails for days stops too, and one that works doesn’t', async () => {
  await add();
  const { fetchFn } = app(500);
  const give = async (subject: string, from: number) => {
    await queueEvent(db, site, 'page.offline', subject, {}, later(from));
    let minutes = from;
    for (const wait of [0, ...RETRY_AFTER]) {
      minutes += wait;
      await sendDue(db, at(fetchFn, later(minutes)));
    }
  };
  await give('p1', 0);
  const store = eventAddresses(db, site);
  const [failing] = await store.list();
  assert.ok(failing.failingSince);
  assert.equal(failing.pausedAt, null);
  await give('p2', 3 * 24 * 60);
  assert.ok((await store.list())[0].pausedAt);
});

test('a visitor’s answer is read when it’s sent, and never if it was deleted', async () => {
  await add();
  const id = await storeFormAnswer(db, {
    siteId: site,
    pagePath: '',
    blockId: 'b1',
    version: 1,
    answers: [
      { label: 'Name', type: 'text', value: 'Sam' },
      { label: 'Email', type: 'email', value: 'sam@example.com' },
    ],
  });
  const { got, fetchFn } = app(200);
  await sendEvent(db, at(fetchFn, new Date()), site, 'form.answered', id);
  assert.equal(got[0].body.data.email, 'sam@example.com');
  assert.equal(got[0].body.data.name, 'Sam');
  assert.deepEqual(got[0].body.data.fields, {
    Name: 'Sam',
    Email: 'sam@example.com',
  });
  assert.equal(got[0].body.link, `${APP}/sites/${WS}/answers`);
  // What's kept of the send doesn't say who it was.
  const { results } = await db.prepare('SELECT * FROM event_sends').all();
  assert.doesNotMatch(JSON.stringify(results), /sam/i);

  await sendEvent(db, at(fetchFn, new Date()), site, 'form.answered', 'gone');
  assert.equal(got.length, 1);
  // Another page's answer is never sent on by its id.
  await add(['form.answered'], 'https://two.example.com/a', other);
  await sendEvent(db, at(fetchFn, new Date()), other, 'form.answered', id);
  assert.equal(got.length, 1);
});

test('a deleted page sends nothing', async () => {
  await add();
  const { got, fetchFn } = app(200);
  await queueEvent(db, site, 'page.offline', 'p1', {}, T0);
  await db
    .prepare("UPDATE sites SET status = 'deleted' WHERE id = ?1")
    .bind(site)
    .run();
  await sendDue(db, at(fetchFn));
  assert.equal(got.length, 0);
  assert.equal((await eventAddresses(db, site).sends())[0].state, 'gone');
});

test('two questions with one name both arrive, whatever they’re called', () => {
  const data = answerData([
    { label: 'Size', type: 'text', value: 'S' },
    { label: 'Size', type: 'text', value: 'M' },
    { label: '__proto__', type: 'text', value: 'x' },
    { label: ' ', type: 'text', value: 'y' },
  ] as never);
  assert.equal(
    JSON.stringify(data.fields),
    '{"Size":"S","Size (2)":"M","__proto__":"x","text":"y"}'
  );
  assert.equal(data.answers.length, 4);
});

test('a page keeps a few addresses, each once, and only its own', async () => {
  const store = eventAddresses(db, site);
  const first = await add();
  assert.equal(await store.add(HOOK, ['order.paid'], 'u1'), 'there');
  for (let n = 1; n < MAX_ADDRESSES; n += 1)
    await add(undefined, `https://n${n}.example.com/a`);
  assert.equal(
    await store.add('https://more.example.com/a', ['order.paid'], 'u1'),
    'too-many'
  );
  assert.equal((await store.list()).length, MAX_ADDRESSES);
  assert.doesNotMatch(JSON.stringify(await store.list()), /whsec_/);

  // Another page's store can't touch it.
  const theirs = eventAddresses(db, other);
  assert.deepEqual(await theirs.list(), []);
  assert.equal(await theirs.remove(first.id), false);
  assert.equal(await theirs.newSecret(first.id, 'secret'), null);
  assert.equal(await theirs.answerTo(first.id), 0);
  assert.equal(await theirs.setEvents(first.id, ['order.paid']), false);
  assert.equal(await theirs.resume(first.id), false);
  assert.equal(await theirs.test(first.id), null);

  assert.equal(await store.setEvents(first.id, ['order.paid']), true);
  assert.deepEqual(
    (await store.list()).find(({ id }) => id === first.id)?.events,
    ['order.paid']
  );
  assert.equal(await store.remove(first.id), true);
  assert.equal((await store.list()).length, MAX_ADDRESSES - 1);
});

test('a secret goes along only where it was asked to, and only the current one', async () => {
  const store = eventAddresses(db, site);
  const send = async () => {
    const { got, fetchFn } = app(200);
    await queueEvent(db, site, 'page.offline', crypto.randomUUID(), {}, T0);
    await sendDue(db, at(fetchFn));
    return Object.fromEntries(
      got.map(({ url, init }) => [url, init.headers as Record<string, string>])
    );
  };
  // One that checks signatures never gets the secret itself.
  const signs = await add(['page.offline']);
  const make = 'https://hook.eu1.make.com/abc';
  const added = await store.add(make, ['page.offline'], 'u1', T0, 'secret');
  assert.ok(typeof added === 'object');
  let sent = await send();
  assert.doesNotMatch(JSON.stringify(sent[HOOK]), /whsec_/);
  assert.equal(sent[make]['x-make-apikey'], added.secret);
  assert.match(sent[make]['webhook-signature'], /^v1,/);

  // A new one replaces it at once, with how it's checked.
  const next = await store.newSecret(signs.id, 'secret', later(5));
  assert.ok(next);
  assert.equal(next.url, HOOK);
  assert.notEqual(next.secret, signs.secret);
  sent = await send();
  assert.equal(sent[HOOK]['x-levuche-secret'], next.secret);
  const back = await store.newSecret(signs.id, 'signature', later(6));
  sent = await send();
  assert.doesNotMatch(JSON.stringify(sent[HOOK]), /whsec_/);

  // The screen gets its end and when it was made, never the rest.
  const shown = (await store.list()).find(({ id }) => id === signs.id)!;
  assert.equal(shown.secretEnd, back!.secret.slice(-4));
  assert.equal(shown.secretAt, later(6).toISOString());
  assert.equal(shown.checkBy, 'signature');
  assert.doesNotMatch(JSON.stringify(shown), /whsec_/);
});

test('each address says how its newest event went', async () => {
  const store = eventAddresses(db, site);
  const { id } = await add(['page.offline']);
  const last = async () => (await store.list())[0].last;
  assert.equal(await last(), null);
  const press = async (status: number, when: Date) => {
    const test = (await store.test(id, when))!;
    // On its way isn't an answer yet.
    await sendDue(db, at(app(status).fetchFn, when), { ids: [test] });
    return store.answerTo(test);
  };
  assert.equal(await press(401, T0), 401);
  assert.deepEqual(await last(), {
    state: 'failed',
    answer: 401,
    at: T0.toISOString(),
  });
  assert.equal(await press(200, later(1)), 200);
  assert.equal((await last())?.state, 'sent');
  assert.equal(await press(0, later(2)), 0);
  assert.deepEqual(await last(), {
    state: 'failed',
    answer: 0,
    at: later(2).toISOString(),
  });
});

test('a test is sent once, isn’t tried again, and has a limit', async () => {
  const { id } = await add(['order.paid']);
  const store = eventAddresses(db, site);
  const { got, fetchFn } = app(500);
  const send = await store.test(id, T0);
  assert.ok(send);
  await sendDue(db, at(fetchFn), { ids: [send] });
  await sendDue(db, at(fetchFn, later(600)));
  assert.equal(got.length, 1);
  assert.equal(got[0].body.event, 'test');
  assert.equal((await store.list())[0].failingSince, null);
  for (let n = 1; n < TESTS_PER_HOUR; n += 1)
    assert.ok(await store.test(id, T0));
  assert.equal(await store.test(id, T0), null);
  assert.ok(await store.test(id, later(61)));
});

test('old sends are forgotten, and nothing runs while it’s off', async () => {
  await add();
  const { got, fetchFn } = app(200);
  await queueEvent(db, site, 'page.offline', 'p1', {}, T0);
  const off = { ...at(fetchFn), on: undefined, config: null };
  assert.deepEqual(await runEventSends(db, off), {
    sent: 0,
    failed: 0,
    told: 0,
  });
  assert.equal(got.length, 0);
  assert.equal(await clearOldSends(db, later(29 * 24 * 60)), 0);
  assert.equal(await clearOldSends(db, later(31 * 24 * 60)), 1);
  assert.equal(eventSendsOn(undefined), false);
  assert.equal(eventSendsOn('ON '), true);
});

test('a sale never says who bought or for how much', () => {
  const event = readSellingEvent({
    id: 'evt_1',
    event: 'order.refunded',
    timestamp: 1_800_000_000,
    data: {
      order: {
        _id: 'ord1',
        buyer: { id: 'sam@example.com' },
        total: 4900,
        paymentStatus: 'refunded',
      },
    },
  });
  const send = sellingSend(event!);
  assert.deepEqual(send, {
    event: 'order.refunded',
    data: { order_id: 'ord1', status: 'full' },
  });
  const seller = readSellingEvent({
    id: 'evt_2',
    event: 'seller.status_changed',
    data: { sellerId: 's1', status: 'active' },
  });
  assert.equal(sellingSend(seller!), null);
  assert.equal(pageSend({ kind: 'published', note: null }), 'page.published');
  assert.equal(pageSend({ kind: 'deleted', days: 30 }), null);
  assert.equal(isEventName('toString'), false);
});
