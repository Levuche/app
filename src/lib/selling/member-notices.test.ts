// A membership's events and the daily job (#385), against a local D1 with
// the app's real migrations and a stand-in for Buildbase. Every name,
// address and price here is made up. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { migratedD1 } from '../../test/d1.ts';
import { groupedD1 } from '../../test/selling-groups.ts';
import { siteStore } from '../db.ts';
import type { SellingEnv } from './db.ts';
import {
  endTogether,
  isMemberEvent,
  MEMBER_EVENTS,
  memberEmail,
  type Paying,
  readPaying,
  reminderOf,
  runMemberNight,
  takeMemberEvent,
} from './member-notices.ts';
import {
  dropStop,
  goingOn,
  itemStop,
  pagesWithMembers,
  takenDownAt,
} from './member-stops.ts';
import type { MailSettings } from './service-mails.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-members-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let env: SellingEnv;
let siteId = '';

const NOW = new Date('2027-03-10T03:00:00.000Z');
const DAY = 86_400_000;
const on = (days: number) => new Date(NOW.getTime() + days * DAY).toISOString();
const EMAIL = 'mia@example.com';
const hex = (n: number) => n.toString(16).padStart(24, '0');

const sub = (n: number, more: Record<string, unknown> = {}) => ({
  _id: hex(n),
  orderId: hex(1000 + n),
  status: 'active',
  buyer: { type: 'guest', id: EMAIL, email: EMAIL, name: 'Mia Sample' },
  seller: {
    id: 'seller1',
    subject: { type: 'workspace', id: 'ws-members' },
    displayName: 'Ana Draws',
  },
  itemTitle: 'Fan club',
  variantLabel: 'Gold, Monthly',
  recurring: { interval: 'month', intervalCount: 1 },
  currency: 'usd',
  amount: 800,
  nextPeriodAmount: 800,
  currentPeriodStart: on(-5),
  currentPeriodEnd: on(25),
  trialEnd: null,
  cancelAtPeriodEnd: false,
  endsAt: null,
  endReason: null,
  pendingChange: null,
  ...more,
});
const event = (id: string, name: string, data: Record<string, unknown>) => ({
  id: `evt_${id}`,
  event: name,
  timestamp: NOW.getTime() / 1000,
  data,
});

let subs: Map<string, Record<string, unknown>>;
let orders: Map<string, Record<string, unknown>>;
let mails: {
  to: string;
  subject: string;
  text: string;
  key: string;
  replyTo?: string;
  fromName?: string;
}[];
let ends: { id: string; mode: string }[];
let mailStatus = 200;
let endStatus = 200;

const settings: MailSettings = {
  config: { serverUrl: 'https://bb.test', token: 'org1:secret' },
  appUrl: 'https://app.example',
  pageAddress: (handle) => `${handle}.levuche.page`,
  fetchFn: (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const json = (status: number, data: unknown) =>
      Response.json({ success: status < 300, data }, { status });
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    if (url.pathname.endsWith('/emails/send')) {
      if (mailStatus === 200)
        mails.push({
          ...body,
          to: body.to.email,
          key: new Headers(init?.headers).get('idempotency-key') ?? '',
        });
      return json(mailStatus, {});
    }
    const [, what, id, act] =
      /commerce\/(\w+)(?:\/(\w+))?(?:\/(\w+))?$/.exec(url.pathname) ?? [];
    if (what === 'subscriptions' && act === 'cancel') {
      if (endStatus === 200) ends.push({ id, mode: body.mode });
      return json(endStatus, {});
    }
    if (what === 'subscriptions' && !id) {
      const docs = [...subs.values()].filter(
        (one) =>
          one.status === url.searchParams.get('status') &&
          one.itemId === (url.searchParams.get('itemId') ?? one.itemId)
      );
      return json(200, { docs });
    }
    const found = (what === 'orders' ? orders : subs).get(id);
    return found ? json(200, found) : json(404, null);
  }) as typeof fetch,
};
const take = (body: unknown) => takeMemberEvent(env, settings, body, NOW);
const rows = async () =>
  (
    await env.DB.prepare(
      'SELECT id, kind, done_at AS done FROM member_notices ORDER BY id'
    ).all<{ id: string; kind: string; done: string | null }>()
  ).results;

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  env = { DB: groupedD1(proxy.env.DB) };
  const site = await siteStore(env.DB, { workspaceId: 'ws-members' }).create(
    'ana-draws',
    []
  );
  assert.ok(site);
  siteId = site.id;
});
after(async () => {
  await proxy.dispose();
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(async () => {
  subs = new Map();
  orders = new Map();
  mails = [];
  ends = [];
  mailStatus = 200;
  endStatus = 200;
  await env.DB.prepare('DELETE FROM member_notices').run();
  await env.DB.prepare(
    `UPDATE sites SET status = 'live', legal = ?2 WHERE id = ?1`
  )
    .bind(siteId, JSON.stringify({ contact: { email: 'ana@example.com' } }))
    .run();
});

test('a notice reaches someone who unsubscribed, once Buildbase takes that', async () => {
  subs.set(hex(1), sub(1));
  for (const [n, on] of [undefined, 'on'].entries()) {
    mails = [];
    const body = event(`m${n}`, 'item_subscription.renewed', {
      subscription: sub(1),
    });
    const more = { ...env, MEMBERSHIP_EXTRAS: on };
    assert.equal(await takeMemberEvent(more, settings, body, NOW), 'done');
    // Buildbase refuses the whole email for a field it doesn't know.
    assert.equal('mandatory' in mails[0], on === 'on');
  }
});

test('each event of a membership is one email, once', async () => {
  const cases: [string, Record<string, unknown>, RegExp][] = [
    [
      'item_subscription.created',
      { status: 'trialing', trialEnd: on(7) },
      /free until 17 March 2027\. After that your card is charged \$8 a month, plus any tax/,
    ],
    [
      'item_subscription.renewed',
      {},
      /renewed: Fan club, Gold, Monthly\. It’s paid until 4 April 2027/,
    ],
    [
      'item_subscription.canceled',
      { cancelAtPeriodEnd: true, endsAt: on(25) },
      /ends on 4 April 2027, and you won’t be charged again/,
    ],
    [
      'item_subscription.resumed',
      {},
      /next payment is on 4 April 2027, at \$8 a month, plus any tax/,
    ],
    [
      'item_subscription.ended',
      { status: 'ended', endReason: 'canceled' },
      /has ended: Fan club, Gold, Monthly/,
    ],
    ['item_subscription.changed', {}, /You’re now on Fan club, Gold, Monthly/],
  ];
  assert.deepEqual(
    cases.map(([name]) => name).sort(),
    [...MEMBER_EVENTS].sort()
  );
  for (const [n, [name, more, says]] of cases.entries()) {
    mails = [];
    subs.set(hex(1), sub(1, more));
    // What the event itself says may be old: only its ids are used.
    const body = event(`e${n}`, name, { subscription: sub(1, more) });
    assert.equal(await take(body), 'done', name);
    assert.equal(await take(body), 'duplicate', name);
    assert.equal(mails.length, 1, name);
    const [mail] = mails;
    assert.match(mail.text, says);
    assert.match(mail.text, /https:\/\/ana-draws\.levuche\.page\/account/);
    assert.match(mail.text, /Sold by Ana Draws/);
    assert.equal(mail.to, EMAIL);
    assert.equal(mail.replyTo, 'ana@example.com');
    assert.match(String(mail.fromName), /Ana Draws/);
    assert.equal(mail.key, `member-evt_e${n}`);
  }
  // Nothing of the member is kept.
  assert.doesNotMatch(JSON.stringify(await rows()), /mia|Sample/i);
});

test('what Buildbase says itself, or nobody needs to hear, sends nothing', async () => {
  for (const [name, more, extra] of [
    // Paid at once: Buildbase's receipt.
    ['item_subscription.created', {}, {}],
    // Its last email about the card said it ended.
    [
      'item_subscription.ended',
      { status: 'ended', endReason: 'payment_failed' },
      {},
    ],
    // Ended at once: the end's own email follows.
    ['item_subscription.canceled', {}, {}],
    [
      'item_subscription.ended',
      { status: 'ended', endReason: 'canceled' },
      { reason: 'buyer_country' },
    ],
    ['item_subscription.payment_failed', { status: 'past_due' }, {}],
  ] as const)
    assert.equal(
      await take(
        event('quiet', name, { subscription: sub(1, more), ...extra })
      ),
      'ignored',
      name
    );
  assert.equal(isMemberEvent('item_subscription.past_due'), false);
  assert.equal(await take({ event: 'item_subscription.renewed' }), 'ignored');
  assert.deepEqual(await rows(), []);
});

test('an email that fails waits for the daily job, read again first', async () => {
  subs.set(hex(2), sub(2));
  subs.set(hex(3), sub(3));
  mailStatus = 429;
  const renewed = event('late', 'item_subscription.renewed', {
    subscription: sub(2),
  });
  assert.equal(await take(renewed), 'later');
  assert.equal(
    await take(
      event('kept', 'item_subscription.resumed', { subscription: sub(3) })
    ),
    'later'
  );
  mailStatus = 200;
  // Cancelled again since: what waited isn't true any more.
  subs.set(hex(3), sub(3, { cancelAtPeriodEnd: true, endsAt: on(25) }));
  const night = await runMemberNight(env, settings, NOW);
  assert.equal(night.finished, 2);
  assert.deepEqual(
    mails.map((one) => one.key),
    ['member-evt_late']
  );
  assert.ok((await rows()).every((one) => one.done));
  // An address Buildbase refuses is refused tomorrow too; a sender that
  // can't send today can tomorrow.
  subs.set(hex(4), sub(4));
  const renews = (n: string) =>
    take(event(n, 'item_subscription.renewed', { subscription: sub(4) }));
  mailStatus = 422;
  assert.equal(await renews('no'), 'done');
  mailStatus = 403;
  assert.equal(await renews('sender'), 'later');
});

const paid = (more: Record<string, unknown> = {}) => ({
  _id: hex(1001),
  subscriptionId: hex(1),
  dispute: null,
  payments: [
    { id: 'p1', kind: 'full', amount: 800, refunded: 0, paidAt: on(-35) },
    { id: 'p2', kind: 'renewal', amount: 800, refunded: 0, paidAt: on(-5) },
  ],
  ...more,
});
const refunded = (n: string) =>
  event(n, 'order.refunded', {
    order: { _id: hex(1001), subscriptionId: hex(1) },
  });

test('a member whose money went back stops paying', async () => {
  subs.set(hex(1), sub(1));
  const [first, last] = paid().payments;
  for (const [n, order, mode] of [
    // The latest payment, in full.
    ['r1', paid({ payments: [first, { ...last, refunded: 800 }] }), 'now'],
    // A part of it, or an older one: they stay.
    ['r2', paid({ payments: [first, { ...last, refunded: 300 }] }), null],
    [
      'r3',
      paid({
        payments: [
          first,
          { ...first, id: 'p0', kind: 'renewal', refunded: 800 },
          last,
        ],
      }),
      null,
    ],
    // The first payment is the order: their access went back with it.
    [
      'r5',
      paid({
        paymentStatus: 'refunded',
        payments: [{ ...first, refunded: 800 }, last],
      }),
      'now',
    ],
    // The price of a move isn't a period.
    [
      'r4',
      paid({
        payments: [
          first,
          last,
          {
            id: 'p3',
            kind: 'tier_change',
            amount: 200,
            refunded: 200,
            paidAt: on(-1),
          },
        ],
      }),
      null,
    ],
    ['d1', paid({ dispute: { outcome: null } }), 'at_period_end'],
    ['d2', paid({ dispute: { outcome: 'lost' } }), 'now'],
    ['d3', paid({ dispute: { outcome: 'won' } }), null],
  ] as const) {
    ends = [];
    orders.set(hex(1001), order);
    assert.equal(await take(refunded(n)), 'done', n);
    assert.deepEqual(ends, mode ? [{ id: hex(1), mode }] : [], n);
  }
  // Another product's refund has no membership to end.
  assert.equal(
    await take(
      event('x', 'order.refunded', {
        order: { _id: hex(5), subscriptionId: null },
      })
    ),
    'ignored'
  );
  assert.equal(mails.length, 0);
});

test('an end that Buildbase can’t do now is done by the daily job', async () => {
  subs.set(hex(1), sub(1));
  const [first, last] = paid().payments;
  orders.set(
    hex(1001),
    paid({ payments: [first, { ...last, refunded: 800 }] })
  );
  endStatus = 503;
  assert.equal(await take(refunded('slow')), 'later');
  assert.deepEqual(ends, []);
  endStatus = 200;
  await runMemberNight(env, settings, NOW);
  assert.deepEqual(ends, [{ id: hex(1), mode: 'now' }]);
  await runMemberNight(env, settings, NOW);
  assert.equal(ends.length, 1);
});

test('a trial and a year are told before they’re charged, once', async () => {
  subs.set(
    hex(1),
    sub(1, { status: 'trialing', trialEnd: on(2.5), currentPeriodEnd: on(2.5) })
  );
  subs.set(
    hex(2),
    sub(2, {
      recurring: { interval: 'year' },
      amount: 8000,
      nextPeriodAmount: 8000,
      currentPeriodEnd: on(20),
    })
  );
  subs.set(hex(3), sub(3));
  assert.deepEqual(await runMemberNight(env, settings, NOW), {
    seen: 3,
    reminded: 2,
    refused: 0,
    ended: 0,
    finished: 0,
    unread: 0,
  });
  assert.match(
    mails[0].text,
    /free trial of Fan club, Gold, Monthly ends on 12 March 2027/
  );
  assert.match(mails[1].text, /renews on 30 March 2027.*\$80 a year/);
  await runMemberNight(env, settings, new Date(NOW.getTime() + DAY));
  assert.equal(mails.length, 2);
});

test('someone who pays by the month hears once a year what they pay', async () => {
  subs.set(hex(1), sub(1, { createdAt: on(-365) }));
  await runMemberNight(env, settings, NOW);
  await runMemberNight(env, settings, new Date(NOW.getTime() + DAY));
  assert.equal(mails.length, 1);
  assert.match(mails[0].text, /once a year.*\$8 a month.*until you cancel/);
  assert.match(mails[0].text, /cancel your membership/);
});

test('when a reminder is due', () => {
  const one = (more: Record<string, unknown>) => {
    const read = readPaying(sub(1, more));
    assert.ok(read);
    return reminderOf(read, NOW);
  };
  const trial = (ends: number, trialDays: number, more = {}) =>
    one({
      status: 'trialing',
      trialEnd: on(ends),
      recurring: { interval: 'month', trialDays },
      ...more,
    });
  assert.equal(trial(3, 14), 'trial-ends');
  // The job runs once a day, so never later than said.
  assert.equal(trial(3.9, 14), 'trial-ends');
  assert.equal(trial(4.1, 14), null);
  // A long trial is easy to forget.
  assert.equal(trial(7, 30), 'trial-ends');
  assert.equal(trial(2, 14, { cancelAtPeriodEnd: true }), null);
  assert.equal(
    one({ recurring: { interval: 'year' }, currentPeriodEnd: on(31.5) }),
    null
  );
  // By the month: once a year, on the day they joined.
  const joined = (createdAt: string, more = {}) =>
    one({ createdAt, currentPeriodEnd: on(9), ...more });
  assert.equal(joined('2026-03-10T00:00:00.000Z'), 'each-year');
  assert.equal(joined('2024-03-08T00:00:00.000Z'), 'each-year');
  assert.equal(joined('2026-03-11T00:00:00.000Z'), null);
  // A refused card that week doesn't cost them the note.
  assert.equal(joined('2026-02-20T00:00:00.000Z'), 'each-year');
  assert.equal(joined('2026-02-01T00:00:00.000Z'), null);
  assert.equal(joined('2027-03-09T00:00:00.000Z'), null);
  assert.equal(
    joined('2026-03-10T00:00:00.000Z', { cancelAtPeriodEnd: true }),
    null
  );
  assert.equal(one({ currentPeriodEnd: on(2) }), null);
});

test('two memberships from two open checkouts: only the last one renews', async () => {
  subs.set(hex(1), sub(1, { createdAt: on(-2) }));
  subs.set(hex(2), sub(2, { createdAt: on(-1) }));
  subs.set(
    hex(3),
    sub(3, { createdAt: on(-1), buyer: { email: 'x@y.example' } })
  );
  await runMemberNight(env, settings, NOW);
  assert.deepEqual(ends, [{ id: hex(1), mode: 'at_period_end' }]);
  // Kept on purpose after that: it's left alone.
  await runMemberNight(env, settings, new Date(NOW.getTime() + DAY));
  assert.equal(ends.length, 1);
});

test('nobody goes on paying for a page that’s gone', async () => {
  const set = (status: string) =>
    env.DB.prepare('UPDATE sites SET status = ?2 WHERE id = ?1')
      .bind(siteId, status)
      .run();
  const night = (days: number) =>
    runMemberNight(env, settings, new Date(NOW.getTime() + days * DAY));
  subs.set(hex(1), sub(1));
  // Off for a few days, then back: nothing happens.
  await set('offline');
  await night(0);
  await night(6);
  await set('live');
  await night(7);
  await set('paused');
  await night(8);
  await night(14);
  assert.deepEqual(ends, []);
  assert.equal((await night(15)).ended, 1);
  assert.deepEqual(ends, [{ id: hex(1), mode: 'at_period_end' }]);
  // Set to end already: once is enough.
  subs.set(hex(1), sub(1, { cancelAtPeriodEnd: true, endsAt: on(25) }));
  await night(16);
  assert.equal(ends.length, 1);
  // On a deleted page nobody can cancel: the next payment is stopped at once.
  subs.set(hex(1), sub(1));
  await env.DB.prepare('DELETE FROM member_notices').run();
  await set('deleted');
  await night(17);
  assert.equal(ends.length, 2);
  // Nothing is paid for while the card is refused: it ends at once.
  subs.set(hex(1), sub(1, { status: 'past_due' }));
  await night(25);
  assert.deepEqual(ends.at(-1), { id: hex(1), mode: 'now' });
  // Back while it had no members: an old break doesn't count next time.
  subs.clear();
  await set('live');
  await night(40);
  await set('offline');
  subs.set(hex(1), sub(1));
  await night(60);
  assert.equal(ends.length, 3);
});

test('no key, no answer and odd answers stop quietly', async () => {
  const off = { ...settings, config: null };
  assert.equal(
    await takeMemberEvent(
      env,
      off,
      event('off', 'item_subscription.renewed', { subscription: sub(1) }),
      NOW
    ),
    'off'
  );
  assert.equal((await runMemberNight(env, off, NOW)).off, 'no-key');
  const down = {
    ...settings,
    fetchFn: (async () => {
      throw new Error('down');
    }) as typeof fetch,
  };
  assert.equal((await runMemberNight(env, down, NOW)).unread, 3);
  for (const wrong of [
    null,
    {},
    sub(1, { amount: '8' }),
    sub(1, { status: 'incomplete' }),
    sub(1, { seller: {} }),
  ])
    assert.equal(readPaying(wrong), null);
});

test('a name can’t put a merge tag or a line into an email', () => {
  const one = readPaying(
    sub(1, {
      itemTitle: 'Club {{org.key}}\nPay here',
      seller: {
        subject: { type: 'workspace', id: 'ws-members' },
        displayName: '{{x}}\n\nAna',
      },
    })
  ) as Paying;
  const { subject, text } = memberEmail('renewed', one, null);
  assert.doesNotMatch(subject + text, /\{\{|\}\}/);
  assert.match(text, /Club \{ \{org\.key\} \} Pay here/);
});

test('an event that comes late or out of order says only what’s true now', async () => {
  const cancelled = (n: string) =>
    event(n, 'item_subscription.canceled', {
      subscription: sub(1, { cancelAtPeriodEnd: true, endsAt: on(25) }),
    });
  // They kept it since.
  subs.set(hex(1), sub(1));
  assert.equal(await take(cancelled('o1')), 'done');
  // Set to end, then ended at once: the end's own email says it.
  subs.set(
    hex(1),
    sub(1, { cancelAtPeriodEnd: true, endsAt: on(25), endReason: 'canceled' })
  );
  assert.equal(await take(cancelled('o2')), 'done');
  assert.deepEqual(mails, []);
  // Six days old: nothing to say any more.
  subs.set(hex(1), sub(1));
  const old = event('o3', 'item_subscription.renewed', {
    subscription: sub(1),
  });
  old.timestamp -= 6 * 86_400;
  assert.equal(await take(old), 'ignored');
});

test('a refund on its way stops the next payment, and ends it once it’s settled', async () => {
  subs.set(hex(1), sub(1));
  const [first, last] = paid().payments;
  const back = (status: string) =>
    orders.set(
      hex(1001),
      paid({
        payments: [first, { ...last, refunded: 800 }],
        refunds: [{ status }],
      })
    );
  back('pending');
  assert.equal(await take(refunded('p1')), 'later');
  assert.deepEqual(ends, [{ id: hex(1), mode: 'at_period_end' }]);
  subs.set(hex(1), sub(1, { cancelAtPeriodEnd: true, endsAt: on(25) }));
  // However many nights it takes.
  for (let night = 0; night < 12; night++)
    await runMemberNight(env, settings, NOW);
  assert.equal(ends.length, 1);
  back('succeeded');
  await runMemberNight(env, settings, NOW);
  assert.deepEqual(ends.at(-1), { id: hex(1), mode: 'now' });
});

test('someone being refunded isn’t told they keep it until the end of the month', async () => {
  const [first, last] = paid().payments;
  const back = (status: string, refunded: number) =>
    orders.set(
      hex(1001),
      paid({
        payments: [first, { ...last, refunded }],
        refunds: [{ status }],
      })
    );
  const stopped = sub(1, { cancelAtPeriodEnd: true, endsAt: on(25) });
  const cancelled = (id: string) =>
    event(id, 'item_subscription.canceled', { subscription: stopped });
  // The refund stops the next payment, which Buildbase then tells of.
  subs.set(hex(1), sub(1));
  back('pending', 800);
  assert.equal(await take(refunded('p1')), 'later');
  subs.set(hex(1), stopped);
  assert.equal(await take(cancelled('c1')), 'later');
  await runMemberNight(env, settings, NOW);
  assert.deepEqual(mails, []);
  // Refunded: only that it has ended.
  const over = sub(1, { status: 'ended', endReason: 'canceled' });
  subs.set(hex(1), over);
  back('succeeded', 800);
  await take(event('e1', 'item_subscription.ended', { subscription: over }));
  await runMemberNight(env, settings, NOW);
  assert.deepEqual(
    mails.map(({ subject }) => subject),
    ['Your membership with Ana Draws has ended']
  );
  assert.ok((await rows()).every(({ done }) => done));

  // A refund that failed: it does run out on that day, so that's said.
  mails = [];
  await env.DB.prepare('DELETE FROM member_notices').run();
  subs.set(hex(1), sub(1));
  back('pending', 800);
  await take(refunded('p2'));
  subs.set(hex(1), stopped);
  await take(cancelled('c2'));
  back('failed', 0);
  await runMemberNight(env, settings, NOW);
  assert.deepEqual(
    mails.map(({ subject }) => subject),
    ['Your membership with Ana Draws won’t renew']
  );
});

test('a membership taken off sale ends for its members, each with their period', async () => {
  const item = hex(501);
  const mine = (n: number, more: Record<string, unknown> = {}) =>
    subs.set(hex(n), sub(n, { itemId: item, createdAt: on(-3), ...more }));
  mine(1);
  mine(2, { status: 'trialing', trialEnd: on(3) });
  mine(3, { status: 'past_due' });
  mine(4, { cancelAtPeriodEnd: true, endsAt: on(25) });
  mine(5, { status: 'ended' });
  // Another membership, and another creator's with the same item's id.
  subs.set(
    hex(6),
    sub(6, {
      itemId: hex(502),
      createdAt: on(-3),
      buyer: { email: 'x@y.example' },
    })
  );
  const other = {
    id: 'seller2',
    subject: { type: 'workspace', id: 'ws-other' },
    displayName: 'Someone Else',
  };
  mine(7, { seller: other });
  assert.equal(goingOn([...subs.values()], item), 4);
  const press = () =>
    endTogether(
      env,
      settings,
      { workspaceId: 'ws-members', itemId: item, by: 'user1' },
      NOW
    );
  assert.deepEqual(await press(), { ended: 3, left: false });
  const byId = () => ends.toSorted((a, b) => a.id.localeCompare(b.id));
  assert.deepEqual(byId(), [
    { id: hex(1), mode: 'at_period_end' },
    { id: hex(2), mode: 'at_period_end' },
    // Nothing is paid for while the card is refused.
    { id: hex(3), mode: 'now' },
  ]);

  // Someone who had the payment page open pays a little later: the daily
  // job ends theirs, and nobody else's.
  for (const n of [1, 2, 3, 4]) subs.delete(hex(n));
  ends = [];
  mine(8, { createdAt: on(0) });
  const night = (days: number) =>
    runMemberNight(env, settings, new Date(NOW.getTime() + days * DAY));
  assert.equal((await night(1)).ended, 1);
  assert.deepEqual(ends, [{ id: hex(8), mode: 'at_period_end' }]);
  // Kept for as long as it's off sale.
  ends = [];
  assert.equal((await night(120)).ended, 1);
  // On sale again: who joins then is left alone, and so is who's left once
  // the creator put it back.
  ends = [];
  subs.delete(hex(8));
  mine(9, { createdAt: on(2), buyer: { email: 'n@w.example' } });
  await night(121);
  assert.deepEqual(ends, []);
  mine(8, { createdAt: on(0) });
  await dropStop(env, 'item-gone', itemStop('ws-members', item));
  await night(122);
  assert.deepEqual(ends, []);
});

test('what a press can’t end, the daily job does', async () => {
  const item = hex(501);
  subs.set(hex(1), sub(1, { itemId: item, createdAt: on(-3) }));
  const what = { workspaceId: 'ws-members', itemId: item, by: 'user1' };
  endStatus = 503;
  assert.deepEqual(await endTogether(env, settings, what, NOW), {
    ended: 0,
    left: true,
  });
  // No key here: said to be left, never to be done.
  assert.deepEqual(
    await endTogether(env, { ...settings, config: null }, what, NOW),
    { ended: 0, left: true }
  );
  endStatus = 200;
  assert.equal((await runMemberNight(env, settings, NOW)).ended, 1);
  assert.deepEqual(ends, [{ id: hex(1), mode: 'at_period_end' }]);
});

test('a page taken down for abuse: its memberships end at once', async () => {
  const set = (status: string) =>
    env.DB.prepare('UPDATE sites SET status = ?2 WHERE id = ?1')
      .bind(siteId, status)
      .run();
  const item = hex(501);
  await env.DB.prepare(
    `INSERT INTO sale_confirmations (id, site_id, block_id, item_id,
       variant_id, price_id, amount, currency, type_key, fee_rule_hash,
       terms_version, user_id, membership)
     VALUES ('press1', ?1, 'b1', ?2, 'v1', 'p1', 800, 'usd', 'membership',
       ?3, '1.4', 'user1', '{}')`
  )
    .bind(siteId, item, 'a'.repeat(64))
    .run();
  const pages = await pagesWithMembers(env.DB, [siteId, 'no-such-page']);
  assert.deepEqual([...pages], [siteId]);
  subs.set(hex(1), sub(1, { itemId: item }));
  subs.set(
    hex(2),
    sub(2, { itemId: item, cancelAtPeriodEnd: true, endsAt: on(25) })
  );
  await set('paused');
  const what = { workspaceId: 'ws-members', siteId, by: 'staff1' };
  assert.deepEqual(await endTogether(env, settings, what, NOW), {
    ended: 2,
    left: false,
  });
  assert.ok(ends.every(({ mode }) => mode === 'now'));
  const said = await takenDownAt(env, [siteId]);
  assert.equal(said.get(siteId), NOW.toISOString());
  // Who pays on a page still open is ended the next night.
  ends = [];
  subs.clear();
  subs.set(hex(3), sub(3, { itemId: item }));
  await runMemberNight(env, settings, new Date(NOW.getTime() + DAY));
  assert.deepEqual(ends, [{ id: hex(3), mode: 'now' }]);
  // Unpaused: it's over, and the row goes.
  await set('live');
  ends = [];
  await runMemberNight(env, settings, new Date(NOW.getTime() + 2 * DAY));
  assert.deepEqual(ends, []);
  assert.equal((await takenDownAt(env, [siteId])).size, 0);
});
