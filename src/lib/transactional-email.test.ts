// The shared send behind the report alert and the creator's billing email.
// Made-up key and server only. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emailConfig, sendTransactionalEmail } from './transactional-email.ts';

test('sending is off without an org API key shaped <orgId>:<secret>', () => {
  assert.equal(emailConfig({}, 'https://api.example'), null);
  assert.equal(
    emailConfig({ BUILDBASE_API_TOKEN: '  ' }, 'https://api.example'),
    null
  );
  assert.equal(
    emailConfig({ BUILDBASE_API_TOKEN: 'no-colon' }, 'https://api.example'),
    null
  );
  assert.deepEqual(
    emailConfig(
      { BUILDBASE_API_TOKEN: ' org:secret ' },
      'https://api.example/'
    ),
    { serverUrl: 'https://api.example', token: 'org:secret' }
  );
});

test('only a sign-in email says so to Buildbase', async () => {
  const sent: Record<string, unknown>[] = [];
  const answer = (async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return new Response('{}', { status: 202 });
  }) as unknown as typeof fetch;
  const config = { serverUrl: 'https://api.example', token: 'org:secret' };
  const email = { to: 'someone@example.com', subject: 'S', text: 'T' };
  await sendTransactionalEmail(config, email, 'key-1', 'failed', answer);
  await sendTransactionalEmail(
    config,
    { ...email, signIn: true },
    'key-2',
    'failed',
    answer
  );
  assert.equal('category' in sent[0], false);
  assert.equal(sent[1].category, 'auth');
  assert.equal('signIn' in sent[1], false);
});

test('an email from a seller carries their name and reply address', async () => {
  const sent: Record<string, unknown>[] = [];
  const answer = (async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return new Response('{}', { status: 202 });
  }) as unknown as typeof fetch;
  const config = { serverUrl: 'https://api.example', token: 'org:secret' };
  const email = { to: 'someone@example.com', subject: 'S', text: 'T' };
  await sendTransactionalEmail(config, email, 'key-1', 'failed', answer);
  await sendTransactionalEmail(
    config,
    { ...email, fromName: 'Asha via Levuche', replyTo: 'asha@example.com' },
    'key-2',
    'failed',
    answer
  );
  // Left out, not empty: Levuche's own emails go as they always have.
  assert.deepEqual(Object.keys(sent[0]), ['to', 'subject', 'text']);
  assert.equal(sent[1].fromName, 'Asha via Levuche');
  assert.equal(sent[1].replyTo, 'asha@example.com');
});

test('a refusal logs only the label and the status, never the address', async () => {
  const lines: unknown[][] = [];
  const quiet = console.error;
  console.error = (...args: unknown[]) => lines.push(args);
  try {
    const sent = await sendTransactionalEmail(
      { serverUrl: 'https://api.example', token: 'org:secret' },
      { to: 'someone@example.com', subject: 'S', text: 'T' },
      'key-1',
      'test-email-failed',
      (async () =>
        new Response('{}', { status: 422 })) as unknown as typeof fetch
    );
    assert.equal(sent, false);
  } finally {
    console.error = quiet;
  }
  assert.deepEqual(lines, [['test-email-failed', 422]]);
});
