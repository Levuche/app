// The emails when something bought from Levuche is cancelled. Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  type Cancelled,
  confirmationMessage,
  confirmToPerson,
  teamMessage,
  tellOthers,
} from './cancel-email.ts';

const config = {
  serverUrl: 'https://api.example.test',
  token: '000000000000000000000abc:secret',
};

const one: Cancelled = {
  id: 'c1',
  handle: 'maya',
  name: 'Your page',
  after: 'Your page goes offline.',
  paidAt: '2026-12-20T09:00:00.000Z',
  askedAt: '2026-12-27T10:42:31.000Z',
};

/** A fetch that answers the workspace read and records what's sent. */
function fake(sendStatus = 200) {
  const sent: { to: string; subject: string; text: string; key: string }[] = [];
  const fetchFn = (async (url: string, init?: RequestInit) => {
    if (!String(url).endsWith('/emails/send'))
      return Response.json({
        createdBy: { _id: 'u1', email: 'owner@example.com' },
        users: [{ _id: 'u2', email: 'admin@example.com', role: 'admin' }],
      });
    const body = JSON.parse(String(init?.body));
    const headers = init?.headers as Record<string, string>;
    sent.push({
      to: body.to.email,
      subject: body.subject,
      text: body.text,
      key: headers['idempotency-key'],
    });
    return new Response('{}', { status: sendStatus });
  }) as typeof fetch;
  return { fetchFn, sent };
}

test('the confirmation says what was cancelled, with the day and time', () => {
  const { subject, text } = confirmationMessage(one, 'Maya');
  assert.equal(subject, 'You cancelled: Your page (maya.levuche.page)');
  assert.match(text, /^Hi Maya,/);
  assert.match(text, /27 December 2026 at 10:42 GMT/);
  assert.match(text, /paid on 20 December 2026/);
  assert.match(text, /everything you paid/);
  assert.match(text, /goes offline/);
  assert.match(confirmationMessage({ ...one, paidAt: null }, '').text, /^Hi,/);
});

test('the team is told what to pay back, by when and where', () => {
  const { text } = teamMessage(one, 'https://app.example.test');
  assert.match(text, /by 1 January 2027/);
  assert.match(text, /https:\/\/app\.example\.test\/staff#cancellations/);
  assert.match(
    teamMessage({ ...one, paidAt: null }, 'https://app.example.test').text,
    /couldn’t read when it was paid/
  );
});

test('the person who cancelled gets theirs, once a cancellation', async () => {
  const { fetchFn, sent } = fake();
  const person = { name: 'Maya', email: 'owner@example.com' };
  assert.equal(await confirmToPerson(config, one, person, fetchFn), true);
  assert.equal(sent[0].to, 'owner@example.com');
  assert.equal(sent[0].key, 'cancel-c1-person');
  // Off, with no address, or refused: said, never thrown.
  assert.equal(await confirmToPerson(null, one, person, fetchFn), false);
  assert.equal(
    await confirmToPerson(config, one, { name: '', email: '' }, fetchFn),
    false
  );
  assert.equal(
    await confirmToPerson(config, one, person, fake(400).fetchFn),
    false
  );
});

test('the team and the others who run the page are told, not the person again', async () => {
  const { fetchFn, sent } = fake();
  await tellOthers(one, {
    config,
    workspaceId: 'ws1',
    personEmail: 'Owner@Example.com',
    team: { to: 'team@example.com', appUrl: 'https://app.example.test' },
    fetchFn,
  });
  const to = sent.map((email) => email.to);
  assert.deepEqual(to, ['team@example.com', 'admin@example.com']);
  assert.deepEqual(
    sent.map((email) => email.key),
    ['cancel-c1-team', 'cancel-c1-1']
  );
});

test('nothing is sent to the team without its inbox, and nothing throws', async () => {
  const { fetchFn, sent } = fake();
  const settings = {
    workspaceId: 'ws1',
    personEmail: 'x@example.com',
    team: null,
  };
  await tellOthers(one, { ...settings, config, fetchFn });
  assert.ok(!sent.some((email) => email.to === 'team@example.com'));
  await tellOthers(one, { ...settings, config: null, fetchFn });
  await tellOthers(one, {
    ...settings,
    config,
    fetchFn: (async () => {
      throw new Error('down');
    }) as typeof fetch,
  });
});
