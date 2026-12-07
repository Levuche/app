// The owner's email when someone leaves a page (#441). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { leftMessage, tellOwnerLeft, whoLeft } from './team-email.ts';

const config = {
  serverUrl: 'https://api.example.test',
  token: '000000000000000000000abc:secret',
};

const input = {
  workspaceId: 'ws1',
  pageName: 'Bakery',
  leaver: { id: 'u2', name: 'Sam', email: 'sam@example.com' },
  appUrl: 'https://app.example.test',
  at: 120_000,
};

/** A fetch that answers the workspace lookup and records the send. */
function fake(owner: unknown, sendStatus = 200) {
  const sent: { url: string; init?: RequestInit }[] = [];
  const fetchFn = (async (url: string, init?: RequestInit) => {
    if (String(url).endsWith('/emails/send')) {
      sent.push({ url: String(url), init });
      return new Response('{}', { status: sendStatus });
    }
    return Response.json({ createdBy: owner, users: [] });
  }) as typeof fetch;
  return { fetchFn, sent };
}

test('the owner is told who left which page, once a minute', async () => {
  const { fetchFn, sent } = fake({ _id: 'u1', email: 'owner@example.com' });
  assert.equal(await tellOwnerLeft(input, config, fetchFn), 'sent');
  assert.equal(sent.length, 1);
  const body = JSON.parse(String(sent[0].init?.body));
  assert.deepEqual(body.to, { email: 'owner@example.com' });
  assert.equal(body.subject, 'Sam (sam@example.com) left Bakery');
  assert.match(body.text, /app\.example\.test\/sites\/ws1\/settings#team/);
  const headers = sent[0].init?.headers as Record<string, string>;
  assert.equal(headers['idempotency-key'], 'team-left-ws1-u2-2');
});

test('nothing is sent without a key, an owner, or to the leaver', async () => {
  assert.equal(await tellOwnerLeft(input, null), 'off');
  const none = fake(null);
  assert.equal(await tellOwnerLeft(input, config, none.fetchFn), 'no-address');
  const self = fake({ _id: 'u2', email: 'SAM@example.com' });
  assert.equal(await tellOwnerLeft(input, config, self.fetchFn), 'no-address');
  assert.equal(none.sent.length + self.sent.length, 0);
});

test('a refused send is reported, never thrown', async () => {
  const { fetchFn } = fake({ _id: 'u1', email: 'owner@example.com' }, 429);
  assert.equal(await tellOwnerLeft(input, config, fetchFn), 'failed');
});

test('who left reads well with a name, an address or neither', () => {
  assert.equal(
    whoLeft({ name: 'Sam', email: 'sam@example.com' }),
    'Sam (sam@example.com)'
  );
  assert.equal(
    whoLeft({ name: 'sam@example.com', email: 'sam@example.com' }),
    'sam@example.com'
  );
  assert.equal(whoLeft({ email: 'sam@example.com' }), 'sam@example.com');
  assert.equal(whoLeft({}), 'A teammate');
  // Someone's own name stays on one line in the subject.
  assert.equal(whoLeft({ name: 'Sam\nBcc: x' }), 'Sam Bcc: x');
  assert.equal(
    leftMessage({ who: 'Sam', pageName: '', teamUrl: 'u' }).subject,
    'Sam left your page'
  );
});
