// The Meta sign-up conversion (src/lib/meta-conversions.ts): consent,
// config, what is sent and what is never sent. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  completeRegistrationBody,
  eventSourceUrl,
  marketingConsent,
  metaConfig,
  readCookie,
  sendCompleteRegistration,
  sha256,
  validEventId,
} from './meta-conversions.ts';

test('only a yes to marketing counts as consent', () => {
  assert.equal(marketingConsent('v1.a1.m1'), true);
  assert.equal(marketingConsent('v1.a0.m1'), true);
  assert.equal(marketingConsent('v1%2Ea1%2Em1'), true);
  assert.equal(marketingConsent('v1.a1.m0'), false);
  assert.equal(marketingConsent(''), false);
  assert.equal(marketingConsent(undefined), false);
  assert.equal(marketingConsent('v2.a1.m1'), false);
  assert.equal(marketingConsent('v1.a1.m1; x'), false);
  assert.equal(marketingConsent('%E0%A4%A'), false);
});

test('reads one cookie from a header', () => {
  const header = 'a=1; bb_consent=v1.a1.m1; _fbp=fb.1.1700000000000.123';
  assert.equal(readCookie(header, 'bb_consent'), 'v1.a1.m1');
  assert.equal(readCookie(header, '_fbp'), 'fb.1.1700000000000.123');
  assert.equal(readCookie(header, 'missing'), undefined);
  assert.equal(readCookie(undefined, 'a'), undefined);
});

test('needs a numeric pixel id and a token', () => {
  assert.equal(metaConfig({}), null);
  assert.equal(metaConfig({ META_PIXEL_ID: '123456789012345' }), null);
  assert.equal(
    metaConfig({ META_PIXEL_ID: 'abc', META_CAPI_TOKEN: 't' }),
    null
  );
  assert.deepEqual(
    metaConfig({ META_PIXEL_ID: ' 123456789012345 ', META_CAPI_TOKEN: 't' }),
    { pixelId: '123456789012345', token: 't', testEventCode: undefined }
  );
  assert.equal(
    metaConfig({
      META_PIXEL_ID: '123456789012345',
      META_CAPI_TOKEN: 't',
      META_TEST_EVENT_CODE: 'TEST123',
    })?.testEventCode,
    'TEST123'
  );
});

test('event ids are the SDK shape only', () => {
  assert.equal(validEventId('ev_1234abcd-5678'), 'ev_1234abcd-5678');
  assert.equal(validEventId('short'), null);
  assert.equal(validEventId('has space in it'), null);
  assert.equal(validEventId(42), null);
  assert.equal(validEventId('x'.repeat(129)), null);
});

test('the page address keeps no query, fragment or other site', () => {
  const app = 'https://app-dev.levuche.com';
  assert.equal(
    eventSourceUrl('https://app-dev.levuche.com/new?code=secret#x', app),
    'https://app-dev.levuche.com/new'
  );
  assert.equal(eventSourceUrl('https://evil.example/', app), `${app}/`);
  assert.equal(eventSourceUrl('not a url', app), `${app}/`);
  assert.equal(eventSourceUrl(undefined, app), `${app}/`);
});

test('the body hashes the email and id and keeps the event id', async () => {
  const body = await completeRegistrationBody(
    {
      eventId: 'ev_1234abcd',
      eventTime: 1_800_000_000,
      url: 'https://app.levuche.com/',
      userId: 'user1',
      email: ' Maya@Example.com ',
      fbp: 'fb.1.1700000000000.123456',
      fbc: 'not-a-click-id',
      userAgent: 'UA',
      ip: '203.0.113.9',
    },
    'TEST123'
  );
  const [event] = body.data;
  assert.equal(event.event_name, 'CompleteRegistration');
  assert.equal(event.event_id, 'ev_1234abcd');
  assert.equal(event.action_source, 'website');
  assert.deepEqual(event.user_data.em, [await sha256('maya@example.com')]);
  assert.deepEqual(event.user_data.external_id, [await sha256('user1')]);
  assert.equal(event.user_data.fbp, 'fb.1.1700000000000.123456');
  assert.equal(event.user_data.fbc, undefined);
  assert.equal(body.test_event_code, 'TEST123');
  assert.ok(!JSON.stringify(body).includes('Maya'));
  assert.equal(
    await sha256('maya@example.com'),
    'a813d5642c0c2fea0799d8b05fdb19dfe01ed1ebdf511c861d8c079ac655c9e6'
  );
  const plain = await completeRegistrationBody({
    eventId: 'ev_1234abcd',
    eventTime: 1,
    url: 'u',
    userId: 'u',
  });
  assert.equal('test_event_code' in plain, false);
  assert.equal(plain.data[0].user_data.em, undefined);
});

test('sends with the token in a header, never the URL', async () => {
  let seen: { url: string; init: RequestInit } | null = null;
  const ok = await sendCompleteRegistration(
    { pixelId: '123456789012345', token: 'secret-token' },
    { eventId: 'ev_1234abcd', eventTime: 1, url: 'u', userId: 'u' },
    (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch
  );
  assert.equal(ok, true);
  assert.ok(seen);
  const { url, init } = seen as { url: string; init: RequestInit };
  assert.match(
    url,
    /^https:\/\/graph\.facebook\.com\/v\d+\.0\/123456789012345\/events$/
  );
  assert.ok(!url.includes('secret-token'));
  assert.equal(
    (init.headers as Record<string, string>).Authorization,
    'Bearer secret-token'
  );
});

test('a refusal or a network error is false, never a throw', async () => {
  const config = { pixelId: '123456789012345', token: 't' };
  const facts = { eventId: 'ev_1234abcd', eventTime: 1, url: 'u', userId: 'u' };
  const quiet = console.error;
  console.error = () => {};
  try {
    assert.equal(
      await sendCompleteRegistration(
        config,
        facts,
        (async () =>
          new Response('', { status: 400 })) as unknown as typeof fetch
      ),
      false
    );
    assert.equal(
      await sendCompleteRegistration(config, facts, (async () => {
        throw new Error('down');
      }) as unknown as typeof fetch),
      false
    );
  } finally {
    console.error = quiet;
  }
});
