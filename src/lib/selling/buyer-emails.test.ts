// Emails to buyers (#279): what may be sent, who gets it and the message.
// Plain functions; made-up people only. Run with `npm test`.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  APP_PER_DAY,
  appPerDay,
  audienceOf,
  BODY_MAX,
  buyerEmailMessage,
  buyersToEmail,
  checkBuyerEmail,
  emailKeyOf,
  isStopCode,
  newStopCode,
  PEOPLE_MAX,
  SUBJECT_MAX,
} from './buyer-emails.ts';
import { allowed } from '../permissions.ts';
import type { OrderStanding } from './order.ts';

const id = (n: number) => n.toString(16).padStart(24, '0');
const SITE = 'site-1';

const order = (
  n: number,
  email: string | null,
  item = 1,
  standing: OrderStanding = 'paid'
) => ({
  id: id(n),
  standing,
  buyer: { name: null, email },
  items: [{ id: id(900 + item), title: `Product ${item}` }],
});
const yes = (n: number, day: number) => ({
  orderId: id(n),
  at: `2026-12-${String(day).padStart(2, '0')}T00:00:00.000Z`,
});

test('an email needs a one-line subject and a message, within the limits', () => {
  assert.deepEqual(checkBuyerEmail({ subject: ' Hi ', body: 'One\r\nTwo ' }), {
    email: { subject: 'Hi', body: 'One\nTwo' },
  });
  assert.deepEqual(checkBuyerEmail({ subject: '', body: null }).errors, {
    subject: 'empty',
    body: 'empty',
  });
  assert.deepEqual(
    checkBuyerEmail({
      subject: 'a'.repeat(SUBJECT_MAX + 1),
      body: 'a'.repeat(BODY_MAX + 1),
    }).errors,
    { subject: 'too-long', body: 'too-long' }
  );
  assert.deepEqual(
    checkBuyerEmail({ subject: 'Hi\nBcc: x', body: 'Hello {{name}}' }).errors,
    { subject: 'one-line', body: 'double-braces' }
  );
});

test('only buyers who said yes and kept their order get an email', async () => {
  const people = await buyersToEmail(
    SITE,
    [
      order(1, 'a@example.com'),
      order(2, 'never-asked@example.com'),
      order(3, 'refunded@example.com', 1, 'refunded'),
      order(4, 'disputed@example.com', 1, 'disputed'),
      order(5, 'part@example.com', 1, 'partly-refunded'),
      order(6, null),
    ],
    [yes(1, 1), yes(3, 1), yes(4, 1), yes(5, 2), yes(6, 1)],
    new Map()
  );
  assert.deepEqual(
    people.map((person) => person.orderId),
    [id(5), id(1)]
  );
});

test('someone who bought twice gets one, by their latest yes', async () => {
  const people = await buyersToEmail(
    SITE,
    [
      order(1, 'A@example.com', 1),
      order(2, 'a@example.com ', 2),
      // Bought again without ticking: still a buyer of that product.
      order(3, 'a@example.com', 3),
    ],
    [yes(1, 1), yes(2, 5)],
    new Map()
  );
  assert.equal(people.length, 1);
  assert.equal(people[0].orderId, id(2));
  assert.deepEqual(people[0].itemIds.sort(), [id(901), id(902), id(903)]);
  assert.equal(audienceOf(people, id(903)).length, 1);
  assert.equal(audienceOf(people, id(904)).length, 0);
});

test('a stop holds until a later yes, and only for its page', async () => {
  const orders = [order(1, 'a@example.com'), order(2, 'a@example.com')];
  const stops = new Map([
    [await emailKeyOf(SITE, 'a@example.com'), '2026-12-05T00:00:00.000Z'],
  ]);
  const asked = (site: string, days: ReturnType<typeof yes>[]) =>
    buyersToEmail(site, orders, days, stops);
  assert.equal((await asked(SITE, [yes(1, 1)])).length, 0);
  assert.equal((await asked(SITE, [yes(1, 5)])).length, 0);
  assert.equal((await asked(SITE, [yes(1, 1), yes(2, 6)])).length, 1);
  assert.equal((await asked('site-2', [yes(1, 1)])).length, 1);
});

test('one email goes to PEOPLE_MAX at most, the latest first', () => {
  const people = Array.from({ length: PEOPLE_MAX + 5 }, (_, n) => ({
    orderId: id(n),
    yesAt: '2026-12-01T00:00:00.000Z',
    itemIds: [],
  }));
  const kept = audienceOf(people, null);
  assert.equal(kept.length, PEOPLE_MAX);
  assert.equal(kept[0].orderId, id(0));
});

test('an address is only ever kept as a hash of the page and it', async () => {
  const key = await emailKeyOf(SITE, ' Someone@Example.com ');
  assert.match(key, /^[a-f0-9]{64}$/);
  assert.equal(key, await emailKeyOf(SITE, 'someone@example.com'));
  assert.notEqual(key, await emailKeyOf('site-2', 'someone@example.com'));
});

test('stop codes are 32 random hex characters', () => {
  const code = newStopCode();
  assert.ok(isStopCode(code));
  assert.notEqual(code, newStopCode());
  for (const bad of ['', 'test', code.toUpperCase() + 'g', `${code}0`])
    assert.equal(isStopCode(bad), false);
});

test('the day’s limit over every page is the deploy’s, 1,000 unless set', () => {
  assert.equal(appPerDay(undefined), APP_PER_DAY);
  assert.equal(appPerDay(' '), APP_PER_DAY);
  assert.equal(appPerDay('lots'), APP_PER_DAY);
  assert.equal(appPerDay('-1'), APP_PER_DAY);
  assert.equal(appPerDay('0'), 0);
  assert.equal(appPerDay('250'), 250);
});

test('every copy says why it came, who sent it and how to stop it', () => {
  const code = newStopCode();
  const { subject, text, html, fromName, replyTo } = buyerEmailMessage({
    email: {
      subject: 'New wallpapers',
      body: 'Hello <b>you</b> & all.\nSee https://example.com/a?b=1&c=2.\n\nBye "now"',
    },
    seller: 'Test {{seller}} <script>',
    contact: { email: 'seller@example.com', address: '1 Test Street\nTown' },
    appUrl: 'https://app.example/',
    handle: 'test-page',
    code,
  });
  assert.equal(subject, 'New wallpapers');
  // The buyer sees who wrote, and a reply reaches them, not Levuche.
  assert.equal(fromName, 'Test {{seller}} <script> via Levuche');
  assert.equal(replyTo, 'seller@example.com');
  for (const part of [text, html]) {
    assert.ok(part.includes(`https://app.example/stop-emails/${code}`));
    assert.ok(part.includes('https://app.example/report/test-page'));
    assert.ok(part.includes('seller@example.com'));
    assert.ok(part.includes('1 Test Street'));
    assert.ok(part.includes('said yes to their news'));
    // Nothing Buildbase would read as a merge tag.
    assert.doesNotMatch(part, /\{\{|\}\}/);
  }
  assert.ok(html.includes('&lt;b&gt;you&lt;/b&gt; &amp; all.'));
  assert.doesNotMatch(html, /<script|<b>/);
  assert.ok(
    html.includes(
      '<a href="https://example.com/a?b=1&amp;c=2" style="color:#1a4fd6">https://example.com/a?b=1&amp;c=2</a>.'
    )
  );
});

test('only the owner and admins send, and no agent tool can', () => {
  const read = (path: string) =>
    readFileSync(new URL(path, import.meta.url), 'utf8');
  const actions = read(
    '../../app/(app)/sites/[workspaceId]/selling/emails/actions.ts'
  );
  const guarded = actions.match(/= siteAction\(\s*'manageAudience'/g) ?? [];
  assert.equal(guarded.length, 3);
  assert.equal(actions.match(/^export const /gm)?.length, 3);
  assert.equal(actions.match(/access\.allows\('seeSales'\)/g)?.length, 3);

  const agent = new URL('../agent/', import.meta.url);
  for (const file of readdirSync(agent).filter((one) => one.endsWith('.ts')))
    assert.doesNotMatch(
      readFileSync(new URL(file, agent), 'utf8'),
      /buyer-email|buyer_email/,
      file
    );
  for (const role of ['admin', 'editor', 'viewer']) {
    const me = { role, permissions: [] };
    assert.equal(allowed(me, 'manageAudience'), role === 'admin', role);
  }
});
