// The app's security headers (#187): the production build enforces its
// Content-Security-Policy, which lists the hosts Stripe's Connect embedded
// components need, and every other build only reports. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  contentSecurityPolicy,
  enforcesCsp,
  PRODUCTION_APP_URL,
  securityHeaders,
  STRIPE_CONNECT,
} from './csp.ts';

const PRODUCTION = {
  NEXT_PUBLIC_APP_URL: PRODUCTION_APP_URL,
  NEXT_PUBLIC_BUILDBASE_SERVER_URL: 'https://api.console.buildbase.app',
  NODE_ENV: 'production',
};

/** The policy's directives, by name, each a list of its sources. */
function directives(policy: string) {
  return new Map(
    policy.split(';').map((part) => {
      const [name, ...sources] = part.trim().split(/\s+/);
      return [name, sources] as const;
    })
  );
}

const header = (env: Parameters<typeof securityHeaders>[0], name: string) =>
  securityHeaders(env).find((one) => one.key === name);

test('the production build enforces the policy, not report-only', () => {
  assert.equal(enforcesCsp(PRODUCTION), true);
  assert.ok(header(PRODUCTION, 'Content-Security-Policy'));
  assert.equal(
    header(PRODUCTION, 'Content-Security-Policy-Report-Only'),
    undefined
  );
  // A trailing slash on the address is the same app.
  assert.equal(
    enforcesCsp({
      ...PRODUCTION,
      NEXT_PUBLIC_APP_URL: `${PRODUCTION_APP_URL}/`,
    }),
    true
  );
});

test('app-dev, previews and next dev only report', () => {
  for (const env of [
    { ...PRODUCTION, NEXT_PUBLIC_APP_URL: 'https://app-dev.levuche.com' },
    { ...PRODUCTION, NODE_ENV: 'development' },
    { NODE_ENV: 'production' },
  ]) {
    assert.equal(enforcesCsp(env), false);
    assert.equal(header(env, 'Content-Security-Policy'), undefined);
    assert.ok(header(env, 'Content-Security-Policy-Report-Only'));
  }
});

test("the production policy lists Stripe's Connect hosts", () => {
  const policy = directives(
    header(PRODUCTION, 'Content-Security-Policy')!.value
  );
  for (const host of STRIPE_CONNECT.script)
    assert.ok(policy.get('script-src')?.includes(host), `script-src ${host}`);
  for (const host of STRIPE_CONNECT.frame)
    assert.ok(policy.get('frame-src')?.includes(host), `frame-src ${host}`);
  for (const host of STRIPE_CONNECT.img)
    assert.ok(policy.get('img-src')?.includes(host), `img-src ${host}`);
  assert.ok(policy.get('frame-src')?.includes('https://connect-js.stripe.com'));
  assert.ok(
    policy.get('script-src')?.includes('https://connect-js.stripe.com')
  );
  // Stripe's style-src hash would switch 'unsafe-inline' off; it isn't needed.
  assert.ok(policy.get('style-src')?.includes("'unsafe-inline'"));
  assert.ok(
    !policy.get('style-src')?.some((one) => one.startsWith("'sha256-"))
  );
  // Stripe's sign-in popup needs Cross-Origin-Opener-Policy left unset.
  assert.equal(header(PRODUCTION, 'Cross-Origin-Opener-Policy'), undefined);
});

test('the policy names each host once and keeps its other rules', () => {
  const policy = directives(contentSecurityPolicy(PRODUCTION));
  for (const [name, sources] of policy)
    assert.equal(new Set(sources).size, sources.length, name);
  assert.deepEqual(policy.get('frame-ancestors'), ["'none'"]);
  assert.deepEqual(policy.get('object-src'), ["'none'"]);
  assert.ok(
    policy.get('connect-src')?.includes('https://api.console.buildbase.app')
  );
});
