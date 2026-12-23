// New Relic Browser's settings and error reporting (#161). Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  NEW_RELIC_CONNECT_ORIGINS,
  newRelicBootstrap,
  newRelicConfig,
  reportError,
  setErrorUser,
} from './new-relic.ts';

const ids = {
  accountId: '1234567',
  licenseKey: 'NRJS-0123456789abcdef012',
  applicationId: '7654321',
};

test('the agent is off unless all three ids are set and look right', () => {
  assert.equal(newRelicConfig({}), null);
  assert.equal(newRelicConfig({ ...ids, accountId: '' }), null);
  assert.equal(newRelicConfig({ ...ids, licenseKey: ' ' }), null);
  assert.equal(newRelicConfig({ ...ids, applicationId: undefined }), null);
  assert.equal(newRelicConfig({ ...ids, accountId: 'abc' }), null);
  assert.equal(newRelicConfig({ ...ids, licenseKey: 'NRJS-x"y' }), null);
  assert.deepEqual(newRelicConfig(ids), { ...ids, region: 'us' });
  assert.equal(newRelicConfig({ ...ids, region: 'EU' })?.region, 'eu');
});

test('the script sets no cookies, records nothing and hides tokens', () => {
  const us = newRelicBootstrap(newRelicConfig(ids)!);
  assert.match(us, /cookies_enabled:false/);
  assert.match(us, /session_replay:\{enabled:false\}/);
  assert.match(us, /session_trace:\{enabled:false\}/);
  assert.match(us, /"beacon":"bam\.nr-data\.net"/);
  assert.match(us, /js-agent\.newrelic\.com\/nr-loader-spa-current\.min\.js/);
  assert.ok(!us.includes('</script'));
  const eu = newRelicBootstrap(newRelicConfig({ ...ids, region: 'eu' })!);
  assert.match(eu, /"beacon":"bam\.eu01\.nr-data\.net"/);

  // The obfuscation rules, run as the agent would run them.
  const rules = [...us.matchAll(/new RegExp\(("[^)]*?"),'g'\)/g)].map(
    (m) => new RegExp(JSON.parse(m[1]), 'g')
  );
  const hide = (s: string) =>
    rules.reduce(
      (out, rule, i) =>
        out.replace(
          rule,
          [
            '/draft/*',
            '/api/uploads/*',
            '/api/calendar/*',
            '/api/font-uploads/*',
          ][i]
        ),
      s
    );
  assert.equal(
    hide('https://app.levuche.com/draft/abc123/home?x=1'),
    'https://app.levuche.com/draft/*/home?x=1'
  );
  assert.equal(hide('/api/uploads/tok_9 failed'), '/api/uploads/* failed');
  assert.equal(
    hide('GET /api/calendar/ab12/bookings.ics'),
    'GET /api/calendar/*/bookings.ics'
  );
  assert.equal(
    hide('PUT /api/font-uploads/ab12 410'),
    'PUT /api/font-uploads/* 410'
  );
});

test('the CSP allows both reporting regions', () => {
  assert.deepEqual(NEW_RELIC_CONNECT_ORIGINS, [
    'https://bam.nr-data.net',
    'https://bam.eu01.nr-data.net',
  ]);
});

function fakeScope() {
  const ticks: (() => void)[] = [];
  return {
    ticks,
    scope: {
      newrelic: undefined as
        | {
            noticeError: (e: Error, a?: Record<string, string>) => void;
            setUserId?: (id: string | null) => void;
          }
        | undefined,
      setInterval: ((fn: () => void) => {
        ticks.push(fn);
        return 1;
      }) as unknown as typeof setInterval,
      clearInterval: (() => {
        ticks.length = 0;
      }) as unknown as typeof clearInterval,
    },
  };
}

test('an error goes to the agent with where it was caught and its digest', () => {
  const { scope } = fakeScope();
  const seen: [string, Record<string, string> | undefined][] = [];
  scope.newrelic = { noticeError: (e, a) => seen.push([e.message, a]) };
  reportError(
    Object.assign(new Error('boom'), { digest: 'd1' }),
    'page',
    scope
  );
  reportError(new Error('root'), 'root', scope);
  assert.deepEqual(seen, [
    ['boom', { boundary: 'page', digest: 'd1' }],
    ['root', { boundary: 'root' }],
  ]);
});

test('an error before the agent loads waits for it', () => {
  const { scope, ticks } = fakeScope();
  reportError(new Error('early'), 'page', scope);
  assert.equal(ticks.length, 1);
  const seen: string[] = [];
  scope.newrelic = { noticeError: (e) => seen.push(e.message) };
  ticks[0]();
  assert.deepEqual(seen, ['early']);
  assert.equal(ticks.length, 0);
});

test('reporting never throws, even when the agent does', () => {
  const { scope } = fakeScope();
  scope.newrelic = {
    noticeError: () => {
      throw new Error('agent broke');
    },
  };
  assert.doesNotThrow(() => reportError(new Error('x'), 'page', scope));
  assert.doesNotThrow(() => reportError(new Error('x'), 'page', undefined));
});

test('the signed-in id goes to the agent, and sign-out clears it', () => {
  const { scope, ticks } = fakeScope();
  setErrorUser('user_1', scope);
  const ids: (string | null)[] = [];
  scope.newrelic = { noticeError: () => {}, setUserId: (id) => ids.push(id) };
  ticks[0]();
  setErrorUser(null, scope);
  setErrorUser('  ', scope);
  assert.deepEqual(ids, ['user_1', null, null]);
});
