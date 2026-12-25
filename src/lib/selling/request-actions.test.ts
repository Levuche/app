// The work on a request (#395), each action posted to its handler as the
// route passes it on, against a local D1 with the app's real migrations, a
// stand-in for Buildbase and a file store in memory. Every name, price,
// address and answer here is made up. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import '../../test/load-ui.ts';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { migratedD1 } from '../../test/d1.ts';
import { groupedD1 } from '../../test/selling-groups.ts';
import { siteStore } from '../db.ts';
import type { FileBucket } from '../files.ts';
import { starterBlocks } from '../starter.ts';
import { DELIVERY_MAX_BYTES, deliveryNameOf } from './delivery-file.ts';
import { handleRequestAction, REQUEST_ACTIONS } from './request-actions.ts';
import { servicePaid } from './service-paid.ts';
import { serviceOrderStore } from './service-orders.ts';
import { serviceFileKey } from './service-progress.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-requests-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;
let siteId = '';
let otherSite = '';

const WORKSPACE = 'ws-requests';
const ORDER = '64b0000000000000000000f1';
const TOKEN = 'made-up-order-token';
const PAY = ['64b0000000000000000000d1', '64b0000000000000000000d2'];
const PAID_AT = '2026-12-01T10:00:00.000Z';
const NOW = new Date('2026-12-03T10:00:00.000Z');

const objects = new Map<string, Uint8Array>();
const bucket = {
  put: async (key: string, value: Uint8Array) => {
    objects.set(key, value);
  },
  delete: async (keys: string | string[]) => {
    for (const key of [keys].flat()) objects.delete(key);
  },
} as unknown as FileBucket;

/** The sale as the stand-in has it, its calls, and what it answers next. */
let sale: Record<string, unknown>;
let calls: { path: string; body: Record<string, unknown> | null }[];
let emails: { to: string; subject: string; text: string; key: string }[];
let next: { status: number; charge: 'paid' | 'failed'; failRefundAt: number };

const part = (index: number, status: string) => ({
  index,
  amount: 2000,
  status,
  paidAt: status === 'paid' ? PAID_AT : null,
});
const deposit = (rest: string) => {
  sale.paymentStatus = rest === 'paid' ? 'paid' : 'partially_paid';
  sale.parts = [part(0, 'paid'), part(1, rest)];
  sale.payments = [{ id: PAY[0], amount: 2000, refunded: 0 }];
};

const buildbase = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const { pathname } = new URL(String(input));
  const json = (status: number, value: unknown) =>
    new Response(JSON.stringify(value), { status });
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  if (pathname === `/api/workspaces/${WORKSPACE}`)
    return json(200, {
      createdBy: { _id: 'u1', email: 'owner@example.com' },
      users: [
        { _id: 'u2', email: 'admin@example.com', role: 'admin' },
        { _id: 'u3', email: 'editor@example.com', role: 'editor' },
      ],
    });
  if (pathname === '/api/v1/server/emails/send') {
    emails.push({
      to: body.to.email,
      subject: body.subject,
      text: body.text,
      key: new Headers(init?.headers).get('idempotency-key') ?? '',
    });
    return json(200, {});
  }
  const at = pathname.split(`/workspaces/${WORKSPACE}/sales/`)[1];
  assert.ok(at, pathname);
  assert.equal(new Headers(init?.headers).get('x-session-id'), 'session-1');
  calls.push({ path: at, body });
  if (at === ORDER) return json(200, sale);
  if (next.status !== 200) return json(next.status, { code: 'NO' });
  if (at.endsWith('/refund')) {
    const refunds = calls.filter((one) => one.path.endsWith('/refund'));
    if (refunds.length === next.failRefundAt) return json(500, {});
    const payments = (sale.payments ?? []) as {
      id: string;
      amount: number;
      refunded: number;
    }[];
    for (const one of payments)
      if (!body.paymentId || one.id === body.paymentId)
        one.refunded = one.amount;
    if (payments.every((one) => one.refunded === one.amount))
      sale.paymentStatus = 'refunded';
    return json(200, sale);
  }
  if (at.endsWith('/charge'))
    return json(200, {
      order: { ...sale, parts: [part(0, 'paid'), part(1, next.charge)] },
      url: null,
    });
  return json(200, sale);
}) as typeof fetch;

const mail = {
  config: { serverUrl: 'https://bb.test', token: 'org1:secret' },
  appUrl: 'https://app.example',
  pageAddress: (handle: string) => `${handle}.levuche.page`,
  fetchFn: buildbase,
};

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = groupedD1(proxy.env.DB);
  const make = async (workspaceId: string, handle: string) => {
    const site = await siteStore(db, { workspaceId }).create(
      handle,
      starterBlocks(handle)
    );
    assert.ok(site);
    return site.id;
  };
  siteId = await make(WORKSPACE, 'requests');
  otherSite = await make('ws-other', 'requests-other');
});
after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(async () => {
  calls = [];
  emails = [];
  objects.clear();
  next = { status: 200, charge: 'paid', failRefundAt: 0 };
  sale = {
    _id: ORDER,
    checkout: 'complete',
    paymentStatus: 'paid',
    paidAt: PAID_AT,
    createdAt: PAID_AT,
    currency: 'usd',
    total: 4000,
    refunded: 0,
    seller: { displayName: 'Sam' },
    buyer: { name: 'Asha', email: 'asha@example.com' },
    lines: [
      {
        lineKey: '1',
        itemTitle: 'A made-up portrait',
        typeKey: 'service',
        fulfilment: 'due',
        total: 4000,
      },
    ],
    payments: [{ id: PAY[0], amount: 4000, refunded: 0 }],
  };
  await db.batch([
    db.prepare('DELETE FROM service_mails'),
    db.prepare('DELETE FROM order_answers'),
    db.prepare('DELETE FROM service_orders'),
  ]);
  await store().start({
    siteId,
    sellerId: null,
    orderId: ORDER,
    blockId: 'b1',
    title: 'A made-up portrait',
    package: 'Small',
    deliveryDays: 7,
    orderToken: TOKEN,
    answers: [{ key: 'brief', question: 'What?', answer: 'A cat, asleep' }],
  });
});

const store = () => serviceOrderStore(db);
const row = async () => (await store().read(siteId, ORDER))!;

/** Posts an action as the form does; emails finish before it's answered. */
async function act(
  fields: Record<string, string | File>,
  {
    allowed = true,
    site = siteId,
    headers = {},
  }: {
    allowed?: boolean;
    site?: string;
    headers?: Record<string, string>;
  } = {}
) {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  const work: (() => Promise<unknown>)[] = [];
  const answer = await handleRequestAction({
    request: new Request('https://app.example/api', {
      method: 'POST',
      body: form,
      // As a browser sends it from the app's own page.
      headers: { Origin: 'https://app.example', ...headers },
    }),
    allowed,
    siteId: site,
    orderId: ORDER,
    env: { DB: db },
    bucket: async () => bucket,
    work: {
      serverUrl: 'https://bb.test',
      sessionId: 'session-1',
      workspaceId: WORKSPACE,
      fetchFn: buildbase,
    },
    mail,
    later: (one) => work.push(one),
    now: NOW,
  });
  for (const one of work) await one();
  return {
    status: answer.status,
    body: (await answer.json()) as Record<string, unknown>,
  };
}
const posts = () => calls.filter((one) => one.path !== ORDER);
const png = (bytes = 'made-up picture', name = 'cat.png') =>
  new File([bytes], name, { type: 'image/png' });

test('an AI agent, another site’s form, and anyone who can’t sell do nothing at all', async () => {
  for (const action of REQUEST_ACTIONS) {
    const fields = { action, note: 'x', confirmed: 'true' };
    const agent = await act(fields, {
      headers: { Authorization: 'Bearer made-up-agent-token' },
    });
    assert.equal(agent.status, 403, action);
    assert.equal(agent.body.error, 'agent_refused', action);
    // The browser sends the cookie with another site's form too.
    const elsewhere = await act(fields, {
      headers: { Origin: 'https://other.example' },
    });
    assert.equal(elsewhere.status, 403, action);
    const editor = await act(fields, { allowed: false });
    assert.equal(editor.status, 403, action);
    // Another page's owner can't reach it by its id either.
    assert.equal((await act(fields, { site: otherSite })).status, 404, action);
  }
  assert.deepEqual(calls, []);
  assert.equal((await row()).startedAt, null);
});

test('no file an agent tool loads reaches the requests', () => {
  const agent = join(import.meta.dirname, '..', 'agent');
  for (const file of readdirSync(agent).filter((one) => one.endsWith('.ts')))
    assert.doesNotMatch(
      readFileSync(join(agent, file), 'utf8'),
      /request-actions|service-work|service-orders|service-mails/,
      file
    );
});

test('Start marks the line, keeps the note, and tells the creator what’s new', async () => {
  const done = await act({ action: 'start', note: ' On it today ' });
  assert.equal(done.status, 200);
  assert.deepEqual(posts(), [
    {
      path: `${ORDER}/lines/1/fulfil`,
      body: { status: 'in_progress', note: 'On it today' },
    },
  ]);
  const kept = await row();
  assert.equal(kept.startNote, 'On it today');
  // Nothing had noticed the payment: the time runs from when it was paid.
  assert.equal(kept.paidAt, PAID_AT);
  assert.equal(kept.dueAt, '2026-12-08T10:00:00.000Z');
  // The owner and admins, never the editor, and with the answers.
  assert.deepEqual(
    emails.map((one) => one.to),
    ['owner@example.com', 'admin@example.com']
  );
  assert.match(emails[0].text, /A cat, asleep/);
  assert.match(emails[0].text, new RegExp(`/selling/requests/${ORDER}$`));
  assert.doesNotMatch(emails[0].text, new RegExp(TOKEN));

  // A second press changes nothing, and nobody is told twice.
  assert.equal((await act({ action: 'start' })).status, 409);
  await servicePaid({ DB: db }, mail, ORDER, NOW);
  assert.equal(emails.length, 2);
  assert.equal((await row()).paidAt, PAID_AT);
});

test('Deliver keeps the file, marks it done and emails the buyer once', async () => {
  const done = await act({
    action: 'deliver',
    note: 'Here it is',
    link: 'https://example.com/portrait',
    file: png(),
  });
  assert.equal(done.status, 200);
  assert.deepEqual(posts()[0].body, {
    status: 'fulfilled',
    note: 'Here it is',
  });
  const kept = await row();
  assert.equal(kept.deliveredAt, NOW.toISOString());
  assert.equal(kept.deliveryLink, 'https://example.com/portrait');
  assert.equal(kept.file?.name, 'cat.png');
  assert.deepEqual([...objects.keys()], [serviceFileKey(kept.file!.id)]);
  const ready = emails.filter((one) => one.to === 'asha@example.com');
  assert.equal(ready.length, 1);
  assert.equal(ready[0].subject, 'Your order from Sam is ready');
  assert.match(
    ready[0].text,
    new RegExp(
      `https://requests.levuche.page/order\\?order=${ORDER}&token=${TOKEN}`
    )
  );
  // The buyer's address is never kept.
  const all = await db.prepare('SELECT * FROM service_orders').all();
  assert.doesNotMatch(JSON.stringify(all.results), /asha/i);

  // Delivered once; its file can be replaced once, and the old one goes.
  assert.equal((await act({ action: 'deliver', note: 'x' })).status, 409);
  const again = await act({ action: 'replace', file: png('better', 'b.png') });
  assert.equal(again.status, 200);
  const replaced = await row();
  assert.equal(replaced.file?.name, 'b.png');
  assert.deepEqual([...objects.keys()], [serviceFileKey(replaced.file!.id)]);
  assert.equal((await act({ action: 'replace', file: png() })).status, 409);
  assert.equal(objects.size, 1);
  assert.equal(ready.length, 1);
});

test('what can’t be delivered is said, and nothing is kept', async () => {
  for (const [why, fields, status, error] of [
    ['nothing', {}, 422, 'nothing-to-deliver'],
    ['http', { link: 'http://example.com' }, 422, 'bad-link'],
    ['script', { link: 'javascript:alert(1)' }, 422, 'bad-link'],
    ['a page', { file: png('x', 'page.html') }, 422, 'bad-file'],
    ['a program', { file: png('x', 'cat.png.exe') }, 422, 'bad-file'],
    ['empty', { file: png('') }, 422, 'empty-file'],
    [
      'too big',
      { file: png('x'.repeat(DELIVERY_MAX_BYTES + 1)) },
      413,
      'big-file',
    ],
    ['a long note', { note: 'x'.repeat(501) }, 422, 'note-long'],
  ] as [string, Record<string, string | File>, number, string][]) {
    const answer = await act({ action: 'deliver', ...fields });
    assert.equal(answer.status, status, why);
    assert.equal(answer.body.error, error, why);
  }
  assert.deepEqual(posts(), []);
  assert.equal(objects.size, 0);
  assert.equal((await row()).deliveredAt, null);

  // Buildbase refusing it drops the file that was just put in the store.
  next.status = 409;
  assert.equal((await act({ action: 'deliver', file: png() })).status, 409);
  assert.equal(objects.size, 0);
  assert.equal((await row()).deliveredAt, null);
});

test('a file’s name is kept plain, with its ending', () => {
  assert.deepEqual(deliveryNameOf('C:\\work\\My cat.PNG'), {
    name: 'My cat.png',
    type: 'image/png',
  });
  assert.equal(deliveryNameOf('a\u202egnp.exe'), null);
  assert.equal(deliveryNameOf('.png'), null);
  assert.equal(deliveryNameOf(`${'x'.repeat(300)}.pdf`)?.name.length, 104);
});

test('the rest of a deposit is charged, or the buyer is asked to pay it', async () => {
  deposit('due');
  const paid = await act({ action: 'charge' });
  assert.deepEqual([paid.status, paid.body.result], [200, 'paid']);
  assert.equal(posts()[0].path, `${ORDER}/parts/1/charge`);

  next.charge = 'failed';
  const failed = await act({ action: 'charge' });
  assert.deepEqual([failed.body.ok, failed.body.result], [false, 'failed']);
  assert.match(String(failed.body.done), /The buyer will be asked to pay/);
  const [requested, asked, ...more] = emails.filter(
    (one) => one.to === 'asha@example.com'
  );
  // A deposit has no receipt yet, so its buyer got their page's address.
  assert.equal(requested.subject, 'Sam has your request');
  assert.match(requested.text, new RegExp(`token=${TOKEN}`));
  // Told again that the card they used is charged the rest.
  assert.match(requested.text, /charged to the card you used, once/);
  assert.match(asked.text, /\$20/);
  assert.match(asked.text, /Nothing was charged/);
  assert.deepEqual(more, []);

  // Nothing is left to charge once all of it is paid.
  deposit('paid');
  assert.equal((await act({ action: 'charge' })).status, 409);
});

test('turning it down refunds all of it, only once it’s confirmed', async () => {
  assert.equal((await act({ action: 'decline' })).body.error, 'confirm');
  assert.deepEqual(posts(), []);
  const done = await act({
    action: 'decline',
    confirmed: 'true',
    note: 'Fully booked',
  });
  assert.equal(done.status, 200);
  assert.deepEqual(posts(), [
    { path: `${ORDER}/refund`, body: { reason: 'Fully booked' } },
  ]);
  const kept = await row();
  assert.equal(kept.declineNote, 'Fully booked');
  assert.ok(kept.refundedAt);
  // Buildbase tells a buyer nothing about a refund, so Levuche does.
  const told = emails.filter((one) => one.to === 'asha@example.com');
  assert.equal(told.length, 1);
  assert.equal(told[0].subject, 'Sam couldn’t take your request');
  assert.match(told[0].text, /You’ve been refunded in full\./);
  assert.match(told[0].text, /A note from Sam:\nFully booked/);
});

test('a refund in two payments that stops halfway goes on with the next press', async () => {
  deposit('paid');
  sale.payments = PAY.map((id) => ({ id, amount: 2000, refunded: 0 }));
  next.failRefundAt = 2;
  const half = await act({ action: 'decline', confirmed: 'true' });
  assert.deepEqual([half.status, half.body.error], [502, 'some-refunded']);
  assert.equal((await row()).declinedAt, null);
  next.failRefundAt = 0;
  assert.equal(
    (await act({ action: 'decline', confirmed: 'true' })).status,
    200
  );
  // Each payment on its own, the first never twice.
  assert.deepEqual(
    posts().map((one) => one.body?.paymentId),
    [PAY[0], PAY[1], PAY[1]]
  );
  assert.ok((await row()).declinedAt);
});

test('a request refunded elsewhere takes no more work', async () => {
  sale.paymentStatus = 'refunded';
  for (const action of ['start', 'deliver', 'charge'])
    assert.equal((await act({ action, note: 'x' })).status, 409, action);
  assert.deepEqual(posts(), []);
  assert.ok((await row()).refundedAt);
});
