// Newsletter sign-ups confirmed by email (#279) against a local D1 with the
// real migrations and a made-up Buildbase: nothing reaches a real address.
// Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from '../db.ts';
import { deleteFormAnswer, storeFormAnswer } from '../forms.ts';
import { migratedD1 } from '../../test/d1.ts';
import { groupedD1 } from '../../test/selling-groups.ts';
import { runBuyerEmails } from './buyer-email-run.ts';
import {
  buyerEmailStore,
  stopEmails,
  stopLinkSite,
} from './buyer-email-store.ts';
import {
  chosenPeople,
  DAY_MS,
  emailKeyOf,
  type NewsPerson,
  SIGNUPS,
  signupsToEmail,
  UNDO_MS,
} from './buyer-emails.ts';
import {
  askToConfirm,
  asksToConfirm,
  CONFIRM_WITHIN_MS,
  confirmedBy,
  confirmedSignups,
  confirmLink,
  confirmSignup,
  signupPerson,
  signupSeller,
} from './news-signups.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-news-signups-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;
let siteId = '';
const NOON = new Date('2026-12-10T12:00:00.000Z');
const later = (ms: number) => new Date(NOON.getTime() + ms);
const LEGAL = {
  contact: { email: 'seller@example.com', address: '1 Test Street' },
};
const ON = { BUYER_EMAILS: 'on', SELLING: 'on' };
const env = () => ({ DB: db, ...ON });

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = groupedD1(proxy.env.DB);
  const site = await siteStore(db, { workspaceId: 'a'.repeat(24) }).create(
    'signs-up'
  );
  assert.ok(site);
  siteId = site.id;
});

beforeEach(async () => {
  await db.batch([
    db.prepare('DELETE FROM news_signups'),
    db.prepare('DELETE FROM form_answers'),
    db.prepare(`UPDATE ops_flags SET value = 1 WHERE name = 'selling'`),
    db
      .prepare(
        `UPDATE sites SET status = 'live', selling_allowed = 1, legal = ?1`
      )
      .bind(JSON.stringify(LEGAL)),
  ]);
  await db.batch([
    db.prepare('DELETE FROM buyer_email_recipients'),
    db.prepare('DELETE FROM buyer_emails'),
    db.prepare('DELETE FROM buyer_email_stops'),
  ]);
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

interface Sent {
  to: string;
  subject: string;
  text: string;
  fromName?: string;
  replyTo?: string;
}

function mailbox(status = 202) {
  const sent: Sent[] = [];
  const fetchFn = (async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    if (status < 300) sent.push({ ...body, to: body.to.email });
    return Response.json({}, { status });
  }) as unknown as typeof fetch;
  return { sent, fetchFn };
}

const answer = (email: string) =>
  storeFormAnswer(db, {
    siteId,
    pagePath: '',
    blockId: 'n1',
    version: 1,
    answers: [{ label: 'Newsletter sign-up', type: 'email', value: email }],
  });

/** Someone signs up; the code in the email they got, if they got one. */
async function signUp(email: string, now = NOON, perDay = 1000) {
  const { sent, fetchFn } = mailbox();
  const answerId = await answer(email);
  const asked = await askToConfirm(env(), {
    siteId,
    answerId,
    email,
    seller: 'Test page',
    legal: LEGAL,
    handle: 'signs-up',
    appUrl: 'https://app.example',
    config: { serverUrl: 'https://api.example', token: 'org:secret' },
    perDay,
    now,
    fetchFn,
  });
  const code = /confirm-news\/([a-f0-9]{32})/.exec(sent[0]?.text ?? '')?.[1];
  return { asked, sent, code: code ?? '', answerId };
}

const quietly = async <T>(work: () => Promise<T>) => {
  const kept = console.error;
  console.error = () => {};
  try {
    return await work();
  } finally {
    console.error = kept;
  }
};

test('a sign-up counts only once its address confirmed it', async () => {
  const { asked, sent, code } = await signUp('fan@example.com');
  assert.equal(asked, 'asked');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'fan@example.com');
  assert.equal(sent[0].fromName, 'Test page via Levuche');
  assert.equal(sent[0].replyTo, 'seller@example.com');
  assert.match(sent[0].text, /If you didn’t sign up, do nothing/);
  // Nothing to stop yet, so no stop link.
  assert.doesNotMatch(sent[0].text, /stop-emails/);

  assert.deepEqual(await confirmedSignups(db, siteId), []);
  assert.equal(await signupPerson(db, siteId, code), null);
  // Opening the link changes nothing: mail apps do that.
  assert.deepEqual(await confirmLink(env(), code, NOON), {
    seller: 'Test page',
    state: 'ask',
  });
  assert.deepEqual(await confirmedSignups(db, siteId), []);

  assert.equal(await confirmSignup(env(), code, later(1000)), true);
  assert.equal((await confirmLink(env(), code, NOON))?.state, 'done');
  const [one] = await confirmedSignups(db, siteId);
  assert.equal(one.id, code);
  assert.deepEqual(await signupPerson(db, siteId, code), {
    email: 'fan@example.com',
    seller: 'Test page',
  });
});

test('no address is kept beside the answer, and a deleted answer is off the list', async () => {
  const { code, answerId } = await signUp('fan@example.com');
  await confirmSignup(env(), code, NOON);
  const { results } = await db.prepare('SELECT * FROM news_signups').all();
  assert.doesNotMatch(JSON.stringify(results), /fan@/);
  await deleteFormAnswer(db, siteId, answerId);
  assert.deepEqual(await confirmedSignups(db, siteId), []);
  assert.equal(await signupPerson(db, siteId, code), null);
});

test('one address isn’t asked again and again', async () => {
  const first = await signUp('fan@example.com');
  assert.equal((await signUp(' Fan@Example.com')).asked, 'known');
  // A day on, unanswered: asked once more.
  assert.equal((await signUp('fan@example.com', later(DAY_MS))).asked, 'asked');
  await confirmSignup(env(), first.code, later(DAY_MS));
  assert.equal(
    (await signUp('fan@example.com', later(5 * DAY_MS))).asked,
    'known'
  );
  assert.equal((await signUp('b@example.com', NOON, 1)).asked, 'day-limit');
});

test('an old link, a made-up one and a send that failed confirm nothing', async () => {
  const { code } = await signUp('fan@example.com');
  const late = later(CONFIRM_WITHIN_MS);
  assert.equal((await confirmLink(env(), code, late))?.state, 'old');
  assert.equal(await confirmSignup(env(), code, late), false);
  assert.equal(await confirmLink(env(), 'f'.repeat(32)), null);
  assert.equal(await confirmLink(env(), 'unknown'), null);
  assert.equal(await confirmSignup(env(), 'f'.repeat(32)), false);

  const { fetchFn } = mailbox(422);
  const asked = await quietly(async () =>
    askToConfirm(env(), {
      siteId,
      answerId: await answer('b@example.com'),
      email: 'b@example.com',
      seller: 'Test page',
      legal: LEGAL,
      handle: 'signs-up',
      appUrl: 'https://app.example',
      config: { serverUrl: 'https://api.example', token: 'org:secret' },
      perDay: 1000,
      now: NOON,
      fetchFn,
    })
  );
  assert.equal(asked, 'failed');
  // So signing up again asks again.
  assert.equal((await signUp('b@example.com')).asked, 'asked');
});

test('after a stop, only a new sign-up starts the emails again', async () => {
  const first = await signUp('fan@example.com');
  await confirmSignup(env(), first.code, NOON);
  const key = await emailKeyOf(siteId, 'fan@example.com');
  const stoppedAt = later(DAY_MS).toISOString();
  await db
    .prepare('INSERT INTO buyer_email_stops VALUES (?1, ?2, ?3)')
    .bind(siteId, key, stoppedAt)
    .run();
  const stops = new Map([[key, stoppedAt]]);
  const listed = async () =>
    signupsToEmail(await confirmedSignups(db, siteId), stops);
  assert.deepEqual(await listed(), []);
  assert.equal((await confirmLink(env(), first.code))?.state, 'old');

  const again = await signUp('fan@example.com', later(2 * DAY_MS));
  assert.equal(again.asked, 'asked');
  await confirmSignup(env(), again.code, later(2 * DAY_MS));
  assert.deepEqual(
    (await listed()).map((one) => one.orderId),
    [again.code]
  );
});

test('a confirm page left open passes nobody on after they stopped', async () => {
  const { code, answerId } = await signUp('fan@example.com');
  const signup = { siteId, answerId };
  assert.deepEqual(await confirmedBy(env(), code, later(1000)), signup);
  // Pressed twice: still the same one.
  assert.deepEqual(await confirmedBy(env(), code, later(2000)), signup);
  await db
    .prepare('INSERT INTO buyer_email_stops VALUES (?1, ?2, ?3)')
    .bind(
      siteId,
      await emailKeyOf(siteId, 'fan@example.com'),
      later(3000).toISOString()
    )
    .run();
  assert.equal(await confirmedBy(env(), code, later(4000)), null);
  // Nor from a link that's too old, or was never sent.
  const late = await signUp('b@example.com');
  assert.equal(
    await confirmedBy(env(), late.code, later(CONFIRM_WITHIN_MS)),
    null
  );
  assert.equal(await confirmedBy(env(), 'f'.repeat(32), NOON), null);
});

test('people are asked only where the creator could write to them', async () => {
  assert.equal(await asksToConfirm(env(), siteId, LEGAL), true);
  for (const off of [{ BUYER_EMAILS: '' }, { SELLING: 'off' }])
    assert.equal(
      await asksToConfirm({ ...env(), ...off }, siteId, LEGAL),
      false
    );
  assert.equal(
    await asksToConfirm(env(), siteId, {
      contact: { email: 'seller@example.com' },
    }),
    false
  );
  await db.prepare('UPDATE sites SET selling_allowed = 0').run();
  assert.equal(await asksToConfirm(env(), siteId, LEGAL), false);
  await db.prepare('UPDATE sites SET selling_allowed = 1').run();
  await db.prepare('UPDATE ops_flags SET value = 0').run();
  assert.equal(await asksToConfirm(env(), siteId, LEGAL), false);
});

test('someone who bought and signed up counts once', () => {
  const at = (day: number) => `2026-12-0${day}T00:00:00.000Z`;
  const buyers: NewsPerson[] = [
    { orderId: 'o1', yesAt: at(1), itemIds: ['i1'], key: 'k1' },
    { orderId: 'o2', yesAt: at(3), itemIds: ['i2'], key: 'k2' },
  ];
  const signups = signupsToEmail(
    [
      { id: 's1', key: 'k1', at: at(5) },
      { id: 's2', key: 'k3', at: at(2) },
      { id: 's3', key: 'k3', at: at(4) },
    ],
    new Map()
  );
  const chosen = (choice: string) =>
    chosenPeople({ buyers, signups }, choice).map((one) => one.orderId);
  assert.deepEqual(chosen(''), ['s3', 'o2', 'o1']);
  assert.deepEqual(chosen(SIGNUPS), ['s1', 's3']);
  assert.deepEqual(chosen('i1'), ['o1']);
});

test('an email reaches a confirmed sign-up, says why, and stops', async () => {
  const kept = await signUp('kept@example.com');
  const gone = await signUp('gone@example.com');
  for (const { code } of [kept, gone]) await confirmSignup(env(), code, NOON);
  const people = signupsToEmail(await confirmedSignups(db, siteId), new Map());
  assert.equal(people.length, 2);
  const store = buyerEmailStore(db, siteId);
  const queued = await store.queue(
    {
      sentBy: 'u1',
      sellerId: null,
      // The payment account's name, which a sign-up never saw.
      seller: 'Page Ltd',
      email: { subject: 'News', body: 'Hello' },
      itemId: null,
      audience: 'signups',
      people,
    },
    NOON
  );
  assert.ok('id' in queued);
  // One is deleted by the creator before it goes.
  await deleteFormAnswer(db, siteId, gone.answerId);
  const { sent, fetchFn } = mailbox();
  const result = await runBuyerEmails(
    { DB: db },
    {
      on: true,
      config: { serverUrl: 'https://api.example', token: 'org:secret' },
      appUrl: 'https://app.example',
      perDay: 1000,
      now: later(UNDO_MS),
      fetchFn,
    }
  );
  assert.deepEqual(result, { sent: 1, skipped: 1, failed: 0 });
  assert.equal(sent[0].to, 'kept@example.com');
  assert.match(sent[0].text, /you signed up for Test page’s news/);
  assert.doesNotMatch(sent[0].text, /you bought from/);
  assert.doesNotMatch(JSON.stringify(sent[0]), /Page Ltd/);
  const code = /stop-emails\/([a-f0-9]{32})/.exec(sent[0].text)?.[1] ?? '';
  const link = await stopLinkSite(db, code);
  assert.equal(link?.signupId, kept.code);
  assert.equal(await signupSeller(db, kept.code), 'Test page');
  assert.equal(await stopEmails(db, code, later(DAY_MS)), true);
  assert.deepEqual(
    signupsToEmail(await confirmedSignups(db, siteId), await store.stops()),
    []
  );
});
